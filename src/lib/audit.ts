import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { clampString, generateDocId } from './validation';

export async function recordAuditLog(params: {
  userId: string;
  userName: string;
  action: string;
  module: string;
  targetId?: string;
  details: string;
  siteId: string;
}): Promise<void> {
  const id = generateDocId('aud');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      userId: params.userId,
      userName: clampString(params.userName, 120) || 'مستخدم',
      action: clampString(params.action, 80),
      module: clampString(params.module, 80),
      ...(params.targetId ? { targetId: clampString(params.targetId, 128) } : {}),
      details: clampString(params.details, 800),
      siteId: clampString(params.siteId, 64) || 'all',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    // Surface structured Firestore permission error if audit logging fails
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${id}`);
  }
}
