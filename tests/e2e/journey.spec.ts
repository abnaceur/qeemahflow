import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const ids = {
  owner: '40000000-0000-4000-8000-000000000001',
  preparer: '40000000-0000-4000-8000-000000000002',
  cb: '40000000-0000-4000-8000-000000000004',
  other: '40000000-0000-4000-8000-000000000006',
};
const origin = { Origin: 'http://localhost:3000' };
async function login(request: any, id: string) {
  const r = await request.post('/api/v1/auth/demo-session', {
    headers: origin,
    data: { membershipId: id },
  });
  expect(r.status()).toBe(201);
}
test('company → evidence → validation → consent → CB query → revocation', async ({
  page,
  request,
  browser,
}) => {
  request = page.request;
  await login(request, ids.owner);
  const unique = Date.now().toString();
  const entityResponse = await request.post('/api/v1/entities', {
    headers: origin,
    data: {
      name: 'Synthetic acceptance ' + unique,
      licence: 'TEST-' + unique,
      emirate: 'Abu Dhabi',
      legalForm: 'LLC',
      companyType: 'SERVICE_PROVIDER',
      representative: 'Test Owner',
    },
  });
  expect(entityResponse.status()).toBe(201);
  const entity = await entityResponse.json();
  const created = await request.post('/api/v1/icv-cases', {
    headers: origin,
    data: {
      entityId: entity.id,
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
      hasEmployees: true,
      hasSuppliers: true,
      hasExports: false,
    },
  });
  expect(created.status()).toBe(201);
  const c = await created.json();
  const duplicate = await request.post('/api/v1/icv-cases', {
    headers: origin,
    data: {
      entityId: entity.id,
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
    },
  });
  expect(duplicate.status()).toBe(409);
  await page.goto('/?view=documents');
  await expect(
    page.getByRole('heading', { name: 'Evidence library', exact: true }),
  ).toBeVisible();
  await page.locator('#case-select').selectOption(c.id);
  const csv = Buffer.from(
    'field,value\nafs.entity_name,Synthetic acceptance ' +
      unique +
      '\nafs.period_end,2025-12-31\nafs.total_cost,1000.00\nledger.total_cost,999.00\nafs.revenue,2000.00\nrevenue.total,2000.00\n',
  );
  await page.getByLabel('Upload evidence', { exact: true }).setInputFiles({
    name: 'synthetic-afs.csv',
    mimeType: 'text/csv',
    buffer: csv,
  });
  let snapshot: any;
  await expect
    .poll(
      async () => {
        snapshot = await (
          await request.get(`/api/v1/icv-cases/${c.id}`)
        ).json();
        return snapshot.documents[0]?.status;
      },
      { timeout: 45000 },
    )
    .toBe('NEEDS_HUMAN_REVIEW');
  expect(snapshot.fields).toHaveLength(6);
  expect(snapshot.documents[0]).not.toHaveProperty('objectKey');
  for (const f of snapshot.fields) {
    expect(
      (
        await request.patch(`/api/v1/fields/${f.id}`, {
          headers: origin,
          data: {
            status: 'APPROVED',
            value: f.value,
            reason: 'Compared to synthetic source row',
            version: f.version,
          },
        })
      ).status(),
    ).toBe(200);
  }
  const v = await (
    await request.post(`/api/v1/icv-cases/${c.id}/validations`, {
      headers: origin,
    })
  ).json();
  expect(
    v.findings.find((f: any) => f.id === 'reconcile.afs.total_cost').outcome,
  ).toBe('FAIL');
  expect(
    v.findings.find((f: any) => f.id === 'reconcile.afs.revenue').outcome,
  ).toBe('PASS');
  expect(
    (
      await request.post(`/api/v1/icv-cases/${c.id}/calculations`, {
        headers: origin,
      })
    ).status(),
  ).toBe(409);
  const cbContext = await browser.newContext({
    baseURL: 'http://localhost:3000',
  });
  await login(cbContext.request, ids.cb);
  expect(
    (await cbContext.request.get(`/api/v1/icv-cases/${c.id}`)).status(),
  ).toBe(404);
  expect(
    (
      await cbContext.request.get(
        `/api/v1/documents/${snapshot.documents[0].id}/download`,
      )
    ).status(),
  ).toBe(404);
  const grant = await request.post(`/api/v1/icv-cases/${c.id}/engagements`, {
    headers: origin,
    data: {
      cbTenantId: '10000000-0000-4000-8000-000000000003',
      consent: true,
      purpose: 'Test preliminary evidence including replacements',
      days: 1,
    },
  });
  expect(grant.status()).toBe(201);
  const e = await grant.json();
  expect(
    (
      await cbContext.request.patch(`/api/v1/engagements/${e.id}`, {
        headers: origin,
        data: { status: 'ACTIVE' },
      })
    ).status(),
  ).toBe(200);
  const q = await (
    await cbContext.request.post(`/api/v1/icv-cases/${c.id}/queries`, {
      headers: origin,
      data: {
        body: 'Please reconcile the one-dirham difference.',
        anchor: 'afs.total_cost',
      },
    })
  ).json();
  expect(q.id).toBeTruthy();
  expect(
    (
      await request.post(`/api/v1/review-queries/${q.id}/responses`, {
        headers: origin,
        data: { body: 'We will provide corrected source evidence.' },
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await cbContext.request.post(`/api/v1/review-queries/${q.id}/responses`, {
        headers: origin,
        data: { body: 'Acknowledged for preliminary review.', resolve: true },
      })
    ).status(),
  ).toBe(201);
  expect(
    (await request.get(`/api/v1/icv-cases/${c.id}/exports`)).headers()[
      'content-type'
    ],
  ).toContain('application/zip');
  expect(
    (
      await request.patch(`/api/v1/engagements/${e.id}`, {
        headers: origin,
        data: { status: 'REVOKED' },
      })
    ).status(),
  ).toBe(200);
  expect(
    (await cbContext.request.get(`/api/v1/icv-cases/${c.id}`)).status(),
  ).toBe(404);
  expect(
    (
      await cbContext.request.get(
        `/api/v1/documents/${snapshot.documents[0].id}/download`,
      )
    ).status(),
  ).toBe(404);
  await cbContext.close();
  const otherContext = await browser.newContext({
    baseURL: 'http://localhost:3000',
  });
  await login(otherContext.request, ids.other);
  expect(
    (await otherContext.request.get(`/api/v1/icv-cases/${c.id}`)).status(),
  ).toBe(404);
  await otherContext.close();
  const events = await (
    await request.get(`/api/v1/icv-cases/${c.id}/audit-events`)
  ).json();
  expect(events.some((e: any) => e.action === 'case.shared')).toBe(true);
  expect(events.some((e: any) => e.action === 'engagement.revoked')).toBe(true);
});
test('bilingual responsive workspace, keyboard navigation and accessibility', async ({
  page,
  request,
}) => {
  request = page.request;
  await login(request, ids.owner);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Workspace overview', exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1080 });
  await page.screenshot({
    path: 'docs/testing/workspace-en.png',
    fullPage: true,
  });
  let result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(result.violations).toEqual([]);
  await page.getByRole('button', { name: 'العربية', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(
    page.getByRole('heading', {
      name: 'نظرة عامة على مساحة العمل',
      exact: true,
    }),
  ).toBeVisible();
  await page.screenshot({
    path: 'docs/testing/workspace-ar.png',
    fullPage: true,
  });
  result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(result.violations).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole('button', { name: 'فتح التنقل', exact: true }).click();
  await page
    .getByRole('button', { name: 'مكتبة المستندات', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'مكتبة المستندات', exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: 'docs/testing/evidence-mobile-ar.png',
    fullPage: true,
  });
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe(
    'BODY',
  );
});
test('CSRF, role enforcement, invalid MIME, and concurrent field edits', async ({
  request,
}) => {
  await login(request, ids.owner);
  expect((await request.post('/api/v1/entities', { data: {} })).status()).toBe(
    403,
  );
  const stamp = Date.now().toString();
  const entity = await (
    await request.post('/api/v1/entities', {
      headers: origin,
      data: {
        name: 'Security fixture ' + stamp,
        licence: 'SEC-' + stamp,
        emirate: 'Dubai',
        legalForm: 'LLC',
        companyType: 'SERVICE_PROVIDER',
        representative: 'Test owner',
      },
    })
  ).json();
  let c = await (
    await request.post('/api/v1/icv-cases', {
      headers: origin,
      data: {
        entityId: entity.id,
        periodStart: '2025-01-01',
        periodEnd: '2025-12-31',
      },
    })
  ).json();
  await request.post(`/api/v1/icv-cases/${c.id}/documents`, {
    headers: origin,
    multipart: {
      requirementKey: 'afs',
      file: {
        name: 'security.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('field,value\nafs.total_cost,100.00\n'),
      },
    },
  });
  await expect
    .poll(
      async () => {
        c = await (await request.get(`/api/v1/icv-cases/${c.id}`)).json();
        return c.fields.length;
      },
      { timeout: 45000 },
    )
    .toBe(1);
  await request.patch(`/api/v1/fields/${c.fields[0].id}`, {
    headers: origin,
    data: {
      status: 'APPROVED',
      value: '100.00',
      reason: 'Compared with fixture',
      version: 1,
    },
  });
  const bad = await request.post(`/api/v1/icv-cases/${c.id}/documents`, {
    headers: origin,
    multipart: {
      requirementKey: 'afs',
      file: {
        name: 'fake.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('<script>document.cookie</script>'),
      },
    },
  });
  expect(bad.status()).toBe(400);
  const f = c.fields[0];
  expect(
    (
      await request.patch(`/api/v1/fields/${f.id}`, {
        headers: origin,
        data: {
          status: 'APPROVED',
          value: f.value,
          reason: 'Stale review test',
          version: 1,
        },
      })
    ).status(),
  ).toBe(409);
  await login(request, ids.preparer);
  expect(
    (
      await request.patch(`/api/v1/fields/${f.id}`, {
        headers: origin,
        data: {
          status: 'APPROVED',
          value: f.value,
          reason: 'Forbidden approval',
          version: f.version,
        },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post('/api/v1/admin/rule-sets/draft/activate', {
        headers: origin,
      })
    ).status(),
  ).toBe(403);
});

test('malware quarantine blocks access and future assumptions stay out of exports', async ({
  request,
}) => {
  await login(request, ids.owner);
  const entity = await (await request.get('/api/v1/entities')).json();
  const c = await (
    await request.post('/api/v1/icv-cases', {
      headers: origin,
      data: {
        entityId: entity[0].id,
        periodStart: '2028-01-01',
        periodEnd: '2028-12-31',
      },
    })
  ).json();
  expect(c.id).toBeTruthy();
  const eicar = Buffer.from(
    'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*',
  );
  const upload = await request.post(`/api/v1/icv-cases/${c.id}/documents`, {
    headers: origin,
    multipart: {
      requirementKey: 'afs',
      file: { name: 'scanner-test.csv', mimeType: 'text/csv', buffer: eicar },
    },
  });
  expect(upload.status()).toBe(201);
  const d = await upload.json();
  await expect
    .poll(
      async () => {
        const current = await (
          await request.get(`/api/v1/icv-cases/${c.id}`)
        ).json();
        return current.documents[0].status;
      },
      { timeout: 45000 },
    )
    .toBe('QUARANTINED');
  expect(
    (await request.get(`/api/v1/documents/${d.id}/download`)).status(),
  ).toBe(409);
  expect(
    (
      await request.post(`/api/v1/documents/${d.id}/retry`, { headers: origin })
    ).status(),
  ).toBe(409);
  const before = await (await request.get(`/api/v1/icv-cases/${c.id}`)).json();
  const planned = await request.post(`/api/v1/icv-cases/${c.id}/scenarios`, {
    headers: origin,
    data: {
      name: 'Future only',
      targetYear: 2029,
      assumptions: {
        uaeProcurement: '100000',
        budget: '200000',
        emiratiHires: 2,
        months: 12,
      },
    },
  });
  expect(planned.status()).toBe(201);
  const after = await (await request.get(`/api/v1/icv-cases/${c.id}`)).json();
  expect(after.fields).toEqual(before.fields);
  expect(after.scenarios).toHaveLength(1);
  const pack = await request.get(`/api/v1/icv-cases/${c.id}/exports`);
  expect(pack.status()).toBe(200);
  const temp = mkdtempSync(join(tmpdir(), 'qeemah-export-'));
  try {
    const archive = join(temp, 'evidence.zip');
    writeFileSync(archive, await pack.body());
    const exported = JSON.parse(
      execFileSync('unzip', ['-p', archive, 'case.json']).toString(),
    );
    const manifest = JSON.parse(
      execFileSync('unzip', ['-p', archive, 'manifest.json']).toString(),
    );
    expect(exported).not.toHaveProperty('scenarios');
    expect(manifest.files).toHaveLength(0);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }

  expect(
    (
      await request.post(`/api/v1/icv-cases/${c.id}/scenarios`, {
        headers: origin,
        data: {
          name: 'Historical change',
          targetYear: 2028,
          assumptions: {
            uaeProcurement: '100000',
            budget: '200000',
            emiratiHires: 2,
            months: 12,
          },
        },
      })
    ).status(),
  ).toBe(400);
});

test('principal company screens pass automated accessibility checks', async ({
  page,
}) => {
  await login(page.request, ids.owner);
  for (const view of [
    'documents',
    'review',
    'validation',
    'scenarios',
    'collaboration',
    'certificates',
    'entities',
    'activity',
    'resources',
  ]) {
    await page.goto('/?view=' + view);
    await expect(page.locator('#main')).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(
      results.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target),
      })),
      view,
    ).toEqual([]);
  }
});

test('issued-file records keep external provenance and cannot certify a case', async ({
  request,
}) => {
  await login(request, ids.owner);
  const entities = await (await request.get('/api/v1/entities')).json();
  const created = await request.post('/api/v1/icv-cases', {
    headers: origin,
    data: {
      entityId: entities[0].id,
      periodStart: '2029-01-01',
      periodEnd: '2029-12-31',
    },
  });
  const c = await created.json();
  expect(c.id).toBeTruthy();
  const upload = await request.post(`/api/v1/icv-cases/${c.id}/documents`, {
    headers: origin,
    multipart: {
      requirementKey: 'official_certificate',
      file: {
        name: 'SPECIMEN-NOT-VALID.pdf',
        mimeType: 'application/pdf',
        buffer: readFileSync('fixtures/synthetic/certificate-specimen.pdf'),
      },
    },
  });
  expect(upload.status()).toBe(201);
  const d = await upload.json();
  await expect
    .poll(
      async () => {
        const current = await (
          await request.get(`/api/v1/icv-cases/${c.id}`)
        ).json();
        return current.documents[0].status;
      },
      { timeout: 45000 },
    )
    .toBe('NEEDS_HUMAN_REVIEW');
  const cert = await request.post(`/api/v1/icv-cases/${c.id}/certificates`, {
    headers: origin,
    data: {
      documentId: d.id,
      number: 'SPECIMEN-NOT-VALID',
      score: '47.50',
      issuer: 'Fictional test issuer',
      issueDate: '2030-03-01',
      expiryDate: '2031-04-30',
    },
  });
  expect(cert.status()).toBe(400); // An issued certificate cannot have a future issue date.
  const recorded = await request.post(
    `/api/v1/icv-cases/${c.id}/certificates`,
    {
      headers: origin,
      data: {
        documentId: d.id,
        number: 'SPECIMEN-NOT-VALID',
        score: '47.50',
        issuer: 'Fictional test issuer',
        issueDate: '2025-03-01',
        expiryDate: '2026-04-30',
      },
    },
  );
  expect(recorded.status()).toBe(201);
  expect((await recorded.json()).verification).toBe(
    'COMPANY_RECORDED_UNVERIFIED',
  );
  const current = await (await request.get(`/api/v1/icv-cases/${c.id}`)).json();
  expect(current.status).not.toBe('CERTIFIED');
  expect(current.certificates).toHaveLength(1);
});
