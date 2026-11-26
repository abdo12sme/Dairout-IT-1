import React, { useState } from 'react';
import {
  Fingerprint,
  Plus,
  Edit3,
  Trash2,
  ShieldCheck,
  FileSpreadsheet,
  Sliders,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { recordAuditLog } from '../../lib/audit';
import { exportRowsToExcel } from '../../lib/exportUtils';
import { clampString, generateDocId, todayIsoDate } from '../../lib/validation';
import { FingerprintDevice, FingerprintLog } from '../../types';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
  StatusIndicator,
} from '../ui/SharedUI';

const ISSUE_LABELS: Record<FingerprintLog['issueCategory'], string> = {
  offline: 'عدم اتصال الجهاز',
  sync_failed: 'فشل المزامنة',
  missing_punches: 'عدم ظهور الحركات',
  network_error: 'مشكلة اتصال بالشبكة',
  hardware_fault: 'عطل بالجهاز',
  settings_update: 'تعديل إعدادات الجهاز',
};

export function FingerprintView() {
  const { userProfile, sites, selectedSite, canManageTech, isAdmin } = useAuth();
  const { fingerprintDevices, fingerprintLogs, siteName, siteCode } = useData();

  const [tab, setTab] = useState<'devices' | 'logs'>('devices');
  const [busy, setBusy] = useState(false);

  const [devOpen, setDevOpen] = useState(false);
  const [editingDev, setEditingDev] = useState<FingerprintDevice | null>(null);
  const [dSite, setDSite] = useState('abu_karim');
  const [dCode, setDCode] = useState('');
  const [dName, setDName] = useState('');
  const [dModel, setDModel] = useState('');
  const [dSerial, setDSerial] = useState('');
  const [dIp, setDIp] = useState('');
  const [dMac, setDMac] = useState('');
  const [dSoftware, setDSoftware] = useState('');
  const [dConn, setDConn] = useState<'connected' | 'disconnected' | 'unstable'>('connected');
  const [dSync, setDSync] = useState<'synced' | 'failed' | 'pending'>('synced');
  const [dLastSync, setDLastSync] = useState('');
  const [dLastMaint, setDLastMaint] = useState(todayIsoDate());
  const [dNotes, setDNotes] = useState('');

  const [logOpen, setLogOpen] = useState(false);
  const [lSite, setLSite] = useState('abu_karim');
  const [lDeviceId, setLDeviceId] = useState('');
  const [lType, setLType] = useState<'issue' | 'settings_change'>('issue');
  const [lCat, setLCat] = useState<FingerprintLog['issueCategory']>('offline');
  const [lDesc, setLDesc] = useState('');
  const [lSettings, setLSettings] = useState('');
  const [lAction, setLAction] = useState('');
  const [lStatus, setLStatus] = useState<'open' | 'resolved' | 'logged'>('open');
  const [lDate, setLDate] = useState(todayIsoDate());

  const [delDev, setDelDev] = useState<FingerprintDevice | null>(null);

  const defaultSite =
    selectedSite !== 'all'
      ? selectedSite
      : userProfile?.assignedSite && userProfile.assignedSite !== 'all'
      ? userProfile.assignedSite
      : 'abu_karim';

  const openCreateDev = () => {
    setEditingDev(null);
    setDSite(defaultSite);
    setDCode(`BIO-${siteCode(defaultSite)}-${String(fingerprintDevices.length + 1).padStart(3, '0')}`);
    setDName('');
    setDModel('');
    setDSerial('');
    setDIp('');
    setDMac('');
    setDSoftware('');
    setDConn('connected');
    setDSync('synced');
    setDLastSync('');
    setDLastMaint(todayIsoDate());
    setDNotes('');
    setDevOpen(true);
  };

  const openEditDev = (d: FingerprintDevice) => {
    setEditingDev(d);
    setDSite(d.siteId);
    setDCode(d.deviceCode);
    setDName(d.name);
    setDModel(d.model || '');
    setDSerial(d.serialNumber || '');
    setDIp(d.ipAddress || '');
    setDMac(d.macAddress || '');
    setDSoftware(d.linkedSoftware || '');
    setDConn(d.connectionStatus);
    setDSync(d.syncStatus);
    setDLastSync(d.lastSyncAt || '');
    setDLastMaint(d.lastMaintenanceAt || '');
    setDNotes(d.notes || '');
    setDevOpen(true);
  };

  const handleSaveDev = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setBusy(true);
    const payload = {
      siteId: dSite,
      deviceCode: clampString(dCode, 64),
      name: clampString(dName, 150),
      model: clampString(dModel, 100),
      serialNumber: clampString(dSerial, 100),
      ipAddress: clampString(dIp, 45),
      macAddress: clampString(dMac, 32),
      linkedSoftware: clampString(dSoftware, 120),
      connectionStatus: dConn,
      syncStatus: dSync,
      lastSyncAt: clampString(dLastSync, 40),
      lastMaintenanceAt: clampString(dLastMaint, 32),
      notes: clampString(dNotes, 800),
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingDev) {
        await updateDoc(doc(db, 'fingerprintDevices', editingDev.id), payload);
      } else {
        const id = generateDocId('fp');
        await setDoc(doc(db, 'fingerprintDevices', id), {
          ...payload,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
        });
      }
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: editingDev ? 'تعديل جهاز بصمة' : 'إضافة جهاز بصمة',
        module: 'أجهزة البصمة',
        details: `${payload.deviceCode} - ${payload.name}`,
        siteId: dSite,
      });
      setDevOpen(false);
    } catch (err) {
      handleFirestoreError(err, editingDev ? OperationType.UPDATE : OperationType.CREATE, 'fingerprintDevices');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setBusy(true);
    const dev = fingerprintDevices.find((d) => d.id === lDeviceId);
    const id = generateDocId('fpl');
    try {
      await setDoc(doc(db, 'fingerprintLogs', id), {
        siteId: lSite,
        deviceId: dev?.id || 'general',
        deviceCode: dev?.deviceCode || 'GENERAL',
        logType: lType,
        issueCategory: lType === 'settings_change' ? 'settings_update' : lCat,
        description: clampString(lDesc, 800),
        settingsChanged: clampString(lSettings, 500),
        responsibleName: clampString(userProfile.displayName, 120),
        status: lType === 'settings_change' ? 'logged' : lStatus,
        actionTaken: clampString(lAction, 800),
        eventDate: clampString(lDate, 40),
        createdBy: userProfile.uid,
        createdAt: serverTimestamp(),
      });
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: lType === 'settings_change' ? 'تعديل إعدادات بصمة' : 'تسجيل مشكلة بصمة',
        module: 'أجهزة البصمة',
        targetId: id,
        details: `${dev?.deviceCode || 'عام'}: ${lDesc}`,
        siteId: lSite,
      });
      setLogOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `fingerprintLogs/${id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDev = async () => {
    if (!delDev || !userProfile) return;
    try {
      await deleteDoc(doc(db, 'fingerprintDevices', delDev.id));
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'حذف جهاز بصمة',
        module: 'أجهزة البصمة',
        details: delDev.deviceCode,
        siteId: delDev.siteId,
      });
      setDelDev(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `fingerprintDevices/${delDev.id}`);
    }
  };

  const handleExport = () => {
    exportRowsToExcel({
      filename: `fingerprint_devices_${todayIsoDate()}`,
      sheetName: 'أجهزة البصمة',
      columns: [
        { key: 'deviceCode', label: 'كود الجهاز' },
        { key: 'name', label: 'الاسم' },
        { key: 'siteLabel', label: 'الموقع' },
        { key: 'model', label: 'الموديل' },
        { key: 'serialNumber', label: 'الرقم المسلسل' },
        { key: 'ipAddress', label: 'IP' },
        { key: 'linkedSoftware', label: 'البرنامج المرتبط' },
        { key: 'connectionStatus', label: 'الاتصال' },
        { key: 'syncStatus', label: 'المزامنة' },
        { key: 'lastSyncAt', label: 'آخر مزامنة' },
      ],
      rows: fingerprintDevices.map((d) => ({ ...d, siteLabel: siteName(d.siteId) })),
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="إدارة أجهزة البصمة (Fingerprint Management)"
        description="متابعة اتصال ومزامنة أجهزة الحضور والانصراف وسجل الإعدادات والأعطال"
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
                    setLSite(defaultSite);
                    setLDeviceId(fingerprintDevices[0]?.id || '');
                    setLType('issue');
                    setLCat('offline');
                    setLDesc('');
                    setLSettings('');
                    setLAction('');
                    setLStatus('open');
                    setLDate(todayIsoDate());
                    setLogOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-teal-700 text-teal-800 text-xs font-semibold rounded-lg hover:bg-teal-50"
                >
                  <Sliders className="w-4 h-4" />
                  <span>تسجيل مشكلة / تعديل إعدادات</span>
                </button>
                <button
                  type="button"
                  onClick={openCreateDev}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة جهاز بصمة</span>
                </button>
              </>
            )}
          </>
        }
      />

      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5 flex items-center gap-2.5 text-xs text-slate-700">
        <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
        <span>
          سياسة الخصوصية: لا يتم تخزين بصمات الموظفين أو أي قوالب بيومترية داخل هذا النظام؛ يقتصر السجل على بيانات إدارة الأجهزة وحالة الاتصال والمزامنة والصيانة.
        </span>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('devices')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'devices' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
        >
          الأجهزة المسجلة ({fingerprintDevices.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('logs')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'logs' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
        >
          سجل الأعطال وتعديل الإعدادات ({fingerprintLogs.length})
        </button>
      </div>

      {tab === 'devices' ? (
        fingerprintDevices.length === 0 ? (
          <EmptyState
            icon={Fingerprint}
            title="لا توجد أجهزة بصمة مسجلة"
            description="سجل أجهزة الحضور والانصراف في المركز والوحدة لمتابعة حالة الاتصال والمزامنة."
            actionLabel={canManageTech ? 'إضافة جهاز بصمة' : undefined}
            onAction={canManageTech ? openCreateDev : undefined}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">الكود والاسم</th>
                    <th className="px-4 py-3 font-semibold">الموقع والموديل</th>
                    <th className="px-4 py-3 font-semibold">IP / MAC / السيريال</th>
                    <th className="px-4 py-3 font-semibold">البرنامج المرتبط</th>
                    <th className="px-4 py-3 font-semibold">الاتصال والمزامنة</th>
                    <th className="px-4 py-3 font-semibold">آخر مزامنة / صيانة</th>
                    <th className="px-4 py-3 font-semibold">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {fingerprintDevices.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-teal-800">{d.deviceCode}</div>
                        <div className="font-bold text-slate-900">{d.name}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div>{siteName(d.siteId)}</div>
                        <div className="text-[11px] text-slate-500">{d.model || '—'}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        <div>IP: {d.ipAddress || '—'}</div>
                        <div className="text-slate-500">SN: {d.serialNumber || '—'}</div>
                      </td>
                      <td className="px-4 py-3">{d.linkedSoftware || '—'}</td>
                      <td className="px-4 py-3 space-y-1">
                        <div>
                          <StatusIndicator
                            tone={d.connectionStatus === 'connected' ? 'success' : d.connectionStatus === 'unstable' ? 'warning' : 'danger'}
                            label={d.connectionStatus === 'connected' ? 'متصل' : d.connectionStatus === 'unstable' ? 'متذبذب' : 'غير متصل'}
                          />
                        </div>
                        <div>
                          <StatusIndicator
                            tone={d.syncStatus === 'synced' ? 'success' : d.syncStatus === 'pending' ? 'warning' : 'danger'}
                            label={d.syncStatus === 'synced' ? 'متزامن' : d.syncStatus === 'pending' ? 'معلق' : 'فشل المزامنة'}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                        <div>مزامنة: {d.lastSyncAt || '—'}</div>
                        <div>صيانة: {d.lastMaintenanceAt || '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {canManageTech && (
                            <button type="button" onClick={() => openEditDev(d)} className="p-1.5 text-slate-500 hover:text-teal-700 rounded-md">
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {isAdmin && (
                            <button type="button" onClick={() => setDelDev(d)} className="p-1.5 text-slate-500 hover:text-red-700 rounded-md">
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
      ) : fingerprintLogs.length === 0 ? (
        <EmptyState
          icon={Sliders}
          title="لا توجد أعطال أو تعديلات إعدادات مسجلة"
          description="سجل أي انقطاع اتصال أو فشل مزامنة أو تعديل في إعدادات أجهزة البصمة."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">التاريخ والموقع</th>
                  <th className="px-4 py-3 font-semibold">الجهاز</th>
                  <th className="px-4 py-3 font-semibold">التصنيف</th>
                  <th className="px-4 py-3 font-semibold">الوصف / التعديلات</th>
                  <th className="px-4 py-3 font-semibold">المسؤول</th>
                  <th className="px-4 py-3 font-semibold">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fingerprintLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-3">
                      <div className="font-mono">{l.eventDate}</div>
                      <div className="text-[11px] text-slate-500">{siteName(l.siteId)}</div>
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-teal-800">{l.deviceCode}</td>
                    <td className="px-4 py-3 font-semibold">{ISSUE_LABELS[l.issueCategory]}</td>
                    <td className="px-4 py-3 max-w-xs">
                      <div>{l.description}</div>
                      {l.settingsChanged && <div className="text-[11px] text-teal-700 mt-0.5">الإعدادات: {l.settingsChanged}</div>}
                      {l.actionTaken && <div className="text-[11px] text-emerald-700 mt-0.5">الإجراء: {l.actionTaken}</div>}
                    </td>
                    <td className="px-4 py-3">{l.responsibleName}</td>
                    <td className="px-4 py-3">
                      <StatusIndicator
                        tone={l.status === 'open' ? 'danger' : 'success'}
                        label={l.status === 'open' ? 'مفتوحة' : l.status === 'resolved' ? 'تم الحل' : 'موثق'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Device Modal */}
      <Modal open={devOpen} onClose={() => setDevOpen(false)} title={editingDev ? 'تعديل جهاز بصمة' : 'إضافة جهاز بصمة'} wide>
        <form onSubmit={handleSaveDev} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">كود الجهاز *</label>
              <input type="text" required value={dCode} onChange={(e) => setDCode(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الاسم / الموقع الداخلي *</label>
              <input type="text" required value={dName} onChange={(e) => setDName(e.target.value)} placeholder="جهاز البصمة الرئيسي" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموديل</label>
              <input type="text" value={dModel} onChange={(e) => setDModel(e.target.value)} placeholder="ZKTeco..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الرقم المسلسل</label>
              <input type="text" value={dSerial} onChange={(e) => setDSerial(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">البرنامج المرتبط</label>
              <input type="text" value={dSoftware} onChange={(e) => setDSoftware(e.target.value)} placeholder="ZKTime.Net / BioTime" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">IP Address</label>
              <input type="text" value={dIp} onChange={(e) => setDIp(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">MAC Address</label>
              <input type="text" value={dMac} onChange={(e) => setDMac(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">حالة الاتصال</label>
              <select value={dConn} onChange={(e) => setDConn(e.target.value as typeof dConn)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="connected">متصل</option>
                <option value="unstable">متذبذب</option>
                <option value="disconnected">غير متصل</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">حالة المزامنة</label>
              <select value={dSync} onChange={(e) => setDSync(e.target.value as typeof dSync)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="synced">متزامن</option>
                <option value="pending">قيد الانتظار</option>
                <option value="failed">فشل المزامنة</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ آخر مزامنة</label>
              <input type="date" value={dLastSync} onChange={(e) => setDLastSync(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ آخر صيانة</label>
              <input type="date" value={dLastMaint} onChange={(e) => setDLastMaint(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setDevOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">حفظ</button>
          </div>
        </form>
      </Modal>

      {/* Log Modal */}
      <Modal open={logOpen} onClose={() => setLogOpen(false)} title="تسجيل مشكلة / تعديل إعدادات جهاز البصمة">
        <form onSubmit={handleSaveLog} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموقع</label>
              <select
                value={lSite}
                onChange={(e) => setLSite(e.target.value)}
                disabled={Boolean(userProfile?.assignedSite !== 'all' && !isAdmin)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {sites.filter((s) => s.isActive).map((s) => (
                  <option key={s.id} value={s.id}>{s.nameAr}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الجهاز</label>
              <select value={lDeviceId} onChange={(e) => setLDeviceId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="">— عام —</option>
                {fingerprintDevices.filter((d) => d.siteId === lSite).map((d) => (
                  <option key={d.id} value={d.id}>{d.deviceCode} — {d.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">نوع السجل</label>
              <select value={lType} onChange={(e) => setLType(e.target.value as typeof lType)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="issue">مشكلة / عطل</option>
                <option value="settings_change">تعديل إعدادات الجهاز</option>
              </select>
            </div>
            {lType === 'issue' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">تصنيف المشكلة</label>
                <select value={lCat} onChange={(e) => setLCat(e.target.value as FingerprintLog['issueCategory'])} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                  <option value="offline">عدم اتصال الجهاز</option>
                  <option value="sync_failed">فشل المزامنة</option>
                  <option value="missing_punches">عدم ظهور الحركات</option>
                  <option value="network_error">مشكلة اتصال بالشبكة</option>
                  <option value="hardware_fault">عطل بالجهاز</option>
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">التاريخ</label>
                <input type="date" value={lDate} onChange={(e) => setLDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">الوصف *</label>
            <textarea required rows={2} value={lDesc} onChange={(e) => setLDesc(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          {lType === 'settings_change' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تفاصيل الإعدادات المعدلة</label>
              <input type="text" value={lSettings} onChange={(e) => setLSettings(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          )}
          {lType === 'issue' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الحالة</label>
                <select value={lStatus} onChange={(e) => setLStatus(e.target.value as typeof lStatus)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                  <option value="open">مفتوحة</option>
                  <option value="resolved">تم الحل</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">التاريخ</label>
                <input type="date" value={lDate} onChange={(e) => setLDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">الإجراء المتخذ</label>
            <input type="text" value={lAction} onChange={(e) => setLAction(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setLogOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">حفظ</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(delDev)}
        title="حذف جهاز بصمة"
        message={`هل تريد حذف الجهاز ${delDev?.deviceCode}؟`}
        onConfirm={handleDeleteDev}
        onCancel={() => setDelDev(null)}
      />
    </div>
  );
}
