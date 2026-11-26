import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, Printer, FileText } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { exportRowsToExcel, ReportColumn } from '../../lib/exportUtils';
import { todayIsoDate } from '../../lib/validation';
import {
  APP_BRAND_NAME,
  ASSET_CATEGORY_LABELS,
  ASSET_STATUS_LABELS,
  INVENTORY_CATEGORY_LABELS,
  LOW_CURRENT_CATEGORY_LABELS,
  NETWORK_DEVICE_LABELS,
  PREVENTIVE_FREQ_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
} from '../../types';
import { SectionHeader } from '../ui/SharedUI';

type ReportId =
  | 'r1_assets'
  | 'r2_stopped_assets'
  | 'r3_maint_assets'
  | 'r4_monthly_tickets'
  | 'r5_completed_maint'
  | 'r6_open_tickets'
  | 'r7_network'
  | 'r8_cctv'
  | 'r9_fingerprint'
  | 'r10_low_current'
  | 'r11_ups'
  | 'r12_inventory'
  | 'r13_needs'
  | 'r14_site_comparison'
  | 'r15_executive';

interface ReportDef {
  id: ReportId;
  title: string;
  restrictedCctv?: boolean;
}

const REPORT_DEFS: ReportDef[] = [
  { id: 'r1_assets', title: '1. تقرير حصر الأجهزة لكل موقع' },
  { id: 'r2_stopped_assets', title: '2. تقرير الأجهزة المتوقفة وخارج الخدمة' },
  { id: 'r3_maint_assets', title: '3. تقرير الأجهزة التي تحتاج صيانة' },
  { id: 'r4_monthly_tickets', title: '4. تقرير الأعطال الشهري' },
  { id: 'r5_completed_maint', title: '5. تقرير الصيانة المنفذة' },
  { id: 'r6_open_tickets', title: '6. تقرير الأعطال المفتوحة' },
  { id: 'r7_network', title: '7. تقرير الشبكة والإنترنت' },
  { id: 'r8_cctv', title: '8. تقرير الكاميرات والمراقبة', restrictedCctv: true },
  { id: 'r9_fingerprint', title: '9. تقرير أجهزة البصمة' },
  { id: 'r10_low_current', title: '10. تقرير أنظمة التيار الخفيف' },
  { id: 'r11_ups', title: '11. تقرير أجهزة UPS' },
  { id: 'r12_inventory', title: '12. تقرير الأحبار وقطع الغيار' },
  { id: 'r13_needs', title: '13. تقرير الاحتياجات الفنية' },
  { id: 'r14_site_comparison', title: '14. تقرير مقارنة المنشآت والوحدات الصحية' },
  { id: 'r15_executive', title: '15. التقرير الشامل للإدارة' },
];

export function ReportsView() {
  const { userProfile, sites, selectedSite, canAccessCctv } = useAuth();
  const {
    assets,
    tickets,
    networkDevices,
    networkPoints,
    internetOutages,
    cctvSystems,
    fingerprintDevices,
    lowCurrentSystems,
    upsUnits,
    inventoryItems,
    preventiveTasks,
    staffProfiles,
    siteName,
  } = useData();

  const [activeReport, setActiveReport] = useState<ReportId>('r1_assets');
  const [monthFilter, setMonthFilter] = useState(new Date().toISOString().slice(0, 7));
  const [recommendations, setRecommendations] = useState('');
  const [managerOverrides, setManagerOverrides] = useState<Record<string, string>>({});

  const activeSites = useMemo(() => sites.filter((s) => s.isActive), [sites]);
  const approvalSites = useMemo(
    () => (selectedSite === 'all' ? activeSites : activeSites.filter((s) => s.id === selectedSite)),
    [activeSites, selectedSite]
  );

  const getSiteManagerName = (siteId: string) => {
    const manual = managerOverrides[siteId]?.trim();
    if (manual) return manual;
    return (
      staffProfiles.find(
        (p) => p.role === 'site_manager' && p.assignedSite === siteId && p.isActive
      )?.displayName || ''
    );
  };

  const availableReports = REPORT_DEFS.filter((r) => !r.restrictedCctv || canAccessCctv);

  const reportData = useMemo<{
    title: string;
    columns: ReportColumn[];
    rows: Record<string, string | number>[];
    summary: Array<{ label: string; value: string | number }>;
  }>(() => {
    switch (activeReport) {
      case 'r1_assets':
        return {
          title: 'تقرير حصر الأصول والأجهزة',
          columns: [
            { key: 'assetCode', label: 'كود الجهاز' },
            { key: 'name', label: 'اسم الجهاز' },
            { key: 'cat', label: 'النوع' },
            { key: 'site', label: 'الموقع' },
            { key: 'room', label: 'الغرفة / القسم' },
            { key: 'custodian', label: 'المستلم' },
            { key: 'serial', label: 'الرقم المسلسل' },
            { key: 'status', label: 'الحالة' },
          ],
          rows: assets.map((a) => ({
            assetCode: a.assetCode,
            name: a.name,
            cat: ASSET_CATEGORY_LABELS[a.category],
            site: siteName(a.siteId),
            room: a.roomOrDept || '—',
            custodian: a.custodianName || '—',
            serial: a.serialNumber || '—',
            status: ASSET_STATUS_LABELS[a.status],
          })),
          summary: [
            { label: 'إجمالي الأجهزة', value: assets.length },
            { label: 'تعمل', value: assets.filter((a) => a.status === 'operational' || a.status === 'degraded').length },
            { label: 'متوقفة / تحتاج صيانة', value: assets.filter((a) => a.status === 'stopped' || a.status === 'needs_maintenance' || a.status === 'out_of_service').length },
          ],
        };

      case 'r2_stopped_assets': {
        const list = assets.filter((a) => a.status === 'stopped' || a.status === 'out_of_service');
        return {
          title: 'تقرير الأجهزة المتوقفة وخارج الخدمة',
          columns: [
            { key: 'assetCode', label: 'الكود' },
            { key: 'name', label: 'اسم الجهاز' },
            { key: 'site', label: 'الموقع' },
            { key: 'room', label: 'الغرفة' },
            { key: 'status', label: 'الحالة' },
            { key: 'notes', label: 'الملاحظات' },
          ],
          rows: list.map((a) => ({
            assetCode: a.assetCode,
            name: a.name,
            site: siteName(a.siteId),
            room: a.roomOrDept || '—',
            status: ASSET_STATUS_LABELS[a.status],
            notes: a.notes || '—',
          })),
          summary: [{ label: 'إجمالي الأجهزة المتوقفة / خارج الخدمة', value: list.length }],
        };
      }

      case 'r3_maint_assets': {
        const list = assets.filter((a) => a.status === 'needs_maintenance' || a.status === 'degraded');
        return {
          title: 'تقرير الأجهزة التي تحتاج صيانة أو تعمل بكفاءة منخفضة',
          columns: [
            { key: 'assetCode', label: 'الكود' },
            { key: 'name', label: 'اسم الجهاز' },
            { key: 'site', label: 'الموقع' },
            { key: 'status', label: 'الحالة' },
            { key: 'lastMaint', label: 'آخر صيانة' },
            { key: 'notes', label: 'الملاحظات' },
          ],
          rows: list.map((a) => ({
            assetCode: a.assetCode,
            name: a.name,
            site: siteName(a.siteId),
            status: ASSET_STATUS_LABELS[a.status],
            lastMaint: a.lastMaintenanceDate || '—',
            notes: a.notes || '—',
          })),
          summary: [{ label: 'إجمالي الأجهزة المحتاجة لصيانة', value: list.length }],
        };
      }

      case 'r4_monthly_tickets': {
        const list = tickets.filter((t) => {
          const ym = t.createdAt?.toDate ? t.createdAt.toDate().toISOString().slice(0, 7) : '';
          return !monthFilter || !ym || ym === monthFilter;
        });
        return {
          title: `تقرير الأعطال الشهري (${monthFilter})`,
          columns: [
            { key: 'num', label: 'رقم البلاغ' },
            { key: 'site', label: 'الموقع' },
            { key: 'reporter', label: 'مقدم البلاغ' },
            { key: 'asset', label: 'كود الجهاز' },
            { key: 'desc', label: 'الوصف' },
            { key: 'priority', label: 'الأولوية' },
            { key: 'status', label: 'الحالة' },
          ],
          rows: list.map((t) => ({
            num: t.ticketNumber,
            site: siteName(t.siteId),
            reporter: t.reporterName,
            asset: t.assetCode || '—',
            desc: t.problemDescription,
            priority: TICKET_PRIORITY_LABELS[t.priority],
            status: TICKET_STATUS_LABELS[t.status],
          })),
          summary: [
            { label: 'إجمالي بلاغات الشهر', value: list.length },
            { label: 'تم الحل / مغلق', value: list.filter((t) => t.status === 'resolved' || t.status === 'closed').length },
            { label: 'مفتوحة', value: list.filter((t) => t.status !== 'resolved' && t.status !== 'closed').length },
          ],
        };
      }

      case 'r5_completed_maint': {
        const doneTickets = tickets.filter((t) => t.status === 'resolved' || t.status === 'closed');
        const donePm = preventiveTasks.filter((p) => p.status === 'completed');
        const rows = [
          ...doneTickets.map((t) => ({
            type: 'صيانة علاجية (بلاغ)',
            ref: t.ticketNumber,
            site: siteName(t.siteId),
            target: t.assetCode || t.problemDescription.slice(0, 40),
            action: t.actionTaken || '—',
            tech: t.technicianName || t.assignedTo || '—',
            date: t.repairedAt || '—',
          })),
          ...donePm.map((p) => ({
            type: `صيانة وقائية (${PREVENTIVE_FREQ_LABELS[p.frequency]})`,
            ref: 'PM',
            site: siteName(p.siteId),
            target: p.targetName,
            action: p.checkResult || '—',
            tech: p.executorName || '—',
            date: p.executedDate || '—',
          })),
        ];
        return {
          title: 'تقرير الصيانة المنفذة (العلاجية والوقائية)',
          columns: [
            { key: 'type', label: 'نوع الصيانة' },
            { key: 'ref', label: 'المرجع' },
            { key: 'site', label: 'الموقع' },
            { key: 'target', label: 'الجهاز / النظام' },
            { key: 'action', label: 'الإجراء / النتيجة' },
            { key: 'tech', label: 'المنفذ' },
            { key: 'date', label: 'تاريخ التنفيذ' },
          ],
          rows,
          summary: [
            { label: 'أعمال الصيانة العلاجية', value: doneTickets.length },
            { label: 'أعمال الصيانة الوقائية', value: donePm.length },
            { label: 'الإجمالي الكلي', value: rows.length },
          ],
        };
      }

      case 'r6_open_tickets': {
        const list = tickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed');
        return {
          title: 'تقرير الأعطال المفتوحة وقيد المعالجة',
          columns: [
            { key: 'num', label: 'رقم البلاغ' },
            { key: 'site', label: 'الموقع' },
            { key: 'dept', label: 'القسم' },
            { key: 'desc', label: 'المشكلة' },
            { key: 'priority', label: 'الأولوية' },
            { key: 'status', label: 'الحالة' },
            { key: 'assigned', label: 'المسؤول' },
          ],
          rows: list.map((t) => ({
            num: t.ticketNumber,
            site: siteName(t.siteId),
            dept: t.department || '—',
            desc: t.problemDescription,
            priority: TICKET_PRIORITY_LABELS[t.priority],
            status: TICKET_STATUS_LABELS[t.status],
            assigned: t.assignedTo || 'غير معين',
          })),
          summary: [
            { label: 'إجمالي البلاغات المفتوحة', value: list.length },
            { label: 'بلاغات عاجلة', value: list.filter((t) => t.priority === 'urgent').length },
          ],
        };
      }

      case 'r7_network':
        return {
          title: 'تقرير الشبكة والإنترنت',
          columns: [
            { key: 'code', label: 'الكود' },
            { key: 'name', label: 'اسم الجهاز' },
            { key: 'type', label: 'النوع' },
            { key: 'site', label: 'الموقع' },
            { key: 'ip', label: 'IP Address' },
            { key: 'isp', label: 'مزود الخدمة' },
            { key: 'status', label: 'الحالة' },
          ],
          rows: networkDevices.map((d) => ({
            code: d.code,
            name: d.name,
            type: NETWORK_DEVICE_LABELS[d.deviceType],
            site: siteName(d.siteId),
            ip: d.ipAddress || '—',
            isp: d.ispProvider || '—',
            status: d.status === 'operational' ? 'يعمل' : d.status === 'stopped' ? 'متوقف' : 'صيانة/بطء',
          })),
          summary: [
            { label: 'أجهزة الشبكة', value: networkDevices.length },
            { label: 'نقاط الشبكة المسجلة', value: networkPoints.length },
            { label: 'إجمالي الانقطاعات المسجلة', value: internetOutages.length },
          ],
        };

      case 'r8_cctv':
        return {
          title: 'تقرير الكاميرات وأنظمة المراقبة (سري للمخولين)',
          columns: [
            { key: 'code', label: 'الكود' },
            { key: 'name', label: 'الاسم' },
            { key: 'site', label: 'الموقع' },
            { key: 'loc', label: 'المكان والاتجاه' },
            { key: 'img', label: 'حالة الصورة' },
            { key: 'rec', label: 'حالة التسجيل' },
            { key: 'hdd', label: 'حالة الهارد' },
          ],
          rows: cctvSystems.map((c) => ({
            code: c.code,
            name: c.name,
            site: siteName(c.siteId),
            loc: c.locationDirection || '—',
            img: c.imageStatus,
            rec: c.recordingStatus,
            hdd: c.hddStatus,
          })),
          summary: [
            { label: 'أجهزة DVR/NVR', value: cctvSystems.filter((c) => c.itemType === 'dvr_nvr').length },
            { label: 'إجمالي الكاميرات', value: cctvSystems.filter((c) => c.itemType === 'camera').length },
          ],
        };

      case 'r9_fingerprint':
        return {
          title: 'تقرير أجهزة البصمة والحضور والانصراف',
          columns: [
            { key: 'code', label: 'الكود' },
            { key: 'name', label: 'الاسم' },
            { key: 'site', label: 'الموقع' },
            { key: 'ip', label: 'IP' },
            { key: 'sw', label: 'البرنامج' },
            { key: 'conn', label: 'الاتصال' },
            { key: 'sync', label: 'المزامنة' },
            { key: 'lastSync', label: 'آخر مزامنة' },
          ],
          rows: fingerprintDevices.map((f) => ({
            code: f.deviceCode,
            name: f.name,
            site: siteName(f.siteId),
            ip: f.ipAddress || '—',
            sw: f.linkedSoftware || '—',
            conn: f.connectionStatus === 'connected' ? 'متصل' : 'غير متصل/متذبذب',
            sync: f.syncStatus === 'synced' ? 'متزامن' : 'فشل/معلق',
            lastSync: f.lastSyncAt || '—',
          })),
          summary: [{ label: 'إجمالي أجهزة البصمة', value: fingerprintDevices.length }],
        };

      case 'r10_low_current':
        return {
          title: 'تقرير أنظمة التيار الخفيف',
          columns: [
            { key: 'cat', label: 'الفئة' },
            { key: 'name', label: 'النظام' },
            { key: 'site', label: 'الموقع' },
            { key: 'qty', label: 'العدد' },
            { key: 'status', label: 'الحالة' },
            { key: 'auth', label: 'الجهة المختصة' },
            { key: 'next', label: 'الفحص القادم' },
          ],
          rows: lowCurrentSystems.map((l) => ({
            cat: LOW_CURRENT_CATEGORY_LABELS[l.systemCategory],
            name: l.name,
            site: siteName(l.siteId),
            qty: l.quantity,
            status: l.operationalStatus,
            auth: l.responsibleAuthority || '—',
            next: l.nextInspectionDate || '—',
          })),
          summary: [{ label: 'إجمالي الأنظمة المسجلة', value: lowCurrentSystems.length }],
        };

      case 'r11_ups':
        return {
          title: 'تقرير أجهزة UPS ومصادر الطاقة الاحتياطية',
          columns: [
            { key: 'code', label: 'الكود' },
            { key: 'name', label: 'الاسم' },
            { key: 'site', label: 'الموقع' },
            { key: 'cap', label: 'القدرة' },
            { key: 'op', label: 'التشغيل' },
            { key: 'bat', label: 'البطارية' },
            { key: 'rt', label: 'الاختبار (دقيقة)' },
            { key: 'next', label: 'الصيانة القادمة' },
          ],
          rows: upsUnits.map((u) => ({
            code: u.upsCode,
            name: u.name,
            site: siteName(u.siteId),
            cap: u.capacityVaW,
            op: u.operationalStatus,
            bat: u.batteryStatus,
            rt: u.runtimeMinutes || 0,
            next: u.nextMaintenanceDate || '—',
          })),
          summary: [
            { label: 'إجمالي وحدات UPS', value: upsUnits.length },
            { label: 'وحدات تحتاج تدخل أو تغيير بطارية', value: upsUnits.filter((u) => u.batteryStatus !== 'healthy' || u.operationalStatus !== 'operational').length },
          ],
        };

      case 'r12_inventory':
        return {
          title: 'تقرير الأحبار وقطع الغيار والمستهلكات',
          columns: [
            { key: 'code', label: 'الكود' },
            { key: 'name', label: 'الصنف' },
            { key: 'cat', label: 'التصنيف' },
            { key: 'site', label: 'الموقع' },
            { key: 'qty', label: 'الكمية الحالية' },
            { key: 'min', label: 'الحد الأدنى' },
            { key: 'unit', label: 'الوحدة' },
          ],
          rows: inventoryItems.map((i) => ({
            code: i.itemCode,
            name: i.name,
            cat: INVENTORY_CATEGORY_LABELS[i.category],
            site: siteName(i.siteId),
            qty: i.currentQuantity,
            min: i.minThreshold,
            unit: i.unit,
          })),
          summary: [
            { label: 'إجمالي الأصناف', value: inventoryItems.length },
            { label: 'أصناف منخفضة المخزون', value: inventoryItems.filter((i) => i.currentQuantity <= i.minThreshold).length },
          ],
        };

      case 'r13_needs': {
        const rows = [
          ...lowCurrentSystems
            .filter((l) => l.needsAndRequests)
            .map((l) => ({
              source: LOW_CURRENT_CATEGORY_LABELS[l.systemCategory],
              site: siteName(l.siteId),
              item: l.name,
              need: l.needsAndRequests || '—',
            })),
          ...inventoryItems
            .filter((i) => i.currentQuantity <= i.minThreshold)
            .map((i) => ({
              source: 'نقص مخزون ومستهلكات',
              site: siteName(i.siteId),
              item: i.name,
              need: `الرصيد ${i.currentQuantity} (الحد الأدنى ${i.minThreshold} ${i.unit})`,
            })),
          ...tickets
            .filter((t) => t.status === 'awaiting_parts' || t.status === 'escalated')
            .map((t) => ({
              source: `بلاغ ${t.ticketNumber}`,
              site: siteName(t.siteId),
              item: t.assetCode || 'عطل فني',
              need: t.problemDescription,
            })),
        ];
        return {
          title: 'تقرير الاحتياجات الفنية المرفوعة للإدارة',
          columns: [
            { key: 'source', label: 'المصدر / النظام' },
            { key: 'site', label: 'الموقع' },
            { key: 'item', label: 'البند' },
            { key: 'need', label: 'الاحتياج المطلوب' },
          ],
          rows,
          summary: [{ label: 'إجمالي الاحتياجات غير المنفذة', value: rows.length }],
        };
      }

      case 'r14_site_comparison':
        return {
          title: 'تقرير مقارنة أداء المنشآت والوحدات الصحية',
          columns: [
            { key: 'site', label: 'الموقع' },
            { key: 'assets', label: 'إجمالي الأجهزة' },
            { key: 'working', label: 'تعمل' },
            { key: 'stopped', label: 'متوقفة' },
            { key: 'tickets', label: 'إجمالي البلاغات' },
            { key: 'openTickets', label: 'مفتوحة' },
            { key: 'ups', label: 'أجهزة UPS' },
            { key: 'pmDone', label: 'صيانة وقائية منفذة' },
          ],
          rows: sites.map((s) => {
            const sa = assets.filter((a) => a.siteId === s.id);
            const st = tickets.filter((t) => t.siteId === s.id);
            return {
              site: s.nameAr,
              assets: sa.length,
              working: sa.filter((a) => a.status === 'operational' || a.status === 'degraded').length,
              stopped: sa.filter((a) => a.status === 'stopped' || a.status === 'out_of_service').length,
              tickets: st.length,
              openTickets: st.filter((t) => t.status !== 'resolved' && t.status !== 'closed').length,
              ups: upsUnits.filter((u) => u.siteId === s.id).length,
              pmDone: preventiveTasks.filter((p) => p.siteId === s.id && p.status === 'completed').length,
            };
          }),
          summary: [{ label: 'عدد المواقع المشمولة', value: sites.length }],
        };

      case 'r15_executive':
      default:
        return {
          title: 'التقرير الشامل للإدارة (ملخص تنفيذي)',
          columns: [
            { key: 'metric', label: 'البند / المنظومة' },
            { key: 'total', label: 'الإجمالي' },
            { key: 'healthy', label: 'سليم / منفذ' },
            { key: 'issues', label: 'ملاحظات / أعطال / نقص' },
          ],
          rows: [
            {
              metric: 'الأصول والأجهزة التقنية',
              total: assets.length,
              healthy: assets.filter((a) => a.status === 'operational' || a.status === 'degraded').length,
              issues: assets.filter((a) => a.status === 'stopped' || a.status === 'needs_maintenance' || a.status === 'out_of_service').length,
            },
            {
              metric: 'بلاغات الأعطال والصيانة',
              total: tickets.length,
              healthy: tickets.filter((t) => t.status === 'resolved' || t.status === 'closed').length,
              issues: tickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed').length,
            },
            {
              metric: 'أجهزة ونقاط الشبكة',
              total: networkDevices.length + networkPoints.length,
              healthy: networkDevices.filter((n) => n.status === 'operational').length + networkPoints.filter((p) => p.status === 'active').length,
              issues: networkDevices.filter((n) => n.status === 'stopped').length + internetOutages.filter((o) => o.status === 'ongoing').length,
            },
            {
              metric: 'أجهزة البصمة',
              total: fingerprintDevices.length,
              healthy: fingerprintDevices.filter((f) => f.connectionStatus === 'connected').length,
              issues: fingerprintDevices.filter((f) => f.connectionStatus !== 'connected' || f.syncStatus === 'failed').length,
            },
            {
              metric: 'أنظمة التيار الخفيف',
              total: lowCurrentSystems.length,
              healthy: lowCurrentSystems.filter((l) => l.operationalStatus === 'operational').length,
              issues: lowCurrentSystems.filter((l) => l.operationalStatus !== 'operational').length,
            },
            {
              metric: 'أجهزة UPS',
              total: upsUnits.length,
              healthy: upsUnits.filter((u) => u.operationalStatus === 'operational' && u.batteryStatus === 'healthy').length,
              issues: upsUnits.filter((u) => u.operationalStatus !== 'operational' || u.batteryStatus !== 'healthy').length,
            },
            {
              metric: 'المستهلكات وقطع الغيار',
              total: inventoryItems.length,
              healthy: inventoryItems.filter((i) => i.currentQuantity > i.minThreshold).length,
              issues: inventoryItems.filter((i) => i.currentQuantity <= i.minThreshold).length,
            },
            {
              metric: 'الصيانة الوقائية',
              total: preventiveTasks.length,
              healthy: preventiveTasks.filter((p) => p.status === 'completed').length,
              issues: preventiveTasks.filter((p) => p.status !== 'completed').length,
            },
          ],
          summary: [
            { label: 'الموقع المشمول بالتقرير', value: siteName(selectedSite) },
            { label: 'تاريخ الإصدار', value: todayIsoDate() },
          ],
        };
    }
  }, [
    activeReport,
    assets,
    tickets,
    networkDevices,
    networkPoints,
    internetOutages,
    cctvSystems,
    fingerprintDevices,
    lowCurrentSystems,
    upsUnits,
    inventoryItems,
    preventiveTasks,
    sites,
    selectedSite,
    monthFilter,
    siteName,
  ]);

  const handleExportExcel = () => {
    exportRowsToExcel({
      filename: `${activeReport}_${todayIsoDate()}`,
      sheetName: reportData.title.slice(0, 31),
      columns: reportData.columns,
      rows: reportData.rows,
      summaryRows: reportData.summary,
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="وحدة التقارير الرسمية (PDF و Excel)"
        description="15 تقريراً إدارياً وفنياً جاهزاً للطباعة الرسمية والاعتماد الإداري والتصدير"
        actions={
          <>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>تصدير Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / حفظ PDF</span>
            </button>
          </>
        }
      />

      {/* Report Selector */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-4 no-print">
        <div className="md:col-span-5">
          <label className="block text-xs font-semibold text-slate-700 mb-1">اختر التقرير الرسمي</label>
          <select
            value={activeReport}
            onChange={(e) => setActiveReport(e.target.value as ReportId)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {availableReports.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
        </div>
        {activeReport === 'r4_monthly_tickets' && (
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">الشهر</label>
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        )}
        <div className={activeReport === 'r4_monthly_tickets' ? 'md:col-span-4' : 'md:col-span-7'}>
          <label className="block text-xs font-semibold text-slate-700 mb-1">الملاحظات والتوصيات المرفقة بالتقرير</label>
          <input
            type="text"
            value={recommendations}
            onChange={(e) => setRecommendations(e.target.value)}
            placeholder="أضف توصيات فنية أو إدارية لتظهر أسفل التقرير المطبوع..."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        {approvalSites.map((s) => (
          <div key={s.id} className="md:col-span-6">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              اسم مدير {s.nameAr} (للاعتماد — اختياري)
            </label>
            <input
              type="text"
              value={managerOverrides[s.id] || ''}
              onChange={(e) =>
                setManagerOverrides((prev) => ({ ...prev, [s.id]: e.target.value }))
              }
              placeholder={getSiteManagerName(s.id) || 'يُترك فارغاً لترك خانة التوقيع اليدوي'}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        ))}
      </div>

      {/* Official Printable Report Sheet */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6 print-container">
        {/* Formal Header */}
        <div className="border-b-2 border-slate-800 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-teal-800 font-bold text-xs">
              <FileText className="w-4 h-4" />
              <span>الإدارة الصحية بديروط · {APP_BRAND_NAME}</span>
            </div>
            <h3 className="text-xl font-bold text-slate-900">{reportData.title}</h3>
            <p className="text-xs text-slate-600">
              الموقع: <strong>{siteName(selectedSite)}</strong>
            </p>
          </div>
          <div className="text-xs text-slate-600 space-y-1 sm:text-left">
            <div>
              تاريخ التقرير: <strong className="font-mono">{todayIsoDate()}</strong>
            </div>
            <div>
              إعداد: <strong>{userProfile?.displayName}</strong>
            </div>
          </div>
        </div>

        {/* Summary Totals */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {reportData.summary.map((s) => (
            <div key={s.label} className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <span className="text-[11px] text-slate-500">{s.label}</span>
              <p className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">{s.value}</p>
            </div>
          ))}
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-xs text-right">
            <thead className="bg-slate-100 border-b border-slate-200 text-slate-800">
              <tr>
                <th className="px-3 py-2.5 font-bold w-10">#</th>
                {reportData.columns.map((c) => (
                  <th key={c.key} className="px-3 py-2.5 font-bold">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {reportData.rows.length === 0 ? (
                <tr>
                  <td colSpan={reportData.columns.length + 1} className="px-4 py-8 text-center text-slate-500">
                    لا توجد بيانات مسجلة مطابقة لهذا التقرير حالياً.
                  </td>
                </tr>
              ) : (
                reportData.rows.map((row, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2 font-mono text-slate-500 tabular-nums">{idx + 1}</td>
                    {reportData.columns.map((c) => (
                      <td key={c.key} className="px-3 py-2 text-slate-800">
                        {row[c.key] ?? '—'}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Notes & Recommendations */}
        <div className="border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-1">
          <h4 className="text-xs font-bold text-slate-800">الملاحظات والتوصيات:</h4>
          <p className="text-xs text-slate-700 leading-relaxed">
            {recommendations.trim() || 'لا توجد ملاحظات إضافية.'}
          </p>
        </div>

        {/* Formal Signatures Block */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 pt-6 border-t border-slate-300 text-xs">
          <div className="space-y-4">
            <p className="font-bold text-slate-900">معد التقرير / {APP_BRAND_NAME}</p>
            <p className="text-slate-600">الاسم: {userProfile?.displayName}</p>
            <p className="text-slate-500">التوقيع: ...........................................</p>
          </div>

          {selectedSite === 'all' && (
            <div className="space-y-4">
              <p className="font-bold text-slate-900">اعتماد مركز معلومات الإدارة الصحية بديروط</p>
              <p className="text-slate-600">الاسم: ...........................................</p>
              <p className="text-slate-500">التوقيع والختم: ...................................</p>
            </div>
          )}

          {approvalSites.map((s) => {
            const mgrName = getSiteManagerName(s.id);
            return (
              <div key={s.id} className="space-y-4">
                <p className="font-bold text-slate-900">اعتماد مدير {s.nameAr}</p>
                <p className="text-slate-600">
                  الاسم: {mgrName || '...........................................'}
                </p>
                <p className="text-slate-500">التوقيع والختم: ...................................</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
