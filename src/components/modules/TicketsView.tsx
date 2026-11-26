import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Wrench,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  Upload,
  Trash2,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { recordAuditLog } from '../../lib/audit';
import { exportRowsToExcel } from '../../lib/exportUtils';
import {
  BLUEPRINT_LIMITS,
  clampString,
  compressImageFile,
  formatTimestamp,
  generateDocId,
  generateTicketNumber,
  todayIsoDate,
} from '../../lib/validation';
import {
  ASSET_CATEGORY_LABELS,
  Ticket,
  TicketPriority,
  TicketStatus,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
} from '../../types';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
  StatusIndicator,
} from '../ui/SharedUI';

const STATUS_TONE: Record<TicketStatus, 'success' | 'warning' | 'danger' | 'neutral' | 'info'> = {
  new: 'info',
  open: 'warning',
  in_progress: 'info',
  awaiting_parts: 'warning',
  escalated: 'danger',
  resolved: 'success',
  closed: 'neutral',
};

const PRIORITY_TONE: Record<TicketPriority, 'success' | 'warning' | 'danger' | 'neutral' | 'info'> = {
  low: 'neutral',
  medium: 'info',
  high: 'warning',
  urgent: 'danger',
};

export function TicketsView() {
  const { userProfile, sites, selectedSite, canManageTech, isAdmin } = useAuth();
  const { tickets, assets, staffProfiles, siteName, siteCode } = useData();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [processTicket, setProcessTicket] = useState<Ticket | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Ticket | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Create Ticket Form
  const [cSiteId, setCSiteId] = useState(selectedSite === 'all' ? 'abu_karim' : selectedSite);
  const [cDept, setCDept] = useState('');
  const [cDeviceCategory, setCDeviceCategory] = useState('desktop');
  const [cAssetId, setCAssetId] = useState('');
  const [cProblem, setCProblem] = useState('');
  const [cPriority, setCPriority] = useState<TicketPriority>('medium');
  const [cDueAt, setCDueAt] = useState('');
  const [cAttachment, setCAttachment] = useState('');
  const [cAttachmentName, setCAttachmentName] = useState('');

  // Process / Close Ticket Form
  const [pStatus, setPStatus] = useState<TicketStatus>('in_progress');
  const [pAssignedTo, setPAssignedTo] = useState('');
  const [pRootCause, setPRootCause] = useState('');
  const [pInspectionSteps, setPInspectionSteps] = useState('');
  const [pActionTaken, setPActionTaken] = useState('');
  const [pPartsUsed, setPPartsUsed] = useState('');
  const [pRepairedAt, setPRepairedAt] = useState(todayIsoDate());
  const [pDuration, setPDuration] = useState('');
  const [pTechName, setPTechName] = useState('');
  const [pClosureNotes, setPClosureNotes] = useState('');

  const today = todayIsoDate();

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        t.ticketNumber.toLowerCase().includes(q) ||
        t.reporterName.toLowerCase().includes(q) ||
        t.problemDescription.toLowerCase().includes(q) ||
        (t.assetCode || '').toLowerCase().includes(q) ||
        (t.department || '').toLowerCase().includes(q)
      );
    });
  }, [tickets, search, statusFilter, priorityFilter]);

  const urgentOrOverdueCount = useMemo(
    () =>
      tickets.filter(
        (t) =>
          t.status !== 'resolved' &&
          t.status !== 'closed' &&
          (t.priority === 'urgent' || (t.dueAt && t.dueAt < today))
      ).length,
    [tickets, today]
  );

  const siteAssetsForCreate = useMemo(
    () => assets.filter((a) => a.siteId === cSiteId),
    [assets, cSiteId]
  );

  const openCreateModal = () => {
    const defSite =
      selectedSite !== 'all'
        ? selectedSite
        : userProfile?.assignedSite && userProfile.assignedSite !== 'all'
        ? userProfile.assignedSite
        : 'abu_karim';
    setCSiteId(defSite);
    setCDept(userProfile?.department || '');
    setCDeviceCategory('desktop');
    setCAssetId('');
    setCProblem('');
    setCPriority('medium');
    setCDueAt('');
    setCAttachment('');
    setCAttachmentName('');
    setErrorMsg('');
    setCreateOpen(true);
  };

  const handleAttachmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const dataUrl = await compressImageFile(file, 120000);
      setCAttachment(dataUrl);
      setCAttachmentName(file.name);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إرفاق الصورة');
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    if (cProblem.trim().length < 3) {
      setErrorMsg('يرجى كتابة وصف واضح للمشكلة (3 أحرف على الأقل).');
      return;
    }

    setBusy(true);
    setErrorMsg('');
    const linkedAsset = assets.find((a) => a.id === cAssetId);
    const id = generateDocId('tkt');
    const ticketNumber = generateTicketNumber(siteCode(cSiteId), tickets.length);

    try {
      await setDoc(doc(db, 'tickets', id), {
        ticketNumber,
        siteId: cSiteId,
        reporterId: userProfile.uid,
        reporterName: clampString(userProfile.displayName, 120),
        department: clampString(cDept, 120),
        deviceCategory: clampString(linkedAsset?.category || cDeviceCategory, 64),
        assetId: linkedAsset?.id || '',
        assetCode: linkedAsset?.assetCode || '',
        problemDescription: clampString(cProblem, BLUEPRINT_LIMITS.PROBLEM_DESC),
        priority: cPriority,
        status: 'new',
        assignedTo: '',
        attachmentDataUrl: cAttachment.slice(0, BLUEPRINT_LIMITS.IMAGE_DATA_URL),
        attachmentName: clampString(cAttachmentName, 160),
        dueAt: clampString(cDueAt, 32),
        createdBy: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'تسجيل بلاغ عطل',
        module: 'الأعطال والصيانة',
        targetId: id,
        details: `بلاغ رقم ${ticketNumber} (${TICKET_PRIORITY_LABELS[cPriority]})`,
        siteId: cSiteId,
      });

      setCreateOpen(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `tickets/${id}`);
    } finally {
      setBusy(false);
    }
  };

  const openProcessModal = (t: Ticket) => {
    setProcessTicket(t);
    setPStatus(t.status);
    setPAssignedTo(t.assignedTo || userProfile?.displayName || '');
    setPRootCause(t.rootCause || '');
    setPInspectionSteps(t.inspectionSteps || '');
    setPActionTaken(t.actionTaken || '');
    setPPartsUsed(t.partsUsed || '');
    setPRepairedAt(t.repairedAt || todayIsoDate());
    setPDuration(t.resolutionDurationMinutes ? String(t.resolutionDurationMinutes) : '');
    setPTechName(t.technicianName || userProfile?.displayName || '');
    setPClosureNotes(t.closureNotes || '');
    setErrorMsg('');
  };

  const handleUpdateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!processTicket || !userProfile) return;
    if ((pStatus === 'resolved' || pStatus === 'closed') && !pActionTaken.trim()) {
      setErrorMsg('عند إغلاق البلاغ أو حله يجب تسجيل الإجراء الذي تم تنفيذه.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      await updateDoc(doc(db, 'tickets', processTicket.id), {
        status: pStatus,
        assignedTo: clampString(pAssignedTo, 120),
        rootCause: clampString(pRootCause, 600),
        inspectionSteps: clampString(pInspectionSteps, 1000),
        actionTaken: clampString(pActionTaken, 1000),
        partsUsed: clampString(pPartsUsed, 400),
        repairedAt: clampString(pRepairedAt, 32),
        resolutionDurationMinutes: pDuration ? Math.max(0, Number(pDuration)) : 0,
        technicianName: clampString(pTechName, 120),
        closureNotes: clampString(pClosureNotes, 1000),
        updatedAt: serverTimestamp(),
      });

      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'تحديث بلاغ عطل',
        module: 'الأعطال والصيانة',
        targetId: processTicket.id,
        details: `تحديث البلاغ ${processTicket.ticketNumber} إلى حالة (${TICKET_STATUS_LABELS[pStatus]})`,
        siteId: processTicket.siteId,
      });

      setProcessTicket(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `tickets/${processTicket.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !userProfile) return;
    try {
      await deleteDoc(doc(db, 'tickets', deleteTarget.id));
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'حذف بلاغ عطل',
        module: 'الأعطال والصيانة',
        targetId: deleteTarget.id,
        details: `حذف البلاغ ${deleteTarget.ticketNumber}`,
        siteId: deleteTarget.siteId,
      });
      setDeleteTarget(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `tickets/${deleteTarget.id}`);
    }
  };

  const handleExport = () => {
    exportRowsToExcel({
      filename: `helpdesk_tickets_${todayIsoDate()}`,
      sheetName: 'بلاغات الأعطال',
      columns: [
        { key: 'ticketNumber', label: 'رقم البلاغ' },
        { key: 'siteLabel', label: 'الموقع' },
        { key: 'reporterName', label: 'مقدم البلاغ' },
        { key: 'department', label: 'القسم / الغرفة' },
        { key: 'assetCode', label: 'كود الجهاز' },
        { key: 'problemDescription', label: 'وصف المشكلة' },
        { key: 'priorityLabel', label: 'الأولوية' },
        { key: 'statusLabel', label: 'الحالة' },
        { key: 'assignedTo', label: 'المسؤول' },
        { key: 'rootCause', label: 'سبب العطل' },
        { key: 'actionTaken', label: 'الإجراء المنفذ' },
        { key: 'partsUsed', label: 'قطع الغيار' },
        { key: 'repairedAt', label: 'تاريخ الإصلاح' },
        { key: 'resolutionDurationMinutes', label: 'زمن المعالجة (دقيقة)' },
      ],
      rows: filteredTickets.map((t) => ({
        ...t,
        siteLabel: siteName(t.siteId),
        priorityLabel: TICKET_PRIORITY_LABELS[t.priority],
        statusLabel: TICKET_STATUS_LABELS[t.status],
      })),
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="إدارة الأعطال والصيانة (Help Desk)"
        description="توثيق ومتابعة بلاغات الأعطال وتنفيذ الصيانة وربطها بسجل الأجهزة"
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
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800"
            >
              <Plus className="w-4 h-4" />
              <span>تسجيل بلاغ عطل</span>
            </button>
          </>
        }
      />

      {urgentOrOverdueCount > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-red-800">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span className="text-sm font-semibold">
            يوجد {urgentOrOverdueCount} بلاغ عاجل أو متأخر عن موعد الاستحقاق يتطلب تدخلاً فورياً.
          </span>
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-6 relative">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث برقم البلاغ أو كود الجهاز أو مقدم البلاغ أو المشكلة..."
            className="w-full pr-9 pl-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">كل الحالات</option>
            {Object.entries(TICKET_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">كل الأولويات</option>
            {Object.entries(TICKET_PRIORITY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filteredTickets.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title="لا توجد بلاغات أعطال مطابقة"
          description="لم يتم تسجيل أي بلاغات أعطال بعد. يمكنك تسجيل بلاغ عطل جديد وسيتم ترقيمه تلقائياً."
          actionLabel="تسجيل أول بلاغ عطل"
          onAction={openCreateModal}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">رقم البلاغ</th>
                  <th className="px-4 py-3 font-semibold">الموقع والقسم</th>
                  <th className="px-4 py-3 font-semibold">الجهاز والمشكلة</th>
                  <th className="px-4 py-3 font-semibold">مقدم البلاغ</th>
                  <th className="px-4 py-3 font-semibold">الأولوية</th>
                  <th className="px-4 py-3 font-semibold">الحالة</th>
                  <th className="px-4 py-3 font-semibold">المعالجة</th>
                  <th className="px-4 py-3 font-semibold">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTickets.map((t) => {
                  const isOverdue =
                    t.status !== 'resolved' && t.status !== 'closed' && t.dueAt && t.dueAt < today;
                  return (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-teal-800">{t.ticketNumber}</div>
                        <div className="text-[11px] text-slate-400">{formatTimestamp(t.createdAt)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{siteName(t.siteId)}</div>
                        <div className="text-[11px] text-slate-500">{t.department || '—'}</div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="text-[11px] font-mono text-slate-500">
                          {t.assetCode ? `جهاز: ${t.assetCode}` : t.deviceCategory ? ASSET_CATEGORY_LABELS[t.deviceCategory as keyof typeof ASSET_CATEGORY_LABELS] || t.deviceCategory : '—'}
                        </div>
                        <p className="text-slate-900 mt-0.5 line-clamp-2">{t.problemDescription}</p>
                        {t.actionTaken && (
                          <p className="text-[11px] text-emerald-700 mt-1">الإجراء: {t.actionTaken}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{t.reporterName}</td>
                      <td className="px-4 py-3">
                        <StatusIndicator
                          tone={PRIORITY_TONE[t.priority]}
                          label={TICKET_PRIORITY_LABELS[t.priority]}
                        />
                        {isOverdue && (
                          <div className="text-[11px] text-red-700 font-semibold mt-1">متأخر ({t.dueAt})</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusIndicator
                          tone={STATUS_TONE[t.status]}
                          label={TICKET_STATUS_LABELS[t.status]}
                        />
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div>{t.assignedTo || 'غير معين'}</div>
                        {t.repairedAt && (
                          <div className="text-[11px] text-slate-400">
                            {t.repairedAt}
                            {t.resolutionDurationMinutes ? ` (${t.resolutionDurationMinutes} د)` : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {canManageTech && (t.status !== 'closed' || isAdmin) && (
                            <button
                              type="button"
                              onClick={() => openProcessModal(t)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-teal-50 text-teal-800 hover:bg-teal-100 rounded-md font-semibold whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>معالجة / إغلاق</span>
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(t)}
                              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md"
                              title="حذف"
                            >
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

      {/* Create Ticket Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="تسجيل بلاغ عطل جديد"
        subtitle="سيتم إنشاء رقم بلاغ تلقائي وإرساله لمسؤول تكنولوجيا المعلومات"
      >
        <form onSubmit={handleCreateTicket} className="space-y-4">
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموقع *</label>
              <select
                value={cSiteId}
                onChange={(e) => {
                  setCSiteId(e.target.value);
                  setCAssetId('');
                }}
                disabled={Boolean(userProfile?.assignedSite !== 'all' && !isAdmin)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {sites
                  .filter((s) => s.isActive)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nameAr}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">القسم / الغرفة</label>
              <input
                type="text"
                value={cDept}
                onChange={(e) => setCDept(e.target.value)}
                placeholder="مثال: الاستقبال / المعمل"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">اختيار الجهاز المسجل (اختياري)</label>
              <select
                value={cAssetId}
                onChange={(e) => setCAssetId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">— غير محدد بكود أصل —</option>
                {siteAssetsForCreate.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.assetCode} — {a.name} ({a.roomOrDept || 'بدون غرفة'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">نوع الجهاز</label>
              <select
                value={cDeviceCategory}
                onChange={(e) => setCDeviceCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {Object.entries(ASSET_CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">درجة الأولوية *</label>
              <select
                value={cPriority}
                onChange={(e) => setCPriority(e.target.value as TicketPriority)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {Object.entries(TICKET_PRIORITY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ الاستحقاق المستهدف</label>
              <input
                type="date"
                value={cDueAt}
                onChange={(e) => setCDueAt(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">وصف المشكلة بالتفصيل *</label>
            <textarea
              required
              rows={3}
              value={cProblem}
              onChange={(e) => setCProblem(e.target.value)}
              placeholder="صف العطل أو الرسالة التي تظهر على الجهاز..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">إرفاق صورة للعطل (اختياري)</label>
            <label className="inline-flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-700 hover:bg-slate-50 cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{cAttachmentName || 'رفع صورة'}</span>
              <input type="file" accept="image/*" onChange={handleAttachmentUpload} className="hidden" />
            </label>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-sm bg-slate-100 rounded-lg"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {busy ? 'جارٍ التسجيل...' : 'تسجيل البلاغ'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Process / Close Ticket Modal */}
      <Modal
        open={Boolean(processTicket)}
        onClose={() => setProcessTicket(null)}
        title={`معالجة وإغلاق البلاغ: ${processTicket?.ticketNumber || ''}`}
        wide
      >
        {processTicket && (
          <form onSubmit={handleUpdateTicket} className="space-y-4">
            {errorMsg && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">
                {errorMsg}
              </div>
            )}

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
              <div>
                <strong>الموقع:</strong> {siteName(processTicket.siteId)} · <strong>مقدم البلاغ:</strong>{' '}
                {processTicket.reporterName}
              </div>
              <p className="text-slate-800">{processTicket.problemDescription}</p>
              {processTicket.attachmentDataUrl && (
                <img
                  src={processTicket.attachmentDataUrl}
                  alt="مرفق البلاغ"
                  referrerPolicy="no-referrer"
                  className="mt-2 max-h-40 rounded-lg border border-slate-200"
                />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">حالة البلاغ *</label>
                <select
                  value={pStatus}
                  onChange={(e) => setPStatus(e.target.value as TicketStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(TICKET_STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">المسؤول عن المعالجة</label>
                <input
                  type="text"
                  list="staff-list"
                  value={pAssignedTo}
                  onChange={(e) => setPAssignedTo(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <datalist id="staff-list">
                  {staffProfiles.map((s) => (
                    <option key={s.id} value={s.displayName} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">سبب العطل</label>
                <textarea
                  rows={2}
                  value={pRootCause}
                  onChange={(e) => setPRootCause(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">خطوات الفحص</label>
                <textarea
                  rows={2}
                  value={pInspectionSteps}
                  onChange={(e) => setPInspectionSteps(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                الإجراء الذي تم تنفيذه {(pStatus === 'resolved' || pStatus === 'closed') && '*'}
              </label>
              <textarea
                rows={2}
                value={pActionTaken}
                onChange={(e) => setPActionTaken(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">قطع الغيار المستخدمة</label>
                <input
                  type="text"
                  value={pPartsUsed}
                  onChange={(e) => setPPartsUsed(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ الإصلاح</label>
                <input
                  type="date"
                  value={pRepairedAt}
                  onChange={(e) => setPRepairedAt(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">زمن المعالجة (دقيقة)</label>
                <input
                  type="number"
                  min={0}
                  value={pDuration}
                  onChange={(e) => setPDuration(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">اسم الفني المنفذ</label>
                <input
                  type="text"
                  value={pTechName}
                  onChange={(e) => setPTechName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ملاحظات إضافية</label>
              <textarea
                rows={2}
                value={pClosureNotes}
                onChange={(e) => setPClosureNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setProcessTicket(null)}
                className="px-4 py-2 text-sm bg-slate-100 rounded-lg"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                {busy ? 'جارٍ الحفظ...' : 'حفظ التحديث'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="حذف بلاغ عطل"
        message={`هل تريد حذف البلاغ ${deleteTarget?.ticketNumber}؟`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
