import React, { useMemo, useState } from 'react';
import {
  Camera,
  Plus,
  Edit3,
  Trash2,
  ClipboardCheck,
  ShieldAlert,
  FileSpreadsheet,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { recordAuditLog } from '../../lib/audit';
import { exportRowsToExcel } from '../../lib/exportUtils';
import { clampString, generateDocId, todayIsoDate } from '../../lib/validation';
import { CctvSystem } from '../../types';
import {
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
  StatusIndicator,
} from '../ui/SharedUI';

export function CctvView() {
  const { userProfile, sites, selectedSite, canManageTech, canAccessCctv, isAdmin } = useAuth();
  const { cctvSystems, cctvChecks, siteName, siteCode } = useData();

  const [tab, setTab] = useState<'inventory' | 'checks'>('inventory');
  const [busy, setBusy] = useState(false);

  const [sysOpen, setSysOpen] = useState(false);
  const [editingSys, setEditingSys] = useState<CctvSystem | null>(null);
  const [sSite, setSSite] = useState('abu_karim');
  const [sItemType, setSItemType] = useState<'dvr_nvr' | 'camera'>('camera');
  const [sCode, setSCode] = useState('');
  const [sName, setSName] = useState('');
  const [sLocation, setSLocation] = useState('');
  const [sCamType, setSCamType] = useState('IP Dome');
  const [sIp, setSIp] = useState('');
  const [sDvrId, setSDvrId] = useState('');
  const [sChannel, setSChannel] = useState('');
  const [sImageStatus, setSImageStatus] = useState<'clear' | 'blurry' | 'no_signal' | 'na'>('clear');
  const [sRecStatus, setSRecStatus] = useState<'recording' | 'stopped' | 'intermittent'>('recording');
  const [sStorage, setSStorage] = useState('');
  const [sHddStatus, setSHddStatus] = useState<'healthy' | 'warning' | 'failed' | 'na'>('healthy');
  const [sLastCheck, setSLastCheck] = useState(todayIsoDate());
  const [sNotes, setSNotes] = useState('');

  // Periodic Check / Fault Modal
  const [chkOpen, setChkOpen] = useState(false);
  const [cSite, setCSite] = useState('abu_karim');
  const [cType, setCType] = useState<'periodic_check' | 'fault'>('periodic_check');
  const [cTarget, setCTarget] = useState('');
  const [cImgOk, setCImgOk] = useState(true);
  const [cRecOk, setCRecOk] = useState(true);
  const [cDvrOk, setCDvrOk] = useState(true);
  const [cStorageOk, setCStorageOk] = useState(true);
  const [cCovOk, setCCovOk] = useState(true);
  const [cFault, setCFault] = useState('');
  const [cAction, setCAction] = useState('');
  const [cStatus, setCStatus] = useState<'passed' | 'open_fault' | 'resolved'>('passed');
  const [cDate, setCDate] = useState(todayIsoDate());

  const [delTarget, setDelTarget] = useState<{ col: 'cctvSystems' | 'cctvChecks'; id: string; label: string; siteId: string } | null>(null);

  const dvrs = useMemo(() => cctvSystems.filter((c) => c.itemType === 'dvr_nvr'), [cctvSystems]);
  const cameras = useMemo(() => cctvSystems.filter((c) => c.itemType === 'camera'), [cctvSystems]);

  if (!canAccessCctv) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-8 text-center space-y-3">
        <ShieldAlert className="w-8 h-8 text-red-600 mx-auto" />
        <h3 className="text-base font-bold text-slate-900">صلاحية مقيدة</h3>
        <p className="text-sm text-slate-600">
          إدارة منظومة الكاميرات والمراقبة مقتصرة على المستخدمين المخولين فقط من إدارة النظام.
        </p>
      </div>
    );
  }

  const defaultSite =
    selectedSite !== 'all'
      ? selectedSite
      : userProfile?.assignedSite && userProfile.assignedSite !== 'all'
      ? userProfile.assignedSite
      : 'abu_karim';

  const openCreateSys = (type: 'dvr_nvr' | 'camera') => {
    setEditingSys(null);
    setSSite(defaultSite);
    setSItemType(type);
    setSCode(`${type === 'dvr_nvr' ? 'NVR' : 'CAM'}-${siteCode(defaultSite)}-${String(cctvSystems.length + 1).padStart(3, '0')}`);
    setSName('');
    setSLocation('');
    setSCamType(type === 'dvr_nvr' ? 'NVR' : 'IP Bullet / Dome');
    setSIp('');
    setSDvrId('');
    setSChannel('');
    setSImageStatus(type === 'dvr_nvr' ? 'na' : 'clear');
    setSRecStatus('recording');
    setSStorage('');
    setSHddStatus(type === 'dvr_nvr' ? 'healthy' : 'na');
    setSLastCheck(todayIsoDate());
    setSNotes('');
    setSysOpen(true);
  };

  const openEditSys = (c: CctvSystem) => {
    setEditingSys(c);
    setSSite(c.siteId);
    setSItemType(c.itemType);
    setSCode(c.code);
    setSName(c.name);
    setSLocation(c.locationDirection || '');
    setSCamType(c.cameraType || '');
    setSIp(c.ipAddress || '');
    setSDvrId(c.dvrId || '');
    setSChannel(c.channelNumber || '');
    setSImageStatus(c.imageStatus);
    setSRecStatus(c.recordingStatus);
    setSStorage(c.storageCapacity || '');
    setSHddStatus(c.hddStatus);
    setSLastCheck(c.lastCheckDate || '');
    setSNotes(c.notes || '');
    setSysOpen(true);
  };

  const handleSaveSys = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setBusy(true);
    const dvr = dvrs.find((d) => d.id === sDvrId);
    const payload = {
      siteId: sSite,
      itemType: sItemType,
      code: clampString(sCode, 64),
      name: clampString(sName, 150),
      locationDirection: clampString(sLocation, 150),
      cameraType: clampString(sCamType, 80),
      ipAddress: clampString(sIp, 45),
      dvrId: dvr?.id || '',
      dvrName: dvr?.name || '',
      channelNumber: clampString(sChannel, 24),
      imageStatus: sImageStatus,
      recordingStatus: sRecStatus,
      storageCapacity: clampString(sStorage, 64),
      hddStatus: sHddStatus,
      lastCheckDate: clampString(sLastCheck, 32),
      notes: clampString(sNotes, 800),
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingSys) {
        await updateDoc(doc(db, 'cctvSystems', editingSys.id), payload);
      } else {
        const id = generateDocId('cctv');
        await setDoc(doc(db, 'cctvSystems', id), {
          ...payload,
          createdBy: userProfile.uid,
          createdAt: serverTimestamp(),
        });
      }
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: editingSys ? 'تعديل وحدة مراقبة' : 'إضافة وحدة مراقبة',
        module: 'الكاميرات والمراقبة',
        details: `${payload.code} - ${payload.name}`,
        siteId: sSite,
      });
      setSysOpen(false);
    } catch (err) {
      handleFirestoreError(err, editingSys ? OperationType.UPDATE : OperationType.CREATE, 'cctvSystems');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setBusy(true);
    const id = generateDocId('cchk');
    try {
      await setDoc(doc(db, 'cctvChecks', id), {
        siteId: cSite,
        checkType: cType,
        targetCode: clampString(cTarget, 64) || 'ALL',
        imageVisible: cImgOk,
        recordingHealthy: cRecOk,
        dvrWorking: cDvrOk,
        storageHealthy: cStorageOk,
        coverageOk: cCovOk,
        faultDescription: clampString(cFault, 800),
        actionTaken: clampString(cAction, 800),
        status: cStatus,
        inspectorName: clampString(userProfile.displayName, 120),
        checkDate: clampString(cDate, 32),
        createdBy: userProfile.uid,
        createdAt: serverTimestamp(),
      });
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: cType === 'periodic_check' ? 'فحص دوري للكاميرات' : 'تسجيل عطل كاميرات',
        module: 'الكاميرات والمراقبة',
        targetId: id,
        details: `${cTarget} - ${cStatus}`,
        siteId: cSite,
      });
      setChkOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cctvChecks/${id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!delTarget || !userProfile) return;
    try {
      await deleteDoc(doc(db, delTarget.col, delTarget.id));
      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'حذف سجل مراقبة',
        module: 'الكاميرات والمراقبة',
        details: delTarget.label,
        siteId: delTarget.siteId,
      });
      setDelTarget(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${delTarget.col}/${delTarget.id}`);
    }
  };

  const handleExport = () => {
    exportRowsToExcel({
      filename: `cctv_inventory_${todayIsoDate()}`,
      sheetName: 'منظومة المراقبة',
      columns: [
        { key: 'code', label: 'الكود' },
        { key: 'name', label: 'الاسم' },
        { key: 'typeLabel', label: 'النوع' },
        { key: 'siteLabel', label: 'الموقع' },
        { key: 'locationDirection', label: 'الاتجاه / المكان' },
        { key: 'dvrName', label: 'جهاز DVR/NVR' },
        { key: 'channelNumber', label: 'القناة' },
        { key: 'imageStatus', label: 'حالة الصورة' },
        { key: 'recordingStatus', label: 'حالة التسجيل' },
        { key: 'storageCapacity', label: 'سعة التخزين' },
        { key: 'hddStatus', label: 'حالة الهارد' },
        { key: 'lastCheckDate', label: 'آخر فحص' },
      ],
      rows: cctvSystems.map((c) => ({
        ...c,
        typeLabel: c.itemType === 'dvr_nvr' ? 'جهاز تسجيل DVR/NVR' : 'كاميرا',
        siteLabel: siteName(c.siteId),
      })),
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="إدارة الكاميرات والمراقبة (CCTV)"
        description="متابعة الكاميرات وأجهزة DVR/NVR ووحدات التخزين وجدول الفحص الدوري للمخولين فقط"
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
                  onClick={() => openCreateSys('dvr_nvr')}
                  className="inline-flex items-center gap-2 px-3.5 py-2 bg-slate-800 text-white text-xs font-semibold rounded-lg hover:bg-slate-900"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة DVR/NVR</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCreateSys('camera')}
                  className="inline-flex items-center gap-2 px-3.5 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة كاميرا</span>
                </button>
              </>
            )}
          </>
        }
      />

      {/* Summary Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs text-slate-500">أجهزة التسجيل DVR/NVR</span>
          <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">{dvrs.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs text-slate-500">إجمالي الكاميرات</span>
          <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">{cameras.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs text-slate-500">كاميرات تسجل بوضوح</span>
          <p className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
            {cameras.filter((c) => c.imageStatus === 'clear' && c.recordingStatus === 'recording').length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <span className="text-xs text-slate-500">أعطال / بدون إشارة</span>
          <p className="text-xl font-bold text-red-700 mt-1 tabular-nums">
            {cctvSystems.filter((c) => c.imageStatus === 'no_signal' || c.recordingStatus === 'stopped' || c.hddStatus === 'failed').length}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('inventory')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'inventory' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
          >
            الكاميرات وأجهزة التسجيل ({cctvSystems.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('checks')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${tab === 'checks' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
          >
            الفحص الدوري وسجل الأعطال ({cctvChecks.length})
          </button>
        </div>
        {canManageTech && (
          <button
            type="button"
            onClick={() => {
              setCSite(defaultSite);
              setCType('periodic_check');
              setCTarget('');
              setCImgOk(true);
              setCRecOk(true);
              setCDvrOk(true);
              setCStorageOk(true);
              setCCovOk(true);
              setCFault('');
              setCAction('');
              setCStatus('passed');
              setCDate(todayIsoDate());
              setChkOpen(true);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-teal-700 text-teal-800 text-xs font-semibold rounded-lg hover:bg-teal-50"
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>تسجيل فحص دوري / عطل</span>
          </button>
        )}
      </div>

      {tab === 'inventory' ? (
        cctvSystems.length === 0 ? (
          <EmptyState
            icon={Camera}
            title="لا توجد وحدات مراقبة مسجلة"
            description="سجل أجهزة التسجيل DVR/NVR والكاميرات المرتبطة بها لمتابعة جودة الصورة وحالة التخزين."
            actionLabel={canManageTech ? 'إضافة كاميرا' : undefined}
            onAction={canManageTech ? () => openCreateSys('camera') : undefined}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">الكود والنوع</th>
                    <th className="px-4 py-3 font-semibold">الاسم والموقع والاتجاه</th>
                    <th className="px-4 py-3 font-semibold">الربط و IP</th>
                    <th className="px-4 py-3 font-semibold">الصورة والتسجيل</th>
                    <th className="px-4 py-3 font-semibold">التخزين والهارد</th>
                    <th className="px-4 py-3 font-semibold">آخر فحص</th>
                    <th className="px-4 py-3 font-semibold">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cctvSystems.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-teal-800">{c.code}</div>
                        <div className="text-[11px] text-slate-500">
                          {c.itemType === 'dvr_nvr' ? 'جهاز DVR/NVR' : c.cameraType || 'كاميرا'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{c.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {siteName(c.siteId)} · {c.locationDirection || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        <div>{c.ipAddress || '—'}</div>
                        {c.dvrName && (
                          <div className="text-slate-500">
                            {c.dvrName} (CH {c.channelNumber || '—'})
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 space-y-1">
                        {c.itemType === 'camera' && (
                          <div>
                            <StatusIndicator
                              tone={c.imageStatus === 'clear' ? 'success' : c.imageStatus === 'blurry' ? 'warning' : 'danger'}
                              label={c.imageStatus === 'clear' ? 'صورة واضحة' : c.imageStatus === 'blurry' ? 'تشويش' : 'بدون إشارة'}
                            />
                          </div>
                        )}
                        <div>
                          <StatusIndicator
                            tone={c.recordingStatus === 'recording' ? 'success' : 'danger'}
                            label={c.recordingStatus === 'recording' ? 'يسجل' : c.recordingStatus === 'intermittent' ? 'متقطع' : 'متوقف'}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-slate-700">{c.storageCapacity || '—'}</div>
                        {c.hddStatus !== 'na' && (
                          <div className={`text-[11px] font-semibold ${c.hddStatus === 'healthy' ? 'text-emerald-700' : 'text-red-700'}`}>
                            الهارد: {c.hddStatus === 'healthy' ? 'سليم' : c.hddStatus === 'warning' ? 'تحذير' : 'تالف'}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">{c.lastCheckDate || '—'}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {canManageTech && (
                            <button type="button" onClick={() => openEditSys(c)} className="p-1.5 text-slate-500 hover:text-teal-700 rounded-md">
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setDelTarget({ col: 'cctvSystems', id: c.id, label: c.name, siteId: c.siteId })}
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
      ) : cctvChecks.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="لا توجد سجلات فحص دوري"
          description="قم بتسجيل الفحص الدوري للتأكد من ظهور الصورة وسلامة التسجيل والهاردات والتغطية."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">التاريخ والموقع</th>
                  <th className="px-4 py-3 font-semibold">النوع والهدف</th>
                  <th className="px-4 py-3 font-semibold">بنود الفحص (صورة / تسجيل / DVR / تخزين / تغطية)</th>
                  <th className="px-4 py-3 font-semibold">الوصف والإجراء</th>
                  <th className="px-4 py-3 font-semibold">الفاحص</th>
                  <th className="px-4 py-3 font-semibold">النتيجة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cctvChecks.map((chk) => (
                  <tr key={chk.id}>
                    <td className="px-4 py-3">
                      <div className="font-mono">{chk.checkDate}</div>
                      <div className="text-[11px] text-slate-500">{siteName(chk.siteId)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{chk.checkType === 'periodic_check' ? 'فحص دوري' : 'بلاغ عطل'}</div>
                      <div className="font-mono text-[11px] text-slate-500">{chk.targetCode}</div>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-700">
                      صورة: {chk.imageVisible ? '✓' : '✗'} · تسجيل: {chk.recordingHealthy ? '✓' : '✗'} · DVR:{' '}
                      {chk.dvrWorking ? '✓' : '✗'} · تخزين: {chk.storageHealthy ? '✓' : '✗'} · تغطية:{' '}
                      {chk.coverageOk ? '✓' : '✗'}
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <div>{chk.faultDescription || '—'}</div>
                      {chk.actionTaken && <div className="text-[11px] text-emerald-700">{chk.actionTaken}</div>}
                    </td>
                    <td className="px-4 py-3">{chk.inspectorName}</td>
                    <td className="px-4 py-3">
                      <StatusIndicator
                        tone={chk.status === 'passed' || chk.status === 'resolved' ? 'success' : 'danger'}
                        label={chk.status === 'passed' ? 'سليم' : chk.status === 'resolved' ? 'تم الإصلاح' : 'عطل مفتوح'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Camera / DVR Modal */}
      <Modal
        open={sysOpen}
        onClose={() => setSysOpen(false)}
        title={editingSys ? `تعديل ${editingSys.code}` : sItemType === 'dvr_nvr' ? 'إضافة جهاز تسجيل DVR/NVR' : 'إضافة كاميرا مراقبة'}
        wide
      >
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">الكود *</label>
              <input type="text" required value={sCode} onChange={(e) => setSCode(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الاسم *</label>
              <input type="text" required value={sName} onChange={(e) => setSName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">المكان والاتجاه</label>
              <input type="text" value={sLocation} onChange={(e) => setSLocation(e.target.value)} placeholder="المدخل الرئيسي / ممر الاستقبال" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">النوع</label>
              <input type="text" value={sCamType} onChange={(e) => setSCamType(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">IP Address</label>
              <input type="text" value={sIp} onChange={(e) => setSIp(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
          </div>

          {sItemType === 'camera' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">جهاز DVR/NVR المرتبط</label>
                <select value={sDvrId} onChange={(e) => setSDvrId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                  <option value="">— اختر جهاز التسجيل —</option>
                  {dvrs.filter((d) => d.siteId === sSite).map((d) => (
                    <option key={d.id} value={d.id}>{d.code} — {d.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">رقم القناة</label>
                <input type="text" value={sChannel} onChange={(e) => setSChannel(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            {sItemType === 'camera' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">حالة الصورة</label>
                <select value={sImageStatus} onChange={(e) => setSImageStatus(e.target.value as typeof sImageStatus)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                  <option value="clear">واضحة</option>
                  <option value="blurry">تشويش</option>
                  <option value="no_signal">بدون إشارة</option>
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">حالة التسجيل</label>
              <select value={sRecStatus} onChange={(e) => setSRecStatus(e.target.value as typeof sRecStatus)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="recording">يسجل</option>
                <option value="intermittent">متقطع</option>
                <option value="stopped">متوقف</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">سعة التخزين</label>
              <input type="text" value={sStorage} onChange={(e) => setSStorage(e.target.value)} placeholder="4TB / 2TB" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">حالة الهارد</label>
              <select value={sHddStatus} onChange={(e) => setSHddStatus(e.target.value as typeof sHddStatus)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="healthy">سليم</option>
                <option value="warning">تحذير</option>
                <option value="failed">تالف</option>
                <option value="na">غير منطبق</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ آخر فحص</label>
              <input type="date" value={sLastCheck} onChange={(e) => setSLastCheck(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ملاحظات</label>
              <input type="text" value={sNotes} onChange={(e) => setSNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setSysOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">حفظ</button>
          </div>
        </form>
      </Modal>

      {/* Periodic Check Modal */}
      <Modal open={chkOpen} onClose={() => setChkOpen(false)} title="تسجيل فحص دوري / عطل كاميرات">
        <form onSubmit={handleSaveCheck} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">الموقع</label>
              <select
                value={cSite}
                onChange={(e) => setCSite(e.target.value)}
                disabled={Boolean(userProfile?.assignedSite !== 'all' && !isAdmin)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {sites.filter((s) => s.isActive).map((s) => (
                  <option key={s.id} value={s.id}>{s.nameAr}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">نوع السجل</label>
              <select value={cType} onChange={(e) => setCType(e.target.value as typeof cType)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="periodic_check">فحص دوري</option>
                <option value="fault">عطل كاميرا / تسجيل</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">كود الكاميرا / الجهاز</label>
              <input type="text" value={cTarget} onChange={(e) => setCTarget(e.target.value)} placeholder="ALL أو كود الكاميرا" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
            <label className="flex items-center gap-2"><input type="checkbox" checked={cImgOk} onChange={(e) => setCImgOk(e.target.checked)} /> ظهور الصورة</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={cRecOk} onChange={(e) => setCRecOk(e.target.checked)} /> سلامة التسجيل</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={cDvrOk} onChange={(e) => setCDvrOk(e.target.checked)} /> عمل DVR/NVR</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={cStorageOk} onChange={(e) => setCStorageOk(e.target.checked)} /> حالة التخزين</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={cCovOk} onChange={(e) => setCCovOk(e.target.checked)} /> التغطية المطلوبة</label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">النتيجة</label>
              <select value={cStatus} onChange={(e) => setCStatus(e.target.value as typeof cStatus)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="passed">سليم</option>
                <option value="open_fault">عطل مفتوح</option>
                <option value="resolved">تم الإصلاح</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ الفحص</label>
              <input type="date" value={cDate} onChange={(e) => setCDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">وصف الملاحظات / العطل</label>
            <textarea rows={2} value={cFault} onChange={(e) => setCFault(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">الإجراء المتخذ</label>
            <textarea rows={2} value={cAction} onChange={(e) => setCAction(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setChkOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg">إلغاء</button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 rounded-lg">حفظ</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(delTarget)}
        title="تأكيد الحذف"
        message={`هل تريد حذف (${delTarget?.label})؟`}
        onConfirm={handleDelete}
        onCancel={() => setDelTarget(null)}
      />
    </div>
  );
}
