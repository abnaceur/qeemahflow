import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => {
  const empty = () => vi.fn().mockResolvedValue([]);
  const db = {
    outboxEvent: { findMany: empty() },
    certificate: { findMany: empty(), findUnique: vi.fn() },
    notification: { upsert: vi.fn().mockResolvedValue({}) },
    icvCase: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    deletionRequest: { findMany: empty() },
    session: { deleteMany: vi.fn() },
    authChallenge: { deleteMany: vi.fn() },
    invitation: { updateMany: vi.fn() },
  };
  return { db, audit: vi.fn() };
});
vi.mock('./database', () => ({
  db: mocks.db,
  transaction: (_actor: unknown, callback: (db: unknown) => unknown) =>
    callback(mocks.db),
  audit: mocks.audit,
  json: (value: unknown) => value,
}));
import { processLifecycle } from './notifications';

describe('Certificate expiry authority', () => {
  beforeEach(() => vi.clearAllMocks());
  it('never expires a case from a superseded expired certificate', async () => {
    const certificates = [
      {
        id: 'old',
        caseId: 'case',
        tenantId: 'tenant',
        lifecycleStatus: 'SUPERSEDED',
        verification: 'CB_CONFIRMED_EXTERNAL_ISSUANCE',
        expiryDate: '2020-01-01',
      },
      {
        id: 'current',
        caseId: 'case',
        tenantId: 'tenant',
        lifecycleStatus: 'CURRENT',
        verification: 'CB_CONFIRMED_EXTERNAL_ISSUANCE',
        expiryDate: '2100-01-01',
      },
    ];
    mocks.db.certificate.findMany.mockImplementation(async ({ where }) =>
      certificates.filter(
        (cert) =>
          cert.lifecycleStatus === where.lifecycleStatus &&
          cert.verification === where.verification,
      ),
    );
    await processLifecycle();
    expect(mocks.db.certificate.findMany).toHaveBeenCalledWith({
      where: {
        verification: 'CB_CONFIRMED_EXTERNAL_ISSUANCE',
        lifecycleStatus: 'CURRENT',
      },
    });
    expect(mocks.db.icvCase.updateMany).not.toHaveBeenCalled();
  });
  it('rechecks authority inside the transaction before changing case state', async () => {
    const candidate = {
      id: 'old',
      caseId: 'case',
      tenantId: 'tenant',
      lifecycleStatus: 'CURRENT',
      expiryDate: '2020-01-01',
    };
    mocks.db.certificate.findMany.mockResolvedValue([candidate]);
    mocks.db.certificate.findUnique.mockResolvedValue({
      ...candidate,
      lifecycleStatus: 'SUPERSEDED',
    });
    await processLifecycle();
    expect(mocks.db.icvCase.updateMany).not.toHaveBeenCalled();
    mocks.db.certificate.findUnique.mockResolvedValue(candidate);
    await processLifecycle();
    expect(mocks.db.icvCase.updateMany).toHaveBeenCalledWith({
      where: { id: 'case', status: 'CERTIFIED' },
      data: { status: 'EXPIRED', version: { increment: 1 } },
    });
    expect(mocks.audit).toHaveBeenCalled();
  });
});
