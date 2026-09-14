import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

test('published CB directory exposes searchable company contacts and official verification links', async ({
  page,
}) => {
  await page.request.post('/api/v1/auth/demo-session', {
    headers: { Origin: 'http://localhost:3000' },
    data: { membershipId: '40000000-0000-4000-8000-000000000001' },
  });
  await page.goto('/?view=collaboration');
  const directory = page.getByRole('region', {
    name: 'Published MoIAT directory',
  });
  await expect(directory.locator('article')).toHaveCount(10);
  const pagination = directory.getByRole('navigation', {
    name: 'Certifying bodies pagination',
  });
  await pagination
    .getByRole('button', { name: 'Last page', exact: true })
    .click();
  await expect(directory.locator('article')).toHaveCount(5);
  await directory.getByLabel('Search certifying bodies').fill('Crowe');
  await expect(directory.locator('article')).toHaveCount(1);
  await directory.getByText('Company information', { exact: true }).click();
  await expect(
    directory.getByRole('link', { name: 'directory-07@example.invalid' }),
  ).toBeVisible();
  expect(await directory.locator('a[href^="tel:"]').count()).toBeGreaterThan(0);
  await expect(
    directory.getByRole('link', { name: 'Verify authorisation at MoIAT' }),
  ).toHaveAttribute('href', 'https://moiat.gov.ae/en/open-data/national-icv');
});

test('demo estimate stays separate and CB simulation requires accepted consent and sign-off', async ({
  request,
}) => {
  const headers = { Origin: 'http://localhost:3000' };
  const login = async (n: number) => {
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
  };
  await login(1);
  const fixture = JSON.parse(
    readFileSync('demo-assets/al-noor-complete/manifest.json', 'utf8'),
  );
  const entity = await (
    await request.post('/api/v1/entities', {
      headers,
      data: {
        name: 'Synthetic demo isolation ' + randomUUID(),
        licence: randomUUID(),
        emirate: 'Abu Dhabi',
        legalForm: 'LLC',
        companyType: 'SERVICE_PROVIDER',
        representative: 'Demo Owner',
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
  const path = `/api/v1/icv-cases/${c.id}`;
  expect(
    (
      await request.post(path + '/demo-estimate', { headers, data: {} })
    ).status(),
  ).toBe(400);
  const file = {
    name: 'synthetic-demo-inputs.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'field,value\n' +
        Object.entries(fixture.inputs)
          .map(([k, v]) => `${k},${v}`)
          .join('\n'),
    ),
  };
  expect(
    (
      await request.post(path + '/documents', {
        headers,
        multipart: { requirementKey: 'afs', file },
      })
    ).status(),
  ).toBe(201);
  await expect
    .poll(
      async () => {
        const state = await (await request.get(path)).json();
        return state.fields.length;
      },
      { timeout: 60000 },
    )
    .toBe(15);
  const extracted = await (await request.get(path)).json();
  for (const f of extracted.fields)
    expect(
      (
        await request.patch(`/api/v1/fields/${f.id}`, {
          headers,
          data: {
            status: 'APPROVED',
            value: f.value,
            version: f.version,
            reason: 'Synthetic fixture review for demo isolation regression',
          },
        })
      ).status(),
    ).toBe(200);
  const result = await request.post(path + '/demo-estimate', {
    headers,
    data: {},
  });
  expect(result.status()).toBe(201);
  expect((await result.json()).score).toBe('45.6200');
  expect(
    (await request.post(path + '/calculate', { headers, data: {} })).status(),
  ).toBe(409);
  const unchanged = await (await request.get(path)).json();
  expect(unchanged.calculations).toHaveLength(0);
  expect(unchanged.certificates).toHaveLength(0);
  expect(unchanged.status).not.toBe('CERTIFIED');
  expect(
    (await request.post(path + '/demo-submit', { headers, data: {} })).status(),
  ).toBe(403);
  expect(
    (
      await request.post(path + '/documents', {
        headers,
        multipart: { requirementKey: 'sample_certificate', file },
      })
    ).status(),
  ).toBe(403);
  await login(4);
  expect((await request.get(path + '/demo')).status()).toBe(404);
  await login(1);
  const engagement = await (
    await request.post(path + '/engagements', {
      headers,
      data: {
        cbTenantId: '10000000-0000-4000-8000-000000000003',
        consent: true,
        days: 1,
        purpose: 'Synthetic demo endpoint authorisation regression',
      },
    })
  ).json();
  await login(4);
  expect((await request.get(path + '/demo')).status()).toBe(403);
  expect(
    (await request.post(path + '/demo-submit', { headers, data: {} })).status(),
  ).toBe(403);
  expect(
    (
      await request.patch(`/api/v1/engagements/${engagement.id}`, {
        headers,
        data: { status: 'ACTIVE' },
      })
    ).status(),
  ).toBe(200);
  expect((await request.get(path + '/demo')).status()).toBe(200);
  expect(
    (await request.post(path + '/demo-submit', { headers, data: {} })).status(),
  ).toBe(409);
});
