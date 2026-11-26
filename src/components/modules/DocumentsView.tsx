import React, { useMemo, useState } from 'react';
import {
  FolderArchive,
  Plus,
  Search,
  ExternalLink,
  Download,
  Trash2,
  Upload,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { recordAuditLog } from '../../lib/audit';
import {
  BLUEPRINT_LIMITS,
  clampString,
  compressImageFile,
  formatTimestamp,
  generateDocId,
  isSafeDataUrl,
  isSafeExternalUrl,
} from '../../lib/validation';
import {
  DOCUMENT_TYPE_LABELS,
  DocumentRecord,
  DocumentType,
  LinkedEntityType,
} from '../../types';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
} from '../ui/SharedUI';

export function DocumentsView() {
  const { userProfile, sites, selectedSite, canManageTech, isAdmin } = useAuth();
  const { documents, assets, tickets, siteName } = useData();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [dSite, setDSite] = useState('abu_karim');
  const [dTitle, setDTitle] = useState('');
  const [dType, setDType] = useState<DocumentType>('maintenance_report');
  const [dLinkedType, setDLinkedType] = useState<LinkedEntityType>('site');
  const [dLinkedId, setDLinkedId] = useState('');
  const [dFileName, setDFileName] = useState('');
  const [dMime, setDMime] = useState('');
  const [dDataUrl, setDDataUrl] = useState('');
  const [dUrl, setDUrl] = useState('');
  const [dNotes, setDNotes] = useState('');

  const [delDoc, setDelDoc] = useState<DocumentRecord | null>(null);
  const [previewDoc, setPreviewDoc] = useState<DocumentRecord | null>(null);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (typeFilter !== 'all' && d.docType !== typeFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        (d.linkedEntityCode || '').toLowerCase().includes(q) ||
        (d.notes || '').toLowerCase().includes(q)
      );
    });
  }, [documents, search, typeFilter]);

  const defaultSite =
    selectedSite !== 'all'
      ? selectedSite
      : userProfile?.assignedSite && userProfile.assignedSite !== 'all'
      ? userProfile.assignedSite
      : 'abu_karim';

  const openCreate = () => {
    setDSite(defaultSite);
    setDTitle('');
    setDType('maintenance_report');
    setDLinkedType('site');
    setDLinkedId('');
    setDFileName('');
    setDMime('');
    setDDataUrl('');
    setDUrl('');
    setDNotes('');
    setErrorMsg('');
    setOpen(true);
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const dataUrl = await compressImageFile(file, 200000);
      setDDataUrl(dataUrl);
      setDFileName(file.name);
      setDMime(file.type || 'application/octet-stream');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل الملف');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    if (dUrl && !isSafeExternalUrl(dUrl)) {
      setErrorMsg('الرابط الخارجي يجب أن يبدأ بـ https:// أو http://');
      return;
    }
    if (dDataUrl && !isSafeDataUrl(dDataUrl)) {
      setErrorMsg('صيغة الملف غير مدعومة.');
      return;
    }

    setBusy(true);
    setErrorMsg('');
    let linkedCode = '';
    if (dLinkedType === 'asset') {
      linkedCode = assets.find((a) => a.id === dLinkedId)?.assetCode || '';
    } else if (dLinkedType === 'ticket') {
      linkedCode = tickets.find((t) => t.id === dLinkedId)?.ticketNumber || '';
    }

    const id = generateDocId('doc');
    try {
      await setDoc(doc(db, 'documents', id), {
        siteId: dSite,
        title: clampString(dTitle, 160),
        docType: dType,
        linkedEntityType: dLinkedType,
        linkedEntityId: clampString(dLinkedId, 128),
        linkedEntityCode: clampString(linkedCode, 80),
        fileName: clampString(dFileName, 180),
        mimeType: clampString(dMime, 100),
        fileDataUrl: dDataUrl.slice(0, BLUEPRINT_LIMITS.DOC_DATA_URL),
        externalUrl: clampString(dUrl, BLUEPRINT_LIMITS.EXTERNAL_URL),
        notes: clampString(dNotes, 800),
        uploadedBy: userProfile.uid,
        uploadedByName: clampString(userProfile.displayName, 120),
        createdAt: serverTimestamp(),
      });

      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'أرشفة مستند',
        module: 'الأرشيف والمستندات',
        targetId: id,
        details: `${DOCUMENT_TYPE_LABELS[dType]} - ${dTitle}`,
        siteId: dSite,
      });

      setOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `documents/${id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!delDoc || !userProfile) return;
    try {
      await deleteDoc(doc(db, 'documents', delDoc.id));
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'حذف مستند',
        module: 'الأرشيف والمستندات',
        details: delDoc.title,
        siteId: delDoc.siteId,
      });
      setDelDoc(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `documents/${delDoc.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="الأرشيف الإلكتروني والمستندات"
        description="حفظ محاضر الاستلام وتقارير الصيانة والضمان ومخططات الشبكات وخطابات الاحتياجات"
        actions={
          canManageTech && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800"
            >
              <Plus className="w-4 h-4" />
              <span>أرشفة مستند جديد</span>
            </button>
          )
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-7 relative">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بعنوان المستند أو كود الجهاز أو البلاغ المرتبط..."
            className="w-full pr-9 pl-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <div className="md:col-span-5">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">كل أنواع المستندات</option>
            {Object.entries(DOCUMENT_TYPE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>
      </div>

      {filteredDocs.length === 0 ? (
        <EmptyState
          icon={FolderArchive}
          title="الأرشيف الإلكتروني فارغ"
          description="أرفق محاضر التسليم، فواتير الضمان، مخططات الشبكة، أو خطابات الاحتياجات واربطها بالموقع أو الجهاز."
          actionLabel={canManageTech ? 'إضافة مستند' : undefined}
          onAction={canManageTech ? openCreate : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">عنوان المستند</th>
                  <th className="px-4 py-3 font-semibold">التصنيف والموقع</th>
                  <th className="px-4 py-3 font-semibold">الارتباط</th>
                  <th className="px-4 py-3 font-semibold">بواسطة / التاريخ</th>
                  <th className="px-4 py-3 font-semibold">المرفق والإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDocs.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{d.title}</div>
                      {d.notes && <div className="text-[11px] text-slate-500 mt-0.5">{d.notes}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-teal-800">{DOCUMENT_TYPE_LABELS[d.docType]}</div>
                      <div className="text-[11px] text-slate-500">{siteName(d.siteId)}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      {d.linkedEntityCode || (d.linkedEntityType === 'site' ? 'الموقع' : d.linkedEntityType)}
                    </td>
                    <td className="px-4 py-3">
                      <div>{d.uploadedByName}</div>
                      <div className="text-[11px] text-slate-400">{formatTimestamp(d.createdAt)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {d.fileDataUrl && isSafeDataUrl(d.fileDataUrl) && (
                          <>
                            <button
                              type="button"
                              onClick={() => setPreviewDoc(d)}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-medium"
                            >
                              معاينة
                            </button>
                            <a
                              href={d.fileDataUrl}
                              download={d.fileName || `${d.title}.jpg`}
                              className="p-1.5 text-teal-700 hover:bg-teal-50 rounded-md"
                              title="تنزيل"
                            >
                              <Download className="w-4 h-4" />
                            </a>
                          </>
                        )}
                        {d.externalUrl && isSafeExternalUrl(d.externalUrl) && (
                          <a
                            href={d.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-teal-50 text-teal-800 rounded font-medium"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>فتح الرابط</span>
                          </a>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setDelDoc(d)}
                            className="p-1.5 text-slate-500 hover:text-red-700 rounded-md"
                          >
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

      {/* Upload / Archive Modal */}
      <Modal open={open} onClose={() => setOpen(false)} title="أرشفة مستند جديد" wide>
        <form onSubmit={handleSave} className="space-y-4">
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">{errorMsg}</div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموقع *</label>
              <select
                value={dSite}
                onChange={(e) => setDSite(e.target.value)}
                disabled={Boolean(userProfile?.assignedSite !== 'all' && !isAdmin)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {sites.filter((s) => s.isActive).map((s) => (
                  <option key={s.id} value={s.id}>{s.nameAr}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">نوع المستند *</label>
              <select value={dType} onChange={(e) => setDType(e.target.value as DocumentType)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {Object.entries(DOCUMENT_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">عنوان المستند *</label>
            <input type="text" required value={dTitle} onChange={(e) => setDTitle(e.target.value)} placeholder="محضر تسليم واستلام طابعة الاستقبال" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ربط المستند بـ</label>
              <select value={dLinkedType} onChange={(e) => { setDLinkedType(e.target.value as LinkedEntityType); setDLinkedId(''); }} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="site">الموقع العام</option>
                <option value="asset">جهاز محدد</option>
                <option value="ticket">بلاغ عطل محدد</option>
                <option value="low_current">نظام تيار خفيف</option>
                <option value="network">البنية التحتية للشبكة</option>
              </select>
            </div>
            {dLinkedType === 'asset' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">اختيار الجهاز</label>
                <select value={dLinkedId} onChange={(e) => setDLinkedId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                  <option value="">— اختر —</option>
                  {assets.filter((a) => a.siteId === dSite).map((a) => (
                    <option key={a.id} value={a.id}>{a.assetCode} — {a.name}</option>
                  ))}
                </select>
              </div>
            )}
            {dLinkedType === 'ticket' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">اختيار البلاغ</label>
                <select value={dLinkedId} onChange={(e) => setDLinkedId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                  <option value="">— اختر —</option>
                  {tickets.filter((t) => t.siteId === dSite).map((t) => (
                    <option key={t.id} value={t.id}>{t.ticketNumber} — {t.problemDescription.slice(0, 35)}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">رفع صورة أو PDF صغير</label>
              <label className="inline-flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg text-xs text-slate-700 hover:bg-slate-50 cursor-pointer w-full">
                <Upload className="w-4 h-4 shrink-0" />
                <span className="truncate">{dFileName || 'اختيار ملف (صورة أو PDF)'}</span>
                <input type="file" accept="image/*,application/pdf" onChange={handleFilePick} className="hidden" />
              </label>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">أو رابط خارجي آمن (Drive / PDF URL)</label>
              <input type="url" value={dUrl} onChange={(e) => setDUrl(e.target.value)} placeholder="https://..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">ملاحظات</label>
            <textarea rows={2} value={dNotes} onChange={(e) => setDNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">حفظ في الأرشيف</button>
          </div>
        </form>
      </Modal>

      {/* Preview Modal */}
      <Modal open={Boolean(previewDoc)} onClose={() => setPreviewDoc(null)} title={previewDoc?.title || ''} wide>
        {previewDoc?.fileDataUrl && isSafeDataUrl(previewDoc.fileDataUrl) && (
          previewDoc.fileDataUrl.startsWith('data:application/pdf') ? (
            <iframe
              src={previewDoc.fileDataUrl}
              title={previewDoc.title}
              className="w-full h-[65vh] rounded-lg border border-slate-200"
            />
          ) : (
            <img
              src={previewDoc.fileDataUrl}
              alt={previewDoc.title}
              referrerPolicy="no-referrer"
              className="max-h-[65vh] mx-auto rounded-lg border border-slate-200"
            />
          )
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(delDoc)}
        title="حذف مستند"
        message={`هل تريد حذف المستند (${delDoc?.title})؟`}
        onConfirm={handleDelete}
        onCancel={() => setDelDoc(null)}
      />
    </div>
  );
}
