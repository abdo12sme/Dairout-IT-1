import React, { useMemo, useState } from 'react';
import {
  Users,
  Building2,
  History,
  DatabaseBackup,
  Plus,
  Download,
  Upload,
  CheckCircle2,
  Search,
  UserPlus,
} from 'lucide-react';
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { createUserAccountAsAdmin, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { recordAuditLog } from '../../lib/audit';
import { exportMultiSheetWorkbook } from '../../lib/exportUtils';
import { clampString, formatTimestamp, sanitizeCode, todayIsoDate } from '../../lib/validation';
import { ROLE_LABELS, Site, SITE_TYPE_LABELS, SiteType, UserProfile, UserRole } from '../../types';
import { Modal, SectionHeader, StatusIndicator } from '../ui/SharedUI';

const BACKUP_COLLECTIONS = [
  'sites',
  'assets',
  'assetMovements',
  'tickets',
  'networkDevices',
  'networkPoints',
  'internetOutages',
  'cctvSystems',
  'cctvChecks',
  'fingerprintDevices',
  'fingerprintLogs',
  'lowCurrentSystems',
  'lowCurrentInspections',
  'upsUnits',
  'inventoryItems',
  'inventoryMovements',
  'preventiveTasks',
  'documents',
];

const IMMUTABLE_COLLECTIONS = new Set([
  'assetMovements',
  'inventoryMovements',
  'documents',
  'cctvChecks',
  'fingerprintLogs',
  'lowCurrentInspections',
]);

const COLLECTIONS_WITH_UPDATED_AT = new Set([
  'sites',
  'assets',
  'tickets',
  'networkDevices',
  'networkPoints',
  'internetOutages',
  'cctvSystems',
  'fingerprintDevices',
  'lowCurrentSystems',
  'upsUnits',
  'inventoryItems',
  'preventiveTasks',
]);

export function AdminView() {
  const { userProfile, sites, isAdmin } = useAuth();
  const { allUsers, auditLogs, siteName } = useData();

  const [tab, setTab] = useState<'users' | 'sites' | 'audit' | 'backup'>('users');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Edit User Modal
  const [editUser, setEditUser] = useState<UserProfile | null>(null);
  const [uRole, setURole] = useState<UserRole>('user');
  const [uSite, setUSite] = useState('abu_karim');
  const [uDept, setUDept] = useState('');
  const [uActive, setUActive] = useState(true);
  const [uCctv, setUCctv] = useState(false);

  // Create User Modal (Admin only)
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [nuName, setNuName] = useState('');
  const [nuEmail, setNuEmail] = useState('');
  const [nuPassword, setNuPassword] = useState('');
  const [nuPhone, setNuPhone] = useState('');
  const [nuRole, setNuRole] = useState<UserRole>('it_officer');
  const [nuSite, setNuSite] = useState('abu_karim');
  const [nuDept, setNuDept] = useState('');
  const [nuCctv, setNuCctv] = useState(false);

  // Add/Edit Site Modal
  const [siteOpen, setSiteOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<Site | null>(null);
  const [sId, setSId] = useState('');
  const [sCode, setSCode] = useState('');
  const [sNameAr, setSNameAr] = useState('');
  const [sNameEn, setSNameEn] = useState('');
  const [sType, setSType] = useState<SiteType>('unit');
  const [sDirectorate, setSDirectorate] = useState('الإدارة الصحية بديروط');
  const [sAddress, setSAddress] = useState('');
  const [sActive, setSActive] = useState(true);

  // Audit Filter
  const [auditSearch, setAuditSearch] = useState('');

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return [...auditLogs]
      .sort((a, b) => {
        const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return tb - ta;
      })
      .filter((l) => {
        if (!q) return true;
        return (
          l.userName.toLowerCase().includes(q) ||
          l.action.toLowerCase().includes(q) ||
          l.module.toLowerCase().includes(q) ||
          l.details.toLowerCase().includes(q)
        );
      });
  }, [auditLogs, auditSearch]);

  if (!isAdmin) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-8 text-center text-sm text-red-700">
        هذا القسم مخصص لمدير النظام (الإدارة المركزية) فقط.
      </div>
    );
  }

  const openEditUser = (u: UserProfile) => {
    setEditUser(u);
    setURole(u.role);
    setUSite(u.assignedSite);
    setUDept(u.department || '');
    setUActive(u.isActive);
    setUCctv(u.cctvAuthorized);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUser || !userProfile) return;
    setBusy(true);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', editUser.uid), {
        role: uRole,
        assignedSite: uSite,
        department: clampString(uDept, 100),
        isActive: uActive,
        cctvAuthorized: uCctv,
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'staffProfiles', editUser.uid),
        {
          uid: editUser.uid,
          displayName: editUser.displayName,
          role: uRole,
          assignedSite: uSite,
          department: clampString(uDept, 100),
          isActive: uActive,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await batch.commit();

      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'تعديل صلاحيات مستخدم',
        module: 'المستخدمون والصلاحيات',
        targetId: editUser.uid,
        details: `${editUser.displayName} -> ${ROLE_LABELS[uRole]} (${siteName(uSite)})`,
        siteId: uSite === 'all' ? 'abu_karim' : uSite,
      });
      setEditUser(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${editUser.uid}`);
    } finally {
      setBusy(false);
    }
  };

  const openCreateUser = () => {
    setNuName('');
    setNuEmail('');
    setNuPassword('');
    setNuPhone('');
    setNuRole('it_officer');
    setNuSite(sites.find((s) => s.isActive)?.id || 'abu_karim');
    setNuDept('');
    setNuCctv(false);
    setErrorMsg('');
    setStatusMsg('');
    setCreateUserOpen(true);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    if (nuPassword.length < 6) {
      setErrorMsg('كلمة المرور يجب أن لا تقل عن 6 أحرف.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const cleanName = clampString(nuName, 120);
      const cleanEmail = clampString(nuEmail.toLowerCase(), 160);
      const newUid = await createUserAccountAsAdmin(cleanEmail, nuPassword, cleanName);

      const batch = writeBatch(db);
      batch.set(doc(db, 'users', newUid), {
        uid: newUid,
        displayName: cleanName,
        email: cleanEmail,
        phone: clampString(nuPhone, 32),
        role: nuRole,
        assignedSite: nuSite,
        department: clampString(nuDept, 100),
        isActive: true,
        cctvAuthorized: nuCctv,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'staffProfiles', newUid), {
        uid: newUid,
        displayName: cleanName,
        role: nuRole,
        assignedSite: nuSite,
        department: clampString(nuDept, 100),
        isActive: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'إنشاء حساب مستخدم جديد',
        module: 'المستخدمون والصلاحيات',
        targetId: newUid,
        details: `${cleanName} (${cleanEmail}) -> ${ROLE_LABELS[nuRole]} (${siteName(nuSite)})`,
        siteId: nuSite === 'all' ? 'abu_karim' : nuSite,
      });

      setStatusMsg(`تم إنشاء حساب المستخدم ${cleanName} (${cleanEmail}) وربطه بـ ${siteName(nuSite)} بنجاح.`);
      setCreateUserOpen(false);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('auth/email-already-in-use')) {
        setErrorMsg('هذا البريد الإلكتروني مسجل مسبقاً في Firebase Authentication.');
      } else if (raw.includes('auth/weak-password')) {
        setErrorMsg('كلمة المرور ضعيفة، يرجى اختيار كلمة مرور أقوى (6 أحرف على الأقل).');
      } else if (raw.includes('auth/invalid-email')) {
        setErrorMsg('صيغة البريد الإلكتروني غير صحيحة.');
      } else {
        setErrorMsg(raw || 'تعذر إنشاء حساب المستخدم.');
      }
    } finally {
      setBusy(false);
    }
  };

  const openCreateSite = () => {
    setEditingSite(null);
    setSId('');
    setSCode('');
    setSNameAr('');
    setSNameEn('');
    setSType('unit');
    setSDirectorate('الإدارة الصحية بديروط');
    setSAddress('');
    setSActive(true);
    setErrorMsg('');
    setSiteOpen(true);
  };

  const openEditSite = (s: Site) => {
    setEditingSite(s);
    setSId(s.id);
    setSCode(s.siteCode);
    setSNameAr(s.nameAr);
    setSNameEn(s.nameEn);
    setSType(s.siteType || 'unit');
    setSDirectorate(s.directorate || 'الإدارة الصحية بديروط');
    setSAddress(s.address || '');
    setSActive(s.isActive);
    setErrorMsg('');
    setSiteOpen(true);
  };

  const handleSaveSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    const cleanId = editingSite
      ? editingSite.id
      : sId.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 64);
    if (!editingSite && cleanId.length < 2) {
      setErrorMsg('معرف المنشأة يجب أن يكون باللغة الإنجليزية (مثال: new_unit).');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      if (editingSite) {
        await updateDoc(doc(db, 'sites', cleanId), {
          siteCode: sanitizeCode(sCode || cleanId, 16),
          nameAr: clampString(sNameAr, 120),
          nameEn: clampString(sNameEn || cleanId, 120),
          siteType: sType,
          directorate: clampString(sDirectorate, 120),
          address: clampString(sAddress, 250),
          isActive: sActive,
          updatedAt: serverTimestamp(),
        });
        await recordAuditLog({
          userId: userProfile.uid,
          userName: userProfile.displayName,
          action: 'تحديث بيانات وحدة / مركز صحي',
          module: 'إدارة المواقع',
          targetId: cleanId,
          details: `${sNameAr} (${sActive ? 'نشط' : 'مؤرشف'})`,
          siteId: cleanId,
        });
      } else {
        await setDoc(doc(db, 'sites', cleanId), {
          siteCode: sanitizeCode(sCode || cleanId, 16),
          nameAr: clampString(sNameAr, 120),
          nameEn: clampString(sNameEn || cleanId, 120),
          siteType: sType,
          directorate: clampString(sDirectorate, 120),
          address: clampString(sAddress, 250),
          isActive: true,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await recordAuditLog({
          userId: userProfile.uid,
          userName: userProfile.displayName,
          action: 'إضافة وحدة / مركز صحي جديد',
          module: 'إدارة المواقع',
          targetId: cleanId,
          details: `${sNameAr} (${SITE_TYPE_LABELS[sType]})`,
          siteId: cleanId,
        });
      }
      setSiteOpen(false);
    } catch (err) {
      handleFirestoreError(err, editingSite ? OperationType.UPDATE : OperationType.CREATE, `sites/${cleanId}`);
    } finally {
      setBusy(false);
    }
  };

  const handleExportJsonBackup = async () => {
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const backup: Record<string, unknown[]> = {};
      for (const colName of BACKUP_COLLECTIONS) {
        const snap = await getDocs(collection(db, colName));
        backup[colName] = snap.docs.map((d) => ({
          _id: d.id,
          ...d.data(),
        }));
      }
      const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), collections: backup }, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dairout_it_team_backup_${todayIsoDate()}.json`;
      a.click();
      URL.revokeObjectURL(url);

      if (userProfile) {
        await recordAuditLog({
          userId: userProfile.uid,
          userName: userProfile.displayName,
          action: 'تصدير نسخة احتياطية JSON',
          module: 'النسخ الاحتياطي',
          details: 'تصدير كافة جداول المنظومة',
          siteId: 'abu_karim',
        });
      }
      setStatusMsg('تم إنشاء وتنزيل النسخة الاحتياطية الكاملة بصيغة JSON بنجاح.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تصدير النسخة الاحتياطية');
    } finally {
      setBusy(false);
    }
  };

  const handleExportFullExcelBackup = async () => {
    setBusy(true);
    try {
      const sheets: Array<{ name: string; rows: Record<string, unknown>[] }> = [];
      for (const colName of BACKUP_COLLECTIONS) {
        const snap = await getDocs(collection(db, colName));
        sheets.push({
          name: colName,
          rows: snap.docs.map((d) => ({ id: d.id, ...d.data() })),
        });
      }
      exportMultiSheetWorkbook(`dairout_it_team_full_excel_${todayIsoDate()}`, sheets);
      setStatusMsg('تم تصدير النسخة الاحتياطية متعددة الجداول بصيغة Excel بنجاح.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر التصدير');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreJsonBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !userProfile) return;
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || !parsed.collections) {
        throw new Error('ملف النسخة الاحتياطية غير صالح.');
      }
      let restoredCount = 0;
      for (const colName of BACKUP_COLLECTIONS) {
        const rows = parsed.collections[colName];
        if (!Array.isArray(rows)) continue;
        for (const row of rows) {
          const docId = typeof row._id === 'string' && /^[a-zA-Z0-9_-]+$/.test(row._id) ? row._id : null;
          if (!docId) continue;
          const docRef = doc(db, colName, docId);
          const existingSnap = await getDoc(docRef);
          const cleanRow: Record<string, unknown> = { ...row };
          delete cleanRow._id;
          delete cleanRow.createdAt;
          delete cleanRow.updatedAt;

          if (existingSnap.exists()) {
            if (IMMUTABLE_COLLECTIONS.has(colName)) {
              continue;
            }
            delete cleanRow.createdBy;
            delete cleanRow.uploadedBy;
            if (colName !== 'assets' && colName !== 'sites') {
              delete cleanRow.siteId;
            }
            if (colName === 'tickets') {
              delete cleanRow.reporterId;
              delete cleanRow.ticketNumber;
            }
            if (COLLECTIONS_WITH_UPDATED_AT.has(colName)) {
              cleanRow.updatedAt = serverTimestamp();
            }
            await updateDoc(docRef, cleanRow);
            restoredCount++;
          } else {
            cleanRow.createdAt = serverTimestamp();
            if (COLLECTIONS_WITH_UPDATED_AT.has(colName)) {
              cleanRow.updatedAt = serverTimestamp();
            }
            if (colName === 'documents') {
              cleanRow.uploadedBy = userProfile.uid;
            } else {
              cleanRow.createdBy = userProfile.uid;
            }
            await setDoc(docRef, cleanRow);
            restoredCount++;
          }
        }
      }

      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'استعادة نسخة احتياطية',
        module: 'النسخ الاحتياطي',
        details: `تمت استعادة ${restoredCount} سجل من ملف النسخة الاحتياطية`,
        siteId: 'abu_karim',
      });
      setStatusMsg(`تمت استعادة ${restoredCount} سجل إلى قاعدة البيانات بنجاح.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر استعادة النسخة الاحتياطية');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="إدارة النظام والصلاحيات والنسخ الاحتياطي"
        description="إدارة حسابات الموظفين، التوسع في الوحدات الصحية، سجل التدقيق، والنسخ الاحتياطي والاستعادة"
      />

      {statusMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">{errorMsg}</div>
      )}

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg w-fit">
        {[
          { id: 'users', label: `المستخدمون والصلاحيات (${allUsers.length})`, icon: Users },
          { id: 'sites', label: `المواقع والوحدات (${sites.length})`, icon: Building2 },
          { id: 'audit', label: `سجل التدقيق (${auditLogs.length})`, icon: History },
          { id: 'backup', label: 'النسخ الاحتياطي والاستعادة', icon: DatabaseBackup },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Users */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              إنشاء حسابات المستخدمين وربط كل مسؤول بوحدته الصحية متاح لمدير النظام فقط.
            </p>
            <button
              type="button"
              onClick={openCreateUser}
              className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800"
            >
              <UserPlus className="w-4 h-4" />
              <span>إنشاء حساب مستخدم جديد</span>
            </button>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">المستخدم</th>
                    <th className="px-4 py-3 font-semibold">الدور والصلاحية</th>
                    <th className="px-4 py-3 font-semibold">الموقع المعين</th>
                    <th className="px-4 py-3 font-semibold">صلاحية الكاميرات</th>
                    <th className="px-4 py-3 font-semibold">الحالة</th>
                    <th className="px-4 py-3 font-semibold">تعديل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{u.displayName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-teal-800">{ROLE_LABELS[u.role]}</td>
                    <td className="px-4 py-3">{u.assignedSite === 'all' ? 'مركز المعلومات / الإدارة المركزية (جميع الوحدات)' : siteName(u.assignedSite)}</td>
                    <td className="px-4 py-3">
                      <StatusIndicator
                        tone={u.cctvAuthorized ? 'success' : 'neutral'}
                        label={u.cctvAuthorized ? 'مخول' : 'غير مخول'}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <StatusIndicator
                        tone={u.isActive ? 'success' : 'danger'}
                        label={u.isActive ? 'نشط' : 'موقوف'}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => openEditUser(u)}
                        className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-semibold"
                      >
                        تعديل الصلاحيات
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </div>
      )}

      {/* Tab 2: Sites */}
      {tab === 'sites' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              يمكن إضافة أي عدد من الوحدات الصحية والمراكز وأقسام الإدارة لربطها بالمنظومة وتخصيص مستخدمين لكل منها.
            </p>
            <button
              type="button"
              onClick={openCreateSite}
              className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة وحدة / مركز / إدارة</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sites.map((s) => (
              <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-teal-800">{s.siteCode} · {s.id}</span>
                    {s.siteType && (
                      <span className="text-slate-400">· {SITE_TYPE_LABELS[s.siteType]}</span>
                    )}
                  </div>
                  <h4 className="text-base font-bold text-slate-900 mt-1">{s.nameAr}</h4>
                  <p className="text-xs text-slate-500">{s.nameEn}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {s.directorate || 'الإدارة الصحية بديروط'}
                    {s.address ? ` · ${s.address}` : ''}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2 shrink-0">
                  <StatusIndicator tone={s.isActive ? 'success' : 'neutral'} label={s.isActive ? 'نشط' : 'مؤرشف'} />
                  <button
                    type="button"
                    onClick={() => openEditSite(s)}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded"
                  >
                    تعديل
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Audit Log */}
      {tab === 'audit' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3 relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-6 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="بحث في سجل التدقيق باسم المستخدم أو العملية أو القسم..."
              className="w-full pr-9 pl-3 py-1.5 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-[60vh]">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                  <tr>
                    <th className="px-4 py-3 font-semibold">التاريخ والوقت</th>
                    <th className="px-4 py-3 font-semibold">المستخدم</th>
                    <th className="px-4 py-3 font-semibold">القسم</th>
                    <th className="px-4 py-3 font-semibold">العملية</th>
                    <th className="px-4 py-3 font-semibold">الموقع</th>
                    <th className="px-4 py-3 font-semibold">التفاصيل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAudit.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 font-mono text-[11px] whitespace-nowrap">{formatTimestamp(l.createdAt)}</td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{l.userName}</td>
                      <td className="px-4 py-2.5 text-slate-600">{l.module}</td>
                      <td className="px-4 py-2.5 font-semibold text-teal-800">{l.action}</td>
                      <td className="px-4 py-2.5">{siteName(l.siteId)}</td>
                      <td className="px-4 py-2.5 max-w-md text-slate-700">{l.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Backup & Restore */}
      {tab === 'backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">تصدير نسخة احتياطية كاملة</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              تصدير جميع سجلات الأجهزة والبلاغات والشبكات والكاميرات والبصمة والتيار الخفيف وUPS والمخزون والصيانة الوقائية والمستندات.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={handleExportJsonBackup}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg"
              >
                <Download className="w-4 h-4" />
                <span>تنزيل نسخة احتياطية (JSON)</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleExportFullExcelBackup}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg"
              >
                <Download className="w-4 h-4 text-emerald-700" />
                <span>تصدير Excel شامل</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">استعادة البيانات من نسخة JSON</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              اختر ملف نسخة احتياطية بصيغة JSON لاستعادة السجلات إلى قاعدة البيانات المركزية بأمان.
            </p>
            <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{busy ? 'جارٍ الاستعادة...' : 'اختيار ملف JSON للاستعادة'}</span>
              <input type="file" accept="application/json,.json" disabled={busy} onChange={handleRestoreJsonBackup} className="hidden" />
            </label>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      <Modal open={Boolean(editUser)} onClose={() => setEditUser(null)} title={`تعديل صلاحيات: ${editUser?.displayName || ''}`}>
        {editUser && (
          <form onSubmit={handleSaveUser} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الدور</label>
                <select
                  value={uRole}
                  onChange={(e) => {
                    const nextRole = e.target.value as UserRole;
                    setURole(nextRole);
                    if (nextRole === 'info_center' || nextRole === 'admin') {
                      setUSite('all');
                    } else if ((nextRole === 'site_manager' || nextRole === 'user') && uSite === 'all') {
                      setUSite(sites.find((s) => s.isActive)?.id || 'abu_karim');
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(ROLE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الوحدة / النطاق المعين</label>
                <select value={uSite} onChange={(e) => setUSite(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                  {(uRole === 'admin' || uRole === 'info_center' || uRole === 'it_officer') && (
                    <option value="all">جميع الوحدات والمراكز (الإدارة المركزية)</option>
                  )}
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>{s.nameAr}</option>
                  ))}
                </select>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
              {uRole === 'info_center'
                ? 'مركز معلومات الإدارة: يطّلع على جميع بيانات الوحدات والمراكز ويصدر التقارير الرسمية والمذكرات دون صلاحية تعديل بيانات التشغيل.'
                : uRole === 'it_officer' && uSite !== 'all'
                ? 'مسؤول تكنولوجيا المعلومات للوحدة: يسجل بيانات وحدته وتقاريرها ومذكراتها فقط مع عزل تام عن باقي الوحدات.'
                : uRole === 'admin'
                ? 'مدير النظام: صلاحية كاملة لإدارة المستخدمين والوحدات والنسخ الاحتياطي وكافة الأقسام.'
                : 'يتم تقييد الوصول وفق الوحدة المعينة لهذا الحساب.'}
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">القسم</label>
              <input type="text" value={uDept} onChange={(e) => setUDept(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="flex flex-col gap-2 text-xs font-semibold text-slate-800">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={uActive} onChange={(e) => setUActive(e.target.checked)} />
                <span>الحساب نشط ومسموح له بالدخول</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={uCctv} onChange={(e) => setUCctv(e.target.checked)} />
                <span>مخول بالوصول إلى منظومة الكاميرات والمراقبة CCTV</span>
              </label>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setEditUser(null)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
              <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">حفظ الصلاحيات</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Add / Edit Site Modal */}
      <Modal
        open={siteOpen}
        onClose={() => setSiteOpen(false)}
        title={editingSite ? `تعديل بيانات: ${editingSite.nameAr}` : 'إضافة وحدة أو مركز أو إدارة جديدة'}
      >
        <form onSubmit={handleSaveSite} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">المعرف البرمجي (بالإنجليزية) *</label>
              <input
                type="text"
                required
                disabled={Boolean(editingSite)}
                value={sId}
                onChange={(e) => setSId(e.target.value)}
                placeholder="unit_example"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">كود المنشأة المختصر *</label>
              <input type="text" required value={sCode} onChange={(e) => setSCode(sanitizeCode(e.target.value, 16))} placeholder="EX" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تصنيف المنشأة *</label>
              <select value={sType} onChange={(e) => setSType(e.target.value as SiteType)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {Object.entries(SITE_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الجهة / الإدارة التابع لها</label>
              <input type="text" value={sDirectorate} onChange={(e) => setSDirectorate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">اسم المنشأة بالعربية *</label>
            <input type="text" required value={sNameAr} onChange={(e) => setSNameAr(e.target.value)} placeholder="مثال: وحدة طب أسرة صنبو" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الاسم بالإنجليزية</label>
              <input type="text" value={sNameEn} onChange={(e) => setSNameEn(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">العنوان / النطاق الجغرافي</label>
              <input type="text" value={sAddress} onChange={(e) => setSAddress(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          {editingSite && (
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <input type="checkbox" checked={sActive} onChange={(e) => setSActive(e.target.checked)} />
              <span>المنشأة نشطة وتظهر في قوائم الاختيار والتسجيل</span>
            </label>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setSiteOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">
              {editingSite ? 'حفظ التعديلات' : 'إضافة المنشأة'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create User Modal (System Admin Only) */}
      <Modal
        open={createUserOpen}
        onClose={() => setCreateUserOpen(false)}
        title="إنشاء حساب مستخدم جديد (Email / Password)"
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الاسم الكامل *</label>
              <input
                type="text"
                required
                value={nuName}
                onChange={(e) => setNuName(e.target.value)}
                placeholder="مثال: م. محمد عبد الله"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">البريد الإلكتروني *</label>
              <input
                type="email"
                required
                dir="ltr"
                value={nuEmail}
                onChange={(e) => setNuEmail(e.target.value)}
                placeholder="user@dairout-it.org"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">كلمة المرور المبدئية *</label>
              <input
                type="password"
                required
                minLength={6}
                dir="ltr"
                value={nuPassword}
                onChange={(e) => setNuPassword(e.target.value)}
                placeholder="6 أحرف على الأقل"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">رقم الهاتف</label>
              <input
                type="text"
                dir="ltr"
                value={nuPhone}
                onChange={(e) => setNuPhone(e.target.value)}
                placeholder="01xxxxxxxxx"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الدور والصلاحية *</label>
              <select
                value={nuRole}
                onChange={(e) => {
                  const nextRole = e.target.value as UserRole;
                  setNuRole(nextRole);
                  if (nextRole === 'info_center' || nextRole === 'admin') {
                    setNuSite('all');
                  } else if ((nextRole === 'site_manager' || nextRole === 'user') && nuSite === 'all') {
                    setNuSite(sites.find((s) => s.isActive)?.id || 'abu_karim');
                  }
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {Object.entries(ROLE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الوحدة الصحية / النطاق *</label>
              <select
                value={nuSite}
                onChange={(e) => setNuSite(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {(nuRole === 'admin' || nuRole === 'info_center' || nuRole === 'it_officer') && (
                  <option value="all">جميع الوحدات والمراكز (الإدارة المركزية)</option>
                )}
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>{s.nameAr}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">القسم / التخصص</label>
            <input
              type="text"
              value={nuDept}
              onChange={(e) => setNuDept(e.target.value)}
              placeholder="مثال: تكنولوجيا المعلومات / الإدارة"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <input type="checkbox" checked={nuCctv} onChange={(e) => setNuCctv(e.target.checked)} />
            <span>منح صلاحية الوصول إلى منظومة الكاميرات والمراقبة CCTV</span>
          </label>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setCreateUserOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg">
              {busy ? 'جارٍ الإنشاء...' : 'إنشاء الحساب وحفظ الصلاحيات'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
