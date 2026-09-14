import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { db } from '../../apps/api/src/database';
import { caseInclude } from '../../apps/api/src/access';
import { reviewContext } from '../../apps/api/src/cb-review-skill';

test('CB AI drafts are private, human-dispositioned and stale after evidence changes', async ({
  page,
}) => {
  const request = page.request;
  const headers = { Origin: 'http://localhost:3000' };
  const login = async (n: number) =>
    expect(
      (
        await request.post('/api/v1/auth/demo-session', {
          headers,
          data: {
            membershipId: `40000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
          },
        })
      ).status(),
    ).toBe(201);
  await login(1);
  const owner = await (await request.get('/api/v1/auth/me')).json();
  expect(owner.demo).toBe(true); // Fixture writes are forbidden outside the local demo environment.
  const entity = await (
    await request.post('/api/v1/entities', {
      headers,
      data: {
        name: 'AI TEST ONLY ' + randomUUID(),
        licence: randomUUID(),
        emirate: 'Dubai',
        legalForm: 'LLC',
        companyType: 'SERVICE_PROVIDER',
        representative: 'Synthetic Owner',
      },
    })
  ).json();
  const c = await (
    await request.post('/api/v1/icv-cases', {
      headers,
      data: {
        entityId: entity.id,
        periodStart: '2025-01-01',
        periodEnd: '2025-12-31',
      },
    })
  ).json();
  expect(
    (await request.get(`/api/v1/icv-cases/${c.id}/ai-reviews`)).status(),
  ).toBe(403);
  const cbTenantId = '10000000-0000-4000-8000-000000000003';
  const grant = await (
    await request.post(`/api/v1/icv-cases/${c.id}/engagements`, {
      headers,
      data: {
        cbTenantId,
        purpose: 'Synthetic AI review access-boundary regression test only.',
        days: 30,
        consent: true,
      },
    })
  ).json();
  expect(grant.id).toBeTruthy();
  await login(4);
  expect(
    (await request.get(`/api/v1/icv-cases/${c.id}/ai-reviews`)).status(),
  ).toBe(403);
  expect(
    (
      await request.patch(`/api/v1/engagements/${grant.id}`, {
        headers,
        data: { status: 'ACTIVE' },
      })
    ).status(),
  ).toBe(200);
  const cb = await (await request.get('/api/v1/auth/me')).json();
  const configuration = await (
    await request.get(`/api/v1/icv-cases/${c.id}/ai-reviews`)
  ).json();
  if (configuration.enabled) {
    const preflight = await request.post(
      `/api/v1/icv-cases/${c.id}/ai-reviews`,
      {
        headers,
        data: { model: 'qwen3.5:4b', locale: 'en', check: 'ELIGIBILITY' },
      },
    );
    expect(preflight.status()).toBe(201);
    const started = await preflight.json();
    let completed: any;
    await expect
      .poll(async () => {
        const history = await (
          await request.get(`/api/v1/icv-cases/${c.id}/ai-reviews`)
        ).json();
        completed = history.runs.find((r: any) => r.id === started.id);
        return completed?.status;
      })
      .toBe('COMPLETED');
    expect(completed.result.assessment).toBe('INSUFFICIENT_EVIDENCE');
    expect(completed.result.execution).toBe('PREFLIGHT_ABSTENTION');
    expect(completed.modelDigest).toBeNull();
    expect(completed.result.findings).toEqual([]);
  }
  const full = await db.icvCase.findUniqueOrThrow({
    where: { id: c.id },
    include: caseInclude,
  });
  const context = reviewContext(full, []);
  // Controller/UX test fixture, NOT an inference result or quality benchmark.
  const seedRun = () =>
    db.aiReview.create({
      data: {
        tenantId: c.tenantId,
        caseId: c.id,
        cbTenantId,
        createdBy: cb.id,
        caseVersion: full.version,
        inputHash: context.inputHash,
        model: 'qwen3.5:4b',
        modelDigest: 'SYNTHETIC-NOT-MODEL-OUTPUT',
        skillVersion: 'TEST-FIXTURE',
        status: 'COMPLETED',
        context: { ...context, systemFindings: [] },
        result: {
          findings: [
            {
              category: 'DOCUMENT_MISMATCH',
              severity: 'REVIEW',
              title: 'TEST ONLY: confirm company identity',
              detail:
                'Synthetic review finding for API isolation testing, not an actual discrepancy.',
              suggestedQuestion:
                'Please confirm the company identity for this synthetic test.',
              citations: [{ sourceId: 'case-manifest', quote: entity.name }],
              ruleIds: [],
              requiresHuman: true,
            },
          ],
          limitations: [
            'Synthetic controller fixture; no AI inference was performed.',
          ],
        },
      },
    });
  await seedRun();
  const run = await seedRun();
  await page.goto('/?view=controls');
  await page.locator('#case-select').selectOption(c.id);
  await expect(
    page.getByRole('heading', { name: 'AI CB review assistant', exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Focused check', { exact: true })).toHaveValue(
    'IDENTITY',
  );
  await page
    .getByLabel('Focused check', { exact: true })
    .selectOption('PERIOD');
  await expect(
    page.getByText('TEST ONLY: confirm company identity', { exact: false }),
  ).toBeVisible();
  await page
    .getByLabel('CB-reviewed comment / company question')
    .fill('Human edited question: please confirm the company identity.');
  const history = page.locator('.cb-review-history');
  await history.locator('summary').click();
  const historyRows = history.getByRole('button', { pressed: false });
  await historyRows.first().click();
  await history.getByRole('button', { pressed: false }).first().click();
  await expect(
    page.getByLabel('CB-reviewed comment / company question'),
  ).toHaveValue('Human edited question: please confirm the company identity.');
  await history.locator('summary').click();
  await page
    .locator('.cb-assistant')
    .screenshot({ path: 'docs/testing/cb-assistant-dark.png' });
  await page
    .getByRole('button', { name: 'Switch to light mode', exact: true })
    .click();
  await page
    .locator('.cb-assistant')
    .screenshot({ path: 'docs/testing/cb-assistant-light.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.cb-assistant')).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page
    .locator('.cb-assistant')
    .screenshot({ path: 'docs/testing/cb-assistant-mobile.png' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole('button', { name: 'Switch to dark mode', exact: true })
    .click();
  await page
    .getByLabel('Human decision', { exact: true })
    .selectOption('PUBLISH_QUERY');
  await page
    .getByRole('button', { name: 'Send question to company', exact: true })
    .click();
  await expect(
    page.getByText(
      'Sent to company · Human edited question: please confirm the company identity.',
    ),
  ).toBeVisible();
  expect(
    (
      await request.post(`/api/v1/ai-reviews/${run.id}/decisions`, {
        headers,
        data: {
          index: 0,
          decision: 'PUBLISH_QUERY',
          note: 'Repeated publication must not create a duplicate query',
        },
      })
    ).status(),
  ).toBe(409);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const stale = await seedRun();
  await login(1);
  let detail = await (await request.get(`/api/v1/icv-cases/${c.id}`)).json();
  expect(detail.queries).toHaveLength(1);
  expect(detail.queries[0].body).toBe(
    'Human edited question: please confirm the company identity.',
  );
  expect(detail.status).not.toBe('CERTIFIED');
  expect(
    (
      await request.post(`/api/v1/ai-reviews/${stale.id}/decisions`, {
        headers,
        data: {
          index: 0,
          decision: 'ACCEPT_NOTE',
          note: 'Company cannot disposition internal CB drafts',
        },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.patch(`/api/v1/icv-cases/${c.id}/profile`, {
        headers,
        data: {
          hasEmployees: false,
          hasSuppliers: false,
          hasExports: false,
          privateCompany: true,
          certificationYear: 2026,
        },
      })
    ).status(),
  ).toBe(200);
  await login(4);
  const state = await (
    await request.get(`/api/v1/icv-cases/${c.id}/ai-reviews`)
  ).json();
  expect(state.runs.find((r: any) => r.id === stale.id).stale).toBe(true);
  expect(
    (
      await request.post(`/api/v1/ai-reviews/${stale.id}/decisions`, {
        headers,
        data: {
          index: 0,
          decision: 'PUBLISH_QUERY',
          note: 'A stale finding must not create a company query',
        },
      })
    ).status(),
  ).toBe(409);
  detail = await (await request.get(`/api/v1/icv-cases/${c.id}`)).json();
  expect(detail.queries).toHaveLength(1);
  await login(1);
  await request.patch(`/api/v1/engagements/${grant.id}`, {
    headers,
    data: { status: 'REVOKED' },
  });
  await login(4);
  expect(
    (await request.get(`/api/v1/icv-cases/${c.id}/ai-reviews`)).status(),
  ).toBe(404);
});
test.afterAll(async () => {
  await db.$disconnect();
});
