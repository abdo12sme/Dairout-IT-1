/**
 * Security Rules Verification Suite (Dirty Dozen Payloads)
 * Designed for @firebase/rules-unit-testing against Firestore Emulator.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unverified Email Admin Spoof',
    collection: 'sites',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { siteCode: 'TEST', nameAr: 'اختبار', nameEn: 'Test', isActive: true },
  },
  {
    id: 2,
    name: 'Self-Role Escalation on User Registration',
    collection: 'users',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      uid: 'attacker_uid',
      displayName: 'Attacker',
      email: 'attacker@example.com',
      role: 'admin',
      assignedSite: 'all',
      isActive: true,
      cctvAuthorized: true,
    },
  },
  {
    id: 3,
    name: 'Shadow Field Injection on Asset Create',
    collection: 'assets',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      assetCode: 'AK-PC-0001',
      name: 'Desktop PC',
      category: 'desktop',
      siteId: 'abu_karim',
      status: 'operational',
      shadowFlag: true,
    },
  },
  {
    id: 4,
    name: 'Cross-Site Asset Creation by Abu Karim Manager into Bawit',
    collection: 'assets',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      assetCode: 'BW-PC-0001',
      name: 'Bawit PC',
      category: 'desktop',
      siteId: 'bawit',
      status: 'operational',
    },
  },
  {
    id: 5,
    name: 'Client Timestamp Forgery on Ticket Create',
    collection: 'tickets',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      ticketNumber: 'TKT-AK-0001',
      siteId: 'abu_karim',
      reporterId: 'user_1',
      reporterName: 'Staff',
      problemDescription: 'Printer paper jam',
      priority: 'medium',
      status: 'new',
      createdAt: '2020-01-01T00:00:00Z',
    },
  },
  {
    id: 6,
    name: 'Immutable createdBy Tampering on Update',
    collection: 'assets',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { createdBy: 'another_uid' },
  },
  {
    id: 7,
    name: 'Path Variable ID Poisoning (>128 chars)',
    collection: 'assets',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'a'.repeat(160) },
  },
  {
    id: 8,
    name: 'Denial of Wallet Oversized Notes String',
    collection: 'assets',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { notes: 'x'.repeat(2000) },
  },
  {
    id: 9,
    name: 'Unauthorized CCTV Access by Non-Authorized User',
    collection: 'cctvSystems',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Regular User Reading Another Staff Ticket',
    collection: 'tickets',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Non-IT User Modifying Closed Ticket',
    collection: 'tickets',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'open' },
  },
  {
    id: 12,
    name: 'Audit Log Deletion Attempt',
    collection: 'auditLogs',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
  },
];
