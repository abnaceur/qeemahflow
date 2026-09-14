import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';

const headers = { Origin: 'http://localhost:3000' };
test('record tables support all pages, page size, search, empty results and responsive themes', async ({
  page,
}) => {
  await page.request.post('/api/v1/auth/demo-session', {
    headers,
    data: { membershipId: '40000000-0000-4000-8000-000000000001' },
  });
  const entity = await (
    await page.request.post('/api/v1/entities', {
      headers,
      data: {
        name: `Pagination ${randomUUID()}`,
        licence: randomUUID(),
        emirate: 'Dubai',
        legalForm: 'LLC',
        companyType: 'SERVICE_PROVIDER',
        representative: 'Synthetic owner',
      },
    })
  ).json();
  const c = await (
    await page.request.post('/api/v1/icv-cases', {
      headers,
      data: {
        entityId: entity.id,
        periodStart: '2025-01-01',
        periodEnd: '2025-12-31',
      },
    })
  ).json();
  const csv =
    'field,value\n' +
    Array.from(
      { length: 61 },
      (_, i) => `metric.${String(i + 1).padStart(3, '0')},${1000 + i}`,
    ).join('\n');
  expect(
    (
      await page.request.post(`/api/v1/icv-cases/${c.id}/documents`, {
        headers,
        multipart: {
          requirementKey: 'afs',
          file: {
            name: 'pagination.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from(csv),
          },
        },
      })
    ).status(),
  ).toBe(201);
  await expect
    .poll(
      async () =>
        (await (await page.request.get(`/api/v1/icv-cases/${c.id}`)).json())
          .fields.length,
      { timeout: 60000 },
    )
    .toBe(61);
  await page.goto('/?view=review');
  await page.locator('#case-select').selectOption(c.id);
  const table = page.locator('.paged-table');
  await expect(table.locator('tbody tr')).toHaveCount(10);
  const nav = table.getByRole('navigation', {
    name: 'Extracted fields pagination',
  });
  await expect(
    nav.getByRole('button', { name: 'Previous page', exact: true }),
  ).toBeDisabled();
  await nav.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(
    nav.getByRole('button', { name: 'Page 2', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  await table.getByLabel('Extracted fields: items per page').selectOption('25');
  await expect(table.locator('tbody tr')).toHaveCount(25);
  await nav.getByRole('button', { name: 'Last page', exact: true }).click();
  await expect(table.locator('tbody tr')).toHaveCount(11);
  await table.getByLabel('Search Extracted fields').fill('metric.061');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await expect(table.locator('tbody')).toContainText('metric.061');
  await table.getByLabel('Search Extracted fields').fill('no-matching-record');
  await expect(table.locator('tbody')).toContainText('No matching records');
  await expect(
    nav.getByRole('button', { name: 'Next page', exact: true }),
  ).toBeDisabled();
  await table.getByRole('button', { name: 'Clear search' }).click();
  await expect(table.locator('tbody tr')).toHaveCount(25);
  await page.screenshot({ path: 'docs/testing/pagination-desktop-dark.png' });
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: 'docs/testing/pagination-mobile-light.png' });
  // The source inspector must expose row 61, not silently truncate to 25.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?view=imports');
  await page.locator('#case-select').selectOption(c.id);
  const sheet = page.locator('.paged-table');
  await sheet.getByLabel('Search Spreadsheet rows').fill('metric.061');
  await expect(sheet.locator('tbody')).toContainText('metric.061');
  const events = await (
    await page.request.get(`/api/v1/icv-cases/${c.id}/audit-events`)
  ).json();
  const older = await (
    await page.request.get(
      `/api/v1/icv-cases/${c.id}/audit-events?cursor=${events.at(-1).id}`,
    )
  ).json();
  expect(older).toEqual([]);
  expect(
    (
      await page.request.get(
        `/api/v1/icv-cases/${c.id}/audit-events?cursor=invalid`,
      )
    ).status(),
  ).toBe(400);
});

test('admin pagination fetches the next server batch and preserves audit filters', async ({
  page,
}) => {
  await page.request.post('/api/v1/auth/demo-session', {
    headers,
    data: { membershipId: '40000000-0000-4000-8000-000000000005' },
  });
  const cursor = randomUUID();
  const requests: string[] = [];
  await page.route('**/api/v1/admin/audit-events*', async (route) => {
    const url = new URL(route.request().url());
    requests.push(url.search);
    const offset = url.searchParams.has('cursor') ? 12 : 0;
    const items = Array.from({ length: offset ? 3 : 12 }, (_, i) => ({
      id: `record-${offset + i}`,
      action: `${url.searchParams.get('action') || 'demo'}.event.${offset + i}`,
      createdAt: '2026-09-10T08:00:00Z',
      tenantId: 'Synthetic tenant',
      hash: '0123456789abcdef',
    }));
    await route.fulfill({
      json: { items, nextCursor: offset ? null : cursor },
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Audit search', exact: true }).click();
  await expect(page.locator('.member-row')).toHaveCount(10);
  await page.getByLabel('Action contains').fill('document.uploaded');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.locator('.member-row').first()).toContainText(
    'document.uploaded',
  );
  await page.getByRole('button', { name: 'Load more records' }).click();
  await expect(
    page.getByRole('button', { name: 'Load more records' }),
  ).toHaveCount(0);
  expect(
    requests.some(
      (q) => q.includes('action=document.uploaded') && q.includes('cursor='),
    ),
  ).toBe(true);
  await page
    .getByRole('navigation', { name: 'Audit events pagination' })
    .getByRole('button', { name: 'Last page', exact: true })
    .click();
  await expect(page.locator('.member-row')).toHaveCount(5);
  await page.getByLabel('Search Audit events').fill('event.14');
  await expect(page.locator('.member-row')).toHaveCount(1);
  await page.screenshot({ path: 'docs/testing/pagination-admin.png' });
});
