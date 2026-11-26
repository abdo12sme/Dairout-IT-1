import React, { useMemo, useState } from 'react';
import {
  BatteryCharging,
  Plus,
  Edit3,
  Trash2,
  AlertTriangle,
  FileSpreadsheet,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { recordAuditLog } from '../../lib/audit';
import { exportRowsToExcel } from '../../lib/exportUtils';
import { clampString, generateDocId, todayIsoDate } from '../../lib/validation';
import { UpsUnit } from '../../types';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
  StatusIndicator,
} from '../ui/SharedUI';

export function UpsView() {
  const { userProfile, sites, selectedSite, canManageTech, isAdmin } = useAuth();
  const { upsUnits, siteName, siteCode } = useData();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<UpsUnit | null>(null);
  const [delTarget, setDelTarget] = useState<UpsUnit | null>(null);
  const [busy, setBusy] = useState(false);

  const [uSite, setUSite] = useState('abu_karim');
  const [uCode, setUCode] = useState('');
  const [uName, setUName] = useState('');
  const [uBrand, setUBrand] = useState('');
  const [uModel, setUModel] = useState('');
  const [uCap, setUCap] = useState('');
  const [uConnected, setUConnected] = useState('');
  const [uOp, setUOp] = useState<UpsUnit['operationalStatus']>('operational');
  const [uBat, setUBat] = useState<UpsUnit['batteryStatus']>('healthy');
  const [uLastTest, setULastTest] = useState(todayIsoDate());
  const [uRuntime, setURuntime] = useState('');
  const [uLastMaint, setULastMaint] = useState(todayIsoDate());
  const [uNextMaint, setUNextMaint] = useState('');
  const [uSpecialist, setUSpecialist] = useState(false);
  const [uNotes, setUNotes] = useState('');

  const today = todayIsoDate();

  const alertUnits = useMemo(
    () =>
      upsUnits.filter(
        (u) =>
          u.operationalStatus !== 'operational' ||
          u.batteryStatus !== 'healthy' ||
          u.needsSpecialist ||
          (u.nextMaintenanceDate && u.nextMaintenanceDate <= today)
      ),
    [upsUnits, today]
  );

  const defaultSite =
    selectedSite !== 'all'
      ? selectedSite
      : userProfile?.assignedSite && userProfile.assignedSite !== 'all'
      ? userProfile.assignedSite
      : 'abu_karim';

  const openCreate = () => {
    setEditing(null);
    setUSite(defaultSite);
    setUCode(`UPS-${siteCode(defaultSite)}-${String(upsUnits.length + 1).padStart(3, '0')}`);
    setUName('');
    setUBrand('');
    setUModel('');
    setUCap('');
    setUConnected('');
    setUOp('operational');
    setUBat('healthy');
    setULastTest(todayIsoDate());
    setURuntime('');
    setULastMaint(todayIsoDate());
    setUNextMaint('');
    setUSpecialist(false);
    setUNotes('');
    setOpen(true);
  };

  const openEdit = (u: UpsUnit) => {
    setEditing(u);
    setUSite(u.siteId);
    setUCode(u.upsCode);
    setUName(u.name);
    setUBrand(u.brand || '');
    setUModel(u.model || '');
    setUCap(u.capacityVaW);
    setUConnected(u.connectedDevices || '');
    setUOp(u.operationalStatus);
    setUBat(u.batteryStatus);
    setULastTest(u.lastTestDate || '');
    setURuntime(u.runtimeMinutes ? String(u.runtimeMinutes) : '');
    setULastMaint(u.lastMaintenanceDate || '');
    setUNextMaint(u.nextMaintenanceDate || '');
    setUSpecialist(u.needsSpecialist);
    setUNotes(u.notes || '');
    setOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setBusy(true);
    const payload = {
      siteId: uSite,
      upsCode: clampString(uCode, 64),
      name: clampString(uName, 150),
      brand: clampString(uBrand, 80),
      model: clampString(uModel, 100),
      capacityVaW: clampString(uCap, 64),
      connectedDevices: clampString(uConnected, 400),
      operationalStatus: uOp,
      batteryStatus: uBat,
      lastTestDate: clampString(uLastTest, 32),
      runtimeMinutes: uRuntime ? Math.max(0, Number(uRuntime)) : 0,
      lastMaintenanceDate: clampString(uLastMaint, 32),
      nextMaintenanceDate: clampString(uNextMaint, 32),
      needsSpecialist: uSpecialist,
      notes: clampString(uNotes, 800),
      updatedAt: serverTimestamp(),
    };
    try {
      if (editing) {
        await updateDoc(doc(db, 'upsUnits', editing.id), payload);
      } else {
        const id = generateDocId('ups');
        await setDoc(doc(db, 'upsUnits', id), {
          ...payload,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
        });
      }
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: editing ? 'تعديل وحدة UPS' : 'إضافة وحدة UPS',
        module: 'أجهزة UPS',
        details: `${payload.upsCode} - ${payload.name}`,
        siteId: uSite,
      });
      setOpen(false);
    } catch (err) {
      handleFirestoreError(err, editing ? OperationType.UPDATE : OperationType.CREATE, 'upsUnits');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!delTarget || !userProfile) return;
    try {
      await deleteDoc(doc(db, 'upsUnits', delTarget.id));
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'حذف وحدة UPS',
        module: 'أجهزة UPS',
        details: delTarget.upsCode,
        siteId: delTarget.siteId,
      });
      setDelTarget(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `upsUnits/${delTarget.id}`);
    }
  };

  const handleExport = () => {
    exportRowsToExcel({
      filename: `ups_units_${todayIsoDate()}`,
      sheetName: 'أجهزة UPS',
      columns: [
        { key: 'upsCode', label: 'الكود' },
        { key: 'name', label: 'الاسم' },
        { key: 'siteLabel', label: 'الموقع' },
        { key: 'brand', label: 'الماركة' },
        { key: 'model', label: 'الموديل' },
        { key: 'capacityVaW', label: 'القدرة VA/W' },
        { key: 'connectedDevices', label: 'الأجهزة المتصلة' },
        { key: 'operationalStatus', label: 'حالة التشغيل' },
        { key: 'batteryStatus', label: 'حالة البطاريات' },
        { key: 'runtimeMinutes', label: 'مدة التشغيل بالاختبار (دقيقة)' },
        { key: 'nextMaintenanceDate', label: 'الصيانة القادمة' },
      ],
      rows: upsUnits.map((u) => ({ ...u, siteLabel: siteName(u.siteId) })),
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="إدارة أجهزة UPS ومصادر الطاقة الاحتياطية"
        description="متابعة القدرة والبطاريات واختبارات التشغيل ومواعيد الصيانة الدورية"
        actions={
          <>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>تصدير Excel</span>
            </button>
            {canManageTech && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة وحدة UPS</span>
              </button>
            )}
          </>
        }
      />

      {alertUnits.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-amber-900">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <p className="font-bold">تنبيهات وحدات الطاقة الاحتياطية ({alertUnits.length} وحدة)</p>
            <p>
              يوجد وحدات بها ضعف بطارية، توقف، موعد صيانة مستحق، أو تحتاج لفني متخصص:{' '}
              {alertUnits.map((u) => u.upsCode).join('، ')}
            </p>
          </div>
        </div>
      )}

      {upsUnits.length === 0 ? (
        <EmptyState
          icon={BatteryCharging}
          title="لا توجد أجهزة UPS مسجلة"
          description="أضف وحدات الطاقة الاحتياطية الخاصة بالراك أو الكاميرات أو الأجهزة الحساسة."
          actionLabel={canManageTech ? 'إضافة وحدة UPS' : undefined}
          onAction={canManageTech ? openCreate : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">الكود والاسم</th>
                  <th className="px-4 py-3 font-semibold">الموقع والقدرة</th>
                  <th className="px-4 py-3 font-semibold">الأجهزة المتصلة</th>
                  <th className="px-4 py-3 font-semibold">التشغيل والبطارية</th>
                  <th className="px-4 py-3 font-semibold">آخر اختبار ومدة التشغيل</th>
                  <th className="px-4 py-3 font-semibold">الصيانة القادمة</th>
                  <th className="px-4 py-3 font-semibold">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {upsUnits.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-teal-800">{u.upsCode}</div>
                      <div className="font-bold text-slate-900">{u.name}</div>
                      <div className="text-[11px] text-slate-500">{[u.brand, u.model].filter(Boolean).join(' · ') || '—'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{siteName(u.siteId)}</div>
                      <div className="font-mono text-slate-700 font-semibold">{u.capacityVaW}</div>
                    </td>
                    <td className="px-4 py-3 max-w-xs text-slate-700">{u.connectedDevices || '—'}</td>
                    <td className="px-4 py-3 space-y-1">
                      <div>
                        <StatusIndicator
                          tone={u.operationalStatus === 'operational' ? 'success' : u.operationalStatus === 'warning' ? 'warning' : 'danger'}
                          label={u.operationalStatus === 'operational' ? 'يعمل' : u.operationalStatus === 'warning' ? 'تحذير' : 'متوقف'}
                        />
                      </div>
                      <div>
                        <StatusIndicator
                          tone={u.batteryStatus === 'healthy' ? 'success' : u.batteryStatus === 'weak' ? 'warning' : 'danger'}
                          label={u.batteryStatus === 'healthy' ? 'بطارية سليمة' : u.batteryStatus === 'weak' ? 'بطارية ضعيفة' : 'تغيير فوري'}
                        />
                      </div>
                      {u.needsSpecialist && (
                        <div className="text-[11px] text-red-700 font-semibold">يحتاج فني متخصص</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      <div>{u.lastTestDate || '—'}</div>
                      <div className="text-slate-500">{u.runtimeMinutes ? `${u.runtimeMinutes} دقيقة` : '—'}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      <span className={u.nextMaintenanceDate && u.nextMaintenanceDate <= today ? 'text-red-700 font-bold' : 'text-slate-700'}>
                        {u.nextMaintenanceDate || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        {canManageTech && (
                          <button type="button" onClick={() => openEdit(u)} className="p-1.5 text-slate-500 hover:text-teal-700 rounded-md">
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        {isAdmin && (
                          <button type="button" onClick={() => setDelTarget(u)} className="p-1.5 text-slate-500 hover:text-red-700 rounded-md">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? `تعديل ${editing.upsCode}` : 'إضافة وحدة UPS'} wide>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموقع *</label>
              <select
                value={uSite}
                onChange={(e) => setUSite(e.target.value)}
                disabled={Boolean(userProfile?.assignedSite !== 'all' && !isAdmin)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {sites.filter((s) => s.isActive).map((s) => (
                  <option key={s.id} value={s.id}>{s.nameAr}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">كود الجهاز *</label>
              <input type="text" required value={uCode} onChange={(e) => setUCode(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الاسم / الموقع الداخلي *</label>
              <input type="text" required value={uName} onChange={(e) => setUName(e.target.value)} placeholder="UPS راك الشبكة الرئيسي" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الماركة</label>
              <input type="text" value={uBrand} onChange={(e) => setUBrand(e.target.value)} placeholder="APC / Eaton..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموديل</label>
              <input type="text" value={uModel} onChange={(e) => setUModel(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">القدرة VA/W *</label>
              <input type="text" required value={uCap} onChange={(e) => setUCap(e.target.value)} placeholder="1500VA / 900W" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">الأجهزة المتصلة</label>
            <input type="text" value={uConnected} onChange={(e) => setUConnected(e.target.value)} placeholder="راوتر، سويتش رئيسي، جهاز NVR" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">حالة التشغيل</label>
              <select value={uOp} onChange={(e) => setUOp(e.target.value as typeof uOp)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="operational">يعمل</option>
                <option value="warning">تحذير</option>
                <option value="stopped">متوقف</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">حالة البطاريات</label>
              <select value={uBat} onChange={(e) => setUBat(e.target.value as typeof uBat)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="healthy">سليمة</option>
                <option value="weak">ضعيفة</option>
                <option value="replace_immediately">تحتاج تغيير فوري</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ آخر اختبار</label>
              <input type="date" value={uLastTest} onChange={(e) => setULastTest(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">مدة التشغيل بالاختبار (دقيقة)</label>
              <input type="number" min={0} value={uRuntime} onChange={(e) => setURuntime(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ الصيانة</label>
              <input type="date" value={uLastMaint} onChange={(e) => setULastMaint(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">موعد الصيانة القادمة</label>
              <input type="date" value={uNextMaint} onChange={(e) => setUNextMaint(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 pt-5">
              <input type="checkbox" checked={uSpecialist} onChange={(e) => setUSpecialist(e.target.checked)} />
              <span>ملاحظات تحتاج فني متخصص</span>
            </label>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">الملاحظات</label>
            <textarea rows={2} value={uNotes} onChange={(e) => setUNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">حفظ</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(delTarget)}
        title="حذف وحدة UPS"
        message={`هل تريد حذف الوحدة ${delTarget?.upsCode}؟`}
        onConfirm={handleDelete}
        onCancel={() => setDelTarget(null)}
      />
    </div>
  );
}
