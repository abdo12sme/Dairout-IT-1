import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  QrCode,
  ArrowLeftRight,
  History,
  Edit3,
  Trash2,
  Printer,
  FileSpreadsheet,
  Monitor,
  Upload,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { recordAuditLog } from '../../lib/audit';
import { exportRowsToExcel } from '../../lib/exportUtils';
import {
  BLUEPRINT_LIMITS,
  clampString,
  compressImageFile,
  generateAssetCode,
  generateDocId,
  sanitizeCode,
  todayIsoDate,
} from '../../lib/validation';
import {
  Asset,
  AssetCategory,
  AssetStatus,
  ASSET_CATEGORY_LABELS,
  ASSET_STATUS_LABELS,
} from '../../types';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
  StatusIndicator,
} from '../ui/SharedUI';

const STATUS_TONE: Record<AssetStatus, 'success' | 'warning' | 'danger' | 'neutral' | 'info'> = {
  operational: 'success',
  degraded: 'info',
  needs_maintenance: 'warning',
  stopped: 'danger',
  out_of_service: 'danger',
  uninspected: 'neutral',
};

export function AssetsView() {
  const { userProfile, sites, selectedSite, canManageTech, isAdmin } = useAuth();
  const { assets, assetMovements, tickets, siteName, siteCode } = useData();

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [transferAsset, setTransferAsset] = useState<Asset | null>(null);
  const [qrAsset, setQrAsset] = useState<Asset | null>(null);
  const [historyAsset, setHistoryAsset] = useState<Asset | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Asset | null>(null);

  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  // Asset Form State
  const [fSiteId, setFSiteId] = useState(selectedSite === 'all' ? 'abu_karim' : selectedSite);
  const [fCategory, setFCategory] = useState<AssetCategory>('desktop');
  const [fCode, setFCode] = useState('');
  const [fName, setFName] = useState('');
  const [fBrand, setFBrand] = useState('');
  const [fModel, setFModel] = useState('');
  const [fSerial, setFSerial] = useState('');
  const [fReceivedDate, setFReceivedDate] = useState(todayIsoDate());
  const [fRoom, setFRoom] = useState('');
  const [fCustodian, setFCustodian] = useState('');
  const [fStatus, setFStatus] = useState<AssetStatus>('operational');
  const [fSpecs, setFSpecs] = useState('');
  const [fIp, setFIp] = useState('');
  const [fMac, setFMac] = useState('');
  const [fLastMaint, setFLastMaint] = useState('');
  const [fWarranty, setFWarranty] = useState('');
  const [fImage, setFImage] = useState('');
  const [fNotes, setFNotes] = useState('');

  // Transfer Form State
  const [tToSite, setTToSite] = useState('abu_karim');
  const [tToRoom, setTToRoom] = useState('');
  const [tToCustodian, setTToCustodian] = useState('');
  const [tReason, setTReason] = useState('');

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (catFilter !== 'all' && a.category !== catFilter) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.assetCode.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        (a.serialNumber || '').toLowerCase().includes(q) ||
        (a.ipAddress || '').toLowerCase().includes(q) ||
        (a.custodianName || '').toLowerCase().includes(q) ||
        (a.roomOrDept || '').toLowerCase().includes(q)
      );
    });
  }, [assets, search, catFilter, statusFilter]);

  const openCreateModal = () => {
    const defaultSite =
      selectedSite !== 'all'
        ? selectedSite
        : userProfile?.assignedSite && userProfile.assignedSite !== 'all'
        ? userProfile.assignedSite
        : 'abu_karim';
    setEditingAsset(null);
    setFSiteId(defaultSite);
    setFCategory('desktop');
    setFCode(generateAssetCode(siteCode(defaultSite), 'desktop', assets.length));
    setFName('');
    setFBrand('');
    setFModel('');
    setFSerial('');
    setFReceivedDate(todayIsoDate());
    setFRoom('');
    setFCustodian('');
    setFStatus('operational');
    setFSpecs('');
    setFIp('');
    setFMac('');
    setFLastMaint('');
    setFWarranty('');
    setFImage('');
    setFNotes('');
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = (a: Asset) => {
    setEditingAsset(a);
    setFSiteId(a.siteId);
    setFCategory(a.category);
    setFCode(a.assetCode);
    setFName(a.name);
    setFBrand(a.brand || '');
    setFModel(a.model || '');
    setFSerial(a.serialNumber || '');
    setFReceivedDate(a.receivedDate || '');
    setFRoom(a.roomOrDept || '');
    setFCustodian(a.custodianName || '');
    setFStatus(a.status);
    setFSpecs(a.specs || '');
    setFIp(a.ipAddress || '');
    setFMac(a.macAddress || '');
    setFLastMaint(a.lastMaintenanceDate || '');
    setFWarranty(a.warrantyUntil || '');
    setFImage(a.imageDataUrl || '');
    setFNotes(a.notes || '');
    setFormError('');
    setFormOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    try {
      const dataUrl = await compressImageFile(file, 120000);
      setFImage(dataUrl);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر تحميل الصورة');
    }
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    if (!fName.trim()) {
      setFormError('يرجى إدخال اسم الجهاز.');
      return;
    }

    setBusy(true);
    setFormError('');
    const finalCode = sanitizeCode(
      fCode || generateAssetCode(siteCode(fSiteId), fCategory, assets.length),
      BLUEPRINT_LIMITS.ASSET_CODE
    );

    const payload = {
      assetCode: finalCode,
      name: clampString(fName, BLUEPRINT_LIMITS.NAME),
      category: fCategory,
      brand: clampString(fBrand, 80),
      model: clampString(fModel, 100),
      serialNumber: clampString(fSerial, 100),
      receivedDate: clampString(fReceivedDate, 32),
      siteId: fSiteId,
      roomOrDept: clampString(fRoom, 120),
      custodianName: clampString(fCustodian, 120),
      status: fStatus,
      specs: clampString(fSpecs, BLUEPRINT_LIMITS.SPECS),
      ipAddress: clampString(fIp, 45),
      macAddress: clampString(fMac, 32),
      lastMaintenanceDate: clampString(fLastMaint, 32),
      warrantyUntil: clampString(fWarranty, 32),
      imageDataUrl: fImage.slice(0, BLUEPRINT_LIMITS.IMAGE_DATA_URL),
      notes: clampString(fNotes, BLUEPRINT_LIMITS.NOTES),
      updatedAt: serverTimestamp(),
    };

    try {
      if (editingAsset) {
        await updateDoc(doc(db, 'assets', editingAsset.id), payload);
        await recordAuditLog({
          userId: userProfile.uid,
          userName: userProfile.displayName,
          action: 'تعديل أصل',
          module: 'الأصول والأجهزة',
          targetId: editingAsset.id,
          details: `تحديث بيانات الجهاز ${finalCode} (${payload.name})`,
          siteId: fSiteId,
        });
      } else {
        const id = generateDocId('ast');
        await setDoc(doc(db, 'assets', id), {
          ...payload,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
        });
        await recordAuditLog({
          userId: userProfile.uid,
          userName: userProfile.displayName,
          action: 'إضافة أصل',
          module: 'الأصول والأجهزة',
          targetId: id,
          details: `إضافة جهاز جديد ${finalCode} (${payload.name})`,
          siteId: fSiteId,
        });
      }
      setFormOpen(false);
    } catch (error) {
      handleFirestoreError(error, editingAsset ? OperationType.UPDATE : OperationType.CREATE, 'assets');
    } finally {
      setBusy(false);
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferAsset || !userProfile) return;
    setBusy(true);
    try {
      const movId = generateDocId('mov');
      const batch = writeBatch(db);
      batch.update(doc(db, 'assets', transferAsset.id), {
        siteId: tToSite,
        roomOrDept: clampString(tToRoom, 120),
        custodianName: clampString(tToCustodian, 120),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'assetMovements', movId), {
        assetId: transferAsset.id,
        assetCode: transferAsset.assetCode,
        assetName: transferAsset.name,
        fromSiteId: transferAsset.siteId,
        toSiteId: tToSite,
        fromRoom: clampString(transferAsset.roomOrDept || '', 120),
        toRoom: clampString(tToRoom, 120),
        fromCustodian: clampString(transferAsset.custodianName || '', 120),
        toCustodian: clampString(tToCustodian, 120),
        reason: clampString(tReason, 400),
        movedBy: clampString(userProfile.displayName, 120),
        movedAt: todayIsoDate(),
        createdBy: userProfile.uid,
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'نقل عهدة جهاز',
        module: 'الأصول والأجهزة',
        targetId: transferAsset.id,
        details: `نقل ${transferAsset.assetCode} إلى ${siteName(tToSite)} / ${tToRoom}`,
        siteId: tToSite,
      });

      setTransferAsset(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'assetMovements');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !userProfile) return;
    try {
      await deleteDoc(doc(db, 'assets', deleteTarget.id));
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'حذف أصل',
        module: 'الأصول والأجهزة',
        targetId: deleteTarget.id,
        details: `حذف الجهاز ${deleteTarget.assetCode} (${deleteTarget.name})`,
        siteId: deleteTarget.siteId,
      });
      setDeleteTarget(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `assets/${deleteTarget.id}`);
    }
  };

  const handleExportExcel = () => {
    exportRowsToExcel({
      filename: `assets_inventory_${todayIsoDate()}`,
      sheetName: 'حصر الأصول',
      columns: [
        { key: 'assetCode', label: 'كود الجهاز' },
        { key: 'name', label: 'اسم الجهاز' },
        { key: 'categoryLabel', label: 'النوع' },
        { key: 'siteLabel', label: 'الموقع' },
        { key: 'roomOrDept', label: 'الغرفة / القسم' },
        { key: 'custodianName', label: 'المستلم للعهدة' },
        { key: 'brand', label: 'الماركة' },
        { key: 'model', label: 'الموديل' },
        { key: 'serialNumber', label: 'الرقم المسلسل' },
        { key: 'statusLabel', label: 'الحالة' },
        { key: 'ipAddress', label: 'عنوان IP' },
        { key: 'macAddress', label: 'MAC Address' },
        { key: 'receivedDate', label: 'تاريخ الاستلام' },
        { key: 'lastMaintenanceDate', label: 'آخر صيانة' },
      ],
      rows: filteredAssets.map((a) => ({
        ...a,
        categoryLabel: ASSET_CATEGORY_LABELS[a.category],
        siteLabel: siteName(a.siteId),
        statusLabel: ASSET_STATUS_LABELS[a.status],
      })),
      summaryRows: [
        { label: 'إجمالي الأصول الظاهرة', value: filteredAssets.length },
        { label: 'الأجهزة التي تعمل', value: filteredAssets.filter((a) => a.status === 'operational').length },
        { label: 'الأجهزة المتوقفة', value: filteredAssets.filter((a) => a.status === 'stopped' || a.status === 'out_of_service').length },
      ],
    });
  };

  const assetHistoryMovements = useMemo(() => {
    if (!historyAsset) return [];
    return assetMovements.filter((m) => m.assetId === historyAsset.id);
  }, [assetMovements, historyAsset]);

  const assetHistoryTickets = useMemo(() => {
    if (!historyAsset) return [];
    return tickets.filter(
      (t) => t.assetId === historyAsset.id || t.assetCode === historyAsset.assetCode
    );
  }, [tickets, historyAsset]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="إدارة وحصر الأصول والأجهزة (IT Asset Management)"
        description="سجل مركزي موحد للأجهزة والعهد مع أكواد تلقائية وبطاقات QR Code وسجل النقل والصيانة"
        actions={
          <>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>تصدير Excel</span>
            </button>
            {canManageTech && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة جهاز جديد</span>
              </button>
            )}
          </>
        }
      />

      {/* Search & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 no-print">
        <div className="md:col-span-6 relative">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالكود التلقائي أو الرقم المسلسل أو الاسم أو IP أو العهدة..."
            className="w-full pr-9 pl-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
          >
            <option value="all">كل أنواع الأجهزة</option>
            {Object.entries(ASSET_CATEGORY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
          >
            <option value="all">كل الحالات</option>
            {Object.entries(ASSET_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Assets Table */}
      {filteredAssets.length === 0 ? (
        <EmptyState
          icon={Monitor}
          title="لا توجد أجهزة مسجلة مطابقة للبحث"
          description="قاعدة البيانات تبدأ فارغة دون بيانات وهمية. يمكنك إضافة أول جهاز فعلي في الموقع الآن."
          actionLabel={canManageTech ? 'إضافة أول جهاز' : undefined}
          onAction={canManageTech ? openCreateModal : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">الكود</th>
                  <th className="px-4 py-3 font-semibold">الجهاز والموديل</th>
                  <th className="px-4 py-3 font-semibold">النوع</th>
                  <th className="px-4 py-3 font-semibold">الموقع والغرفة</th>
                  <th className="px-4 py-3 font-semibold">المستلم للعهدة</th>
                  <th className="px-4 py-3 font-semibold">الرقم المسلسل / IP</th>
                  <th className="px-4 py-3 font-semibold">الحالة</th>
                  <th className="px-4 py-3 font-semibold">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAssets.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-bold text-teal-800 whitespace-nowrap">
                      {a.assetCode}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        {a.imageDataUrl && (
                          <img
                            src={a.imageDataUrl}
                            alt={a.name}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-md object-cover border border-slate-200 shrink-0"
                          />
                        )}
                        <div>
                          <div className="font-bold text-slate-900">{a.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {[a.brand, a.model].filter(Boolean).join(' · ') || '—'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {ASSET_CATEGORY_LABELS[a.category]}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-900 font-medium">{siteName(a.siteId)}</div>
                      <div className="text-[11px] text-slate-500">{a.roomOrDept || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{a.custodianName || '—'}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                      <div>SN: {a.serialNumber || '—'}</div>
                      {a.ipAddress && <div>IP: {a.ipAddress}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <StatusIndicator
                        tone={STATUS_TONE[a.status]}
                        label={ASSET_STATUS_LABELS[a.status]}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setQrAsset(a)}
                          className="p-1.5 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-md"
                          title="بطاقة التعريف و QR Code"
                        >
                          <QrCode className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setHistoryAsset(a)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                          title="سجل الجهاز والصيانة"
                        >
                          <History className="w-4 h-4" />
                        </button>
                        {canManageTech && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setTransferAsset(a);
                                setTToSite(a.siteId);
                                setTToRoom(a.roomOrDept || '');
                                setTToCustodian(a.custodianName || '');
                                setTReason('');
                              }}
                              className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-md"
                              title="نقل الجهاز / العهدة"
                            >
                              <ArrowLeftRight className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(a)}
                              className="p-1.5 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-md"
                              title="تعديل"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(a)}
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md"
                            title="حذف"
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

      {/* Add/Edit Asset Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingAsset ? `تعديل بيانات الجهاز: ${editingAsset.assetCode}` : 'إضافة جهاز / أصل جديد'}
        wide
      >
        <form onSubmit={handleSaveAsset} className="space-y-4">
          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموقع *</label>
              <select
                value={fSiteId}
                onChange={(e) => {
                  const newSite = e.target.value;
                  setFSiteId(newSite);
                  if (!editingAsset) {
                    setFCode(generateAssetCode(siteCode(newSite), fCategory, assets.length));
                  }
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">نوع الجهاز *</label>
              <select
                value={fCategory}
                onChange={(e) => {
                  const newCat = e.target.value as AssetCategory;
                  setFCategory(newCat);
                  if (!editingAsset) {
                    setFCode(generateAssetCode(siteCode(fSiteId), newCat, assets.length));
                  }
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {Object.entries(ASSET_CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">كود الجهاز التلقائي *</label>
              <input
                type="text"
                required
                value={fCode}
                onChange={(e) => setFCode(sanitizeCode(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">اسم الجهاز *</label>
              <input
                type="text"
                required
                value={fName}
                onChange={(e) => setFName(e.target.value)}
                placeholder="مثال: جهاز كمبيوتر الاستقبال"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الماركة</label>
              <input
                type="text"
                value={fBrand}
                onChange={(e) => setFBrand(e.target.value)}
                placeholder="HP / Dell / Canon..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموديل</label>
              <input
                type="text"
                value={fModel}
                onChange={(e) => setFModel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الرقم المسلسل (Serial Number)</label>
              <input
                type="text"
                value={fSerial}
                onChange={(e) => setFSerial(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الغرفة / القسم</label>
              <input
                type="text"
                value={fRoom}
                onChange={(e) => setFRoom(e.target.value)}
                placeholder="مثال: عيادة 1 / الصيدلية"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">اسم الموظف المستلم للعهدة</label>
              <input
                type="text"
                value={fCustodian}
                onChange={(e) => setFCustodian(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">حالة الجهاز *</label>
              <select
                value={fStatus}
                onChange={(e) => setFStatus(e.target.value as AssetStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {Object.entries(ASSET_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ الاستلام</label>
              <input
                type="date"
                value={fReceivedDate}
                onChange={(e) => setFReceivedDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ آخر صيانة</label>
              <input
                type="date"
                value={fLastMaint}
                onChange={(e) => setFLastMaint(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">انتهاء الضمان</label>
              <input
                type="date"
                value={fWarranty}
                onChange={(e) => setFWarranty(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">عنوان IP (عند الحاجة)</label>
              <input
                type="text"
                value={fIp}
                onChange={(e) => setFIp(e.target.value)}
                placeholder="192.168.1.10"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">MAC Address</label>
              <input
                type="text"
                value={fMac}
                onChange={(e) => setFMac(e.target.value)}
                placeholder="AA:BB:CC:DD:EE:FF"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">المواصفات الفنية</label>
            <textarea
              rows={2}
              value={fSpecs}
              onChange={(e) => setFSpecs(e.target.value)}
              placeholder="المعالج، الذاكرة RAM، سعة التخزين، إلخ..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">صورة الجهاز (اختياري)</label>
              <label className="inline-flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>اختيار صورة (يتم ضغطها تلقائياً)</span>
                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
              </label>
              {fImage && (
                <div className="mt-2 flex items-center gap-3">
                  <img
                    src={fImage}
                    alt="معاينة"
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 object-cover rounded-lg border border-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => setFImage('')}
                    className="text-xs text-red-600 hover:underline"
                  >
                    إزالة الصورة
                  </button>
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ملاحظات</label>
              <textarea
                rows={2}
                value={fNotes}
                onChange={(e) => setFNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              {busy ? 'جارٍ الحفظ...' : editingAsset ? 'حفظ التعديلات' : 'حفظ الجهاز'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Asset Transfer Modal */}
      <Modal
        open={Boolean(transferAsset)}
        onClose={() => setTransferAsset(null)}
        title={`نقل الجهاز / العهدة: ${transferAsset?.assetCode || ''}`}
      >
        {transferAsset && (
          <form onSubmit={handleTransferSubmit} className="space-y-4">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
              الموقع الحالي: <strong>{siteName(transferAsset.siteId)}</strong> · الغرفة:{' '}
              <strong>{transferAsset.roomOrDept || '—'}</strong> · المستلم:{' '}
              <strong>{transferAsset.custodianName || '—'}</strong>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموقع المنقول إليه</label>
              <select
                value={tToSite}
                onChange={(e) => setTToSite(e.target.value)}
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الغرفة / القسم الجديد *</label>
                <input
                  type="text"
                  required
                  value={tToRoom}
                  onChange={(e) => setTToRoom(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">المستلم الجديد للعهدة</label>
                <input
                  type="text"
                  value={tToCustodian}
                  onChange={(e) => setTToCustodian(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">سبب النقل</label>
              <textarea
                rows={2}
                value={tReason}
                onChange={(e) => setTReason(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setTransferAsset(null)}
                className="px-4 py-2 text-sm bg-slate-100 rounded-lg"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                تأكيد النقل وتسجيل الحركة
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Printable Asset ID Card + QR Code */}
      <Modal
        open={Boolean(qrAsset)}
        onClose={() => setQrAsset(null)}
        title="بطاقة تعريف الجهاز و QR Code"
      >
        {qrAsset && (
          <div className="space-y-4">
            <div
              id="asset-id-card"
              className="border-2 border-slate-800 rounded-xl p-6 bg-white space-y-4 print-container"
            >
              <div className="flex items-start justify-between border-b border-slate-200 pb-3">
                <div>
                  <p className="text-[11px] font-semibold text-teal-800">
                    Dairout IT Team — الإدارة الصحية بديروط
                  </p>
                  <h4 className="text-base font-bold text-slate-900 mt-1">{qrAsset.name}</h4>
                  <p className="text-xs text-slate-600">{siteName(qrAsset.siteId)}</p>
                </div>
                <div className="p-2 border border-slate-200 rounded-lg bg-white">
                  <QRCodeSVG
                    value={JSON.stringify({
                      code: qrAsset.assetCode,
                      site: qrAsset.siteId,
                      serial: qrAsset.serialNumber || '',
                      name: qrAsset.name,
                    })}
                    size={88}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-500">كود الجهاز:</span>
                  <p className="font-mono font-bold text-slate-900">{qrAsset.assetCode}</p>
                </div>
                <div>
                  <span className="text-slate-500">النوع:</span>
                  <p className="font-semibold text-slate-900">{ASSET_CATEGORY_LABELS[qrAsset.category]}</p>
                </div>
                <div>
                  <span className="text-slate-500">الرقم المسلسل:</span>
                  <p className="font-mono text-slate-900">{qrAsset.serialNumber || '—'}</p>
                </div>
                <div>
                  <span className="text-slate-500">الغرفة / القسم:</span>
                  <p className="text-slate-900">{qrAsset.roomOrDept || '—'}</p>
                </div>
                <div>
                  <span className="text-slate-500">الماركة والموديل:</span>
                  <p className="text-slate-900">
                    {[qrAsset.brand, qrAsset.model].filter(Boolean).join(' ') || '—'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">المستلم:</span>
                  <p className="text-slate-900">{qrAsset.custodianName || '—'}</p>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white text-sm font-semibold rounded-lg hover:bg-teal-800"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة بطاقة التعريف</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Asset History Modal (Movements + Faults) */}
      <Modal
        open={Boolean(historyAsset)}
        onClose={() => setHistoryAsset(null)}
        title={`سجل الجهاز: ${historyAsset?.assetCode || ''} — ${historyAsset?.name || ''}`}
        wide
      >
        {historyAsset && (
          <div className="space-y-6">
            <div>
              <h4 className="text-sm font-bold text-slate-900 mb-2">حركات النقل وتغيير العهدة ({assetHistoryMovements.length})</h4>
              {assetHistoryMovements.length === 0 ? (
                <p className="text-xs text-slate-500">لا توجد حركات نقل مسجلة لهذا الجهاز.</p>
              ) : (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {assetHistoryMovements.map((m) => (
                    <div key={m.id} className="p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">
                          من {siteName(m.fromSiteId)} ({m.fromRoom || '—'}) إلى {siteName(m.toSiteId)} ({m.toRoom || '—'})
                        </p>
                        <p className="text-slate-500 mt-0.5">
                          العهدة: {m.fromCustodian || '—'} ← {m.toCustodian || '—'} · السبب: {m.reason || '—'}
                        </p>
                      </div>
                      <span className="font-mono text-slate-500 shrink-0">{m.movedAt}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="text-sm font-bold text-slate-900 mb-2">سجل الأعطال والصيانة ({assetHistoryTickets.length})</h4>
              {assetHistoryTickets.length === 0 ? (
                <p className="text-xs text-slate-500">لا توجد بلاغات أعطال مسجلة لهذا الجهاز.</p>
              ) : (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {assetHistoryTickets.map((t) => (
                    <div key={t.id} className="p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-teal-800">{t.ticketNumber}</span>
                        <span className="text-slate-500">{t.repairedAt || '—'}</span>
                      </div>
                      <p className="text-slate-800">{t.problemDescription}</p>
                      {t.actionTaken && (
                        <p className="text-emerald-700">الإجراء: {t.actionTaken}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="تأكيد حذف أصل"
        message={`هل أنت متأكد من حذف الجهاز ${deleteTarget?.assetCode} (${deleteTarget?.name})؟ لا يمكن التراجع عن هذا الإجراء.`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
