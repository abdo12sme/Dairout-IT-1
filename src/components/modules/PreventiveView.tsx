import React, { useMemo, useState } from 'react';
import {
  CalendarCheck,
  Plus,
  CheckCircle2,
  Edit3,
  Trash2,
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
  PREVENTIVE_FREQ_LABELS,
  PreventiveFrequency,
  PreventiveTask,
} from '../../types';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
  StatusIndicator,
} from '../ui/SharedUI';

export function PreventiveView() {
  const { userProfile, sites, selectedSite, canManageTech, isAdmin } = useAuth();
  const { preventiveTasks, siteName } = useData();

  const [freqFilter, setFreqFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [busy, setBusy] = useState(false);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<PreventiveTask | null>(null);
  const [pSite, setPSite] = useState('abu_karim');
  const [pFreq, setPFreq] = useState<PreventiveFrequency>('monthly');
  const [pTarget, setPTarget] = useState('');
  const [pDue, setPDue] = useState(todayIsoDate());
  const [pChecklist, setPChecklist] = useState('');
  const [pNotes, setPNotes] = useState('');

  // Execute modal
  const [execTask, setExecTask] = useState<PreventiveTask | null>(null);
  const [eResult, setEResult] = useState('');
  const [eExecutor, setEExecutor] = useState('');
  const [eDate, setEDate] = useState(todayIsoDate());
  const [eNext, setENext] = useState('');
  const [eNotes, setENotes] = useState('');

  const [delTarget, setDelTarget] = useState<PreventiveTask | null>(null);

  const today = todayIsoDate();

  const filteredTasks = useMemo(() => {
    return preventiveTasks.filter((t) => {
      if (freqFilter !== 'all' && t.frequency !== freqFilter) return false;
      const effectiveStatus = t.status !== 'completed' && t.dueDate < today ? 'overdue' : t.status;
      if (statusFilter !== 'all' && effectiveStatus !== statusFilter) return false;
      return true;
    });
  }, [preventiveTasks, freqFilter, statusFilter, today]);

  const defaultSite =
    selectedSite !== 'all'
      ? selectedSite
      : userProfile?.assignedSite && userProfile.assignedSite !== 'all'
      ? userProfile.assignedSite
      : 'abu_karim';

  const openCreate = () => {
    setEditing(null);
    setPSite(defaultSite);
    setPFreq('monthly');
    setPTarget('');
    setPDue(todayIsoDate());
    setPChecklist('');
    setPNotes('');
    setOpen(true);
  };

  const openEdit = (t: PreventiveTask) => {
    setEditing(t);
    setPSite(t.siteId);
    setPFreq(t.frequency);
    setPTarget(t.targetName);
    setPDue(t.dueDate);
    setPChecklist(t.checklistItems || '');
    setPNotes(t.notes || '');
    setOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setBusy(true);
    const payload = {
      siteId: pSite,
      frequency: pFreq,
      targetName: clampString(pTarget, 160),
      dueDate: clampString(pDue, 32),
      checklistItems: clampString(pChecklist, 1200),
      status: editing ? editing.status : ('pending' as const),
      notes: clampString(pNotes, 800),
      updatedAt: serverTimestamp(),
    };
    try {
      if (editing) {
        await updateDoc(doc(db, 'preventiveTasks', editing.id), payload);
      } else {
        const id = generateDocId('pm');
        await setDoc(doc(db, 'preventiveTasks', id), {
          ...payload,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
        });
      }
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: editing ? 'تعديل مهمة صيانة وقائية' : 'إضافة مهمة صيانة وقائية',
        module: 'الصيانة الوقائية',
        details: `${PREVENTIVE_FREQ_LABELS[pFreq]} - ${payload.targetName}`,
        siteId: pSite,
      });
      setOpen(false);
    } catch (err) {
      handleFirestoreError(err, editing ? OperationType.UPDATE : OperationType.CREATE, 'preventiveTasks');
    } finally {
      setBusy(false);
    }
  };

  const openExecModal = (t: PreventiveTask) => {
    setExecTask(t);
    setEResult(t.checkResult || 'تم الفحص والتشغيل سليم');
    setEExecutor(userProfile?.displayName || '');
    setEDate(todayIsoDate());
    setENext(t.nextCheckDate || '');
    setENotes(t.notes || '');
  };

  const handleExecuteTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!execTask || !userProfile) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'preventiveTasks', execTask.id), {
        status: 'completed',
        checkResult: clampString(eResult, 600),
        executorName: clampString(eExecutor, 120),
        executedDate: clampString(eDate, 32),
        nextCheckDate: clampString(eNext, 32),
        notes: clampString(eNotes, 800),
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'تنفيذ صيانة وقائية',
        module: 'الصيانة الوقائية',
        targetId: execTask.id,
        details: `${execTask.targetName}: ${eResult}`,
        siteId: execTask.siteId,
      });
      setExecTask(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `preventiveTasks/${execTask.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!delTarget || !userProfile) return;
    try {
      await deleteDoc(doc(db, 'preventiveTasks', delTarget.id));
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'حذف مهمة صيانة وقائية',
        module: 'الصيانة الوقائية',
        details: delTarget.targetName,
        siteId: delTarget.siteId,
      });
      setDelTarget(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `preventiveTasks/${delTarget.id}`);
    }
  };

  const handleExport = () => {
    exportRowsToExcel({
      filename: `preventive_maintenance_${todayIsoDate()}`,
      sheetName: 'الصيانة الوقائية',
      columns: [
        { key: 'targetName', label: 'النظام / الجهاز' },
        { key: 'siteLabel', label: 'الموقع' },
        { key: 'freqLabel', label: 'الدورية' },
        { key: 'dueDate', label: 'تاريخ الاستحقاق' },
        { key: 'checklistItems', label: 'بنود الفحص' },
        { key: 'checkResult', label: 'نتيجة الفحص' },
        { key: 'executorName', label: 'المنفذ' },
        { key: 'executedDate', label: 'تاريخ التنفيذ' },
        { key: 'nextCheckDate', label: 'الفحص التالي' },
      ],
      rows: filteredTasks.map((t) => ({
        ...t,
        siteLabel: siteName(t.siteId),
        freqLabel: PREVENTIVE_FREQ_LABELS[t.frequency],
      })),
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="تقويم الصيانة الوقائية والدورية"
        description="تنظيم ومتابعة الفحوص اليومية والأسبوعية والشهرية وربع السنوية والسنوية"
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
                <span>جدولة مهمة صيانة</span>
              </button>
            )}
          </>
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setFreqFilter('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md ${freqFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
          >
            الكل
          </button>
          {Object.entries(PREVENTIVE_FREQ_LABELS).map(([k, v]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFreqFilter(k)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md ${freqFilter === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              {v}
            </button>
          ))}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white mr-auto"
        >
          <option value="all">كل الحالات</option>
          <option value="pending">قيد الانتظار</option>
          <option value="overdue">متأخرة</option>
          <option value="completed">منفذة</option>
        </select>
      </div>

      {filteredTasks.length === 0 ? (
        <EmptyState
          icon={CalendarCheck}
          title="لا توجد مهام صيانة وقائية مجدولة"
          description="أنشئ جدول الصيانة الوقائية اليومي والأسبوعي والشهري والربع سنوي والسنوي."
          actionLabel={canManageTech ? 'إضافة مهمة صيانة' : undefined}
          onAction={canManageTech ? openCreate : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">النظام / الجهاز</th>
                  <th className="px-4 py-3 font-semibold">الموقع والدورية</th>
                  <th className="px-4 py-3 font-semibold">تاريخ الاستحقاق</th>
                  <th className="px-4 py-3 font-semibold">بنود الفحص والنتيجة</th>
                  <th className="px-4 py-3 font-semibold">التنفيذ والفحص التالي</th>
                  <th className="px-4 py-3 font-semibold">الحالة</th>
                  <th className="px-4 py-3 font-semibold">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTasks.map((t) => {
                  const isOverdue = t.status !== 'completed' && t.dueDate < today;
                  return (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-slate-900">{t.targetName}</td>
                      <td className="px-4 py-3">
                        <div>{siteName(t.siteId)}</div>
                        <div className="text-[11px] text-teal-800 font-semibold">{PREVENTIVE_FREQ_LABELS[t.frequency]}</div>
                      </td>
                      <td className="px-4 py-3 font-mono">{t.dueDate}</td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="text-slate-700">{t.checklistItems || '—'}</div>
                        {t.checkResult && <div className="text-[11px] text-emerald-700 mt-0.5">النتيجة: {t.checkResult}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <div>{t.executorName || '—'}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {t.executedDate ? `نُفذت: ${t.executedDate}` : ''}
                          {t.nextCheckDate ? ` · التالي: ${t.nextCheckDate}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusIndicator
                          tone={t.status === 'completed' ? 'success' : isOverdue ? 'danger' : 'warning'}
                          label={t.status === 'completed' ? 'منفذة' : isOverdue ? 'متأخرة' : 'مستحقة'}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {canManageTech && t.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => openExecModal(t)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-teal-50 text-teal-800 hover:bg-teal-100 rounded text-[11px] font-semibold whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>تنفيذ</span>
                            </button>
                          )}
                          {canManageTech && (
                            <button type="button" onClick={() => openEdit(t)} className="p-1.5 text-slate-500 hover:text-teal-700 rounded-md">
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {isAdmin && (
                            <button type="button" onClick={() => setDelTarget(t)} className="p-1.5 text-slate-500 hover:text-red-700 rounded-md">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add/Edit Task Modal */}
      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'تعديل مهمة صيانة' : 'جدولة مهمة صيانة وقائية'}>
        <form onSubmit={handleSaveTask} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموقع *</label>
              <select
                value={pSite}
                onChange={(e) => setPSite(e.target.value)}
                disabled={Boolean(userProfile?.assignedSite !== 'all' && !isAdmin)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {sites.filter((s) => s.isActive).map((s) => (
                  <option key={s.id} value={s.id}>{s.nameAr}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الدورية *</label>
              <select value={pFreq} onChange={(e) => setPFreq(e.target.value as PreventiveFrequency)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {Object.entries(PREVENTIVE_FREQ_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ الاستحقاق *</label>
              <input type="date" required value={pDue} onChange={(e) => setPDue(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">اسم النظام أو الجهاز *</label>
            <input type="text" required value={pTarget} onChange={(e) => setPTarget(e.target.value)} placeholder="فحص الراك الرئيسي وأجهزة UPS" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">قائمة بنود الفحص</label>
            <textarea rows={3} value={pChecklist} onChange={(e) => setPChecklist(e.target.value)} placeholder="1. فحص التهوية والحرارة 2. مراجعة الكابلات 3. التأكد من مؤشرات الطاقة..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">ملاحظات</label>
            <input type="text" value={pNotes} onChange={(e) => setPNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">حفظ</button>
          </div>
        </form>
      </Modal>

      {/* Execute Modal */}
      <Modal open={Boolean(execTask)} onClose={() => setExecTask(null)} title={`توثيق تنفيذ الصيانة: ${execTask?.targetName || ''}`}>
        {execTask && (
          <form onSubmit={handleExecuteTask} className="space-y-4">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
              <strong>بنود الفحص:</strong> {execTask.checklistItems || 'فحص عام'}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">نتيجة الفحص *</label>
              <textarea required rows={2} value={eResult} onChange={(e) => setEResult(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">اسم المنفذ *</label>
                <input type="text" required value={eExecutor} onChange={(e) => setEExecutor(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ التنفيذ *</label>
                <input type="date" required value={eDate} onChange={(e) => setEDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">موعد الفحص التالي</label>
                <input type="date" value={eNext} onChange={(e) => setENext(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ملاحظات</label>
              <input type="text" value={eNotes} onChange={(e) => setENotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setExecTask(null)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
              <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">اعتماد التنفيذ</button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(delTarget)}
        title="حذف مهمة صيانة"
        message={`هل تريد حذف المهمة (${delTarget?.targetName})؟`}
        onConfirm={handleDelete}
        onCancel={() => setDelTarget(null)}
      />
    </div>
  );
}
