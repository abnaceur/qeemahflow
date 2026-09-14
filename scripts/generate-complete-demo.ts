import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { nationalDraft, calculateDefinition } from '../packages/rules/src';
import { customerCertificate } from './customer-certificate';
const requireApi = createRequire(resolve('apps/api/package.json'));
const ExcelJS = requireApi('exceljs');
const folder = resolve('demo-assets/al-noor-complete');
const company = 'Al Noor Technical Services LLC';
const licence = process.env.DEMO_LICENCE || 'DEMO-AD-2025-001';
const inputs = {
  'cost.weighted': '3380000',
  'cost.base': '7800000',
  'emirati.cost': '720000',
  'emirati.count': '3',
  'expat.cost': '4260000',
  'expat.count': '40',
  'assets.uae': '1300000',
  'assets.total': '1460000',
  'assets.previous_uae': '1100000',
  'revenue.export': '1200000',
  'revenue.total': '18450000',
  'company.within_uae': '1',
  'technology.itti': '0',
  'sustainability.certification': '0',
  'sustainability.policies': '2',
};
const result = calculateDefinition(nationalDraft('SERVICE_PROVIDER'), inputs);
const sources = [
  [
    'MoIAT September 2025 supplier guidelines',
    'https://moiat.gov.ae/-/media/site/moiat/programs/icv-formula/icv-supplier-certification-guidelines-sep-2025-v1.ashx',
  ],
  [
    'MoIAT September 2025 calculation workbook',
    'https://moiat.gov.ae/-/media/site/moiat/programs/icv-formula/icv-template-sep-2025-v1.ashx',
  ],
  ['MoIAT CB directory', 'https://www.moiat.gov.ae/en/open-data/national-icv'],
];
type Evidence = {
  key: string;
  title: string;
  fields: Record<string, string>;
  headers: string[];
  rows: (string | number)[][];
  note: string;
};
const documents: Evidence[] = [
  {
    key: 'trade_licence',
    title: 'Trade licence specimen',
    fields: { 'licence.number': licence, 'company.within_uae': '1' },
    headers: ['Item', 'Value'],
    rows: [
      ['Business', company],
      ['Specimen licence number', licence],
      ['Activity', 'Building maintenance and technical services'],
      [
        'Registered office',
        'Fictional Office 402, Demo Business Centre, Abu Dhabi',
      ],
      ['Legal form', 'LLC'],
      ['Expiry', '2026-12-31'],
    ],
    note: 'Fictional licence layout. Not issued by a licensing authority; no government logos or valid identifiers.',
  },
  {
    key: 'afs',
    title: 'Financial statements — simulated audit presentation',
    fields: {
      'afs.entity_name': company,
      'afs.period_end': '2025-12-31',
      'afs.issue_date': '2026-03-31',
      'afs.standalone': 'true',
      'afs.audited': 'true',
      'afs.revenue': '18450000',
      'afs.total_cost': '12780000',
      'afs.net_profit': '5670000',
    },
    headers: ['Statement item', 'AED'],
    rows: [
      ['Revenue', 18450000],
      ['Third party expenditure', 7800000],
      ['Employee costs', 4980000],
      ['Total costs', 12780000],
      ['Profit before tax', 5670000],
      ['Property and equipment net', 1460000],
      ['Trade receivables', 3200000],
      ['Cash', 1800000],
      ['Total assets', 6460000],
      ['Payables', 1560000],
      ['Share capital', 1000000],
      ['Retained earnings', 3900000],
    ],
    note: 'Not audited. The audited/standalone fields simulate fixture conditions only; no real audit opinion is represented. Prior retained loss 1,770,000 plus current pre-tax profit 5,670,000 gives 3,900,000; tax is outside this simplified specimen.',
  },
  {
    key: 'trial_balance',
    title: 'Trial balance and expense ledger',
    fields: { 'ledger.total_cost': '12780000' },
    headers: ['Account', 'Debit AED', 'Credit AED'],
    rows: [
      ['Property and equipment net', 1460000, 0],
      ['Receivables', 3200000, 0],
      ['Cash', 1800000, 0],
      ['Opening retained loss', 1770000, 0],
      ['Third party costs', 7800000, 0],
      ['Employee costs', 4980000, 0],
      ['Payables', 0, 1560000],
      ['Capital', 0, 1000000],
      ['Revenue', 0, 18450000],
    ],
    note: 'Debits and credits each AED 21,010,000. Employee training is included in employee costs, never counted again.',
  },
  {
    key: 'procurement',
    title: 'Supplier expenditure and weighted ICV working paper',
    fields: {
      'cost.base': inputs['cost.base'],
      'cost.weighted': inputs['cost.weighted'],
      'procurement.local_total': '5610000',
    },
    headers: [
      'Fictional supplier',
      'Country',
      'Spend AED',
      'Sample ICV %',
      'Weighted AED',
    ],
    rows: [
      ['Falcon Mechanical Supplies', 'UAE', 2000000, 65, 1300000],
      ['Oasis Safety Trading', 'UAE', 1260000, 50, 630000],
      ['Overseas Parts Exporter', 'India', 2190000, 0, 0],
      ['Demo Property Leasing', 'UAE', 1200000, 60, 720000],
      ['Sample Utilities Co', 'UAE', 450000, 100, 450000],
      ['Desert Insurance Demo', 'UAE', 700000, 40, 280000],
    ],
    note: 'All counterparties and scores are invented. Weighted total 3,380,000 = sum(spend × sample score / 100); base 7,800,000. Real eligibility requires CB review; no eligibility category is automatically inferred.',
  },
  {
    key: 'supplier_certificates',
    title: 'Supplier ICV certificate register — specimens',
    fields: { 'supplier_certificates.count': '5' },
    headers: [
      'Supplier',
      'Specimen reference',
      'Assumed score %',
      'Valid through',
    ],
    rows: [
      ['Falcon Mechanical Supplies', 'SAMPLE-FMS', 65, '2026-06-30'],
      ['Oasis Safety Trading', 'SAMPLE-OST', 50, '2026-06-30'],
      ['Demo Property Leasing', 'SAMPLE-DPL', 60, '2026-06-30'],
      ['Sample Utilities Co', 'SAMPLE-UTIL', 100, '2026-06-30'],
      ['Desert Insurance Demo', 'SAMPLE-DID', 40, '2026-06-30'],
    ],
    note: 'No real supplier certification is claimed. Dates cover the fixture financial period; expired specimens cannot establish present-day eligibility.',
  },
  {
    key: 'assets',
    title: 'Fixed asset register',
    fields: {
      'assets.uae': inputs['assets.uae'],
      'assets.total': inputs['assets.total'],
      'assets.previous_uae': inputs['assets.previous_uae'],
    },
    headers: [
      'Asset',
      'Location',
      'Cost AED',
      'Accumulated depreciation',
      'Net AED',
    ],
    rows: [
      ['Workshop machinery', 'Abu Dhabi', 1000000, 250000, 750000],
      ['Service vehicles', 'Abu Dhabi', 800000, 400000, 400000],
      ['IT equipment', 'Abu Dhabi', 250000, 100000, 150000],
      ['Overseas service equipment', 'Oman', 200000, 40000, 160000],
    ],
    note: 'UAE net assets 1,300,000; total net assets 1,460,000; previous UAE net assets 1,100,000. This is fixed assets, not total balance-sheet assets.',
  },
  {
    key: 'wps',
    title: 'WPS salary control and payment reconciliation',
    fields: { 'payroll.wps_total': '4980000' },
    headers: [
      'Month',
      'Emirati AED',
      'Expat AED',
      'Total AED',
      'Synthetic payment reference',
    ],
    rows: Array.from({ length: 12 }, (_, i) => [
      `2025-${String(i + 1).padStart(2, '0')}`,
      60000,
      355000,
      415000,
      `DEMO-WPS-${i + 1}`,
    ]),
    note: 'Reconciliation specimen only, not a bank SIF file or an official MOHRE report. No real bank accounts or Emirates IDs.',
  },
  {
    key: 'payroll',
    title: 'Employee payroll and benefits',
    fields: {
      'emirati.cost': '720000',
      'emirati.count': '3',
      'expat.cost': '4260000',
      'expat.count': '40',
      'payroll.total': '4980000',
    },
    headers: ['Synthetic employee', 'Category', 'Annual cost AED'],
    rows: [
      ...Array.from({ length: 3 }, (_, i) => [
        `DEMO-E${i + 1}`,
        'EMIRATI',
        240000,
      ]),
      ...Array.from({ length: 40 }, (_, i) => [
        `DEMO-X${i + 1}`,
        'EXPAT',
        106500,
      ]),
    ],
    note: '43 synthetic employees. Annual costs include the training allocation. No actual personal data.',
  },
  {
    key: 'revenue',
    title: 'Revenue ledger and sample invoice schedule',
    fields: { 'revenue.total': '18450000' },
    headers: ['Sample invoice', 'Fictional customer', 'Country', 'Revenue AED'],
    rows: [
      ['DEMO-INV-1001', 'Capital Facilities Demo', 'UAE', 8250000],
      ['DEMO-INV-1002', 'Gulf Property Demo', 'UAE', 6000000],
      ['DEMO-INV-1003', 'Emirates Workshop Demo', 'UAE', 3000000],
      ['DEMO-INV-1004', 'Muscat Facilities Demo', 'Oman', 1200000],
    ],
    note: '18,450,000 total = 17,250,000 domestic + 1,200,000 export services. VAT excluded from this specimen.',
  },
  {
    key: 'exports',
    title: 'Export services evidence and origin applicability',
    fields: { 'revenue.export': '1200000' },
    headers: ['Reference', 'Evidence description', 'Value AED'],
    rows: [
      [
        'DEMO-INV-1004',
        'Oman service contract, completion acceptance and settlement record',
        1200000,
      ],
      [
        'DEMO-COO-N/A',
        'Certificate of origin not applicable to this services fixture',
        0,
      ],
    ],
    note: 'Services supplied outside UAE; assumed eligible solely for this simulation. No counterfeit customs or origin certificate is generated.',
  },
  {
    key: 'industrial_licence',
    title: 'Industrial licence applicability memo',
    fields: { 'industrial_licence.applicability': 'NOT_APPLICABLE' },
    headers: ['Item', 'Decision'],
    rows: [
      ['Company type', 'SERVICE_PROVIDER'],
      ['Manufacturing', 'No manufacturing activities in fixture'],
    ],
    note: 'Not applicable. A genuine manufacturer needs a real industrial licence. This memo is supplied to demonstrate the evidence type without inventing one.',
  },
  {
    key: 'itti',
    title: 'ITTI applicability and assessment specimen',
    fields: { 'technology.itti': '0' },
    headers: ['Item', 'Value'],
    rows: [
      ['ITTI score used', 0],
      [
        'Reason',
        'Service-provider fixture; no industrial technology assessment claimed',
      ],
    ],
    note: 'Not an official ITTI assessment. This evidence type is included for completeness but contributes no technology score.',
  },
  {
    key: 'sustainability',
    title: 'Sustainability policy and certification evidence',
    fields: {
      'sustainability.certification': '0',
      'sustainability.policies': '2',
    },
    headers: ['Policy / record', 'Reference', 'Status'],
    rows: [
      ['Waste segregation', 'DEMO-ENV-01', 'Assumed implemented'],
      ['Energy efficiency', 'DEMO-ENV-02', 'Assumed implemented'],
      ['ISO certificate', 'None', 'No certification points claimed'],
    ],
    note: 'Fictional board-approved policy specimens: segregate waste with monthly disposal logs; track electricity monthly against service hours. Two assumed eligible policies; no actual ISO certification.',
  },
  {
    key: 'training',
    title: 'Employee training expense schedule',
    fields: { 'training.total': '120000' },
    headers: ['Programme', 'Participants', 'Cost AED'],
    rows: [
      ['Safety induction', 43, 45000],
      ['Technical maintenance', 30, 55000],
      ['Emirati supervisory development', 3, 20000],
    ],
    note: 'Training total AED 120,000 is already included in employee costs. Do not add it again to the cost denominator.',
  },
];
const escape = (s: unknown) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );
const css =
  'body{font:13px Arial;color:#193548;margin:36px}h1{font-size:26px}h2{color:#086b62}table{border-collapse:collapse;width:100%;margin:20px 0}th,td{border:1px solid #c9d5df;padding:8px;text-align:left}.banner{background:#ffead0;padding:12px;font-weight:bold}footer{font-size:10px;color:#536773;margin-top:20px}.section{break-before:page}';
function section(d: Evidence) {
  return `<h2>${escape(d.title)}</h2><p>${escape(d.note)}</p><table><thead><tr>${d.headers.map((h) => `<th>${escape(h)}</th>`).join('')}</tr></thead><tbody>${d.rows.map((row) => `<tr>${row.map((v) => `<td>${escape(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
async function main() {
  mkdirSync(folder, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const manifest: any = {
    company,
    licence,
    periodEnd: '2025-12-31',
    companyType: 'SERVICE_PROVIDER',
    fictional: true,
    inputs,
    result,
    sources,
    documents: [],
  };
  for (const d of documents) {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'QeemahFlow synthetic demo generator';
    const info = workbook.addWorksheet('Read me');
    info.addRows([
      ['SAMPLE / FICTIONAL — NOT VALID EVIDENCE'],
      [company],
      ['Reporting period', '2025-01-01 to 2025-12-31'],
      ['Document', d.title],
      ['Limitations', d.note],
      ['Currency', 'AED'],
    ]);
    info.getColumn(1).width = 44;
    info.getColumn(2).width = 100;
    const fields = workbook.addWorksheet('Reviewed inputs');
    fields.addRow(['field', 'value']);
    for (const row of Object.entries(d.fields)) fields.addRow(row);
    fields.getColumn(1).width = 36;
    fields.getColumn(2).width = 70;
    const schedule = workbook.addWorksheet('Supporting schedule');
    schedule.addRow(d.headers);
    schedule.addRows(d.rows);
    schedule.columns.forEach((col: any) => {
      col.width = 32;
    });
    schedule.getRow(1).font = { bold: true };
    await workbook.xlsx.writeFile(resolve(folder, `${d.key}.xlsx`));
    await page.setContent(
      `<html><style>${css}</style><body><div class="banner">SAMPLE — FICTIONAL — NOT VALID FOR PROCUREMENT</div><h1>${company}</h1><p>FY2025 · AED · ${d.key}</p>${section(d)}<footer>Original synthetic specimen inspired by public MoIAT evidence categories, not a copy of a company's records.</footer></body></html>`,
    );
    await page.pdf({
      path: resolve(folder, `${d.key}.pdf`),
      format: 'A4',
      printBackground: true,
    });
    manifest.documents.push({
      key: d.key,
      file: `${d.key}.xlsx`,
      pdf: `${d.key}.pdf`,
      title: d.title,
    });
  }
  await page.setContent(
    `<html><style>${css}</style><body><div class="banner">FICTIONAL COMPANY EVIDENCE PACK — DEMO ONLY</div><h1>${company}</h1><p>Abu Dhabi technical-services SME · FY2025 · 43 staff · AED 18.45m revenue</p><h2>Estimated demonstration score: ${result.score}%</h2><p>September 2025 workbook translation. Practitioner review pending. Not a certified ICV score.</p>${documents.map((d) => `<div class="section">${section(d)}</div>`).join('')}<div class="section"><h2>Sources and provenance</h2>${sources.map(([t, u]) => `<p>${t}<br>${u}</p>`).join('')}<p>All records, counterparties, personnel and financial values are invented. No MoIAT logos, signatures or valid government IDs are reproduced. Public guidance informed categories; record layouts and values are original.</p></div></body></html>`,
  );
  await page.pdf({
    path: resolve(folder, 'company-evidence-pack.pdf'),
    format: 'A4',
    printBackground: true,
  });
  const certificateHtml = customerCertificate(
    escape(company),
    escape(licence),
    result.score,
  );
  writeFileSync(resolve(folder, 'sample-certificate.html'), certificateHtml);
  await page.setContent(certificateHtml);
  await page.pdf({
    path: resolve(folder, 'sample-certificate.pdf'),
    format: 'A4',
    printBackground: true,
  });
  await browser.close();
  writeFileSync(
    resolve(folder, 'manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n',
  );
  console.log(
    `Generated ${documents.length} evidence types, company pack and sample certificate. Score ${result.score}%`,
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
