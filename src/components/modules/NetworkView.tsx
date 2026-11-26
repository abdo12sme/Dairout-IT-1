import React, { useMemo, useState } from 'react';
import {
  Plus,
  Network,
  WifiOff,
  Edit3,
  Trash2,
  FileSpreadsheet,
  GitBranch,
  PlugZap,
  ShieldAlert,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { recordAuditLog } from '../../lib/audit';
import { exportRowsToExcel } from '../../lib/exportUtils';
import {
  clampString,
  generateDocId,
  sanitizeCode,
  todayIsoDate,
} from '../../lib/validation';
import {
  InternetOutage,
  NETWORK_DEVICE_LABELS,
  NetworkDevice,
  NetworkDeviceType,
  NetworkPoint,
} from '../../types';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
  StatusIndicator,
} from '../ui/SharedUI';

export function NetworkView() {
  const { userProfile, sites, selectedSite, canManageTech, isAdmin } = useAuth();
  const { networkDevices, networkPoints, internetOutages, siteName, siteCode } = useData();

  const [tab, setTab] = useState<'devices' | 'points' | 'topology' | 'outages'>('devices');
  const [busy, setBusy] = useState(false);

  // Device Modal
  const [devOpen, setDevOpen] = useState(false);
  const [editingDev, setEditingDev] = useState<NetworkDevice | null>(null);
  const [dSite, setDSite] = useState('abu_karim');
  const [dCode, setDCode] = useState('');
  const [dName, setDName] = useState('');
  const [dType, setDType] = useState<NetworkDeviceType>('switch');
  const [dBrand, setDBrand] = useState('');
  const [dModel, setDModel] = useState('');
  const [dRack, setDRack] = useState('');
  const [dIp, setDIp] = useState('');
  const [dMac, setDMac] = useState('');
  const [dPorts, setDPorts] = useState('');
  const [dUplink, setDUplink] = useState('');
  const [dIsp, setDIsp] = useState('');
  const [dStatus, setDStatus] = useState<'operational' | 'degraded' | 'stopped' | 'maintenance'>('operational');
  const [dLastCheck, setDLastCheck] = useState(todayIsoDate());
  const [dNotes, setDNotes] = useState('');

  // Point Modal
  const [ptOpen, setPtOpen] = useState(false);
  const [editingPt, setEditingPt] = useState<NetworkPoint | null>(null);
  const [pSite, setPSite] = useState('abu_karim');
  const [pCode, setPCode] = useState('');
  const [pRoom, setPRoom] = useState('');
  const [pNum, setPNum] = useState('');
  const [pSwitchId, setPSwitchId] = useState('');
  const [pSwitchPort, setPSwitchPort] = useState('');
  const [pPatchPort, setPPatchPort] = useState('');
  const [pIp, setPIp] = useState('');
  const [pStatus, setPStatus] = useState<'active' | 'inactive' | 'faulty' | 'reserved'>('active');
  const [pLastTest, setPLastTest] = useState(todayIsoDate());
  const [pNotes, setPNotes] = useState('');

  // Outage Modal
  const [outOpen, setOutOpen] = useState(false);
  const [editingOut, setEditingOut] = useState<InternetOutage | null>(null);
  const [oSite, setOSite] = useState('abu_karim');
  const [oIsp, setOIsp] = useState('');
  const [oStart, setOStart] = useState('');
  const [oEnd, setOEnd] = useState('');
  const [oDuration, setODuration] = useState('');
  const [oCause, setOCause] = useState('');
  const [oAction, setOAction] = useState('');
  const [oStatus, setOStatus] = useState<'ongoing' | 'resolved'>('ongoing');

  const [deleteConfirm, setDeleteConfirm] = useState<{
    col: 'networkDevices' | 'networkPoints' | 'internetOutages';
    id: string;
    label: string;
    siteId: string;
  } | null>(null);

  const defaultSite =
    selectedSite !== 'all'
      ? selectedSite
      : userProfile?.assignedSite && userProfile.assignedSite !== 'all'
      ? userProfile.assignedSite
      : 'abu_karim';

  const openCreateDev = () => {
    setEditingDev(null);
    setDSite(defaultSite);
    setDCode(`NET-${siteCode(defaultSite)}-${String(networkDevices.length + 1).padStart(3, '0')}`);
    setDName('');
    setDType('switch');
    setDBrand('');
    setDModel('');
    setDRack('');
    setDIp('');
    setDMac('');
    setDPorts('');
    setDUplink('');
    setDIsp('');
    setDStatus('operational');
    setDLastCheck(todayIsoDate());
    setDNotes('');
    setDevOpen(true);
  };

  const openEditDev = (d: NetworkDevice) => {
    setEditingDev(d);
    setDSite(d.siteId);
    setDCode(d.code);
    setDName(d.name);
    setDType(d.deviceType);
    setDBrand(d.brand || '');
    setDModel(d.model || '');
    setDRack(d.roomOrRack || '');
    setDIp(d.ipAddress || '');
    setDMac(d.macAddress || '');
    setDPorts(d.totalPorts ? String(d.totalPorts) : '');
    setDUplink(d.uplinkDeviceId || '');
    setDIsp(d.ispProvider || '');
    setDStatus(d.status);
    setDLastCheck(d.lastCheckDate || '');
    setDNotes(d.notes || '');
    setDevOpen(true);
  };

  const handleSaveDev = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setBusy(true);
    const code = sanitizeCode(dCode || `NET-${networkDevices.length + 1}`, 64);
    const payload = {
      siteId: dSite,
      code,
      name: clampString(dName, 150),
      deviceType: dType,
      brand: clampString(dBrand, 80),
      model: clampString(dModel, 100),
      roomOrRack: clampString(dRack, 120),
      ipAddress: clampString(dIp, 45),
      macAddress: clampString(dMac, 32),
      totalPorts: dPorts ? Math.max(0, Number(dPorts)) : 0,
      uplinkDeviceId: clampString(dUplink, 128),
      ispProvider: clampString(dIsp, 120),
      status: dStatus,
      lastCheckDate: clampString(dLastCheck, 32),
      notes: clampString(dNotes, 1000),
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingDev) {
        await updateDoc(doc(db, 'networkDevices', editingDev.id), payload);
      } else {
        const id = generateDocId('net');
        await setDoc(doc(db, 'networkDevices', id), {
          ...payload,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
        });
      }
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: editingDev ? 'تعديل جهاز شبكة' : 'إضافة جهاز شبكة',
        module: 'الشبكات والإنترنت',
        details: `${code} - ${payload.name}`,
        siteId: dSite,
      });
      setDevOpen(false);
    } catch (err) {
      handleFirestoreError(err, editingDev ? OperationType.UPDATE : OperationType.CREATE, 'networkDevices');
    } finally {
      setBusy(false);
    }
  };

  const openCreatePt = () => {
    setEditingPt(null);
    setPSite(defaultSite);
    setPCode(`PT-${siteCode(defaultSite)}-${String(networkPoints.length + 1).padStart(3, '0')}`);
    setPRoom('');
    setPNum('');
    setPSwitchId('');
    setPSwitchPort('');
    setPPatchPort('');
    setPIp('');
    setPStatus('active');
    setPLastTest(todayIsoDate());
    setPNotes('');
    setPtOpen(true);
  };

  const openEditPt = (p: NetworkPoint) => {
    setEditingPt(p);
    setPSite(p.siteId);
    setPCode(p.pointCode);
    setPRoom(p.room);
    setPNum(p.pointNumber);
    setPSwitchId(p.switchId || '');
    setPSwitchPort(p.switchPort || '');
    setPPatchPort(p.patchPanelPort || '');
    setPIp(p.ipAddress || '');
    setPStatus(p.status);
    setPLastTest(p.lastTestDate || '');
    setPNotes(p.notes || '');
    setPtOpen(true);
  };

  const handleSavePt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setBusy(true);
    const sw = networkDevices.find((d) => d.id === pSwitchId);
    const payload = {
      siteId: pSite,
      pointCode: clampString(pCode, 64),
      room: clampString(pRoom, 120),
      pointNumber: clampString(pNum, 32),
      switchId: sw?.id || '',
      switchName: sw?.name || '',
      switchPort: clampString(pSwitchPort, 32),
      patchPanelPort: clampString(pPatchPort, 32),
      ipAddress: clampString(pIp, 45),
      status: pStatus,
      lastTestDate: clampString(pLastTest, 32),
      notes: clampString(pNotes, 600),
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingPt) {
        await updateDoc(doc(db, 'networkPoints', editingPt.id), payload);
      } else {
        const id = generateDocId('npt');
        await setDoc(doc(db, 'networkPoints', id), {
          ...payload,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
        });
      }
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: editingPt ? 'تعديل نقطة شبكة' : 'إضافة نقطة شبكة',
        module: 'الشبكات والإنترنت',
        details: `${payload.pointCode} (${payload.room})`,
        siteId: pSite,
      });
      setPtOpen(false);
    } catch (err) {
      handleFirestoreError(err, editingPt ? OperationType.UPDATE : OperationType.CREATE, 'networkPoints');
    } finally {
      setBusy(false);
    }
  };

  const openCreateOut = () => {
    setEditingOut(null);
    setOSite(defaultSite);
    setOIsp('');
    setOStart(new Date().toISOString().slice(0, 16));
    setOEnd('');
    setODuration('');
    setOCause('');
    setOAction('');
    setOStatus('ongoing');
    setOutOpen(true);
  };

  const openEditOut = (o: InternetOutage) => {
    setEditingOut(o);
    setOSite(o.siteId);
    setOIsp(o.ispProvider);
    setOStart(o.startedAt);
    setOEnd(o.endedAt || '');
    setODuration(o.durationMinutes ? String(o.durationMinutes) : '');
    setOCause(o.cause);
    setOAction(o.actionTaken || '');
    setOStatus(o.status);
    setOutOpen(true);
  };

  const handleSaveOut = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setBusy(true);
    let computedDur = oDuration ? Number(oDuration) : 0;
    if (!computedDur && oStart && oEnd) {
      const diff = (new Date(oEnd).getTime() - new Date(oStart).getTime()) / 60000;
      if (diff > 0) computedDur = Math.round(diff);
    }
    const payload = {
      siteId: oSite,
      ispProvider: clampString(oIsp, 120),
      startedAt: clampString(oStart, 40),
      endedAt: clampString(oEnd, 40),
      durationMinutes: computedDur,
      cause: clampString(oCause, 600),
      actionTaken: clampString(oAction, 600),
      status: oStatus,
      recordedBy: clampString(userProfile.displayName, 120),
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingOut) {
        await updateDoc(doc(db, 'internetOutages', editingOut.id), payload);
      } else {
        const id = generateDocId('out');
        await setDoc(doc(db, 'internetOutages', id), {
          ...payload,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
        });
      }
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: editingOut ? 'تحديث سجل انقطاع' : 'تسجيل انقطاع إنترنت',
        module: 'الشبكات والإنترنت',
        details: `${payload.ispProvider}: ${payload.cause}`,
        siteId: oSite,
      });
      setOutOpen(false);
    } catch (err) {
      handleFirestoreError(err, editingOut ? OperationType.UPDATE : OperationType.CREATE, 'internetOutages');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteConfirm || !userProfile) return;
    try {
      await deleteDoc(doc(db, deleteConfirm.col, deleteConfirm.id));
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'حذف سجل شبكة',
        module: 'الشبكات والإنترنت',
        details: deleteConfirm.label,
        siteId: deleteConfirm.siteId,
      });
      setDeleteConfirm(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${deleteConfirm.col}/${deleteConfirm.id}`);
    }
  };

  // Topology grouping
  const topologyData = useMemo(() => {
    const core = networkDevices.filter((d) => d.deviceType === 'isp_line' || d.deviceType === 'router');
    const dist = networkDevices.filter(
      (d) => d.deviceType === 'switch' || d.deviceType === 'patch_panel' || d.deviceType === 'rack'
    );
    const edge = networkDevices.filter(
      (d) => d.deviceType === 'access_point' || d.deviceType === 'cable_trunk'
    );
    return { core, dist, edge };
  }, [networkDevices]);

  const handleExportNetwork = () => {
    exportRowsToExcel({
      filename: `network_report_${todayIsoDate()}`,
      sheetName: 'أجهزة ونقاط الشبكة',
      columns: [
        { key: 'code', label: 'الكود' },
        { key: 'name', label: 'الاسم' },
        { key: 'typeLabel', label: 'النوع' },
        { key: 'siteLabel', label: 'الموقع' },
        { key: 'roomOrRack', label: 'الغرفة / الراك' },
        { key: 'ipAddress', label: 'IP Address' },
        { key: 'ispProvider', label: 'مزود الخدمة' },
        { key: 'status', label: 'الحالة' },
        { key: 'lastCheckDate', label: 'آخر فحص' },
      ],
      rows: networkDevices.map((d) => ({
        ...d,
        typeLabel: NETWORK_DEVICE_LABELS[d.deviceType],
        siteLabel: siteName(d.siteId),
      })),
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="إدارة الشبكات والإنترنت (Network Infrastructure)"
        description="تسجيل الراوترات والسويتشات ونقاط الشبكة ومخطط التوصيل وسجل انقطاعات الإنترنت"
        actions={
          <>
            <button
              type="button"
              onClick={handleExportNetwork}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>تصدير Excel</span>
            </button>
            {canManageTech && (
              <button
                type="button"
                onClick={
                  tab === 'points' ? openCreatePt : tab === 'outages' ? openCreateOut : openCreateDev
                }
                className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {tab === 'points'
                    ? 'إضافة نقطة شبكة'
                    : tab === 'outages'
                    ? 'تسجيل انقطاع إنترنت'
                    : 'إضافة جهاز شبكة'}
                </span>
              </button>
            )}
          </>
        }
      />

      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5 flex items-center gap-2.5 text-xs text-slate-700">
        <ShieldAlert className="w-4 h-4 text-teal-700 shrink-0" />
        <span>
          ملاحظة أمنية: لا يتم حفظ أو عرض كلمات مرور الراوترات أو مفاتيح الواي فاي أو بيانات الدخول الحساسة في النظام أو التقارير.
        </span>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg w-fit">
        {[
          { id: 'devices', label: `أجهزة الشبكة والراك (${networkDevices.length})` },
          { id: 'points', label: `نقاط الشبكة (${networkPoints.length})` },
          { id: 'topology', label: 'المخطط الشبكي Topology' },
          { id: 'outages', label: `انقطاعات الإنترنت (${internetOutages.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Devices */}
      {tab === 'devices' && (
        networkDevices.length === 0 ? (
          <EmptyState
            icon={Network}
            title="لا توجد أجهزة شبكة مسجلة"
            description="ابدأ بتسجيل الراوتر، السويتشات، Patch Panels، الراك، ونقاط الوصول اللاسلكي."
            actionLabel={canManageTech ? 'إضافة جهاز شبكة' : undefined}
            onAction={canManageTech ? openCreateDev : undefined}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">الكود</th>
                    <th className="px-4 py-3 font-semibold">الجهاز والنوع</th>
                    <th className="px-4 py-3 font-semibold">الموقع والراك</th>
                    <th className="px-4 py-3 font-semibold">IP / البورتات</th>
                    <th className="px-4 py-3 font-semibold">مزود الخدمة</th>
                    <th className="px-4 py-3 font-semibold">الحالة</th>
                    <th className="px-4 py-3 font-semibold">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {networkDevices.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-bold text-teal-800">{d.code}</td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{d.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {NETWORK_DEVICE_LABELS[d.deviceType]} · {[d.brand, d.model].filter(Boolean).join(' ')}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{siteName(d.siteId)}</div>
                        <div className="text-[11px] text-slate-500">{d.roomOrRack || '—'}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        <div>{d.ipAddress || '—'}</div>
                        {d.totalPorts ? <div className="text-slate-400">{d.totalPorts} منفذ</div> : null}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{d.ispProvider || '—'}</td>
                      <td className="px-4 py-3">
                        <StatusIndicator
                          tone={
                            d.status === 'operational'
                              ? 'success'
                              : d.status === 'stopped'
                              ? 'danger'
                              : 'warning'
                          }
                          label={
                            d.status === 'operational'
                              ? 'يعمل'
                              : d.status === 'degraded'
                              ? 'ضعيف'
                              : d.status === 'maintenance'
                              ? 'صيانة'
                              : 'متوقف'
                          }
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {canManageTech && (
                            <button
                              type="button"
                              onClick={() => openEditDev(d)}
                              className="p-1.5 text-slate-500 hover:text-teal-700 rounded-md"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteConfirm({
                                  col: 'networkDevices',
                                  id: d.id,
                                  label: d.name,
                                  siteId: d.siteId,
                                })
                              }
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
        )
      )}

      {/* Tab 2: Network Points */}
      {tab === 'points' && (
        networkPoints.length === 0 ? (
          <EmptyState
            icon={PlugZap}
            title="لا توجد نقاط شبكة مسجلة"
            description="قم بتسجيل نقاط الشبكة وربط كل نقطة بالسويتش وبورت Patch Panel."
            actionLabel={canManageTech ? 'إضافة نقطة شبكة' : undefined}
            onAction={canManageTech ? openCreatePt : undefined}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">كود النقطة</th>
                    <th className="px-4 py-3 font-semibold">الموقع والغرفة</th>
                    <th className="px-4 py-3 font-semibold">رقم النقطة</th>
                    <th className="px-4 py-3 font-semibold">السويتش والبورت</th>
                    <th className="px-4 py-3 font-semibold">Patch Panel</th>
                    <th className="px-4 py-3 font-semibold">IP / آخر اختبار</th>
                    <th className="px-4 py-3 font-semibold">الحالة</th>
                    <th className="px-4 py-3 font-semibold">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {networkPoints.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-bold text-teal-800">{p.pointCode}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{siteName(p.siteId)}</div>
                        <div className="text-[11px] text-slate-500">{p.room}</div>
                      </td>
                      <td className="px-4 py-3 font-mono">{p.pointNumber}</td>
                      <td className="px-4 py-3">
                        <div>{p.switchName || '—'}</div>
                        <div className="text-[11px] font-mono text-slate-500">Port: {p.switchPort || '—'}</div>
                      </td>
                      <td className="px-4 py-3 font-mono">{p.patchPanelPort || '—'}</td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        <div>{p.ipAddress || '—'}</div>
                        <div className="text-slate-400">{p.lastTestDate || '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusIndicator
                          tone={
                            p.status === 'active'
                              ? 'success'
                              : p.status === 'faulty'
                              ? 'danger'
                              : 'neutral'
                          }
                          label={
                            p.status === 'active'
                              ? 'نشطة'
                              : p.status === 'faulty'
                              ? 'معطلة'
                              : p.status === 'reserved'
                              ? 'احتياطية'
                              : 'غير مفعلة'
                          }
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {canManageTech && (
                            <button
                              type="button"
                              onClick={() => openEditPt(p)}
                              className="p-1.5 text-slate-500 hover:text-teal-700 rounded-md"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteConfirm({
                                  col: 'networkPoints',
                                  id: p.id,
                                  label: p.pointCode,
                                  siteId: p.siteId,
                                })
                              }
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
        )
      )}

      {/* Tab 3: Interactive Topology */}
      {tab === 'topology' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-teal-700" />
                <span>المخطط الهيكلي للشبكة (Network Topology) — {siteName(selectedSite)}</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                تمثيل هيكلي تلقائي للعلاقات بين خطوط الإنترنت والراوترات والسويتشات ونقاط الشبكة المسجلة
              </p>
            </div>
          </div>

          {networkDevices.length === 0 && networkPoints.length === 0 ? (
            <p className="text-xs text-slate-500 py-10 text-center">
              أضف أجهزة ونقاط الشبكة ليتم رسم المخطط التفاعلي تلقائياً.
            </p>
          ) : (
            <div className="space-y-8 py-4">
              {/* Layer 1: ISP & Core Routers */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-500">1. بوابة الإنترنت والراوترات الرئيسية</p>
                <div className="flex flex-wrap gap-3">
                  {topologyData.core.length === 0 ? (
                    <span className="text-xs text-slate-400">لا يوجد راوتر أو خط إنترنت مسجل</span>
                  ) : (
                    topologyData.core.map((d) => (
                      <div
                        key={d.id}
                        className="border border-teal-300 bg-teal-50/50 rounded-xl px-4 py-3 min-w-[200px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-teal-900">{d.code}</span>
                          <span className="text-[11px] text-slate-600">{siteName(d.siteId)}</span>
                        </div>
                        <div className="font-bold text-sm text-slate-900 mt-1">{d.name}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                          {d.ispProvider || d.ipAddress || NETWORK_DEVICE_LABELS[d.deviceType]}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="border-t border-dashed border-slate-300" />

              {/* Layer 2: Switches, Patch Panels & Racks */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-500">2. التوزيع (السويتشات و Patch Panels والراك)</p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {topologyData.dist.map((sw) => {
                    const linkedPts = networkPoints.filter((pt) => pt.switchId === sw.id);
                    return (
                      <div key={sw.id} className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-mono text-xs font-bold text-slate-700">{sw.code}</span>
                            <h4 className="font-bold text-sm text-slate-900">{sw.name}</h4>
                            <p className="text-[11px] text-slate-500">
                              {sw.roomOrRack || 'بدون راك'} · {sw.totalPorts ? `${sw.totalPorts} منفذ` : ''}
                            </p>
                          </div>
                          <StatusIndicator
                            tone={sw.status === 'operational' ? 'success' : 'danger'}
                            label={sw.status === 'operational' ? 'متصل' : 'عطل'}
                          />
                        </div>

                        <div className="pt-2 border-t border-slate-200">
                          <p className="text-[11px] font-semibold text-slate-500 mb-1.5">
                            النقاط المتصلة ({linkedPts.length})
                          </p>
                          {linkedPts.length === 0 ? (
                            <span className="text-[11px] text-slate-400">لا توجد نقاط مربوطة</span>
                          ) : (
                            <div className="space-y-1 max-h-32 overflow-y-auto">
                              {linkedPts.map((pt) => (
                                <div
                                  key={pt.id}
                                  className="flex items-center justify-between text-[11px] bg-white border border-slate-200 rounded px-2 py-1"
                                >
                                  <span className="font-medium text-slate-800">
                                    {pt.pointCode} ({pt.room})
                                  </span>
                                  <span className="font-mono text-slate-500">P{pt.switchPort || '—'}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Layer 3: Wireless & Trunks */}
              {topologyData.edge.length > 0 && (
                <>
                  <div className="border-t border-dashed border-slate-300" />
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-500">3. نقاط الاتصال اللاسلكي ومسارات الكابلات</p>
                    <div className="flex flex-wrap gap-3">
                      {topologyData.edge.map((ap) => (
                        <div key={ap.id} className="border border-slate-200 bg-white rounded-xl px-4 py-3 min-w-[180px]">
                          <div className="font-mono text-xs font-bold text-slate-700">{ap.code}</div>
                          <div className="font-bold text-sm text-slate-900">{ap.name}</div>
                          <div className="text-[11px] text-slate-500">{ap.roomOrRack || '—'}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Internet Outages */}
      {tab === 'outages' && (
        internetOutages.length === 0 ? (
          <EmptyState
            icon={WifiOff}
            title="لا توجد انقطاعات إنترنت مسجلة"
            description="سجل أي انقطاع في خدمة الإنترنت مع وقت البداية والنهاية والسبب والإجراء المتخذ."
            actionLabel={canManageTech ? 'تسجيل انقطاع' : undefined}
            onAction={canManageTech ? openCreateOut : undefined}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">الموقع</th>
                    <th className="px-4 py-3 font-semibold">مزود الخدمة</th>
                    <th className="px-4 py-3 font-semibold">بداية الانقطاع</th>
                    <th className="px-4 py-3 font-semibold">النهاية / المدة</th>
                    <th className="px-4 py-3 font-semibold">السبب والإجراء</th>
                    <th className="px-4 py-3 font-semibold">الحالة</th>
                    <th className="px-4 py-3 font-semibold">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {internetOutages.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold">{siteName(o.siteId)}</td>
                      <td className="px-4 py-3">{o.ispProvider}</td>
                      <td className="px-4 py-3 font-mono">{o.startedAt.replace('T', ' ')}</td>
                      <td className="px-4 py-3 font-mono">
                        <div>{o.endedAt ? o.endedAt.replace('T', ' ') : 'مستمر'}</div>
                        {o.durationMinutes ? (
                          <div className="text-[11px] text-slate-500">{o.durationMinutes} دقيقة</div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="text-slate-900">{o.cause}</div>
                        {o.actionTaken && (
                          <div className="text-[11px] text-emerald-700 mt-0.5">{o.actionTaken}</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusIndicator
                          tone={o.status === 'resolved' ? 'success' : 'danger'}
                          label={o.status === 'resolved' ? 'تمت الاستعادة' : 'منقطع حالياً'}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {canManageTech && (
                            <button
                              type="button"
                              onClick={() => openEditOut(o)}
                              className="p-1.5 text-slate-500 hover:text-teal-700 rounded-md"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteConfirm({
                                  col: 'internetOutages',
                                  id: o.id,
                                  label: o.cause,
                                  siteId: o.siteId,
                                })
                              }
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
        )
      )}

      {/* Device Modal */}
      <Modal
        open={devOpen}
        onClose={() => setDevOpen(false)}
        title={editingDev ? 'تعديل جهاز شبكة' : 'إضافة جهاز شبكة'}
        wide
      >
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">النوع *</label>
              <select
                value={dType}
                onChange={(e) => setDType(e.target.value as NetworkDeviceType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {Object.entries(NETWORK_DEVICE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الكود *</label>
              <input
                type="text"
                required
                value={dCode}
                onChange={(e) => setDCode(sanitizeCode(e.target.value))}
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
                value={dName}
                onChange={(e) => setDName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الماركة</label>
              <input
                type="text"
                value={dBrand}
                onChange={(e) => setDBrand(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموديل</label>
              <input
                type="text"
                value={dModel}
                onChange={(e) => setDModel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الغرفة / الراك</label>
              <input
                type="text"
                value={dRack}
                onChange={(e) => setDRack(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">IP Address</label>
              <input
                type="text"
                value={dIp}
                onChange={(e) => setDIp(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">عدد المنافذ</label>
              <input
                type="number"
                min={0}
                value={dPorts}
                onChange={(e) => setDPorts(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">مزود الخدمة ISP</label>
              <input
                type="text"
                value={dIsp}
                onChange={(e) => setDIsp(e.target.value)}
                placeholder="WE / Orange..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الحالة *</label>
              <select
                value={dStatus}
                onChange={(e) => setDStatus(e.target.value as typeof dStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="operational">يعمل</option>
                <option value="degraded">يعمل ببطء</option>
                <option value="maintenance">تحت الصيانة</option>
                <option value="stopped">متوقف</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ آخر فحص</label>
              <input
                type="date"
                value={dLastCheck}
                onChange={(e) => setDLastCheck(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">ملاحظات (بدون كلمات مرور)</label>
            <textarea
              rows={2}
              value={dNotes}
              onChange={(e) => setDNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setDevOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">حفظ</button>
          </div>
        </form>
      </Modal>

      {/* Network Point Modal */}
      <Modal
        open={ptOpen}
        onClose={() => setPtOpen(false)}
        title={editingPt ? 'تعديل نقطة شبكة' : 'إضافة نقطة شبكة'}
      >
        <form onSubmit={handleSavePt} className="space-y-4">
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">كود النقطة *</label>
              <input type="text" required value={pCode} onChange={(e) => setPCode(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">رقم النقطة *</label>
              <input type="text" required value={pNum} onChange={(e) => setPNum(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الغرفة *</label>
              <input type="text" required value={pRoom} onChange={(e) => setPRoom(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">السويتش المتصل بها</label>
              <select value={pSwitchId} onChange={(e) => setPSwitchId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="">— اختر السويتش —</option>
                {networkDevices
                  .filter((d) => d.siteId === pSite && d.deviceType === 'switch')
                  .map((sw) => (
                    <option key={sw.id} value={sw.id}>{sw.code} — {sw.name}</option>
                  ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">بورت السويتش</label>
              <input type="text" value={pSwitchPort} onChange={(e) => setPSwitchPort(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Patch Panel Port</label>
              <input type="text" value={pPatchPort} onChange={(e) => setPPatchPort(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">عنوان IP</label>
              <input type="text" value={pIp} onChange={(e) => setPIp(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الحالة *</label>
              <select value={pStatus} onChange={(e) => setPStatus(e.target.value as typeof pStatus)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="active">نشطة</option>
                <option value="inactive">غير مفعلة</option>
                <option value="faulty">معطلة</option>
                <option value="reserved">احتياطية</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ آخر اختبار</label>
              <input type="date" value={pLastTest} onChange={(e) => setPLastTest(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">ملاحظات</label>
            <textarea rows={2} value={pNotes} onChange={(e) => setPNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setPtOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">حفظ</button>
          </div>
        </form>
      </Modal>

      {/* Outage Modal */}
      <Modal
        open={outOpen}
        onClose={() => setOutOpen(false)}
        title={editingOut ? 'تحديث سجل انقطاع الإنترنت' : 'تسجيل انقطاع خدمة الإنترنت'}
      >
        <form onSubmit={handleSaveOut} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموقع *</label>
              <select
                value={oSite}
                onChange={(e) => setOSite(e.target.value)}
                disabled={Boolean(userProfile?.assignedSite !== 'all' && !isAdmin)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {sites.filter((s) => s.isActive).map((s) => (
                  <option key={s.id} value={s.id}>{s.nameAr}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">مزود الخدمة *</label>
              <input type="text" required value={oIsp} onChange={(e) => setOIsp(e.target.value)} placeholder="WE / Orange..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">بداية الانقطاع *</label>
              <input type="datetime-local" required value={oStart} onChange={(e) => setOStart(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">نهاية الانقطاع</label>
              <input type="datetime-local" value={oEnd} onChange={(e) => setOEnd(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الحالة *</label>
              <select value={oStatus} onChange={(e) => setOStatus(e.target.value as typeof oStatus)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="ongoing">منقطع حالياً</option>
                <option value="resolved">تمت الاستعادة</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">سبب الانقطاع *</label>
            <textarea required rows={2} value={oCause} onChange={(e) => setOCause(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">الإجراء المتخذ</label>
            <textarea rows={2} value={oAction} onChange={(e) => setOAction(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setOutOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">حفظ</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteConfirm)}
        title="تأكيد الحذف"
        message={`هل تريد حذف (${deleteConfirm?.label})؟`}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteConfirm(null)}
      />
    </div>
  );
}
