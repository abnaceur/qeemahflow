import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { nationalDraft } from '../packages/rules/src/national-draft';
import { hash } from '../packages/rules/src';
const db = new PrismaClient();
const ids = {
  company: '10000000-0000-4000-8000-000000000001',
  other: '10000000-0000-4000-8000-000000000002',
  cb: '10000000-0000-4000-8000-000000000003',
  platform: '10000000-0000-4000-8000-000000000004',
  entity: '20000000-0000-4000-8000-000000000001',
  case: '30000000-0000-4000-8000-000000000001',
};
async function seed() {
  for (const [id, name, kind] of [
    [ids.company, 'Al Noor Technical Services · Demo', 'COMPANY'],
    [ids.other, 'Desert Works · Isolation test', 'COMPANY'],
    [ids.cb, 'Horizon Assurance · Fictional CB', 'CB'],
    [ids.platform, 'QeemahFlow administration', 'PLATFORM'],
  ])
    await db.tenant.upsert({
      where: { id },
      create: { id, name, kind },
      update: {},
    });
  const people = [
    [
      '40000000-0000-4000-8000-000000000007',
      'Layla Saeed',
      'SIGNATORY',
      ids.company,
    ],
    [
      '40000000-0000-4000-8000-000000000008',
      'Horizon engagement administrator',
      'CB_ADMIN',
      ids.cb,
    ],
    [
      '40000000-0000-4000-8000-000000000009',
      'Resource reviewer one',
      'PLATFORM_ADMIN',
      ids.platform,
    ],
    [
      '40000000-0000-4000-8000-000000000010',
      'Resource reviewer two',
      'PLATFORM_ADMIN',
      ids.platform,
    ],
    [
      '40000000-0000-4000-8000-000000000001',
      'Amal Hassan',
      'OWNER',
      ids.company,
    ],
    [
      '40000000-0000-4000-8000-000000000002',
      'Omar Khalid',
      'PREPARER',
      ids.company,
    ],
    [
      '40000000-0000-4000-8000-000000000003',
      'Sara Mansour',
      'REVIEWER',
      ids.company,
    ],
    [
      '40000000-0000-4000-8000-000000000004',
      'Yousef Ali',
      'CB_REVIEWER',
      ids.cb,
    ],
    [
      '40000000-0000-4000-8000-000000000005',
      'Platform administrator',
      'PLATFORM_ADMIN',
      ids.platform,
    ],
    [
      '40000000-0000-4000-8000-000000000006',
      'Other company owner',
      'OWNER',
      ids.other,
    ],
  ];
  for (const [id, name, role, tenantId] of people)
    await db.membership.upsert({
      where: { id },
      create: { id, subject: 'demo:' + id, name, role, tenantId },
      update: {},
    });
  await db.legalEntity.upsert({
    where: { id: ids.entity },
    create: {
      id: ids.entity,
      tenantId: ids.company,
      name: 'Al Noor Technical Services LLC',
      licence: 'DEMO-AD-2025-001',
      emirate: 'Abu Dhabi',
      legalForm: 'Limited liability company',
      companyType: 'SERVICE_PROVIDER',
      representative: 'Amal Hassan',
    },
    update: {},
  });
  await db.icvCase.upsert({
    where: { id: ids.case },
    create: {
      id: ids.case,
      tenantId: ids.company,
      entityId: ids.entity,
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
      status: 'COLLECTING',
      profile: { hasEmployees: true, hasSuppliers: true, hasExports: false },
    },
    update: {},
  });
  if (!(await db.auditEvent.findFirst())) {
    const event = {
      tenantId: ids.company,
      caseId: ids.case,
      actorId: '40000000-0000-4000-8000-000000000001',
      action: 'case.created',
      targetId: ids.case,
      payload: { synthetic: true },
      previousHash: 'GENESIS',
      requestId: 'seed-v1',
      createdAt: new Date(),
    };
    await db.auditEvent.create({
      data: {
        ...event,
        hash: hash({ ...event, createdAt: event.createdAt.toISOString() }),
      },
    });
  }
  const directory = JSON.parse(
    readFileSync('docs/compliance/cb-directory-snapshot.json', 'utf8'),
  );
  const parity = JSON.parse(
    readFileSync('fixtures/synthetic/official-workbook-parity.json', 'utf8'),
  );
  const resources = [
    {
      id: '50000000-0000-4000-8000-000000000001',
      kind: 'DIRECTORY',
      name: directory.name,
      url: directory.source,
      checksum: directory.pages[0].sha256,
      metadata: {
        bodies: directory.bodies,
        pages: directory.pages,
        reviewState: directory.reviewState,
      },
    },
    {
      id: '50000000-0000-4000-8000-000000000002',
      kind: 'GUIDELINE',
      name: 'Supplier certification guidelines — September 2025',
      url: 'https://moiat.gov.ae/-/media/site/moiat/programs/icv-formula/icv-supplier-certification-guidelines-sep-2025-v1.ashx',
      checksum:
        '5fd841bdd42ae9f91f798c4c617396c8fe711b0fa3f0df0f9a55fa3e514a246f',
      metadata: { reviewState: 'PENDING_PRACTITIONER_REVIEW' },
    },
    ...(['GOODS_MANUFACTURER', 'SERVICE_PROVIDER'] as const).map(
      (kind, index) => ({
        id: '50000000-0000-4000-8000-00000000000' + (index + 3),
        kind: 'FORMULA',
        name: 'National ICV September 2025 — ' + kind,
        url: parity.sourceUrl,
        checksum: parity.sourceSha256,
        metadata: {
          ...nationalDraft(kind),
          fixtures: parity.fixtures
            .filter((f: any) => f.companyType === kind)
            .map(({ name, inputs, expected }: any) => ({
              name,
              inputs,
              expected,
            })),
        },
      }),
    ),
  ];
  for (const resource of resources)
    await db.regulatoryResource.upsert({
      where: { id: resource.id },
      create: {
        ...resource,
        metadata: JSON.parse(JSON.stringify(resource.metadata)),
        version: 'sep-2025-draft-v1',
        effectiveFrom: '2025-01-01',
        createdBy: '40000000-0000-4000-8000-000000000005',
      },
      update: {},
    });
  console.log('Synthetic demo seeded; no documents or scores fabricated.');
}
seed().finally(() => db.$disconnect());
