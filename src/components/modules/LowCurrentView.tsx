import React, { useState } from 'react';
import {
  Zap,
  Plus,
  Edit3,
  Trash2,
  ClipboardList,
  Info,
  FileSpreadsheet,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { recordAuditLog } from '../../lib/audit';
import { exportRowsToExcel } from '../../lib/exportUtils';
import { clampString, generateDocId, todayIsoDate } from '../../lib/validation';
import {
  LOW_CURRENT_CATEGORY_LABELS,
  LowCurrentCategory,
  LowCurrentSystem,
} from '../../types';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
  StatusIndicator,
} from '../ui/SharedUI';

const OP_STATUS_LABELS: Record<LowCurrentSystem['operationalStatus'], string> = {
  operational: 'يعمل بكفاءة',
  partial: 'يعمل جزئياً',
  needs_inspection: 'يحتاج فحص',
  stopped: 'متوقف',
  referred: 'محال للجهة المختصة',
};

export function LowCurrentView() {
  const { userProfile, sites, selectedSite, canManageTech, isAdmin } = useAuth();
  const { lowCurrentSystems, lowCurrentInspections, siteName } = useData();

  const [tab, setTab] = useState<'systems' | 'inspections'>('systems');
  const [catFilter, setCatFilter] = useState('all');
  const [busy, setBusy] = useState(false);

  const [sysOpen, setSysOpen] = useState(false);
  const [editingSys, setEditingSys] = useState<LowCurrentSystem | null>(null);
  const [sSite, setSSite] = useState('abu_karim');
  const [sCat, setSCat] = useState<LowCurrentCategory>('fire_alarm');
  const [sName, setSName] = useState('');
  const [sComponents, setSComponents] = useState('');
  const [sQty, setSQty] = useState('1');
  const [sMaker, setSMaker] = useState('');
  const [sModel, setSModel] = useState('');
  const [sStatus, setSStatus] = useState<LowCurrentSystem['operationalStatus']>('operational');
  const [sLastInsp, setSLastInsp] = useState(todayIsoDate());
  const [sNextInsp, setSNextInsp] = useState('');
  const [sFaults, setSFaults] = useState('');
  const [sMaint, setSMaint] = useState('');
  const [sAuth, setSAuth] = useState('');
  const [sNeeds, setSNeeds] = useState('');
  const [sNotes, setSNotes] = useState('');

  const [inspOpen, setInspOpen] = useState(false);
  const [iSysId, setISysId] = useState('');
  const [iDate, setIDate] = useState(todayIsoDate());
  const [iNextDate, setINextDate] = useState('');
  const [iFindings, setIFindings] = useState('');
  const [iRefAuth, setIRefAuth] = useState('');
  const [iRefNum, setIRefNum] = useState('');
  const [iStatus, setIStatus] = useState<'ok' | 'needs_followup' | 'referred_specialist'>('ok');

  const [delSys, setDelSys] = useState<LowCurrentSystem | null>(null);

  const defaultSite =
    selectedSite !== 'all'
      ? selectedSite
      : userProfile?.assignedSite && userProfile.assignedSite !== 'all'
      ? userProfile.assignedSite
      : 'abu_karim';

  const filteredSystems =
    catFilter === 'all'
      ? lowCurrentSystems
      : lowCurrentSystems.filter((s) => s.systemCategory === catFilter);

  const openCreateSys = () => {
    setEditingSys(null);
    setSSite(defaultSite);
    setSCat('fire_alarm');
    setSName('');
    setSComponents('');
    setSQty('1');
    setSMaker('');
    setSModel('');
    setSStatus('operational');
    setSLastInsp(todayIsoDate());
    setSNextInsp('');
    setSFaults('');
    setSMaint('');
    setSAuth('');
    setSNeeds('');
    setSNotes('');
    setSysOpen(true);
  };

  const openEditSys = (s: LowCurrentSystem) => {
    setEditingSys(s);
    setSSite(s.siteId);
    setSCat(s.systemCategory);
    setSName(s.name);
    setSComponents(s.components || '');
    setSQty(String(s.quantity));
    setSMaker(s.manufacturer || '');
    setSModel(s.model || '');
    setSStatus(s.operationalStatus);
    setSLastInsp(s.lastInspectionDate || '');
    setSNextInsp(s.nextInspectionDate || '');
    setSFaults(s.faultsSummary || '');
    setSMaint(s.maintenanceSummary || '');
    setSAuth(s.responsibleAuthority || '');
    setSNeeds(s.needsAndRequests || '');
    setSNotes(s.notes || '');
    setSysOpen(true);
  };

  const handleSaveSys = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setBusy(true);
    const payload = {
      siteId: sSite,
      systemCategory: sCat,
      name: clampString(sName, 150),
      components: clampString(sComponents, 800),
      quantity: Math.max(0, Number(sQty) || 0),
      manufacturer: clampString(sMaker, 120),
      model: clampString(sModel, 120),
      operationalStatus: sStatus,
      lastInspectionDate: clampString(sLastInsp, 32),
      nextInspectionDate: clampString(sNextInsp, 32),
      faultsSummary: clampString(sFaults, 800),
      maintenanceSummary: clampString(sMaint, 800),
      responsibleAuthority: clampString(sAuth, 160),
      needsAndRequests: clampString(sNeeds, 800),
      notes: clampString(sNotes, 800),
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingSys) {
        await updateDoc(doc(db, 'lowCurrentSystems', editingSys.id), payload);
      } else {
        const id = generateDocId('lcs');
        await setDoc(doc(db, 'lowCurrentSystems', id), {
          ...payload,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
        });
      }
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: editingSys ? 'تعديل نظام تيار خفيف' : 'إضافة نظام تيار خفيف',
        module: 'التيار الخفيف',
        details: `${LOW_CURRENT_CATEGORY_LABELS[sCat]} - ${payload.name}`,
        siteId: sSite,
      });
      setSysOpen(false);
    } catch (err) {
      handleFirestoreError(err, editingSys ? OperationType.UPDATE : OperationType.CREATE, 'lowCurrentSystems');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveInsp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    const targetSys = lowCurrentSystems.find((s) => s.id === iSysId);
    if (!targetSys) return;
    setBusy(true);
    const id = generateDocId('lci');
    try {
      await setDoc(doc(db, 'lowCurrentInspections', id), {
        siteId: targetSys.siteId,
        systemId: targetSys.id,
        systemName: targetSys.name,
        systemCategory: targetSys.systemCategory,
        inspectionDate: clampString(iDate, 32),
        nextInspectionDate: clampString(iNextDate, 32),
        findings: clampString(iFindings, 1000),
        referredToAuthority: clampString(iRefAuth, 160),
        referralRef: clampString(iRefNum, 100),
        status: iStatus,
        inspectorName: clampString(userProfile.displayName, 120),
        createdBy: userProfile.uid,
        createdAt: serverTimestamp(),
      });
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'فحص / إحالة تيار خفيف',
        module: 'التيار الخفيف',
        targetId: id,
        details: `${targetSys.name}: ${iFindings}`,
        siteId: targetSys.siteId,
      });
      setInspOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `lowCurrentInspections/${id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSys = async () => {
    if (!delSys || !userProfile) return;
    try {
      await deleteDoc(doc(db, 'lowCurrentSystems', delSys.id));
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'حذف نظام تيار خفيف',
        module: 'التيار الخفيف',
        details: delSys.name,
        siteId: delSys.siteId,
      });
      setDelSys(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `lowCurrentSystems/${delSys.id}`);
    }
  };

  const handleExport = () => {
    exportRowsToExcel({
      filename: `low_current_systems_${todayIsoDate()}`,
      sheetName: 'أنظمة التيار الخفيف',
      columns: [
        { key: 'catLabel', label: 'النظام' },
        { key: 'name', label: 'الاسم' },
        { key: 'siteLabel', label: 'الموقع' },
        { key: 'components', label: 'المكونات' },
        { key: 'quantity', label: 'العدد' },
        { key: 'manufacturer', label: 'الشركة المصنعة' },
        { key: 'statusLabel', label: 'الحالة التشغيلية' },
        { key: 'lastInspectionDate', label: 'آخر فحص' },
        { key: 'nextInspectionDate', label: 'الفحص القادم' },
        { key: 'responsibleAuthority', label: 'الجهة المختصة' },
        { key: 'needsAndRequests', label: 'الاحتياجات' },
      ],
      rows: filteredSystems.map((s) => ({
        ...s,
        catLabel: LOW_CURRENT_CATEGORY_LABELS[s.systemCategory],
        siteLabel: siteName(s.siteId),
        statusLabel: OP_STATUS_LABELS[s.operationalStatus],
      })),
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="إدارة أنظمة التيار الخفيف (Low Current Systems)"
        description="CCTV، الشبكات، إنذار الحريق، الإذاعة الداخلية، الإنتركم، UPS، وأنظمة التيار الخفيف الأخرى"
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
              <>
                <button
                  type="button"
                  onClick={() => {
                    setISysId(lowCurrentSystems[0]?.id || '');
                    setIDate(todayIsoDate());
                    setINextDate('');
                    setIFindings('');
                    setIRefAuth('');
                    setIRefNum('');
                    setIStatus('ok');
                    setInspOpen(true);
                  }}
                  disabled={lowCurrentSystems.length === 0}
                  className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-teal-700 text-teal-800 text-xs font-semibold rounded-lg hover:bg-teal-50 disabled:opacity-50"
                >
                  <ClipboardList className="w-4 h-4" />
                  <span>توثيق فحص / إحالة</span>
                </button>
                <button
                  type="button"
                  onClick={openCreateSys}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة نظام تيار خفيف</span>
                </button>
              </>
            )}
          </>
        }
      />

      <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
        <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <span>
          تنويه فني مهم: توثيق الفحص والإحالة للجهات الفنية المختصة داخل النظام هو سجل متابعة إداري وتوثيقي، ولا يُعد بديلاً عن الاختبارات الفنية المعتمدة أو معاينات السلامة الرسمية (خصوصاً لأنظمة إنذار الحريق).
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('systems')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'systems' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
          >
            الأنظمة المسجلة ({filteredSystems.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('inspections')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'inspections' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
          >
            سجل المتابعة الدورية والإحالات ({lowCurrentInspections.length})
          </button>
        </div>

        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">كل أنظمة التيار الخفيف</option>
          {Object.entries(LOW_CURRENT_CATEGORY_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
      </div>

      {tab === 'systems' ? (
        filteredSystems.length === 0 ? (
          <EmptyState
            icon={Zap}
            title="لا توجد أنظمة تيار خفيف مسجلة"
            description="سجل أنظمة إنذار الحريق، الإذاعة الداخلية، الإنتركم، المراقبة، والشبكات."
            actionLabel={canManageTech ? 'إضافة نظام' : undefined}
            onAction={canManageTech ? openCreateSys : undefined}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">النظام والمكونات</th>
                    <th className="px-4 py-3 font-semibold">الموقع والعدد</th>
                    <th className="px-4 py-3 font-semibold">الشركة والموديل</th>
                    <th className="px-4 py-3 font-semibold">الحالة التشغيلية</th>
                    <th className="px-4 py-3 font-semibold">الفحص الأخير / القادم</th>
                    <th className="px-4 py-3 font-semibold">الجهة المختصة والاحتياجات</th>
                    <th className="px-4 py-3 font-semibold">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSystems.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 max-w-xs">
                        <div className="text-[11px] font-semibold text-teal-800">
                          {LOW_CURRENT_CATEGORY_LABELS[s.systemCategory]}
                        </div>
                        <div className="font-bold text-slate-900">{s.name}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{s.components || '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{siteName(s.siteId)}</div>
                        <div className="font-mono text-slate-500">العدد: {s.quantity}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {[s.manufacturer, s.model].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusIndicator
                          tone={
                            s.operationalStatus === 'operational'
                              ? 'success'
                              : s.operationalStatus === 'stopped'
                              ? 'danger'
                              : 'warning'
                          }
                          label={OP_STATUS_LABELS[s.operationalStatus]}
                        />
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        <div>آخر: {s.lastInspectionDate || '—'}</div>
                        <div className="text-slate-500">قادم: {s.nextInspectionDate || '—'}</div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="font-medium text-slate-800">{s.responsibleAuthority || '—'}</div>
                        {s.needsAndRequests && (
                          <div className="text-[11px] text-amber-700 mt-0.5">احتياج: {s.needsAndRequests}</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {canManageTech && (
                            <button type="button" onClick={() => openEditSys(s)} className="p-1.5 text-slate-500 hover:text-teal-700 rounded-md">
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {isAdmin && (
                            <button type="button" onClick={() => setDelSys(s)} className="p-1.5 text-slate-500 hover:text-red-700 rounded-md">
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
        )
      ) : lowCurrentInspections.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="لا توجد متابعات دورية أو إحالات مسجلة"
          description="وثق الفحوص الدورية وإحالات الأنظمة للجهات الفنية المختصة."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">التاريخ والموقع</th>
                  <th className="px-4 py-3 font-semibold">النظام</th>
                  <th className="px-4 py-3 font-semibold">نتائج الفحص والملاحظات</th>
                  <th className="px-4 py-3 font-semibold">الجهة المحال إليها</th>
                  <th className="px-4 py-3 font-semibold">القائم بالمتابعة</th>
                  <th className="px-4 py-3 font-semibold">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lowCurrentInspections.map((ins) => (
                  <tr key={ins.id}>
                    <td className="px-4 py-3">
                      <div className="font-mono">{ins.inspectionDate}</div>
                      <div className="text-[11px] text-slate-500">{siteName(ins.siteId)}</div>
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-900">{ins.systemName}</td>
                    <td className="px-4 py-3 max-w-xs">{ins.findings}</td>
                    <td className="px-4 py-3">
                      <div>{ins.referredToAuthority || '—'}</div>
                      {ins.referralRef && <div className="font-mono text-[11px] text-slate-500">مرجع: {ins.referralRef}</div>}
                    </td>
                    <td className="px-4 py-3">{ins.inspectorName}</td>
                    <td className="px-4 py-3">
                      <StatusIndicator
                        tone={ins.status === 'ok' ? 'success' : ins.status === 'needs_followup' ? 'warning' : 'info'}
                        label={ins.status === 'ok' ? 'مستقر' : ins.status === 'needs_followup' ? 'يحتاج متابعة' : 'محال لجهة مختصة'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* System Modal */}
      <Modal open={sysOpen} onClose={() => setSysOpen(false)} title={editingSys ? 'تعديل نظام تيار خفيف' : 'إضافة نظام تيار خفيف'} wide>
        <form onSubmit={handleSaveSys} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموقع *</label>
              <select
                value={sSite}
                onChange={(e) => setSSite(e.target.value)}
                disabled={Boolean(userProfile?.assignedSite !== 'all' && !isAdmin)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {sites.filter((s) => s.isActive).map((s) => (
                  <option key={s.id} value={s.id}>{s.nameAr}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">فئة النظام *</label>
              <select value={sCat} onChange={(e) => setSCat(e.target.value as LowCurrentCategory)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {Object.entries(LOW_CURRENT_CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">اسم النظام *</label>
              <input type="text" required value={sName} onChange={(e) => setSName(e.target.value)} placeholder="لوحة إنذار الحريق الرئيسية" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">العدد *</label>
              <input type="number" min={0} required value={sQty} onChange={(e) => setSQty(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الشركة المصنعة</label>
              <input type="text" value={sMaker} onChange={(e) => setSMaker(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموديل</label>
              <input type="text" value={sModel} onChange={(e) => setSModel(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الحالة التشغيلية *</label>
              <select value={sStatus} onChange={(e) => setSStatus(e.target.value as typeof sStatus)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {Object.entries(OP_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">المكونات التفصيلية</label>
            <textarea rows={2} value={sComponents} onChange={(e) => setSComponents(e.target.value)} placeholder="كواشف دخان، سارينة، كاسر زجاج، بطاريات..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ آخر فحص</label>
              <input type="date" value={sLastInsp} onChange={(e) => setSLastInsp(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">موعد الفحص القادم</label>
              <input type="date" value={sNextInsp} onChange={(e) => setSNextInsp(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الجهة المختصة</label>
              <input type="text" value={sAuth} onChange={(e) => setSAuth(e.target.value)} placeholder="إدارة الحماية المدنية / الصيانة المختصة" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الأعطال والصيانة المسجلة</label>
              <textarea rows={2} value={sFaults} onChange={(e) => setSFaults(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الاحتياجات والطلبات المرفوعة للإدارة</label>
              <textarea rows={2} value={sNeeds} onChange={(e) => setSNeeds(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setSysOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">حفظ</button>
          </div>
        </form>
      </Modal>

      {/* Inspection / Referral Modal */}
      <Modal open={inspOpen} onClose={() => setInspOpen(false)} title="توثيق فحص دوري / إحالة للجهة المختصة">
        <form onSubmit={handleSaveInsp} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">النظام *</label>
            <select value={iSysId} onChange={(e) => setISysId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {lowCurrentSystems.map((s) => (
                <option key={s.id} value={s.id}>{siteName(s.siteId)} — {s.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ الفحص *</label>
              <input type="date" required value={iDate} onChange={(e) => setIDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الفحص القادم</label>
              <input type="date" value={iNextDate} onChange={(e) => setINextDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">النتيجة *</label>
              <select value={iStatus} onChange={(e) => setIStatus(e.target.value as typeof iStatus)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="ok">مستقر</option>
                <option value="needs_followup">يحتاج متابعة</option>
                <option value="referred_specialist">إحالة لجهة فنية مختصة</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">نتائج المعاينة والملاحظات *</label>
            <textarea required rows={3} value={iFindings} onChange={(e) => setIFindings(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الجهة المحال إليها</label>
              <input type="text" value={iRefAuth} onChange={(e) => setIRefAuth(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">رقم الخطاب / الإحالة</label>
              <input type="text" value={iRefNum} onChange={(e) => setIRefNum(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setInspOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">حفظ التوثيق</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(delSys)}
        title="حذف نظام تيار خفيف"
        message={`هل تريد حذف النظام (${delSys?.name})؟`}
        onConfirm={handleDeleteSys}
        onCancel={() => setDelSys(null)}
      />
    </div>
  );
}
