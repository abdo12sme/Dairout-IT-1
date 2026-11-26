import React, { useMemo, useState } from 'react';
import {
  Monitor,
  CheckCircle2,
  AlertTriangle,
  Wrench,
  ClipboardList,
  Clock,
  Wifi,
  Camera,
  Fingerprint,
  BatteryCharging,
  CalendarCheck,
  FileWarning,
  Plus,
  Building2,
  FileSpreadsheet,
  Sparkles,
  Activity,
  Package,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import {
  APP_BRAND_NAME,
  ASSET_CATEGORY_LABELS,
  NavSectionId,
  SITE_TYPE_LABELS,
} from '../../types';
import { SectionHeader, StatusIndicator } from '../ui/SharedUI';

export function DashboardView({
  onNavigate,
}: {
  onNavigate: (section: NavSectionId) => void;
}) {
  const {
    userProfile,
    sites,
    selectedSite,
    setSelectedSite,
    canSwitchSites,
    canAccessCctv,
    isInfoCenter,
  } = useAuth();
  const {
    assets,
    tickets,
    networkDevices,
    internetOutages,
    cctvSystems,
    fingerprintDevices,
    upsUnits,
    inventoryItems,
    preventiveTasks,
    lowCurrentSystems,
    alerts,
    siteName,
  } = useData();

  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const currentMonthPrefix = today.slice(0, 7);
  const activeSites = useMemo(() => sites.filter((s) => s.isActive), [sites]);

  const stats = useMemo(() => {
    const totalAssets = assets.length;
    const operationalAssets = assets.filter((a) => a.status === 'operational').length;
    const degradedAssets = assets.filter((a) => a.status === 'degraded').length;
    const workingAssets = operationalAssets + degradedAssets;
    const stoppedAssets = assets.filter(
      (a) => a.status === 'stopped' || a.status === 'out_of_service'
    ).length;
    const maintAssets = assets.filter((a) => a.status === 'needs_maintenance').length;
    const uninspectedAssets = assets.filter((a) => a.status === 'uninspected').length;

    const totalTickets = tickets.length;
    const openTickets = tickets.filter(
      (t) => t.status !== 'resolved' && t.status !== 'closed'
    ).length;
    const resolvedTickets = tickets.filter(
      (t) => t.status === 'resolved' || t.status === 'closed'
    ).length;
    const overdueTickets = tickets.filter(
      (t) => t.status !== 'resolved' && t.status !== 'closed' && t.dueAt && t.dueAt < today
    ).length;

    const ongoingOutages = internetOutages.filter((o) => o.status === 'ongoing').length;
    const stoppedNetwork = networkDevices.filter((n) => n.status === 'stopped').length;
    const healthyNetwork = networkDevices.filter((n) => n.status === 'operational').length;

    const totalCams = cctvSystems.filter((c) => c.itemType === 'camera').length;
    const faultyCams = cctvSystems.filter(
      (c) => c.imageStatus === 'no_signal' || c.recordingStatus === 'stopped'
    ).length;

    const totalFp = fingerprintDevices.length;
    const offlineFp = fingerprintDevices.filter(
      (f) => f.connectionStatus !== 'connected' || f.syncStatus === 'failed'
    ).length;

    const totalUps = upsUnits.length;
    const warnUps = upsUnits.filter(
      (u) => u.operationalStatus !== 'operational' || u.batteryStatus !== 'healthy' || u.needsSpecialist
    ).length;

    const lowStockCount = inventoryItems.filter((i) => i.currentQuantity <= i.minThreshold).length;

    const monthlyMaintenance =
      preventiveTasks.filter(
        (p) => p.status === 'completed' && (p.executedDate || '').startsWith(currentMonthPrefix)
      ).length +
      tickets.filter(
        (t) =>
          (t.status === 'resolved' || t.status === 'closed') &&
          (t.repairedAt || '').startsWith(currentMonthPrefix)
      ).length;

    const unfulfilledNeeds = lowCurrentSystems.filter(
      (l) => Boolean(l.needsAndRequests && l.needsAndRequests.trim().length > 0)
    ).length;

    const readinessPct = totalAssets > 0 ? Math.round((workingAssets / totalAssets) * 100) : 0;
    const resolutionPct = totalTickets > 0 ? Math.round((resolvedTickets / totalTickets) * 100) : 0;

    return {
      totalAssets,
      operationalAssets,
      degradedAssets,
      workingAssets,
      stoppedAssets,
      maintAssets,
      uninspectedAssets,
      totalTickets,
      openTickets,
      resolvedTickets,
      overdueTickets,
      ongoingOutages,
      stoppedNetwork,
      healthyNetwork,
      totalCams,
      faultyCams,
      totalFp,
      offlineFp,
      totalUps,
      warnUps,
      lowStockCount,
      monthlyMaintenance,
      unfulfilledNeeds,
      readinessPct,
      resolutionPct,
    };
  }, [
    assets,
    tickets,
    internetOutages,
    networkDevices,
    cctvSystems,
    fingerprintDevices,
    upsUnits,
    inventoryItems,
    preventiveTasks,
    lowCurrentSystems,
    today,
    currentMonthPrefix,
  ]);

  // Multi-segment Asset Readiness Donut geometry (r=46, circumference=289.027)
  const assetDonutSegments = useMemo(() => {
    const r = 46;
    const circumference = 2 * Math.PI * r;
    const total = stats.totalAssets;
    if (total === 0) return [];
    const items = [
      { key: 'working', label: 'تعمل بكفاءة', count: stats.operationalAssets, color: '#0D9488' },
      {
        key: 'attention',
        label: 'تحتاج صيانة / منخفضة',
        count: stats.degradedAssets + stats.maintAssets,
        color: '#D97706',
      },
      { key: 'stopped', label: 'متوقفة / خارج الخدمة', count: stats.stoppedAssets, color: '#DC2626' },
      { key: 'uninspected', label: 'غير مفحوصة', count: stats.uninspectedAssets, color: '#94A3B8' },
    ].filter((s) => s.count > 0);

    let offset = 0;
    return items.map((item) => {
      const length = (item.count / total) * circumference;
      const seg = {
        ...item,
        pct: Math.round((item.count / total) * 100),
        dasharray: `${length} ${circumference}`,
        dashoffset: -offset,
      };
      offset += length;
      return seg;
    });
  }, [stats]);

  // Assets by Category
  const assetsByCategory = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const a of assets) {
      counts[a.category] = (counts[a.category] || 0) + 1;
    }
    return Object.entries(counts)
      .map(([key, count]) => ({
        key,
        label: ASSET_CATEGORY_LABELS[key as keyof typeof ASSET_CATEGORY_LABELS] || key,
        count,
      }))
      .sort((a, b) => b.count - a.count);
  }, [assets]);

  // Monthly Faults & Resolution Telemetry (last 6 months)
  const ticketsByMonth = useMemo(() => {
    const months: Array<{
      ym: string;
      label: string;
      total: number;
      resolved: number;
      open: number;
      rate: number;
    }> = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('ar-EG', { month: 'short', year: '2-digit' });
      const matching = tickets.filter((t) => {
        const created = t.createdAt?.toDate ? t.createdAt.toDate().toISOString().slice(0, 7) : '';
        return created === ym;
      });
      const total = matching.length;
      const resolved = matching.filter((t) => t.status === 'resolved' || t.status === 'closed').length;
      months.push({
        ym,
        label,
        total,
        resolved,
        open: Math.max(0, total - resolved),
        rate: total > 0 ? Math.round((resolved / total) * 100) : 0,
      });
    }
    return months;
  }, [tickets]);

  // Multi-Facility Comparison across all active facilities
  const siteComparison = useMemo(() => {
    return activeSites.map((s) => {
      const sAssets = assets.filter((a) => a.siteId === s.id);
      const sTickets = tickets.filter((t) => t.siteId === s.id);
      const sResolved = sTickets.filter(
        (t) => t.status === 'resolved' || t.status === 'closed'
      ).length;
      const sWorking = sAssets.filter(
        (a) => a.status === 'operational' || a.status === 'degraded'
      ).length;
      const sUps = upsUnits.filter((u) => u.siteId === s.id);
      const sUpsHealthy = sUps.filter(
        (u) => u.operationalStatus === 'operational' && u.batteryStatus === 'healthy'
      ).length;
      const sPmDone = preventiveTasks.filter(
        (p) => p.siteId === s.id && p.status === 'completed'
      ).length;
      return {
        id: s.id,
        code: s.siteCode,
        name: s.nameAr,
        siteType: s.siteType ? SITE_TYPE_LABELS[s.siteType] : 'منشأة صحية',
        assetsTotal: sAssets.length,
        assetsWorkingPct: sAssets.length ? Math.round((sWorking / sAssets.length) * 100) : 0,
        ticketsTotal: sTickets.length,
        ticketsResolvedPct: sTickets.length ? Math.round((sResolved / sTickets.length) * 100) : 0,
        upsTotal: sUps.length,
        upsHealthy: sUpsHealthy,
        pmDone: sPmDone,
      };
    });
  }, [activeSites, assets, tickets, upsUnits, preventiveTasks]);

  const duePreventive = useMemo(
    () =>
      preventiveTasks
        .filter((p) => p.status !== 'completed' && (p.status === 'overdue' || p.dueDate <= today))
        .slice(0, 6),
    [preventiveTasks, today]
  );

  // Regular unit user simplified dashboard
  if (userProfile?.role === 'user') {
    return (
      <div className="space-y-6">
        <SectionHeader
          title="لوحة المتابعة الشخصية"
          description={`المنشأة: ${siteName(selectedSite)} · متابعة بلاغات الأعطال المسجلة`}
          actions={
            <button
              type="button"
              onClick={() => onNavigate('tickets')}
              className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white text-sm font-semibold rounded-lg hover:bg-teal-800 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>تسجيل بلاغ عطل جديد</span>
            </button>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <span className="text-xs text-slate-500">إجمالي بلاغاتي</span>
            <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{stats.totalTickets}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <span className="text-xs text-slate-500">بلاغات قيد المعالجة</span>
            <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{stats.openTickets}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <span className="text-xs text-slate-500">بلاغات تم حلها</span>
            <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{stats.resolvedTickets}</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">هل واجهت مشكلة فنية في جهاز أو شبكة؟</h3>
            <p className="text-sm text-slate-500 mt-1">
              يمكنك تسجيل بلاغ عطل مباشر ليقوم مسؤول تكنولوجيا المعلومات بمتابعته وحله.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('tickets')}
            className="px-5 py-2.5 bg-teal-700 text-white text-sm font-semibold rounded-lg hover:bg-teal-800 transition-colors shrink-0"
          >
            الانتقال لبلاغات الأعطال
          </button>
        </div>
      </div>
    );
  }

  const maxCatCount = Math.max(1, ...assetsByCategory.map((c) => c.count));
  const maxMonthCount = Math.max(4, ...ticketsByMonth.map((m) => m.total));
  const chartW = 540;
  const chartH = 190;
  const padL = 32;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const yTicks = [0, Math.ceil(maxMonthCount / 2), maxMonthCount];
  const activeMonth = hoveredMonthIdx !== null ? ticketsByMonth[hoveredMonthIdx] : null;

  // Smooth SVG area path for resolved tickets across the 6 months
  const resolvedPoints = ticketsByMonth.map((m, idx) => {
    const cx = padL + ((idx + 0.5) * plotW) / ticketsByMonth.length;
    const cy = padT + plotH - (m.resolved / maxMonthCount) * plotH;
    return { cx, cy };
  });
  const areaPath =
    resolvedPoints.length > 0
      ? `M ${resolvedPoints[0].cx} ${padT + plotH} ` +
        resolvedPoints.map((p) => `L ${p.cx} ${p.cy}`).join(' ') +
        ` L ${resolvedPoints[resolvedPoints.length - 1].cx} ${padT + plotH} Z`
      : '';
  const linePath =
    resolvedPoints.length > 0
      ? `M ` + resolvedPoints.map((p) => `${p.cx} ${p.cy}`).join(' L ')
      : '';

  return (
    <div className="space-y-6">
      <SectionHeader
        title={`لوحة التحكم التنفيذية · ${APP_BRAND_NAME}`}
        description={
          isInfoCenter
            ? `مركز معلومات الإدارة الصحية بديروط · اطلاع شامل وإصدار تقارير (${siteName(selectedSite)})`
            : `مؤشرات الأداء والجاهزية المباشرة · ${siteName(selectedSite)}`
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canSwitchSites && (
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSelectedSite('all')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    selectedSite === 'all'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  جميع المنشآت ({activeSites.length})
                </button>
                {activeSites.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSite(s.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      selectedSite === s.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {s.nameAr}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50"
            >
              <FileSpreadsheet className="w-4 h-4 text-teal-700" />
              <span>التقارير الرسمية</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ai_memos')}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800"
            >
              <Sparkles className="w-4 h-4" />
              <span>صياغة مذكرة</span>
            </button>
          </div>
        }
      />

      {/* Executive Telemetry Summary Bar */}
      <div className="bg-slate-900 text-white rounded-xl p-5 grid grid-cols-2 md:grid-cols-4 gap-4 items-center">
        <div>
          <span className="text-[11px] text-slate-400">النطاق التشغيلي الحالي</span>
          <p className="text-sm font-bold text-white mt-0.5 truncate">{siteName(selectedSite)}</p>
          <span className="text-[11px] text-teal-400 font-mono tabular-nums">
            {activeSites.length} منشآت نشطة بالإدارة الصحية بديروط
          </span>
        </div>
        <div className="border-r border-slate-800 pr-4">
          <span className="text-[11px] text-slate-400">معدل جاهزية الأصول</span>
          <p className="text-2xl font-bold text-teal-400 mt-0.5 tabular-nums font-mono">
            {stats.readinessPct}%
          </p>
          <span className="text-[11px] text-slate-300 tabular-nums">
            {stats.workingAssets} من أصل {stats.totalAssets} جهاز يعمل
          </span>
        </div>
        <div className="border-r border-slate-800 pr-4">
          <span className="text-[11px] text-slate-400">كفاءة إغلاق الأعطال</span>
          <p className="text-2xl font-bold text-emerald-400 mt-0.5 tabular-nums font-mono">
            {stats.resolutionPct}%
          </p>
          <span className="text-[11px] text-slate-300 tabular-nums">
            {stats.resolvedTickets} محلول · {stats.openTickets} مفتوح
          </span>
        </div>
        <div className="border-r border-slate-800 pr-4">
          <span className="text-[11px] text-slate-400">تنبيهات حرجة وتدخل فوري</span>
          <p
            className={`text-2xl font-bold mt-0.5 tabular-nums font-mono ${
              alerts.filter((a) => a.severity === 'urgent').length > 0
                ? 'text-red-400'
                : 'text-slate-200'
            }`}
          >
            {alerts.filter((a) => a.severity === 'urgent').length}
          </p>
          <span className="text-[11px] text-slate-300 tabular-nums">
            إجمالي التنبيهات النشطة: {alerts.length}
          </span>
        </div>
      </div>

      {/* 14 Direct Operational KPI Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
        <KpiCard label="1. إجمالي الأجهزة" value={stats.totalAssets} icon={Monitor} onClick={() => onNavigate('assets')} />
        <KpiCard label="2. الأجهزة التي تعمل" value={stats.workingAssets} icon={CheckCircle2} tone="success" onClick={() => onNavigate('assets')} />
        <KpiCard label="3. الأجهزة المتوقفة" value={stats.stoppedAssets} icon={AlertTriangle} tone={stats.stoppedAssets > 0 ? 'danger' : 'neutral'} onClick={() => onNavigate('assets')} />
        <KpiCard label="4. تحتاج صيانة" value={stats.maintAssets} icon={Wrench} tone={stats.maintAssets > 0 ? 'warning' : 'neutral'} onClick={() => onNavigate('assets')} />
        <KpiCard label="5. إجمالي البلاغات" value={stats.totalTickets} icon={ClipboardList} onClick={() => onNavigate('tickets')} />
        <KpiCard label="6. البلاغات المفتوحة" value={stats.openTickets} icon={Clock} tone={stats.openTickets > 0 ? 'warning' : 'neutral'} onClick={() => onNavigate('tickets')} />
        <KpiCard label="7. تم حلها" value={stats.resolvedTickets} icon={CheckCircle2} tone="success" onClick={() => onNavigate('tickets')} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
        <KpiCard label="8. البلاغات المتأخرة" value={stats.overdueTickets} icon={AlertTriangle} tone={stats.overdueTickets > 0 ? 'danger' : 'neutral'} onClick={() => onNavigate('tickets')} />
        <KpiCard
          label="9. الشبكة والإنترنت"
          value={
            networkDevices.length === 0
              ? 'غير مسجل'
              : stats.ongoingOutages > 0 || stats.stoppedNetwork > 0
              ? `تنبيه (${stats.ongoingOutages + stats.stoppedNetwork})`
              : 'مستقرة'
          }
          icon={Wifi}
          tone={stats.ongoingOutages > 0 || stats.stoppedNetwork > 0 ? 'danger' : 'success'}
          onClick={() => onNavigate('network')}
        />
        <KpiCard
          label="10. حالة الكاميرات"
          value={
            !canAccessCctv
              ? 'مقيد'
              : stats.totalCams === 0
              ? 'غير مسجل'
              : stats.faultyCams > 0
              ? `عطل (${stats.faultyCams})`
              : `تعمل (${stats.totalCams})`
          }
          icon={Camera}
          tone={stats.faultyCams > 0 ? 'danger' : 'success'}
          onClick={() => canAccessCctv && onNavigate('cctv')}
        />
        <KpiCard
          label="11. أجهزة البصمة"
          value={
            stats.totalFp === 0
              ? 'غير مسجل'
              : stats.offlineFp > 0
              ? `غير متصل (${stats.offlineFp})`
              : `متصل (${stats.totalFp})`
          }
          icon={Fingerprint}
          tone={stats.offlineFp > 0 ? 'danger' : 'success'}
          onClick={() => onNavigate('fingerprint')}
        />
        <KpiCard
          label="12. أجهزة UPS"
          value={
            stats.totalUps === 0
              ? 'غير مسجل'
              : stats.warnUps > 0
              ? `تنبيه (${stats.warnUps})`
              : `سليم (${stats.totalUps})`
          }
          icon={BatteryCharging}
          tone={stats.warnUps > 0 ? 'warning' : 'success'}
          onClick={() => onNavigate('ups')}
        />
        <KpiCard label="13. صيانة هذا الشهر" value={stats.monthlyMaintenance} icon={CalendarCheck} tone="info" onClick={() => onNavigate('preventive')} />
        <KpiCard label="14. احتياجات غير منفذة" value={stats.unfulfilledNeeds} icon={FileWarning} tone={stats.unfulfilledNeeds > 0 ? 'warning' : 'neutral'} onClick={() => onNavigate('low_current')} />
      </div>

      {/* High-Precision Analytics Row 1: Readiness Multi-Segment Donut + Monthly Telemetry SVG Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Multi-Segment SVG Readiness Donut */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">مؤشر جاهزية الأصول والأجهزة</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                التوزيع الفني الفوري لحالة {stats.totalAssets} أصل مسجل
              </p>
            </div>
            <Activity className="w-4 h-4 text-teal-700 shrink-0" />
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-6">
            <div className="relative w-36 h-36 shrink-0">
              <svg viewBox="0 0 120 120" className="w-36 h-36 -rotate-90">
                <circle cx="60" cy="60" r="46" fill="none" stroke="#F1F5F9" strokeWidth="14" />
                {assetDonutSegments.map((seg) => (
                  <circle
                    key={seg.key}
                    cx="60"
                    cy="60"
                    r="46"
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="14"
                    strokeDasharray={seg.dasharray}
                    strokeDashoffset={seg.dashoffset}
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-2xl font-bold text-slate-900 tabular-nums font-mono">
                  {stats.readinessPct}%
                </span>
                <span className="text-[10px] font-semibold text-slate-500">جاهزية كلية</span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-2.5 text-xs">
              {assetDonutSegments.length === 0 ? (
                <p className="text-slate-500 text-center py-4">لا توجد أصول مسجلة في هذا النطاق.</p>
              ) : (
                assetDonutSegments.map((seg) => (
                  <div key={seg.key} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-slate-700 font-medium">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: seg.color }}
                        />
                        <span>{seg.label}</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {seg.count} ({seg.pct}%)
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Ticket Resolution Mini Bar */}
          <div className="pt-4 border-t border-slate-100 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">نسبة إغلاق وحل الأعطال</span>
              <span className="font-mono font-bold text-teal-700 tabular-nums">
                {stats.resolutionPct}% ({stats.resolvedTickets}/{stats.totalTickets})
              </span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-teal-600 transition-all"
                style={{ width: `${stats.resolutionPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Interactive High-Precision SVG Monthly Faults & Resolution Telemetry */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                منحنى ومعدلات الأعطال والإصلاح (آخر 6 أشهر)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeMonth
                  ? `${activeMonth.label}: إجمالي ${activeMonth.total} بلاغ · تم حل ${activeMonth.resolved} (${activeMonth.rate}%)`
                  : 'مرّر المؤشر على أي شهر لاستعراض التفاصيل الدقيقة'}
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-300" />
                <span>إجمالي البلاغات</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-teal-600" />
                <span>تم الحل</span>
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full min-w-[420px] h-52 select-none"
              role="img"
              aria-label="رسم بياني للأعطال الشهرية ونسبة الحل"
            >
              <defs>
                <linearGradient id="resolvedAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0D9488" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#0D9488" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Y-Axis Gridlines & Ticks */}
              {yTicks.map((tick) => {
                const y = padT + plotH - (tick / maxMonthCount) * plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={chartW - padR}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray={tick === 0 ? undefined : '3 3'}
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 6}
                      y={y + 3}
                      textAnchor="end"
                      fill="#64748B"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {/* Smooth Area + Line for Resolved Trend */}
              {areaPath && <path d={areaPath} fill="url(#resolvedAreaGrad)" />}
              {linePath && (
                <path d={linePath} fill="none" stroke="#0F766E" strokeWidth="1.75" />
              )}

              {/* Grouped Bars per Month */}
              {ticketsByMonth.map((m, idx) => {
                const slotW = plotW / ticketsByMonth.length;
                const centerX = padL + (idx + 0.5) * slotW;
                const barW = 14;
                const totalH = (m.total / maxMonthCount) * plotH;
                const resH = (m.resolved / maxMonthCount) * plotH;
                const isHovered = hoveredMonthIdx === idx;

                return (
                  <g
                    key={m.ym}
                    onMouseEnter={() => setHoveredMonthIdx(idx)}
                    onMouseLeave={() => setHoveredMonthIdx(null)}
                    className="cursor-pointer"
                  >
                    {isHovered && (
                      <rect
                        x={padL + idx * slotW + 2}
                        y={padT}
                        width={slotW - 4}
                        height={plotH}
                        rx="4"
                        fill="#F1F5F9"
                      />
                    )}
                    {/* Total bar */}
                    <rect
                      x={centerX - barW - 2}
                      y={padT + plotH - totalH}
                      width={barW}
                      height={Math.max(2, totalH)}
                      rx="3"
                      fill="#CBD5E1"
                    />
                    {/* Resolved bar */}
                    <rect
                      x={centerX + 2}
                      y={padT + plotH - resH}
                      width={barW}
                      height={Math.max(2, resH)}
                      rx="3"
                      fill="#0D9488"
                    />
                    {/* Resolved point */}
                    <circle
                      cx={centerX}
                      cy={padT + plotH - resH}
                      r={isHovered ? 4 : 2.5}
                      fill="#0F766E"
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                    {/* X-axis label */}
                    <text
                      x={centerX}
                      y={chartH - 8}
                      textAnchor="middle"
                      fill={isHovered ? '#0F172A' : '#64748B'}
                      fontWeight={isHovered ? '700' : '500'}
                      fontSize="10"
                    >
                      {m.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </div>

      {/* Row 2: Multi-Facility Performance Matrix + Asset Categories */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                مقارنة الأداء والجاهزية بين المنشآت والوحدات ({siteComparison.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {canSwitchSites
                  ? 'اضغط على أي وحدة لعرض تفاصيلها بالكامل'
                  : 'مؤشرات الأداء والموثوقية التشغيلية للوحدات'}
              </p>
            </div>
            <Building2 className="w-4 h-4 text-teal-700 shrink-0" />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 font-semibold">المنشأة / الوحدة</th>
                  <th className="py-2.5 font-semibold">الأصول</th>
                  <th className="py-2.5 font-semibold w-36">الجاهزية</th>
                  <th className="py-2.5 font-semibold">البلاغات</th>
                  <th className="py-2.5 font-semibold">نسبة الحل</th>
                  <th className="py-2.5 font-semibold">UPS سليم</th>
                  <th className="py-2.5 font-semibold">صيانة وقائية</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {siteComparison.map((row) => {
                  const isActiveRow = selectedSite === row.id;
                  return (
                    <tr
                      key={row.id}
                      onClick={() => canSwitchSites && setSelectedSite(row.id)}
                      className={`${
                        canSwitchSites ? 'cursor-pointer hover:bg-slate-50' : ''
                      } ${isActiveRow ? 'bg-teal-50/50' : ''}`}
                    >
                      <td className="py-3">
                        <div className="font-semibold text-slate-900 flex items-center gap-2">
                          <span className="font-mono text-[10px] text-teal-800">{row.code}</span>
                          <span>{row.name}</span>
                        </div>
                        <span className="text-[10px] text-slate-400">{row.siteType}</span>
                      </td>
                      <td className="py-3 font-mono tabular-nums font-semibold text-slate-800">
                        {row.assetsTotal}
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${
                                row.assetsWorkingPct >= 80
                                  ? 'bg-emerald-600'
                                  : row.assetsWorkingPct >= 50
                                  ? 'bg-amber-500'
                                  : 'bg-red-600'
                              }`}
                              style={{ width: `${row.assetsWorkingPct}%` }}
                            />
                          </div>
                          <span className="font-mono tabular-nums font-bold text-slate-800 w-9 text-left">
                            {row.assetsWorkingPct}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 font-mono tabular-nums">{row.ticketsTotal}</td>
                      <td className="py-3 font-mono tabular-nums text-teal-700 font-bold">
                        {row.ticketsResolvedPct}%
                      </td>
                      <td className="py-3 font-mono tabular-nums text-slate-700">
                        {row.upsHealthy}/{row.upsTotal}
                      </td>
                      <td className="py-3 font-mono tabular-nums">{row.pmDone}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Asset Category Breakdown */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">توزيع الأصول حسب النوع</h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">{assets.length} أصل</span>
          </div>
          {assetsByCategory.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-10">
              لا توجد أجهزة مسجلة بعد لعرض التوزيع البياني.
            </p>
          ) : (
            <div className="space-y-3">
              {assetsByCategory.map((c) => {
                const pct = Math.round((c.count / maxCatCount) * 100);
                return (
                  <div key={c.key} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-700 font-medium truncate">{c.label}</span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {c.count}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-slate-800 rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Infrastructure Health Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900">مؤشرات البنية التحتية والتيار الخفيف والمخزون</h3>
          <span className="text-xs text-slate-500">{siteName(selectedSite)}</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
          <SubsystemMetric
            icon={Wifi}
            title="الشبكة والإنترنت"
            primary={`${stats.healthyNetwork}/${networkDevices.length}`}
            secondary={stats.ongoingOutages > 0 ? `${stats.ongoingOutages} انقطاع حالي` : 'اتصال مستقر'}
            tone={stats.ongoingOutages > 0 || stats.stoppedNetwork > 0 ? 'danger' : 'success'}
            onClick={() => onNavigate('network')}
          />
          <SubsystemMetric
            icon={Camera}
            title="كاميرات المراقبة"
            primary={canAccessCctv ? `${stats.totalCams - stats.faultyCams}/${stats.totalCams}` : 'مقيد'}
            secondary={canAccessCctv ? (stats.faultyCams > 0 ? `${stats.faultyCams} كاميرا بعطل` : 'تسجيل منتظم') : 'للمخولين فقط'}
            tone={!canAccessCctv ? 'neutral' : stats.faultyCams > 0 ? 'danger' : 'success'}
            onClick={() => canAccessCctv && onNavigate('cctv')}
          />
          <SubsystemMetric
            icon={Fingerprint}
            title="أجهزة البصمة"
            primary={`${stats.totalFp - stats.offlineFp}/${stats.totalFp}`}
            secondary={stats.offlineFp > 0 ? `${stats.offlineFp} يحتاج فحص` : 'مزامنة منتظمة'}
            tone={stats.offlineFp > 0 ? 'danger' : 'success'}
            onClick={() => onNavigate('fingerprint')}
          />
          <SubsystemMetric
            icon={BatteryCharging}
            title="الطاقة الاحتياطية UPS"
            primary={`${stats.totalUps - stats.warnUps}/${stats.totalUps}`}
            secondary={stats.warnUps > 0 ? `${stats.warnUps} يحتاج بطارية/فحص` : 'بطاريات سليمة'}
            tone={stats.warnUps > 0 ? 'warning' : 'success'}
            onClick={() => onNavigate('ups')}
          />
          <SubsystemMetric
            icon={Zap}
            title="أنظمة التيار الخفيف"
            primary={`${lowCurrentSystems.length}`}
            secondary={stats.unfulfilledNeeds > 0 ? `${stats.unfulfilledNeeds} احتياج مرفوع` : 'لا توجد احتياجات'}
            tone={stats.unfulfilledNeeds > 0 ? 'warning' : 'success'}
            onClick={() => onNavigate('low_current')}
          />
          <SubsystemMetric
            icon={Package}
            title="الأحبار وقطع الغيار"
            primary={`${inventoryItems.length} صنف`}
            secondary={stats.lowStockCount > 0 ? `${stats.lowStockCount} تحت الحد الأدنى` : 'رصيد آمن'}
            tone={stats.lowStockCount > 0 ? 'warning' : 'success'}
            onClick={() => onNavigate('inventory')}
          />
        </div>
      </div>

      {/* Due/Overdue Preventive Tasks & Active Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900">مهام الصيانة الوقائية المستحقة والمتأخرة</h3>
            <button
              type="button"
              onClick={() => onNavigate('preventive')}
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              عرض التقويم
            </button>
          </div>
          {duePreventive.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              لا توجد مهام صيانة وقائية متأخرة أو مستحقة اليوم.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {duePreventive.map((task) => (
                <div key={task.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-slate-900">{task.targetName}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {siteName(task.siteId)} · الاستحقاق: {task.dueDate}
                    </p>
                  </div>
                  <StatusIndicator
                    tone={task.dueDate < today || task.status === 'overdue' ? 'danger' : 'warning'}
                    label={task.dueDate < today || task.status === 'overdue' ? 'متأخرة' : 'مستحقة اليوم'}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900">التنبيهات الفنية والإدارية المباشرة</h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">{alerts.length} تنبيه</span>
          </div>
          {alerts.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              جميع الأنظمة والمخزون في حالة مستقرة ولا توجد تنبيهات نشطة.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {alerts.slice(0, 8).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onNavigate(a.section)}
                  className="w-full text-right py-3 hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{a.title}</p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">{a.detail}</p>
                  </div>
                  <StatusIndicator
                    tone={a.severity === 'urgent' ? 'danger' : 'warning'}
                    label={a.severity === 'urgent' ? 'عاجل' : 'تحذير'}
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon: Icon,
  tone = 'neutral',
  onClick,
}: {
  label: string;
  value: string | number;
  icon: React.ElementType;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  onClick?: () => void;
}) {
  const toneColors: Record<string, string> = {
    neutral: 'text-slate-900',
    success: 'text-emerald-700',
    warning: 'text-amber-700',
    danger: 'text-red-700',
    info: 'text-teal-700',
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className="bg-white border border-slate-200 hover:border-teal-500 rounded-xl p-4 text-right transition-colors flex flex-col justify-between gap-2"
    >
      <div className="flex items-center justify-between gap-2 w-full">
        <span className="text-[11px] font-medium text-slate-500 truncate">{label}</span>
        <Icon className={`w-4 h-4 shrink-0 ${toneColors[tone]}`} />
      </div>
      <span className={`text-lg font-bold tabular-nums ${toneColors[tone]}`}>{value}</span>
    </button>
  );
}

function SubsystemMetric({
  icon: Icon,
  title,
  primary,
  secondary,
  tone,
  onClick,
}: {
  icon: React.ElementType;
  title: string;
  primary: string;
  secondary: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  onClick: () => void;
}) {
  const toneText = {
    success: 'text-emerald-700',
    warning: 'text-amber-700',
    danger: 'text-red-700',
    neutral: 'text-slate-500',
  }[tone];

  return (
    <button
      type="button"
      onClick={onClick}
      className="text-right p-2.5 rounded-lg hover:bg-slate-50 transition-colors space-y-1"
    >
      <div className="flex items-center justify-between gap-1 text-slate-600">
        <span className="font-semibold truncate">{title}</span>
        <Icon className={`w-3.5 h-3.5 shrink-0 ${toneText}`} />
      </div>
      <div className="text-base font-bold font-mono tabular-nums text-slate-900">{primary}</div>
      <div className={`text-[11px] font-medium truncate ${toneText}`}>{secondary}</div>
    </button>
  );
}
