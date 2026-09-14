import { chromium } from '@playwright/test';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const rehearsal = process.env.DEMO_REHEARSAL === 'true';
const stakeholder = process.env.STAKEHOLDER_PRESENTATION === 'true';
const customer = stakeholder || process.env.CUSTOMER_PRESENTATION === 'true';
const narrationFolder = stakeholder
  ? 'video/.stakeholder-narration'
  : customer
    ? 'video/.customer-narration'
    : 'video/.complete-narration';
const resultFile = stakeholder
  ? 'video/stakeholder-presentation-result.json'
  : customer
    ? 'video/customer-presentation-result.json'
    : 'video/complete-demo-result.json';
const segments = JSON.parse(
  readFileSync(
    resolve(
      rehearsal
        ? stakeholder
          ? 'demo-assets/stakeholder-presentation.json'
          : customer
            ? 'demo-assets/customer-presentation.json'
            : 'demo-assets/complete-demo.json'
        : `${narrationFolder}/segments.json`,
    ),
    'utf8',
  ),
);
execFileSync('pnpm', ['exec', 'tsx', 'scripts/generate-complete-demo.ts'], {
  stdio: 'inherit',
  env: { ...process.env, DEMO_LICENCE: `DEMO-${Date.now()}` },
});
const manifest = JSON.parse(
  readFileSync(resolve('demo-assets/al-noor-complete/manifest.json'), 'utf8'),
);
const evidence = resolve('demo-assets/al-noor-complete/afs.xlsx');
const rawDir = resolve('video/.raw-complete');
const output = resolve(
  rehearsal
    ? 'video/.raw-complete/rehearsal.webm'
    : stakeholder
      ? 'video/qeemahflow-stakeholder-presentation-screen.webm'
      : customer
        ? 'video/qeemahflow-customer-presentation-screen.webm'
        : 'video/qeemahflow-complete-demo-screen.webm',
);

if (!existsSync(evidence))
  throw new Error(`Missing evidence file: ${evidence}`);
mkdirSync(rawDir, { recursive: true });
if (existsSync(output))
  renameSync(output, output.replace('.webm', `-${Date.now()}.webm`));

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  baseURL: 'http://localhost:3000',
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: rawDir, size: { width: 1440, height: 900 } },
});
await context.addInitScript(() => localStorage.setItem('qf-theme', 'dark'));
const page = await context.newPage();
const recordingStarted = Date.now();
const timings = [];

async function caption(text) {
  await page.evaluate((message) => {
    let node = document.getElementById('narrated-demo-caption');
    if (!node) {
      node = document.createElement('div');
      node.id = 'narrated-demo-caption';
      Object.assign(node.style, {
        position: 'fixed',
        left: '50%',
        bottom: '28px',
        transform: 'translateX(-50%)',
        zIndex: '2147483647',
        maxWidth: '80%',
        padding: '13px 20px',
        borderRadius: '10px',
        color: '#f5fffc',
        background: 'rgba(4, 19, 31, .94)',
        border: '1px solid rgba(79, 220, 194, .38)',
        font: '600 17px/1.35 Inter, Arial, sans-serif',
        textAlign: 'center',
        boxShadow: '0 10px 32px rgba(0, 0, 0, .32)',
        pointerEvents: 'none',
      });
      document.body.appendChild(node);
    }
    node.textContent = message;
  }, text);
}

async function slide(title, body, columns = []) {
  await page.evaluate(
    ({ title, body, columns, customer }) => {
      document.getElementById('narrated-demo-slide')?.remove();
      const node = document.createElement('section');
      node.id = 'narrated-demo-slide';
      Object.assign(node.style, {
        position: 'fixed',
        inset: '0',
        zIndex: '2147483646',
        display: 'grid',
        placeItems: 'center',
        padding: '80px',
        color: '#effcf8',
        background:
          'radial-gradient(circle at 80% 10%, #1e5b62, transparent 34%), #07131f',
        fontFamily: 'Inter, Arial, sans-serif',
      });
      const list = columns.length
        ? `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:28px">${columns.map((item) => `<div style="border:1px solid #2e6370;border-radius:10px;background:#0d2634;padding:15px;font-size:17px;line-height:1.4">${item}</div>`).join('')}</div>`
        : '';
      node.innerHTML = `<div style="width:min(100%,1060px)"><div style="color:#57d8c2;font-size:12px;font-weight:700;letter-spacing:2px">QeemahFlow · ${customer ? 'CUSTOMER WALKTHROUGH' : 'LOCAL POC'}</div><h1 style="max-width:930px;margin:18px 0 14px;font-size:46px;line-height:1.1;letter-spacing:-2px">${title}</h1><p style="max-width:950px;color:#c3d6d7;font-size:20px;line-height:1.55">${body}</p>${list}</div>`;
      document.body.appendChild(node);
    },
    { title, body, columns, customer },
  );
}
async function hideSlide() {
  await page.evaluate(() =>
    document.getElementById('narrated-demo-slide')?.remove(),
  );
}
async function stage(index, action = async () => {}) {
  const started = Date.now();
  console.log(`Scene ${index}: ${segments[index].caption}`);
  timings.push({ index, start: (started - recordingStarted) / 1000 });
  await caption(segments[index].caption);
  if (stakeholder)
    await page.evaluate((chapter) => {
      document.getElementById('stakeholder-chapter')?.remove();
      const label = document.createElement('div');
      label.id = 'stakeholder-chapter';
      label.textContent = chapter;
      Object.assign(label.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        right: '0',
        height: '30px',
        zIndex: '2147483647',
        background: '#07382f',
        color: '#b4f8e6',
        font: '600 12px/30px Arial',
        textAlign: 'center',
        letterSpacing: '1px',
        pointerEvents: 'none',
      });
      document.body.appendChild(label);
    }, segments[index].chapter);
  await action();
  const remaining = segments[index].seconds * 1000 - (Date.now() - started);
  if (remaining > 0 && !rehearsal) await page.waitForTimeout(remaining);
  timings.at(-1).end = (Date.now() - recordingStarted) / 1000;
}
async function api(method, path, data) {
  const response = await page.request.fetch(`/api/v1/${path}`, {
    method,
    headers: { Origin: 'http://localhost:3000' },
    data,
  });
  if (!response.ok())
    throw new Error(
      `${method} ${path}: ${response.status()} ${await response.text()}`,
    );
  return response.json();
}
async function login(name) {
  await context.clearCookies();
  await page.goto('/');
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.waitForTimeout(500);
}
async function showCase(view, caseId) {
  await page.goto(`/?view=${view}`);
  await page.locator('#case-select').selectOption(caseId);
}

let screenVideo;
try {
  await page.goto('/');
  await slide(
    customer
      ? 'From financial evidence to a clear ICV assessment.'
      : 'From evidence to a sample certificate.',
    customer
      ? 'Al Noor Technical Services LLC · FY2025\nA connected workflow for evidence, review, validation and document handover. Illustrative company records; official submission is not connected.'
      : 'A complete fictional company journey: evidence, human review, validation, workbook-based estimation, CB assessment and sample certificate handover. No official submission or issuance is represented.',
  );
  await stage(0);
  await hideSlide();

  await page.goto('/');
  await page.getByRole('button', { name: /Amal Hassan/ }).click();
  await page.getByRole('heading', { name: 'Workspace overview' }).waitFor();
  let entity;
  if (stakeholder) {
    await page.goto('/?view=entities');
    await stage(1, async () => {
      await page
        .getByRole('button', { name: 'Add entity', exact: true })
        .click();
      await page
        .getByLabel('Legal entity name', { exact: true })
        .fill(manifest.company);
      await page
        .getByLabel('Trade licence number', { exact: true })
        .fill(manifest.licence);
      await page.locator('select[name="emirate"]').selectOption('Abu Dhabi');
      await page
        .getByLabel('Authorised representative', { exact: true })
        .fill('Amal Hassan');
      await page.waitForTimeout(rehearsal ? 100 : 5000);
      const saved = page.waitForResponse(
        (r) => r.url().endsWith('/entities') && r.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      const response = await saved;
      if (!response.ok()) throw new Error(await response.text());
      entity = await response.json();
      await page
        .getByLabel('Legal entity name', { exact: true })
        .waitFor({ state: 'hidden' });
    });
  } else {
    await stage(1);
    entity = await api('POST', 'entities', {
      name: manifest.company,
      licence: manifest.licence,
      emirate: 'Abu Dhabi',
      legalForm: 'Limited liability company',
      companyType: 'SERVICE_PROVIDER',
      representative: 'Amal Hassan',
    });
  }
  let caseData;
  if (stakeholder) {
    await stage(2, async () => {
      await page
        .getByRole('button', { name: 'New ICV case', exact: true })
        .click();
      await page.locator('select[name="entityId"]').selectOption(entity.id);
      await page.getByLabel('Period start', { exact: true }).fill('2025-01-01');
      await page.getByLabel('Period end', { exact: true }).fill('2025-12-31');
      await page.getByLabel('Export revenue claims', { exact: true }).check();
      await page.waitForTimeout(rehearsal ? 100 : 5000);
      const created = page.waitForResponse(
        (r) =>
          r.url().endsWith('/icv-cases') && r.request().method() === 'POST',
      );
      await page
        .getByRole('button', { name: 'Create case', exact: true })
        .click();
      const response = await created;
      if (!response.ok()) throw new Error(await response.text());
      caseData = await response.json();
      await page
        .getByLabel('Period start', { exact: true })
        .waitFor({ state: 'hidden' });
    });
  } else {
    caseData = await api('POST', 'icv-cases', {
      entityId: entity.id,
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
      hasEmployees: true,
      hasSuppliers: true,
      hasExports: true,
    });
    await showCase('overview', caseData.id);
    await stage(2);
  }

  let engagement;
  if (stakeholder) {
    await showCase('collaboration', caseData.id);
    await stage(8, async () => {
      await page.getByLabel('Search certifying bodies').fill('Crowe');
      await page.waitForTimeout(rehearsal ? 100 : 3500);
      await page.getByLabel('Search certifying bodies').fill('');
      await page
        .getByRole('button', { name: 'Manage sharing consent', exact: true })
        .first()
        .click();
      await page
        .locator('select[name="cbTenantId"]')
        .selectOption('10000000-0000-4000-8000-000000000003');
      await page
        .locator('textarea[name="purpose"]')
        .fill(
          'Review the FY2025 preparation package and supporting financial evidence.',
        );
      await page.locator('input[name="consent"]').check();
      await page.waitForTimeout(rehearsal ? 100 : 3500);
      const shared = page.waitForResponse(
        (r) =>
          r.url().endsWith('/engagements') && r.request().method() === 'POST',
      );
      await page
        .getByRole('button', { name: 'Grant preliminary access', exact: true })
        .click();
      const response = await shared;
      if (!response.ok()) throw new Error(await response.text());
      engagement = await response.json();
      await page
        .locator('select[name="cbTenantId"]')
        .waitFor({ state: 'hidden' });
    });
  }

  await showCase('documents', caseData.id);
  await stage(3, async () => {
    for (const d of manifest.documents) {
      if (customer && d.key === manifest.documents[0].key) {
        await page
          .locator('select')
          .filter({ has: page.locator(`option[value="${d.key}"]`) })
          .selectOption(d.key);
        const response = page.waitForResponse(
          (r) =>
            r.url().endsWith(`/icv-cases/${caseData.id}/documents`) &&
            r.request().method() === 'POST',
        );
        await page
          .getByLabel('Upload evidence', { exact: true })
          .setInputFiles(resolve('demo-assets/al-noor-complete', d.file));
        if (!(await response).ok()) throw new Error('Visible upload failed');
        continue;
      }
      const response = await page.request.post(
        `/api/v1/icv-cases/${caseData.id}/documents`,
        {
          headers: { Origin: 'http://localhost:3000' },
          multipart: {
            requirementKey: d.key,
            file: {
              name: d.file,
              mimeType:
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              buffer: readFileSync(
                resolve('demo-assets/al-noor-complete', d.file),
              ),
            },
          },
        },
      );
      if (!response.ok()) throw new Error(await response.text());
    }
    let extracted = false;
    for (let attempt = 0; attempt < 120; attempt++) {
      const current = await api('GET', `icv-cases/${caseData.id}`);
      if (
        current.documents.some((d) =>
          ['QUARANTINED', 'PROCESSING_FAILED'].includes(d.status),
        )
      )
        throw new Error('Evidence processing failed');
      if (
        current.documents.length === 14 &&
        current.fields.length >= 31 &&
        current.documents.every((d) => d.status === 'NEEDS_HUMAN_REVIEW')
      ) {
        extracted = true;
        break;
      }
      await page.waitForTimeout(1000);
    }
    if (!extracted) throw new Error('Evidence extraction timeout');
    await showCase('documents', caseData.id);
    await caption(segments[3].caption);
  });

  let current = await api('GET', `icv-cases/${caseData.id}`);
  await showCase('review', caseData.id);
  await stage(4, async () => {
    if (customer) {
      await page
        .getByRole('button', { name: 'Review value', exact: false })
        .first()
        .click();
      await page
        .getByLabel('Review or correction reason', { exact: true })
        .fill(
          'Checked against the supporting schedule; value and source reference agree.',
        );
      await page.waitForTimeout(rehearsal ? 50 : 2500);
      await page
        .getByRole('button', { name: 'Save review', exact: true })
        .click();
      await page
        .getByLabel('Reviewed value', { exact: true })
        .waitFor({ state: 'hidden' });
    }
    current = await api('GET', `icv-cases/${caseData.id}`);
    console.log(
      'Review input',
      caseData.id,
      current.id,
      current.fields.length,
      current.documents.length,
    );
    if (current.fields.length < 31)
      throw new Error(
        'Extraction has not produced all expected fixture fields',
      );
    for (const field of current.fields.filter((f) => f.status !== 'APPROVED')) {
      await api('PATCH', `fields/${field.id}`, {
        status: 'APPROVED',
        value: field.value,
        reason:
          'Reviewed against fictional source evidence for narrated POC demonstration.',
        version: field.version,
      });
    }
    await page.reload();
    await page.locator('#case-select').selectOption(caseData.id);
    await caption(segments[4].caption);
  });

  await showCase('validation', caseData.id);
  await stage(5, async () => {
    await page.getByRole('button', { name: 'Run validation' }).click();
    await page.waitForTimeout(900);
  });

  await showCase('approvals', caseData.id);
  await stage(6, async () => {
    await page
      .getByRole('button', { name: 'Calculate demo estimate', exact: true })
      .click();
    await page
      .getByRole('heading', { name: '45.6200% · DEMO ESTIMATE', exact: true })
      .waitFor();
    await page
      .getByRole('region', { name: 'Demo ICV journey' })
      .scrollIntoViewIfNeeded();
  });

  await showCase('approvals', caseData.id);
  const snapshot = await api(
    'POST',
    `icv-cases/${caseData.id}/submit-review`,
    {},
  );
  await login('Sara Mansour');
  await api('POST', `snapshots/${snapshot.id}/decision`, {
    decision: 'APPROVE',
    declaration:
      'Independent review completed for this fictional preparation package.',
  });
  await login('Layla Saeed');
  await api('POST', `snapshots/${snapshot.id}/decision`, {
    decision: 'SIGN',
    declaration:
      'Authorised company sign-off for this fictional POC preparation package.',
  });
  await showCase('approvals', caseData.id);
  await stage(7);

  await login('Amal Hassan');
  if (!stakeholder) {
    engagement = await api('POST', `icv-cases/${caseData.id}/engagements`, {
      cbTenantId: '10000000-0000-4000-8000-000000000003',
      consent: true,
      days: 30,
      purpose:
        'Preliminary review of fictional ICV preparation evidence for narrated POC demonstration.',
    });
    await showCase('collaboration', caseData.id);
    await stage(8, async () => {
      await page.getByLabel('Search certifying bodies').fill('Crowe');
      await page.waitForTimeout(2500);
      await page.getByLabel('Search certifying bodies').fill('');
    });
  }

  await login('Yousef Ali');
  let aiRun;
  if (stakeholder) {
    await showCase('collaboration', caseData.id);
    await stage(13, async () => {
      await page
        .getByRole('button', { name: 'Accept invitation', exact: true })
        .click();
      await page
        .getByRole('button', { name: 'Accept invitation', exact: true })
        .waitFor({ state: 'hidden' });
      await showCase('controls', caseData.id);
      const assistant = page.locator('.cb-assistant');
      await assistant.scrollIntoViewIfNeeded();
      await page
        .getByLabel('Focused check', { exact: true })
        .selectOption('PERIOD');
      await caption(segments[13].caption);
      const started = page.waitForResponse(
        (r) =>
          r.url().endsWith('/ai-reviews') && r.request().method() === 'POST',
      );
      await page
        .getByRole('button', { name: 'Run preliminary review', exact: true })
        .click();
      const response = await started;
      if (!response.ok()) throw new Error(await response.text());
      aiRun = await response.json();
    });
    const deadline = Date.now() + 300000;
    while (Date.now() < deadline) {
      const state = await api('GET', `icv-cases/${caseData.id}/ai-reviews`);
      aiRun = state.runs.find((r) => r.id === aiRun.id);
      if (aiRun.status !== 'RUNNING') break;
      await page.waitForTimeout(2000);
    }
    if (aiRun.status !== 'COMPLETED' || aiRun.result.execution !== 'MODEL')
      throw new Error(
        'Live AI inference did not complete: ' + JSON.stringify(aiRun),
      );
    await page.locator('.cb-review-progress').waitFor({ state: 'hidden' });
    await stage(14, async () => {
      await page.locator('.cb-review-result').scrollIntoViewIfNeeded();
      await page
        .locator('.cb-review-result')
        .screenshot({ path: 'video/stakeholder-ai-review.png' });
      await page
        .getByText('Evidence coverage and limitations', { exact: true })
        .click();
      await page.waitForTimeout(rehearsal ? 100 : 4000);
    });
  } else
    await api('PATCH', `engagements/${engagement.id}`, { status: 'ACTIVE' });
  const query = await api('POST', `icv-cases/${caseData.id}/queries`, {
    body: 'Please confirm that the payroll total agrees with the uploaded fictional source evidence.',
    anchor: 'payroll.wps_total',
  });
  await showCase('collaboration', caseData.id);
  await stage(9, async () => {
    await page.waitForTimeout(4000);
    await login('Amal Hassan');
    await api('POST', `review-queries/${query.id}/responses`, {
      body: 'Confirmed: the AED 4,980,000 payroll total matches the approved fictional evidence.',
    });
    await login('Yousef Ali');
    await api('POST', `review-queries/${query.id}/responses`, {
      body: 'Reconciled to WPS and employee schedule. Demonstration query resolved.',
      resolve: true,
    });
    await showCase('collaboration', caseData.id);
    await page
      .getByText(
        'Please confirm that the payroll total agrees with the uploaded fictional source evidence.',
        { exact: true },
      )
      .scrollIntoViewIfNeeded();
    await caption(segments[9].caption);
  });

  await api('POST', `snapshots/${snapshot.id}/decision`, {
    decision: 'CB_COMPLETE',
    declaration:
      'Fictional CB review completed against the locked preparation package; no official certification claimed.',
  });
  await showCase('certificates', caseData.id);
  await stage(10, async () => {
    await page
      .getByRole('button', { name: 'Submit simulated CB assessment' })
      .click();
    await page
      .getByRole('heading', { name: 'Simulated CB result: 45.6200%' })
      .waitFor();
    await page
      .getByRole('heading', { name: 'Simulated CB result: 45.6200%' })
      .scrollIntoViewIfNeeded();
  });

  await showCase('certificates', caseData.id);
  await stage(11, async () => {
    await page
      .getByLabel('Upload sample certificate (PDF)')
      .setInputFiles(
        resolve('demo-assets/al-noor-complete/sample-certificate.pdf'),
      );
    await page
      .getByRole('heading', { name: 'Sample certificate uploaded' })
      .waitFor({ timeout: 120000 });
    await login('Amal Hassan');
    await showCase('certificates', caseData.id);
    await page
      .getByRole('heading', { name: 'Sample certificate uploaded' })
      .scrollIntoViewIfNeeded();
    await caption(segments[11].caption);
    const state = await api('GET', `icv-cases/${caseData.id}/demo`);
    const download = await page.request.get(
      `/api/v1/documents/${state.certificate.documentId}/download`,
    );
    if (!download.ok())
      throw new Error('Company cannot download sample certificate');
    writeFileSync(
      resolve(resultFile),
      JSON.stringify(
        {
          caseId: caseData.id,
          entityId: entity.id,
          estimate: state.estimate,
          submission: state.submission,
          certificate: state.certificate,
          downloadVerified: true,
          ...(stakeholder
            ? {
                aiReview: {
                  id: aiRun.id,
                  status: aiRun.status,
                  execution: aiRun.result.execution,
                  model: aiRun.model,
                  modelDigest: aiRun.modelDigest,
                  durationMs: aiRun.durationMs,
                  assessment: aiRun.result.assessment,
                  findings: aiRun.result.findings.length,
                },
              }
            : {}),
        },
        null,
        2,
      ),
    );
    if (customer) {
      // Display the downloaded bytes, not a separate mock-up of the certificate.
      const pdf = resolve(
        stakeholder
          ? 'video/stakeholder-certificate.pdf'
          : 'video/customer-certificate.pdf',
      );
      writeFileSync(pdf, await download.body());
      execFileSync('pdftoppm', [
        '-scale-to',
        '1400',
        '-png',
        '-singlefile',
        pdf,
        resolve(
          stakeholder
            ? 'video/stakeholder-certificate-preview'
            : 'video/customer-certificate-preview',
        ),
      ]);
      const data = readFileSync(
        resolve(
          stakeholder
            ? 'video/stakeholder-certificate-preview.png'
            : 'video/customer-certificate-preview.png',
        ),
      ).toString('base64');
      await page.evaluate((data) => {
        const panel = document.createElement('div');
        panel.id = 'certificate-preview';
        Object.assign(panel.style, {
          position: 'fixed',
          inset: '0',
          zIndex: '2147483646',
          background: '#07131f',
          display: 'flex',
          justifyContent: 'center',
          padding: '16px 0 78px',
        });
        const img = document.createElement('img');
        img.src = `data:image/png;base64,${data}`;
        img.alt = 'Al Noor watermarked assessment certificate';
        Object.assign(img.style, {
          height: '100%',
          maxWidth: '95%',
          objectFit: 'contain',
        });
        panel.appendChild(img);
        document.body.appendChild(panel);
      }, data);
      await caption(segments[11].caption);
      await page.waitForTimeout(rehearsal ? 100 : 7000);
      await page.screenshot({
        path: stakeholder
          ? 'video/stakeholder-certificate-frame.png'
          : 'video/customer-certificate-frame.png',
      });
      await page.evaluate(() =>
        document.getElementById('certificate-preview')?.remove(),
      );
    }
  });

  await slide(
    customer
      ? 'One case. A complete review history.'
      : 'Demo complete. Evidence to sample certificate.',
    customer
      ? 'Evidence → human review → validation → estimated score → CB assessment → document handover.\n45.6200% estimated ICV · Watermarked specimen delivered · Official certification remains external.'
      : '45.6200% workbook-based demo estimate. Evidence uploaded, reviewed and validated; company sign-off recorded; CB query resolved; simulated result returned; sample certificate uploaded and accessible to the company. Official certification remains external.',
  );
  await stage(12);
} catch (error) {
  await page
    .screenshot({
      path: 'video/stakeholder-recording-error.png',
      fullPage: true,
    })
    .catch(() => {});
  throw error;
} finally {
  screenVideo = page.video();
  await page.close();
  await context.close();
  await browser.close();
  if (screenVideo) renameSync(await screenVideo.path(), output);
  if (!rehearsal)
    writeFileSync(
      resolve(`${narrationFolder}/timings.json`),
      JSON.stringify(timings),
    );
}
