import { Timestamp } from 'firebase/firestore';

export type UserRole = 'admin' | 'info_center' | 'it_officer' | 'site_manager' | 'user';
export type SiteType = 'center' | 'unit' | 'admin_dept';
export const APP_BRAND_NAME = 'Dairout IT Team';

export type AssetCategory =
  | 'desktop'
  | 'laptop'
  | 'printer'
  | 'copier'
  | 'fax'
  | 'network'
  | 'fingerprint'
  | 'dvr_nvr'
  | 'camera'
  | 'ups'
  | 'other';

export type AssetStatus =
  | 'operational'
  | 'degraded'
  | 'needs_maintenance'
  | 'stopped'
  | 'out_of_service'
  | 'uninspected';

export type TicketPriority = 'low' | 'medium' | 'high' | 'urgent';

export type TicketStatus =
  | 'new'
  | 'open'
  | 'in_progress'
  | 'awaiting_parts'
  | 'escalated'
  | 'resolved'
  | 'closed';

export type NetworkDeviceType =
  | 'router'
  | 'switch'
  | 'patch_panel'
  | 'access_point'
  | 'rack'
  | 'isp_line'
  | 'cable_trunk';

export type LowCurrentCategory =
  | 'cctv'
  | 'network'
  | 'fire_alarm'
  | 'public_address'
  | 'intercom'
  | 'ups'
  | 'other';

export type InventoryCategory =
  | 'toner'
  | 'drum'
  | 'cables'
  | 'rj45'
  | 'power_adapter'
  | 'pc_parts'
  | 'ups_battery'
  | 'network_supplies'
  | 'other';

export type PreventiveFrequency = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annual';

export type DocumentType =
  | 'device_photo'
  | 'handover'
  | 'maintenance_report'
  | 'fault_memo'
  | 'quotation'
  | 'warranty'
  | 'network_diagram'
  | 'inspection_report'
  | 'supply_request'
  | 'other';

export type LinkedEntityType = 'site' | 'asset' | 'ticket' | 'low_current' | 'network';

export interface Site {
  id: string;
  siteCode: string;
  nameAr: string;
  nameEn: string;
  directorate?: string;
  address?: string;
  siteType?: SiteType;
  isActive: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserProfile {
  id: string;
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  role: UserRole;
  assignedSite: string;
  department?: string;
  isActive: boolean;
  cctvAuthorized: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StaffProfile {
  id: string;
  uid: string;
  displayName: string;
  role: UserRole;
  assignedSite: string;
  department?: string;
  isActive: boolean;
  updatedAt?: Timestamp;
}

export interface RoleInvitation {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  assignedSite: string;
  department?: string;
  cctvAuthorized: boolean;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface Asset {
  id: string;
  assetCode: string;
  name: string;
  category: AssetCategory;
  brand?: string;
  model?: string;
  serialNumber?: string;
  receivedDate?: string;
  siteId: string;
  roomOrDept?: string;
  custodianName?: string;
  status: AssetStatus;
  specs?: string;
  ipAddress?: string;
  macAddress?: string;
  lastMaintenanceDate?: string;
  warrantyUntil?: string;
  imageDataUrl?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AssetMovement {
  id: string;
  assetId: string;
  assetCode: string;
  assetName: string;
  fromSiteId: string;
  toSiteId: string;
  fromRoom?: string;
  toRoom?: string;
  fromCustodian?: string;
  toCustodian?: string;
  reason?: string;
  movedBy: string;
  movedAt: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface Ticket {
  id: string;
  ticketNumber: string;
  siteId: string;
  reporterId: string;
  reporterName: string;
  department?: string;
  deviceCategory?: string;
  assetId?: string;
  assetCode?: string;
  problemDescription: string;
  priority: TicketPriority;
  status: TicketStatus;
  assignedTo?: string;
  attachmentDataUrl?: string;
  attachmentName?: string;
  rootCause?: string;
  inspectionSteps?: string;
  actionTaken?: string;
  partsUsed?: string;
  repairedAt?: string;
  resolutionDurationMinutes?: number;
  technicianName?: string;
  closureNotes?: string;
  dueAt?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NetworkDevice {
  id: string;
  siteId: string;
  code: string;
  name: string;
  deviceType: NetworkDeviceType;
  brand?: string;
  model?: string;
  roomOrRack?: string;
  ipAddress?: string;
  macAddress?: string;
  totalPorts?: number;
  uplinkDeviceId?: string;
  ispProvider?: string;
  status: 'operational' | 'degraded' | 'stopped' | 'maintenance';
  lastCheckDate?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NetworkPoint {
  id: string;
  siteId: string;
  pointCode: string;
  room: string;
  pointNumber: string;
  switchId?: string;
  switchName?: string;
  switchPort?: string;
  patchPanelPort?: string;
  ipAddress?: string;
  status: 'active' | 'inactive' | 'faulty' | 'reserved';
  lastTestDate?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InternetOutage {
  id: string;
  siteId: string;
  ispProvider: string;
  startedAt: string;
  endedAt?: string;
  durationMinutes?: number;
  cause: string;
  actionTaken?: string;
  status: 'ongoing' | 'resolved';
  recordedBy: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CctvSystem {
  id: string;
  siteId: string;
  itemType: 'dvr_nvr' | 'camera';
  code: string;
  name: string;
  locationDirection?: string;
  cameraType?: string;
  ipAddress?: string;
  dvrId?: string;
  dvrName?: string;
  channelNumber?: string;
  imageStatus: 'clear' | 'blurry' | 'no_signal' | 'na';
  recordingStatus: 'recording' | 'stopped' | 'intermittent';
  storageCapacity?: string;
  hddStatus: 'healthy' | 'warning' | 'failed' | 'na';
  lastCheckDate?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CctvCheck {
  id: string;
  siteId: string;
  checkType: 'periodic_check' | 'fault';
  targetCode: string;
  imageVisible: boolean;
  recordingHealthy: boolean;
  dvrWorking: boolean;
  storageHealthy: boolean;
  coverageOk: boolean;
  faultDescription?: string;
  actionTaken?: string;
  status: 'passed' | 'open_fault' | 'resolved';
  inspectorName: string;
  checkDate: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface FingerprintDevice {
  id: string;
  siteId: string;
  deviceCode: string;
  name: string;
  model?: string;
  serialNumber?: string;
  ipAddress?: string;
  macAddress?: string;
  linkedSoftware?: string;
  connectionStatus: 'connected' | 'disconnected' | 'unstable';
  syncStatus: 'synced' | 'failed' | 'pending';
  lastSyncAt?: string;
  lastMaintenanceAt?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface FingerprintLog {
  id: string;
  siteId: string;
  deviceId: string;
  deviceCode: string;
  logType: 'issue' | 'settings_change';
  issueCategory: 'offline' | 'sync_failed' | 'missing_punches' | 'network_error' | 'hardware_fault' | 'settings_update';
  description: string;
  settingsChanged?: string;
  responsibleName: string;
  status: 'open' | 'resolved' | 'logged';
  actionTaken?: string;
  eventDate: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface LowCurrentSystem {
  id: string;
  siteId: string;
  systemCategory: LowCurrentCategory;
  name: string;
  components?: string;
  quantity: number;
  manufacturer?: string;
  model?: string;
  operationalStatus: 'operational' | 'partial' | 'needs_inspection' | 'stopped' | 'referred';
  lastInspectionDate?: string;
  nextInspectionDate?: string;
  faultsSummary?: string;
  maintenanceSummary?: string;
  responsibleAuthority?: string;
  needsAndRequests?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface LowCurrentInspection {
  id: string;
  siteId: string;
  systemId: string;
  systemName: string;
  systemCategory?: string;
  inspectionDate: string;
  nextInspectionDate?: string;
  findings: string;
  referredToAuthority?: string;
  referralRef?: string;
  status: 'ok' | 'needs_followup' | 'referred_specialist';
  inspectorName: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface UpsUnit {
  id: string;
  siteId: string;
  upsCode: string;
  name: string;
  brand?: string;
  model?: string;
  capacityVaW: string;
  connectedDevices?: string;
  operationalStatus: 'operational' | 'warning' | 'stopped';
  batteryStatus: 'healthy' | 'weak' | 'replace_immediately';
  lastTestDate?: string;
  runtimeMinutes?: number;
  lastMaintenanceDate?: string;
  nextMaintenanceDate?: string;
  needsSpecialist: boolean;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InventoryItem {
  id: string;
  siteId: string;
  itemCode: string;
  name: string;
  category: InventoryCategory;
  currentQuantity: number;
  minThreshold: number;
  unit: string;
  lastSupplier?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InventoryMovement {
  id: string;
  siteId: string;
  itemId: string;
  itemName: string;
  movementType: 'in' | 'out';
  quantity: number;
  recipientOrDept?: string;
  supplier?: string;
  movementDate: string;
  notes?: string;
  recordedBy: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface PreventiveTask {
  id: string;
  siteId: string;
  frequency: PreventiveFrequency;
  targetName: string;
  dueDate: string;
  checklistItems?: string;
  checkResult?: string;
  status: 'pending' | 'completed' | 'overdue';
  executorName?: string;
  executedDate?: string;
  nextCheckDate?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DocumentRecord {
  id: string;
  siteId: string;
  title: string;
  docType: DocumentType;
  linkedEntityType: LinkedEntityType;
  linkedEntityId?: string;
  linkedEntityCode?: string;
  fileName?: string;
  mimeType?: string;
  fileDataUrl?: string;
  externalUrl?: string;
  notes?: string;
  uploadedBy: string;
  uploadedByName: string;
  createdAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  action: string;
  module: string;
  targetId?: string;
  details: string;
  siteId: string;
  createdAt?: Timestamp;
}

export type NavSectionId =
  | 'dashboard'
  | 'assets'
  | 'tickets'
  | 'network'
  | 'cctv'
  | 'fingerprint'
  | 'low_current'
  | 'ups'
  | 'inventory'
  | 'preventive'
  | 'documents'
  | 'reports'
  | 'ai_memos'
  | 'admin';

export const DEFAULT_SITES: Array<{
  id: string;
  siteCode: string;
  nameAr: string;
  nameEn: string;
  directorate: string;
  siteType: SiteType;
}> = [
  {
    id: 'abu_karim',
    siteCode: 'AK',
    nameAr: 'مركز طب أسرة أبو كريم',
    nameEn: 'Abu Karim Family Medicine Center',
    directorate: 'الإدارة الصحية بديروط',
    siteType: 'center',
  },
  {
    id: 'bawit',
    siteCode: 'BW',
    nameAr: 'وحدة طب أسرة باويط',
    nameEn: 'Bawit Family Medicine Unit',
    directorate: 'الإدارة الصحية بديروط',
    siteType: 'unit',
  },
];

export const SITE_TYPE_LABELS: Record<SiteType, string> = {
  center: 'مركز طب أسرة',
  unit: 'وحدة طب أسرة',
  admin_dept: 'قسم / مقر إدارة صحية',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'مدير النظام (الإدارة المركزية)',
  info_center: 'مركز معلومات الإدارة (اطلاع وتقارير شاملة)',
  it_officer: 'مسؤول تكنولوجيا المعلومات للوحدة / المركز',
  site_manager: 'مدير الوحدة / المركز',
  user: 'مستخدم وحدة (إبلاغ عن الأعطال)',
};

export const ASSET_CATEGORY_LABELS: Record<AssetCategory, string> = {
  desktop: 'جهاز كمبيوتر مكتبي',
  laptop: 'لابتوب',
  printer: 'طابعة',
  copier: 'ماكينة تصوير',
  fax: 'جهاز فاكس',
  network: 'جهاز شبكة',
  fingerprint: 'جهاز بصمة',
  dvr_nvr: 'جهاز تسجيل DVR/NVR',
  camera: 'كاميرا مراقبة',
  ups: 'جهاز UPS',
  other: 'أجهزة أخرى',
};

export const ASSET_STATUS_LABELS: Record<AssetStatus, string> = {
  operational: 'يعمل',
  degraded: 'يعمل بكفاءة منخفضة',
  needs_maintenance: 'يحتاج صيانة',
  stopped: 'متوقف',
  out_of_service: 'خارج الخدمة',
  uninspected: 'غير مفحوص',
};

export const TICKET_PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: 'منخفضة',
  medium: 'متوسطة',
  high: 'عالية',
  urgent: 'عاجل',
};

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  new: 'جديد',
  open: 'مفتوح',
  in_progress: 'جارٍ العمل',
  awaiting_parts: 'بانتظار قطع غيار',
  escalated: 'محال إلى الإدارة المختصة',
  resolved: 'تم الحل',
  closed: 'مغلق',
};

export const NETWORK_DEVICE_LABELS: Record<NetworkDeviceType, string> = {
  router: 'راوتر (Router)',
  switch: 'سويتش (Switch)',
  patch_panel: 'باتش بانل (Patch Panel)',
  access_point: 'نقطة اتصال لاسلكي (AP)',
  rack: 'غرفة شبكة / راك',
  isp_line: 'خط مزود خدمة الإنترنت',
  cable_trunk: 'مسار كابلات رئيسي',
};

export const LOW_CURRENT_CATEGORY_LABELS: Record<LowCurrentCategory, string> = {
  cctv: 'أنظمة المراقبة CCTV',
  network: 'البنية التحتية للشبكات',
  fire_alarm: 'أنظمة إنذار الحريق',
  public_address: 'أنظمة الإذاعة الداخلية والنداء',
  intercom: 'أنظمة الإنتركم',
  ups: 'أنظمة الطاقة الاحتياطية UPS',
  other: 'أنظمة تيار خفيف أخرى',
};

export const INVENTORY_CATEGORY_LABELS: Record<InventoryCategory, string> = {
  toner: 'أحبار طابعات',
  drum: 'وحدات درام',
  cables: 'كابلات شبكة وطاقة',
  rj45: 'رؤوس RJ45',
  power_adapter: 'محولات طاقة',
  pc_parts: 'قطع غيار كمبيوتر',
  ups_battery: 'بطاريات UPS',
  network_supplies: 'مستلزمات شبكة',
  other: 'مستهلكات أخرى',
};

export const PREVENTIVE_FREQ_LABELS: Record<PreventiveFrequency, string> = {
  daily: 'يومي',
  weekly: 'أسبوعي',
  monthly: 'شهري',
  quarterly: 'ربع سنوي',
  annual: 'سنوي',
};

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  device_photo: 'صورة جهاز',
  handover: 'محضر تسليم واستلام',
  maintenance_report: 'تقرير صيانة',
  fault_memo: 'مذكرة عطل',
  quotation: 'عرض سعر',
  warranty: 'مستند ضمان',
  network_diagram: 'مخطط شبكة',
  inspection_report: 'تقرير فحص',
  supply_request: 'خطاب طلب احتياجات',
  other: 'مستند آخر',
};
