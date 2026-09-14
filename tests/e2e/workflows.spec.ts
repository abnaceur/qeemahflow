import { test, expect, type APIRequestContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { randomUUID, createHmac } from 'node:crypto';
const origin = { Origin: 'http://localhost:3000' };
const member = (n: number) =>
  `40000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
async function login(r: APIRequestContext, n: number) {
  expect(
    (
      await r.post('/api/v1/auth/demo-session', {
        headers: origin,
        data: { membershipId: member(n) },
      })
    ).status(),
  ).toBe(201);
}
async function create(r: APIRequestContext) {
  const unique = randomUUID();
  const entity = await (
    await r.post('/api/v1/entities', {
      headers: origin,
      data: {
        name: 'Workflow ' + unique,
        licence: unique,
        emirate: 'Dubai',
        legalForm: 'LLC',
        companyType: 'SERVICE_PROVIDER',
        representative: 'Synthetic Owner',
      },
    })
  ).json();
  return (
    await r.post('/api/v1/icv-cases', {
      headers: origin,
      data: {
        entityId: entity.id,
        periodStart: '2025-01-01',
        periodEnd: '2025-12-31',
      },
    })
  ).json();
}
async function upload(
  r: APIRequestContext,
  id: string,
  requirementKey: string,
  content: string,
) {
  const response = await r.post(`/api/v1/icv-cases/${id}/documents`, {
    headers: origin,
    multipart: {
      requirementKey,
      file: {
        name: requirementKey + '.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(content),
      },
    },
  });
  expect(response.status()).toBe(201);
  const d = await response.json();
  await expect
    .poll(
      async () => {
        const c = await (await r.get(`/api/v1/icv-cases/${id}`)).json();
        return c.documents.find((x: any) => x.id === d.id)?.status;
      },
      { timeout: 45000 },
    )
    .toBe('NEEDS_HUMAN_REVIEW');
  return d;
}
test('rejected imports invalidate sourced values without erasing history', async ({
  request,
}) => {
  await login(request, 1);
  const c = await create(request);
  const doc = await upload(
    request,
    c.id,
    'trial_balance',
    'account,amount,category\nA,100,cost',
  );
  const response = await request.post(`/api/v1/icv-cases/${c.id}/imports`, {
    headers: origin,
    data: {
      documentId: doc.id,
      sheet: 'CSV',
      kind: 'LEDGER',
      mapping: { account: 0, amount: 1, category: 2 },
    },
  });
  expect(response.status()).toBe(201);
  const imp = await response.json();
  expect(
    (
      await request.patch(`/api/v1/imports/${imp.id}`, {
        headers: origin,
        data: { decision: 'APPROVED' },
      })
    ).status(),
  ).toBe(200);
  let detail = await (await request.get(`/api/v1/icv-cases/${c.id}`)).json();
  const field = detail.fields.find(
    (f: any) => f.method === 'approved-import/v2',
  );
  expect(field.value).toBe('100.00');
  expect(field.source).toContain(`Import ${imp.id},`);
  expect(
    (
      await request.patch(`/api/v1/fields/${field.id}`, {
        headers: origin,
        data: {
          version: field.version,
          value: '999',
          status: 'APPROVED',
          reason: 'Attempting to override a derived input',
        },
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await request.patch(`/api/v1/imports/${imp.id}`, {
        headers: origin,
        data: { decision: 'REJECTED' },
      })
    ).status(),
  ).toBe(200);
  detail = await (await request.get(`/api/v1/icv-cases/${c.id}`)).json();
  expect(detail.fields.find((f: any) => f.id === field.id).status).toBe(
    'REJECTED',
  );
  expect(detail.imports.find((i: any) => i.id === imp.id).status).toBe(
    'REJECTED',
  );
  expect(
    (
      await request.post(`/api/v1/icv-cases/${c.id}/submit-review`, {
        headers: origin,
      })
    ).status(),
  ).toBe(409);
});
test('1,000-row import, locked independent approvals, CB handoff and bilingual reports', async ({
  page,
  browser,
}) => {
  const r = page.request;
  await login(r, 1);
  const c = await create(r);
  const doc = await upload(
    r,
    c.id,
    'trial_balance',
    'account,amount,category\n' +
      Array.from({ length: 1000 }, (_, i) => `EXP-${i},0.10,cost`).join('\n'),
  );
  const impResponse = await r.post(`/api/v1/icv-cases/${c.id}/imports`, {
    headers: origin,
    data: {
      documentId: doc.id,
      sheet: 'CSV',
      kind: 'LEDGER',
      mapping: { account: 0, amount: 1, category: 2 },
      templateName: 'Acceptance ledger',
    },
  });
  expect(impResponse.status()).toBe(201);
  const imp = await impResponse.json();
  expect(imp.totals.total).toBe('100.00');
  expect(
    (
      await r.patch(`/api/v1/imports/${imp.id}`, {
        headers: origin,
        data: { decision: 'APPROVED' },
      })
    ).status(),
  ).toBe(200);
  const locked = await r.post(`/api/v1/icv-cases/${c.id}/submit-review`, {
    headers: origin,
  });
  expect(locked.status()).toBe(201);
  const snapshot = await locked.json();
  expect(snapshot.payload.classification).toBe('PREPARATION_ONLY');
  expect(
    (
      await r.post(`/api/v1/snapshots/${snapshot.id}/decision`, {
        headers: origin,
        data: {
          decision: 'APPROVE',
          declaration:
            'I independently reviewed this synthetic evidence package.',
        },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await r.patch(`/api/v1/icv-cases/${c.id}/profile`, {
        headers: origin,
        data: {
          hasEmployees: false,
          hasSuppliers: false,
          hasExports: false,
          privateCompany: true,
          certificationYear: 2026,
        },
      })
    ).status(),
  ).toBe(409);
  await login(r, 3);
  expect(
    (
      await r.post(`/api/v1/snapshots/${snapshot.id}/decision`, {
        headers: origin,
        data: {
          decision: 'APPROVE',
          declaration:
            'Independent company reviewer compared this synthetic evidence.',
        },
      })
    ).status(),
  ).toBe(201);
  await login(r, 7);
  expect(
    (
      await r.post(`/api/v1/snapshots/${snapshot.id}/decision`, {
        headers: origin,
        data: {
          decision: 'SIGN',
          declaration:
            'I am authorised to approve the complete synthetic preparation package.',
        },
      })
    ).status(),
  ).toBe(201);
  const share = await r.post(`/api/v1/icv-cases/${c.id}/engagements`, {
    headers: origin,
    data: {
      cbTenantId: '10000000-0000-4000-8000-000000000003',
      purpose:
        'Review this synthetic locked preparation package for POC acceptance.',
      days: 30,
      consent: true,
    },
  });
  expect(share.status()).toBe(201);
  const grant = await share.json();
  const cb = await browser.newContext({ baseURL: 'http://localhost:3000' });
  await login(cb.request, 4);
  expect(
    (
      await cb.request.patch(`/api/v1/engagements/${grant.id}`, {
        headers: origin,
        data: { status: 'ACTIVE' },
      })
    ).status(),
  ).toBe(200);
  const result = await cb.request.post(
    `/api/v1/snapshots/${snapshot.id}/decision`,
    {
      headers: origin,
      data: {
        decision: 'CB_COMPLETE',
        declaration:
          'I reviewed the preparation package. This does not issue an official certificate.',
      },
    },
  );
  expect(result.status()).toBe(201);
  expect((await result.json()).state).toBe('CB_REVIEW');
  // A real (non-simulation endpoint) CB upload is possible, but this deliberately
  // preparation-only case must never become certified through that upload.
  const issued = await upload(
    cb.request,
    c.id,
    'official_certificate',
    'type,number\nSYNTHETIC TEST CERTIFICATE,TEST-ONE',
  );
  const proof = await upload(
    cb.request,
    c.id,
    'certificate_verification',
    'type,reference\nSYNTHETIC ISSUANCE PROOF,TEST-REF',
  );
  const metadata = {
    documentId: issued.id,
    number: 'TEST-' + c.id,
    issuer: 'Horizon Assurance · Fictional CB',
    score: '45.6200',
    issueDate: '2025-01-01',
    expiryDate: '2025-12-31',
  };
  const pendingResponse = await cb.request.post(
    `/api/v1/icv-cases/${c.id}/certificates`,
    { headers: origin, data: { ...metadata, origin: 'WORKFLOW' } },
  );
  expect(pendingResponse.status()).toBe(201);
  const pendingCert = await pendingResponse.json();
  expect(pendingCert.lifecycleStatus).toBe('PENDING');
  expect(
    (
      await cb.request.post(`/api/v1/certificates/${pendingCert.id}/verify`, {
        headers: origin,
        data: {
          reference: 'A free-text reference alone must not certify anything',
        },
      })
    ).status(),
  ).toBe(400);
  const verification = {
    reference: 'Synthetic test evidence; not an official issuance',
    evidenceId: proof.id,
    verificationUrl: 'https://example.invalid/test-verification',
    confirmed: true,
  };
  expect(
    (
      await cb.request.post(`/api/v1/certificates/${pendingCert.id}/verify`, {
        headers: origin,
        data: verification,
      })
    ).status(),
  ).toBe(409);
  expect((await (await r.get(`/api/v1/icv-cases/${c.id}`)).json()).status).toBe(
    'CB_REVIEW',
  );
  const vaultFile = await upload(
    cb.request,
    c.id,
    'official_certificate',
    'type,number\nSYNTHETIC VAULT CERTIFICATE,TEST-TWO',
  );
  const vaultResponse = await cb.request.post(
    `/api/v1/icv-cases/${c.id}/certificates`,
    {
      headers: origin,
      data: {
        ...metadata,
        documentId: vaultFile.id,
        number: 'VAULT-' + c.id,
        origin: 'EXISTING_EXTERNAL',
      },
    },
  );
  expect(vaultResponse.status()).toBe(201);
  const vault = await vaultResponse.json();
  expect(
    (
      await cb.request.post(`/api/v1/certificates/${vault.id}/verify`, {
        headers: origin,
        data: verification,
      })
    ).status(),
  ).toBe(201);
  expect((await (await r.get(`/api/v1/icv-cases/${c.id}`)).json()).status).toBe(
    'CB_REVIEW',
  );
  const replacementFile = await upload(
    cb.request,
    c.id,
    'official_certificate',
    'type,number\nSYNTHETIC REPLACEMENT CERTIFICATE,TEST-THREE',
  );
  const replacementResponse = await cb.request.post(
    `/api/v1/icv-cases/${c.id}/certificates`,
    {
      headers: origin,
      data: {
        ...metadata,
        documentId: replacementFile.id,
        number: 'REPLACE-' + c.id,
        origin: 'EXISTING_EXTERNAL',
        replacesId: vault.id,
        issueDate: '2026-01-01',
        expiryDate: '2027-01-01',
      },
    },
  );
  expect(replacementResponse.status()).toBe(201);
  const replacement = await replacementResponse.json();
  expect(
    (
      await cb.request.post(`/api/v1/certificates/${replacement.id}/verify`, {
        headers: origin,
        data: verification,
      })
    ).status(),
  ).toBe(201);
  const history = (await (await r.get(`/api/v1/icv-cases/${c.id}`)).json())
    .certificates;
  expect(
    history.find((cert: any) => cert.id === vault.id).lifecycleStatus,
  ).toBe('SUPERSEDED');
  expect(
    history.find((cert: any) => cert.id === replacement.id).lifecycleStatus,
  ).toBe('CURRENT');
  expect(
    (
      await cb.request.post(`/api/v1/certificates/${replacement.id}/revoke`, {
        headers: origin,
        data: { reason: 'Synthetic regression test revocation reference' },
      })
    ).status(),
  ).toBe(201);
  for (const lang of ['en', 'ar']) {
    const report = await r.get(
      `/api/v1/icv-cases/${c.id}/report?language=${lang}`,
    );
    expect(report.status()).toBe(200);
    expect((await report.body()).subarray(0, 4).toString()).toBe('%PDF');
  }
  const workbook = await r.get(`/api/v1/icv-cases/${c.id}/workbook`);
  expect(workbook.status()).toBe(200);
  expect((await workbook.body()).subarray(0, 2).toString()).toBe('PK');
  expect(
    (await r.get(`/api/v1/icv-cases/${c.id}/official-workbook`)).status(),
  ).toBe(409);
  await login(r, 1);
  await page.goto('/?view=imports');
  await page.locator('#case-select').selectOption(c.id);
  await page
    .getByRole('combobox', { name: 'Source document', exact: true })
    .selectOption(doc.id);
  await expect(
    page.getByText('1000 rows. Search or paginate to inspect every row.'),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await cb.close();
});
test('last-owner protection, private invitations, notifications and legal hold', async ({
  page,
}) => {
  const r = page.request;
  await login(r, 1);
  expect(
    (
      await r.patch(`/api/v1/memberships/${member(1)}`, {
        headers: origin,
        data: { role: 'PREPARER', active: true },
      })
    ).status(),
  ).toBe(409);
  const invitation = await r.post('/api/v1/invitations', {
    headers: origin,
    data: {
      email: 'invited-' + randomUUID() + '@example.test',
      role: 'REVIEWER',
    },
  });
  expect(invitation.status()).toBe(201);
  const i = await invitation.json();
  expect(i.acceptUrl).toContain('/auth/login?invitation=');
  expect(
    (
      await r.patch(`/api/v1/invitations/${i.id}`, {
        headers: origin,
        data: {},
      })
    ).status(),
  ).toBe(200);
  const c = await create(r);
  expect(
    (
      await r.patch(`/api/v1/icv-cases/${c.id}/legal-hold`, {
        headers: origin,
        data: { hold: true, reason: 'Synthetic legal hold acceptance check' },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await r.post(`/api/v1/icv-cases/${c.id}/withdraw`, {
        headers: origin,
        data: { reason: 'Synthetic case withdrawal acceptance' },
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await r.post(`/api/v1/icv-cases/${c.id}/deletion-requests`, {
        headers: origin,
        data: { reason: 'Synthetic retention acceptance test' },
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await r.patch(`/api/v1/icv-cases/${c.id}/legal-hold`, {
        headers: origin,
        data: { hold: false, reason: 'Synthetic legal hold released by owner' },
      })
    ).status(),
  ).toBe(200);
  const deletion = await r.post(`/api/v1/icv-cases/${c.id}/deletion-requests`, {
    headers: origin,
    data: { reason: 'Synthetic retention acceptance test' },
  });
  expect(deletion.status()).toBe(201);
  const d = await deletion.json();
  expect(Date.parse(d.executeAfter)).toBeGreaterThan(Date.now());
  expect(
    (
      await r.patch(`/api/v1/deletion-requests/${d.id}/cancel`, {
        headers: origin,
        data: {},
      })
    ).status(),
  ).toBe(200);
  await expect
    .poll(
      async () => (await (await r.get('/api/v1/notifications')).json()).length,
    )
    .toBeGreaterThan(0);
  for (const view of [
    'team',
    'notifications',
    'controls',
    'approvals',
    'resources',
  ]) {
    await page.goto('/?view=' + view);
    await expect(page.locator('h1')).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations, view).toEqual(
      [],
    );
  }
  await page.getByRole('button', { name: 'العربية', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
function totp(secret: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of secret.replace(/\s/g, '').toUpperCase())
    bits += alphabet.indexOf(char).toString(2).padStart(5, '0');
  const bytes = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac('sha1', bytes).update(counter).digest();
  const offset = h[h.length - 1] & 15;
  return String((h.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(
    6,
    '0',
  );
}
test('real OIDC registration, TOTP, local email verification and isolated company provisioning', async ({
  page,
}) => {
  test.setTimeout(120000);
  const email = 'oidc-' + randomUUID() + '@example.test';
  await page.goto('/api/v1/auth/login?register=1');
  await page.locator('#email').fill(email);
  // Keycloak 26.7 collects credentials in a separate required action.
  if (await page.locator('#password').count()) {
    await page.locator('#password').fill('Synthetic-Only-Password-493!');
    await page
      .locator('#password-confirm')
      .fill('Synthetic-Only-Password-493!');
  }
  await page.locator('#firstName').fill('Synthetic');
  await page.locator('#lastName').fill('OIDC acceptance');
  await page.getByRole('button', { name: 'Register', exact: true }).click();
  let configuredOtp = false;
  for (
    let step = 0;
    step < 6 && !page.url().startsWith('http://localhost:3000/');
    step++
  ) {
    await page.waitForLoadState('domcontentloaded');
    if (await page.locator('#password-new').count()) {
      await page.locator('#password-new').fill('Synthetic-Only-Password-493!');
      await page
        .locator('#password-confirm')
        .fill('Synthetic-Only-Password-493!');
      await page.getByRole('button', { name: 'Submit', exact: true }).click();
    } else if (await page.locator('#totp').count()) {
      await page.getByText('Unable to scan?', { exact: true }).click();
      const secret = await page.locator('#kc-totp-secret-key').innerText();
      await page.locator('#totp').fill(totp(secret));
      await page
        .locator('#userLabel')
        .fill('Synthetic local acceptance device');
      await page.getByRole('button', { name: 'Submit', exact: true }).click();
      configuredOtp = true;
    } else {
      await expect(
        page.getByRole('heading', { name: 'Email verification', exact: true }),
      ).toBeVisible();
      let id = '';
      await expect
        .poll(async () => {
          const messages = await (
            await page.request.get('http://localhost:28825/api/v1/messages')
          ).json();
          id =
            messages.messages.find((m: any) =>
              m.To?.some((t: any) => t.Address === email),
            )?.ID || '';
          return id;
        })
        .not.toBe('');
      const message = await (
        await page.request.get('http://localhost:28825/api/v1/message/' + id)
      ).json();
      const link = message.Text.match(/http:\/\/localhost:28888\/[^\s]+/)[0];
      await page.goto(link);
    }
  }
  expect(configuredOtp).toBe(true);
  await expect(page).toHaveURL(/localhost:3000/, { timeout: 30000 });
  const me = await (await page.request.get('/api/v1/auth/me')).json();
  expect(me.role).toBe('OWNER');
  expect(me.kind).toBe('COMPANY');
  expect(me.termsRequired).toBe(true);
  expect((await page.request.get('/api/v1/icv-cases')).status()).toBe(403);
  await page.getByRole('checkbox').check();
  await page
    .getByRole('button', { name: 'Accept and continue', exact: true })
    .click();
  await expect
    .poll(
      async () =>
        (await (await page.request.get('/api/v1/auth/me')).json())
          .termsRequired,
    )
    .toBe(false);
  expect(await (await page.request.get('/api/v1/icv-cases')).json()).toEqual(
    [],
  );
  expect(
    (
      await page.request.post('/api/v1/notifications/email-digest', {
        headers: origin,
      })
    ).status(),
  ).toBe(201);
});
test('resource fixture checks, independent approval gates and idempotent commands', async ({
  page,
}) => {
  const r = page.request;
  await login(r, 5);
  const resources = await (await r.get('/api/v1/resources')).json();
  const draft = resources.find(
    (v: any) => v.id === '50000000-0000-4000-8000-000000000003',
  );
  expect(draft.status).toBe('DRAFT');
  const checked = await r.post(`/api/v1/admin/resources/${draft.id}/test`, {
    headers: origin,
  });
  expect(checked.status()).toBe(201);
  const result = await checked.json();
  expect(result.fixtures.every((f: any) => f.pass)).toBe(true);
  expect(result.errors.length).toBeGreaterThan(0);
  expect(
    (
      await r.post(`/api/v1/admin/resources/${draft.id}/approve`, {
        headers: origin,
        data: { note: 'Uploader must not approve their own rule.' },
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await r.post(`/api/v1/admin/resources/${draft.id}/activate`, {
        headers: origin,
      })
    ).status(),
  ).toBe(409);
  await login(r, 1);
  const key = randomUUID(),
    payload = {
      name: 'Idempotent ' + key,
      licence: 'IDEM-' + key,
      emirate: 'Dubai',
      legalForm: 'LLC',
      companyType: 'SERVICE_PROVIDER',
      representative: 'Synthetic acceptance',
    };
  const a = await r.post('/api/v1/entities', {
    headers: { ...origin, 'Idempotency-Key': key },
    data: payload,
  });
  const b = await r.post('/api/v1/entities', {
    headers: { ...origin, 'Idempotency-Key': key },
    data: payload,
  });
  expect(a.status()).toBe(201);
  expect(b.status()).toBe(201);
  expect((await a.json()).id).toBe((await b.json()).id);
  expect(
    (
      await r.post('/api/v1/entities', {
        headers: { ...origin, 'Idempotency-Key': key },
        data: { ...payload, name: 'Changed payload' },
      })
    ).status(),
  ).toBe(409);
  await login(r, 2);
  expect(
    (
      await r.post(`/api/v1/admin/resources/${draft.id}/activate`, {
        headers: origin,
      })
    ).status(),
  ).toBe(403);
});

test('CB workspace shows shared reviews and role-specific navigation in English and Arabic', async ({
  page,
}) => {
  const r = page.request;
  await login(r, 1);
  const shared = await create(r);
  const privateCase = await create(r);
  const sharedDetail = await (
    await r.get(`/api/v1/icv-cases/${shared.id}`)
  ).json();
  const privateDetail = await (
    await r.get(`/api/v1/icv-cases/${privateCase.id}`)
  ).json();
  const grant = await r.post(`/api/v1/icv-cases/${shared.id}/engagements`, {
    headers: origin,
    data: {
      cbTenantId: '10000000-0000-4000-8000-000000000003',
      purpose: 'Synthetic CB workspace regression review.',
      days: 30,
      consent: true,
    },
  });
  expect(grant.status()).toBe(201);
  await login(r, 4);
  expect((await (await r.get('/api/v1/auth/me')).json()).kind).toBe('CB');
  expect((await r.get(`/api/v1/icv-cases/${privateCase.id}`)).status()).toBe(
    404,
  );
  await page.goto('/');
  await expect(page.locator('.workspace-switch')).toContainText(
    'Certifying body workspace',
  );
  await expect(page.locator('.workspace-switch')).toContainText(
    'Horizon Assurance',
  );
  await expect(
    page.getByRole('heading', {
      name: 'Certifying body overview',
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'New ICV case', exact: true }),
  ).toHaveCount(0);
  await expect(
    page
      .locator('.sidebar')
      .getByRole('button', { name: 'Legal entities', exact: true }),
  ).toHaveCount(0);
  await expect(
    page
      .locator('.sidebar')
      .getByRole('button', { name: 'Future planning', exact: true }),
  ).toHaveCount(0);
  const card = page.getByRole('article').filter({
    has: page.getByRole('heading', {
      name: sharedDetail.entity.name,
      exact: true,
    }),
  });
  await expect(card).toBeVisible();
  await expect(
    page.getByRole('heading', { name: privateDetail.entity.name, exact: true }),
  ).toHaveCount(0);
  await expect(
    card.getByRole('button', { name: 'Review invitation', exact: true }),
  ).toBeVisible();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.screenshot({
    path: 'docs/testing/cb-workspace-en.png',
    fullPage: true,
  });
  await card
    .getByRole('button', { name: 'Review invitation', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Engagements & queries', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Accept invitation', exact: true }),
  ).toBeVisible();
  await page.goto('/?view=scenarios');
  await expect(
    page.getByRole('heading', {
      name: 'Certifying body overview',
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'العربية', exact: true }).click();
  await expect(page.locator('.workspace-switch')).toContainText(
    'مساحة عمل جهة التصديق',
  );
  await expect(
    page.getByRole('heading', { name: 'نظرة عامة لجهة التصديق', exact: true }),
  ).toBeVisible();
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.screenshot({
    path: 'docs/testing/cb-workspace-ar.png',
    fullPage: true,
  });
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await login(r, 1);
  await page.goto('/');
  await expect(page.locator('.workspace-switch')).toContainText(
    'Company workspace',
  );
  await expect(
    page.getByRole('button', { name: 'New ICV case', exact: true }),
  ).toBeVisible();
});

test('platform administrator receives a dedicated controlled workspace', async ({
  page,
}) => {
  const r = page.request;
  await login(r, 5);
  expect((await (await r.get('/api/v1/auth/me')).json()).kind).toBe('PLATFORM');
  expect((await r.get('/api/v1/admin/overview')).status()).toBe(200);
  expect((await r.get('/api/v1/admin/audit-events')).status()).toBe(200);
  expect((await r.get('/api/v1/admin/job-runs')).status()).toBe(200);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Configuration checks', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Evidence library', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Audit search', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Platform audit search', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Certifying bodies', exact: true })
    .click();
  await expect(
    page.getByRole('heading', {
      name: 'Verified certifying body onboarding',
      exact: true,
    }),
  ).toBeVisible();
});

test('company owner controls time-limited platform support access', async ({
  page,
}) => {
  const r = page.request;
  await login(r, 1);
  const c = await create(r);
  await login(r, 5);
  expect((await r.get(`/api/v1/icv-cases/${c.id}`)).status()).toBe(404);
  const requested = await r.post('/api/v1/admin/support', {
    headers: origin,
    data: {
      caseId: c.id,
      reason: 'Synthetic verification of owner-approved support access.',
      hours: 1,
    },
  });
  expect(requested.status()).toBe(201);
  const grant = await requested.json();
  expect((await r.get(`/api/v1/admin/support/${grant.id}/case`)).status()).toBe(
    404,
  );
  await login(r, 1);
  expect((await r.get('/api/v1/support-grants')).status()).toBe(200);
  expect(
    (
      await r.post(`/api/v1/support-grants/${grant.id}/decision`, {
        headers: origin,
        data: { decision: 'APPROVE' },
      })
    ).status(),
  ).toBe(201);
  await login(r, 5);
  expect((await r.get(`/api/v1/admin/support/${grant.id}/case`)).status()).toBe(
    200,
  );
  await login(r, 1);
  expect(
    (
      await r.post(`/api/v1/support-grants/${grant.id}/decision`, {
        headers: origin,
        data: { decision: 'REVOKE' },
      })
    ).status(),
  ).toBe(201);
  await login(r, 5);
  expect((await r.get(`/api/v1/admin/support/${grant.id}/case`)).status()).toBe(
    404,
  );
});
