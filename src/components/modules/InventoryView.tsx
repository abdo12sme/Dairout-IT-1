import React, { useMemo, useState } from 'react';
import {
  Package,
  Plus,
  ArrowDownCircle,
  ArrowUpCircle,
  AlertTriangle,
  Edit3,
  Trash2,
  FileSpreadsheet,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { recordAuditLog } from '../../lib/audit';
import { exportRowsToExcel } from '../../lib/exportUtils';
import { clampString, generateDocId, todayIsoDate } from '../../lib/validation';
import {
  INVENTORY_CATEGORY_LABELS,
  InventoryCategory,
  InventoryItem,
} from '../../types';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
  StatusIndicator,
} from '../ui/SharedUI';

export function InventoryView() {
  const { userProfile, sites, selectedSite, canManageTech, isAdmin } = useAuth();
  const { inventoryItems, inventoryMovements, siteName, siteCode } = useData();

  const [tab, setTab] = useState<'items' | 'movements'>('items');
  const [catFilter, setCatFilter] = useState('all');
  const [busy, setBusy] = useState(false);

  const [itemOpen, setItemOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [iSite, setISite] = useState('abu_karim');
  const [iCode, setICode] = useState('');
  const [iName, setIName] = useState('');
  const [iCat, setICat] = useState<InventoryCategory>('toner');
  const [iQty, setIQty] = useState('0');
  const [iMin, setIMin] = useState('2');
  const [iUnit, setIUnit] = useState('قطعة');
  const [iSupplier, setISupplier] = useState('');
  const [iNotes, setINotes] = useState('');

  // Stock Movement Modal
  const [movItem, setMovItem] = useState<InventoryItem | null>(null);
  const [movType, setMovType] = useState<'in' | 'out'>('out');
  const [movQty, setMovQty] = useState('1');
  const [movRecipient, setMovRecipient] = useState('');
  const [movSupplier, setMovSupplier] = useState('');
  const [movDate, setMovDate] = useState(todayIsoDate());
  const [movNotes, setMovNotes] = useState('');
  const [movError, setMovError] = useState('');

  const [delItem, setDelItem] = useState<InventoryItem | null>(null);

  const lowStockItems = useMemo(
    () => inventoryItems.filter((i) => i.currentQuantity <= i.minThreshold),
    [inventoryItems]
  );

  const filteredItems = useMemo(
    () =>
      catFilter === 'all'
        ? inventoryItems
        : inventoryItems.filter((i) => i.category === catFilter),
    [inventoryItems, catFilter]
  );

  const defaultSite =
    selectedSite !== 'all'
      ? selectedSite
      : userProfile?.assignedSite && userProfile.assignedSite !== 'all'
      ? userProfile.assignedSite
      : 'abu_karim';

  const openCreateItem = () => {
    setEditingItem(null);
    setISite(defaultSite);
    setICode(`INV-${siteCode(defaultSite)}-${String(inventoryItems.length + 1).padStart(3, '0')}`);
    setIName('');
    setICat('toner');
    setIQty('0');
    setIMin('2');
    setIUnit('قطعة');
    setISupplier('');
    setINotes('');
    setItemOpen(true);
  };

  const openEditItem = (i: InventoryItem) => {
    setEditingItem(i);
    setISite(i.siteId);
    setICode(i.itemCode);
    setIName(i.name);
    setICat(i.category);
    setIQty(String(i.currentQuantity));
    setIMin(String(i.minThreshold));
    setIUnit(i.unit);
    setISupplier(i.lastSupplier || '');
    setINotes(i.notes || '');
    setItemOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setBusy(true);
    const payload = {
      siteId: iSite,
      itemCode: clampString(iCode, 64),
      name: clampString(iName, 150),
      category: iCat,
      currentQuantity: Math.max(0, Number(iQty) || 0),
      minThreshold: Math.max(0, Number(iMin) || 0),
      unit: clampString(iUnit, 32) || 'قطعة',
      lastSupplier: clampString(iSupplier, 120),
      notes: clampString(iNotes, 600),
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingItem) {
        await updateDoc(doc(db, 'inventoryItems', editingItem.id), payload);
      } else {
        const id = generateDocId('inv');
        await setDoc(doc(db, 'inventoryItems', id), {
          ...payload,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
        });
      }
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: editingItem ? 'تعديل صنف مخزني' : 'إضافة صنف مخزني',
        module: 'الأحبار وقطع الغيار',
        details: `${payload.itemCode} - ${payload.name}`,
        siteId: iSite,
      });
      setItemOpen(false);
    } catch (err) {
      handleFirestoreError(err, editingItem ? OperationType.UPDATE : OperationType.CREATE, 'inventoryItems');
    } finally {
      setBusy(false);
    }
  };

  const openMovement = (item: InventoryItem, type: 'in' | 'out') => {
    setMovItem(item);
    setMovType(type);
    setMovQty('1');
    setMovRecipient('');
    setMovSupplier(item.lastSupplier || '');
    setMovDate(todayIsoDate());
    setMovNotes('');
    setMovError('');
  };

  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movItem || !userProfile) return;
    const qty = Number(movQty);
    if (!qty || qty <= 0) {
      setMovError('يرجى إدخال كمية صحيحة أكبر من الصفر.');
      return;
    }
    if (movType === 'out' && qty > movItem.currentQuantity) {
      setMovError('الكمية المنصرفة أكبر من الرصيد المتاح حالياً.');
      return;
    }
    setBusy(true);
    setMovError('');
    const newQty = movType === 'in' ? movItem.currentQuantity + qty : movItem.currentQuantity - qty;
    const movId = generateDocId('imov');
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'inventoryItems', movItem.id), {
        currentQuantity: newQty,
        ...(movType === 'in' && movSupplier ? { lastSupplier: clampString(movSupplier, 120) } : {}),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'inventoryMovements', movId), {
        siteId: movItem.siteId,
        itemId: movItem.id,
        itemName: movItem.name,
        movementType: movType,
        quantity: qty,
        recipientOrDept: clampString(movRecipient, 150),
        supplier: clampString(movSupplier, 150),
        movementDate: clampString(movDate, 32),
        notes: clampString(movNotes, 500),
        recordedBy: clampString(userProfile.displayName, 120),
        createdBy: userProfile.uid,
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: movType === 'in' ? 'إضافة وارد مخزني' : 'صرف مستهلكات / قطع غيار',
        module: 'الأحبار وقطع الغيار',
        targetId: movId,
        details: `${movItem.name} (${qty} ${movItem.unit})`,
        siteId: movItem.siteId,
      });

      setMovItem(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'inventoryMovements');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!delItem || !userProfile) return;
    try {
      await deleteDoc(doc(db, 'inventoryItems', delItem.id));
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'حذف صنف مخزني',
        module: 'الأحبار وقطع الغيار',
        details: delItem.name,
        siteId: delItem.siteId,
      });
      setDelItem(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `inventoryItems/${delItem.id}`);
    }
  };

  const handleExport = () => {
    exportRowsToExcel({
      filename: `inventory_consumables_${todayIsoDate()}`,
      sheetName: 'الأحبار وقطع الغيار',
      columns: [
        { key: 'itemCode', label: 'كود الصنف' },
        { key: 'name', label: 'اسم الصنف' },
        { key: 'catLabel', label: 'التصنيف' },
        { key: 'siteLabel', label: 'الموقع' },
        { key: 'currentQuantity', label: 'الكمية الحالية' },
        { key: 'minThreshold', label: 'الحد الأدنى' },
        { key: 'unit', label: 'الوحدة' },
        { key: 'lastSupplier', label: 'المورد' },
        { key: 'notes', label: 'ملاحظات' },
      ],
      rows: filteredItems.map((i) => ({
        ...i,
        catLabel: INVENTORY_CATEGORY_LABELS[i.category],
        siteLabel: siteName(i.siteId),
      })),
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="إدارة الأحبار وقطع الغيار والمستهلكات"
        description="متابعة الأرصدة والحد الأدنى وحركة الوارد والمنصرف للأحبار والدرامات والكابلات وقطع الغيار"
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
                onClick={openCreateItem}
                className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة صنف جديد</span>
              </button>
            )}
          </>
        }
      />

      {lowStockItems.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-amber-900">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <p className="font-bold">تنبيه انخفاض المخزون ({lowStockItems.length} صنف)</p>
            <p>
              الأصناف التالية وصلت إلى الحد الأدنى أو أقل: {lowStockItems.map((i) => `${i.name} (${i.currentQuantity})`).join('، ')}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('items')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'items' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
          >
            الأصناف والأرصدة ({filteredItems.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('movements')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'movements' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
          >
            سجل الوارد والمنصرف ({inventoryMovements.length})
          </button>
        </div>

        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">كل التصنيفات</option>
          {Object.entries(INVENTORY_CATEGORY_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
      </div>

      {tab === 'items' ? (
        filteredItems.length === 0 ? (
          <EmptyState
            icon={Package}
            title="لا توجد أصناف مخزنية مسجلة"
            description="أضف الأحبار ووحدات الدرام والكابلات ورؤوس RJ45 وبطاريات UPS وقطع الغيار."
            actionLabel={canManageTech ? 'إضافة أول صنف' : undefined}
            onAction={canManageTech ? openCreateItem : undefined}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">الكود والصنف</th>
                    <th className="px-4 py-3 font-semibold">التصنيف والموقع</th>
                    <th className="px-4 py-3 font-semibold">الكمية الحالية</th>
                    <th className="px-4 py-3 font-semibold">الحد الأدنى</th>
                    <th className="px-4 py-3 font-semibold">المورد</th>
                    <th className="px-4 py-3 font-semibold">حالة المخزون</th>
                    <th className="px-4 py-3 font-semibold">حركة وإجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredItems.map((i) => {
                    const isLow = i.currentQuantity <= i.minThreshold;
                    return (
                      <tr key={i.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-mono font-bold text-teal-800">{i.itemCode}</div>
                          <div className="font-bold text-slate-900">{i.name}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div>{INVENTORY_CATEGORY_LABELS[i.category]}</div>
                          <div className="text-[11px] text-slate-500">{siteName(i.siteId)}</div>
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-slate-900 tabular-nums">
                          {i.currentQuantity} {i.unit}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600 tabular-nums">
                          {i.minThreshold} {i.unit}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{i.lastSupplier || '—'}</td>
                        <td className="px-4 py-3">
                          <StatusIndicator
                            tone={i.currentQuantity === 0 ? 'danger' : isLow ? 'warning' : 'success'}
                            label={i.currentQuantity === 0 ? 'نفذ الرصيد' : isLow ? 'مخزون منخفض' : 'متوفر'}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            {canManageTech && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openMovement(i, 'in')}
                                  className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 rounded text-[11px] font-semibold"
                                  title="تسجيل وارد"
                                >
                                  <ArrowDownCircle className="w-3.5 h-3.5" />
                                  <span>وارد</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openMovement(i, 'out')}
                                  className="inline-flex items-center gap-1 px-2 py-1 bg-amber-50 text-amber-800 hover:bg-amber-100 rounded text-[11px] font-semibold"
                                  title="تسجيل منصرف"
                                >
                                  <ArrowUpCircle className="w-3.5 h-3.5" />
                                  <span>صرف</span>
                                </button>
                                <button type="button" onClick={() => openEditItem(i)} className="p-1.5 text-slate-500 hover:text-teal-700 rounded-md">
                                  <Edit3 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                            {isAdmin && (
                              <button type="button" onClick={() => setDelItem(i)} className="p-1.5 text-slate-500 hover:text-red-700 rounded-md">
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
        )
      ) : inventoryMovements.length === 0 ? (
        <EmptyState
          icon={Package}
          title="لا توجد حركات وارد أو منصرف مسجلة"
          description="عند تسجيل وارد جديد أو صرف قطع غيار من جدول الأصناف ستظهر جميع الحركات هنا."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">التاريخ والموقع</th>
                  <th className="px-4 py-3 font-semibold">الصنف</th>
                  <th className="px-4 py-3 font-semibold">نوع الحركة</th>
                  <th className="px-4 py-3 font-semibold">الكمية</th>
                  <th className="px-4 py-3 font-semibold">الجهة المستلمة / المورد</th>
                  <th className="px-4 py-3 font-semibold">المسجل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inventoryMovements.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3">
                      <div className="font-mono">{m.movementDate}</div>
                      <div className="text-[11px] text-slate-500">{siteName(m.siteId)}</div>
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-900">{m.itemName}</td>
                    <td className="px-4 py-3">
                      <StatusIndicator
                        tone={m.movementType === 'in' ? 'success' : 'warning'}
                        label={m.movementType === 'in' ? 'وارد للمخزن' : 'منصرف'}
                      />
                    </td>
                    <td className="px-4 py-3 font-mono font-bold tabular-nums">{m.quantity}</td>
                    <td className="px-4 py-3">
                      {m.movementType === 'in' ? m.supplier || '—' : m.recipientOrDept || '—'}
                    </td>
                    <td className="px-4 py-3">{m.recordedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Item Modal */}
      <Modal open={itemOpen} onClose={() => setItemOpen(false)} title={editingItem ? 'تعديل صنف' : 'إضافة صنف جديد'}>
        <form onSubmit={handleSaveItem} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموقع *</label>
              <select
                value={iSite}
                onChange={(e) => setISite(e.target.value)}
                disabled={Boolean(userProfile?.assignedSite !== 'all' && !isAdmin)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {sites.filter((s) => s.isActive).map((s) => (
                  <option key={s.id} value={s.id}>{s.nameAr}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">التصنيف *</label>
              <select value={iCat} onChange={(e) => setICat(e.target.value as InventoryCategory)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {Object.entries(INVENTORY_CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">كود الصنف *</label>
              <input type="text" required value={iCode} onChange={(e) => setICode(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">اسم الصنف *</label>
            <input type="text" required value={iName} onChange={(e) => setIName(e.target.value)} placeholder="حبر طابعة HP 85A" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الكمية الحالية *</label>
              <input type="number" min={0} required value={iQty} onChange={(e) => setIQty(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الحد الأدنى للمخزون *</label>
              <input type="number" min={0} required value={iMin} onChange={(e) => setIMin(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الوحدة *</label>
              <input type="text" required value={iUnit} onChange={(e) => setIUnit(e.target.value)} placeholder="قطعة / متر / علبة" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">المورد</label>
            <input type="text" value={iSupplier} onChange={(e) => setISupplier(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">ملاحظات</label>
            <textarea rows={2} value={iNotes} onChange={(e) => setINotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setItemOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">حفظ</button>
          </div>
        </form>
      </Modal>

      {/* Stock Movement Modal */}
      <Modal
        open={Boolean(movItem)}
        onClose={() => setMovItem(null)}
        title={movType === 'in' ? `تسجيل وارد: ${movItem?.name || ''}` : `تسجيل منصرف: ${movItem?.name || ''}`}
      >
        {movItem && (
          <form onSubmit={handleSaveMovement} className="space-y-4">
            {movError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">{movError}</div>
            )}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
              الرصيد المتاح حالياً: <strong>{movItem.currentQuantity} {movItem.unit}</strong>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الكمية *</label>
                <input type="number" min={1} required value={movQty} onChange={(e) => setMovQty(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ الحركة *</label>
                <input type="date" required value={movDate} onChange={(e) => setMovDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
            </div>
            {movType === 'in' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">المورد / جهة التوريد</label>
                <input type="text" value={movSupplier} onChange={(e) => setMovSupplier(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الجهة / القسم المستلم *</label>
                <input type="text" required value={movRecipient} onChange={(e) => setMovRecipient(e.target.value)} placeholder="مكتب التسجيل الطبي / الصيدلية" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ملاحظات</label>
              <input type="text" value={movNotes} onChange={(e) => setMovNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setMovItem(null)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
              <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">تأكيد الحركة</button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(delItem)}
        title="حذف صنف"
        message={`هل تريد حذف الصنف (${delItem?.name})؟`}
        onConfirm={handleDelete}
        onCancel={() => setDelItem(null)}
      />
    </div>
  );
}
