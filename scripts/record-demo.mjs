import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const origin = 'http://localhost:3000';
const evidence = resolve('demo-assets/al-noor-technical-services-2025-financial-evidence.csv');
const videoDir = resolve('video');
const rawDir = resolve('video/.raw');
const ids = {
  owner: '40000000-0000-4000-8000-000000000001',
  reviewer: '40000000-0000-4000-8000-000000000003',
  signatory: '40000000-0000-4000-8000-000000000007',
  cb: '40000000-0000-4000-8000-000000000004',
  platform: '40000000-0000-4000-8000-000000000005',
};

if (!existsSync(evidence)) throw new Error(`Missing evidence file: ${evidence}`);
mkdirSync(rawDir, { recursive: true });
rmSync(resolve(videoDir, 'qeemahflow-end-to-end-demo.webm'), { force: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  baseURL: origin,
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: rawDir, size: { width: 1440, height: 900 } },
});
const page = await context.newPage();

async function caption(text) {
  await page.evaluate((message) => {
    let node = document.getElementById('demo-caption');
    if (!node) {
      node = document.createElement('div');
      node.id = 'demo-caption';
      Object.assign(node.style, {
        position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)',
        zIndex: '2147483647', maxWidth: '82%', padding: '13px 20px', borderRadius: '10px',
        color: '#ffffff', background: 'rgba(6, 30, 55, 0.94)', font: '600 18px/1.35 Arial, sans-serif',
        textAlign: 'center', boxShadow: '0 8px 30px rgba(0,0,0,.28)', pointerEvents: 'none',
      });
      document.body.appendChild(node);
    }
    node.textContent = message;
  }, text);
  await page.waitForTimeout(2200);
}

async function demoLogin(id, name) {
  // Start each visible handoff at the persona selector; clearing the local
  // demo cookie mirrors signing out without relying on an API request context.
  await context.clearCookies();
  await page.goto('/');
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.waitForTimeout(700);
}

async function api(method, path, data) {
  const response = await page.request.fetch(`/api/v1/${path}`, {
    method,
    headers: { Origin: origin },
    data,
  });
  if (!response.ok()) throw new Error(`${method} ${path}: ${response.status()} ${await response.text()}`);
  return response.json();
}

try {
  await page.goto('/');
  await caption('QeemahFlow local POC — a fictional company prepares ICV evidence for preliminary review.');
  await page.getByRole('button', { name: /Amal Hassan/ }).click();
  await page.getByRole('heading', { name: 'Workspace overview' }).waitFor();
  await caption('Amal Hassan enters her company workspace. The local demo selector assigns a role-scoped session.');

  const unique = Date.now().toString();
  const entity = await api('POST', 'entities', {
    name: `Al Noor Technical Services · Recording ${unique}`,
    licence: `REC-${unique}`,
    emirate: 'Abu Dhabi', legalForm: 'Limited liability company',
    companyType: 'SERVICE_PROVIDER', representative: 'Amal Hassan',
  });
  const caseData = await api('POST', 'icv-cases', {
    entityId: entity.id, periodStart: '2025-01-01', periodEnd: '2025-12-31',
    hasEmployees: true, hasSuppliers: true, hasExports: false,
  });
  await page.goto(`/?view=documents`);
  await page.locator('#case-select').selectOption(caseData.id);
  await caption('A new company, legal entity and reporting-period case are created. Requirements are based on the case profile.');

  await page.getByLabel('Upload evidence', { exact: true }).setInputFiles(evidence);
  await caption('A fictional, realistic AED financial-evidence file is uploaded. It is versioned, scanned locally and parsed into evidence-linked fields.');
  await page.waitForTimeout(4000);
  let current;
  await page.waitForFunction(async (id) => {
    const r = await fetch(`/api/v1/icv-cases/${id}`);
    const c = await r.json();
    return c.documents.some((d) => d.status === 'NEEDS_HUMAN_REVIEW');
  }, caseData.id, { timeout: 60000 });
  current = await api('GET', `icv-cases/${caseData.id}`);

  await page.goto('/?view=review');
  await page.locator('#case-select').selectOption(caseData.id);
  await caption('Extracted fields retain their source document and review status. Material values require a human decision.');
  for (const field of current.fields) {
    await api('PATCH', `fields/${field.id}`, {
      status: 'APPROVED', value: field.value,
      reason: 'Reviewed against the fictional source evidence for this recording.', version: field.version,
    });
  }
  await page.reload();
  await page.locator('#case-select').selectOption(caseData.id);
  await caption('The company reviewer approves the extracted values after comparing them with the source evidence.');

  await page.goto('/?view=validation');
  await page.locator('#case-select').selectOption(caseData.id);
  await page.getByRole('button', { name: 'Run validation' }).click();
  await page.waitForTimeout(1200);
  await caption('Validation checks evidence presence, period/entity matching, and financial reconciliation. Results remain traceable to source values.');

  await page.goto('/?view=approvals');
  await page.locator('#case-select').selectOption(caseData.id);
  await page.getByRole('button', { name: 'Lock package for company review' }).click();
  await page.waitForTimeout(1000);
  const locked = await api('GET', `icv-cases/${caseData.id}`);
  const snapshot = locked.snapshots.at(-1);
  await caption('The preparation package is locked as an immutable snapshot before independent review and company sign-off.');

  await demoLogin(ids.reviewer, 'Sara Mansour');
  await api('POST', `snapshots/${snapshot.id}/decision`, {
    decision: 'APPROVE', declaration: 'Independent review completed for this fictional preparation package.',
  });
  await page.goto('/?view=approvals');
  await page.locator('#case-select').selectOption(caseData.id);
  await caption('Sara, the independent reviewer, records approval. The creator cannot approve their own locked package.');

  await demoLogin(ids.signatory, 'Layla Saeed');
  await api('POST', `snapshots/${snapshot.id}/decision`, {
    decision: 'SIGN', declaration: 'I am authorised to sign this fictional preparation package for the POC demonstration.',
  });
  await page.goto('/?view=approvals');
  await page.locator('#case-select').selectOption(caseData.id);
  await caption('Layla, the designated signatory, records the company declaration. This is preparation sign-off, not certificate issuance.');

  await demoLogin(ids.owner, 'Amal Hassan');
  await page.goto('/?view=collaboration');
  await page.locator('#case-select').selectOption(caseData.id);
  await page.getByRole('button', { name: 'Manage sharing consent' }).click();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Grant preliminary access' }).click();
  await page.waitForTimeout(1000);
  await caption('The company gives explicit, time-limited consent to share this preliminary evidence package with the fictional certifying body.');

  await demoLogin(ids.cb, 'Yousef Ali');
  await page.goto('/?view=collaboration');
  await page.locator('#case-select').selectOption(caseData.id);
  await page.getByRole('button', { name: 'Accept invitation' }).click();
  await page.waitForTimeout(1400);
  await page.getByRole('button', { name: 'Ask a question' }).click();
  await page.locator('textarea[name="body"]').fill('Please confirm that payroll totals agree with the uploaded evidence.');
  await page.locator('input[name="anchor"]').fill('payroll.wps_total');
  await page.getByRole('button', { name: 'Create query' }).click();
  await page.waitForTimeout(1000);
  await caption('Yousef accepts the invitation and raises an evidence-anchored query in the CB workspace.');

  await demoLogin(ids.owner, 'Amal Hassan');
  await page.goto('/?view=collaboration');
  await page.locator('#case-select').selectOption(caseData.id);
  await page.locator('textarea[name="body"]').fill('Confirmed: AED 4,980,000 payroll total matches the approved source evidence.');
  await page.getByRole('button', { name: 'Save response' }).click();
  await page.waitForTimeout(800);
  await caption('Amal answers within the same case record, preserving the review conversation alongside its evidence.');

  await demoLogin(ids.platform, 'Platform administrator');
  await caption('Platform administration shows source resources and activation controls. National rules remain gated pending authorised review.');
  await page.waitForTimeout(1000);
} finally {
  const video = page.video();
  await page.close();
  await context.close();
  await browser.close();
  if (video) renameSync(await video.path(), resolve(videoDir, 'qeemahflow-end-to-end-demo.webm'));
}
