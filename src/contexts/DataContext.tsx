import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from './AuthContext';
import {
  Asset,
  AssetMovement,
  AuditLog,
  CctvCheck,
  CctvSystem,
  DocumentRecord,
  FingerprintDevice,
  FingerprintLog,
  InternetOutage,
  InventoryItem,
  InventoryMovement,
  LowCurrentInspection,
  LowCurrentSystem,
  NavSectionId,
  NetworkDevice,
  NetworkPoint,
  PreventiveTask,
  StaffProfile,
  Ticket,
  UpsUnit,
  UserProfile,
} from '../types';

export interface SystemAlert {
  id: string;
  severity: 'urgent' | 'warning';
  title: string;
  detail: string;
  siteId: string;
  section: NavSectionId;
}

interface DataContextValue {
  loading: boolean;
  assets: Asset[];
  assetMovements: AssetMovement[];
  tickets: Ticket[];
  networkDevices: NetworkDevice[];
  networkPoints: NetworkPoint[];
  internetOutages: InternetOutage[];
  cctvSystems: CctvSystem[];
  cctvChecks: CctvCheck[];
  fingerprintDevices: FingerprintDevice[];
  fingerprintLogs: FingerprintLog[];
  lowCurrentSystems: LowCurrentSystem[];
  lowCurrentInspections: LowCurrentInspection[];
  upsUnits: UpsUnit[];
  inventoryItems: InventoryItem[];
  inventoryMovements: InventoryMovement[];
  preventiveTasks: PreventiveTask[];
  documents: DocumentRecord[];
  staffProfiles: StaffProfile[];
  allUsers: UserProfile[];
  auditLogs: AuditLog[];
  alerts: SystemAlert[];
  siteName: (siteId: string) => string;
  siteCode: (siteId: string) => string;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const {
    authReady,
    firebaseUser,
    userProfile,
    sites,
    selectedSite,
    isAdmin,
    isInfoCenter,
    isItOfficer,
    isSiteManager,
    canAccessCctv,
  } = useAuth();

  const [loading, setLoading] = useState(true);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetMovements, setAssetMovements] = useState<AssetMovement[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [networkDevices, setNetworkDevices] = useState<NetworkDevice[]>([]);
  const [networkPoints, setNetworkPoints] = useState<NetworkPoint[]>([]);
  const [internetOutages, setInternetOutages] = useState<InternetOutage[]>([]);
  const [cctvSystems, setCctvSystems] = useState<CctvSystem[]>([]);
  const [cctvChecks, setCctvChecks] = useState<CctvCheck[]>([]);
  const [fingerprintDevices, setFingerprintDevices] = useState<FingerprintDevice[]>([]);
  const [fingerprintLogs, setFingerprintLogs] = useState<FingerprintLog[]>([]);
  const [lowCurrentSystems, setLowCurrentSystems] = useState<LowCurrentSystem[]>([]);
  const [lowCurrentInspections, setLowCurrentInspections] = useState<LowCurrentInspection[]>([]);
  const [upsUnits, setUpsUnits] = useState<UpsUnit[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryMovements, setInventoryMovements] = useState<InventoryMovement[]>([]);
  const [preventiveTasks, setPreventiveTasks] = useState<PreventiveTask[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<StaffProfile[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  useEffect(() => {
    setFatalError(null);
    if (!authReady || !firebaseUser || !userProfile || !userProfile.isActive) {
      setLoading(false);
      setAssets([]);
      setAssetMovements([]);
      setTickets([]);
      setNetworkDevices([]);
      setNetworkPoints([]);
      setInternetOutages([]);
      setCctvSystems([]);
      setCctvChecks([]);
      setFingerprintDevices([]);
      setFingerprintLogs([]);
      setLowCurrentSystems([]);
      setLowCurrentInspections([]);
      setUpsUnits([]);
      setInventoryItems([]);
      setInventoryMovements([]);
      setPreventiveTasks([]);
      setDocuments([]);
      setStaffProfiles([]);
      setAllUsers([]);
      setAuditLogs([]);
      return;
    }

    setLoading(true);
    const unsubs: Array<() => void> = [];

    const hasGlobalRead = isAdmin || isInfoCenter || (isItOfficer && userProfile.assignedSite === 'all');
    const scopedSite = userProfile.assignedSite;

    const buildSiteQuery = (colName: string) => {
      if (hasGlobalRead) {
        return collection(db, colName);
      }
      return query(collection(db, colName), where('siteId', '==', scopedSite));
    };

    const pendingInitial = new Set<string>();

    const subscribeCol = <T,>(
      colName: string,
      q: ReturnType<typeof collection> | ReturnType<typeof query>,
      setter: React.Dispatch<React.SetStateAction<T[]>>
    ) => {
      pendingInitial.add(colName);
      const unsub = onSnapshot(
        q,
        (snap) => {
          setter(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) } as T)));
          if (pendingInitial.delete(colName) && pendingInitial.size === 0) {
            setLoading(false);
          }
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, colName);
          } catch (wrapped) {
            setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
            setLoading(false);
          }
        }
      );
      unsubs.push(unsub);
    };

    // Assets (all active users can list assets for their site to link fault tickets)
    subscribeCol<Asset>('assets', buildSiteQuery('assets'), setAssets);

    // Tickets (regular user lists only own tickets; staff list site/global)
    if (userProfile.role === 'user') {
      subscribeCol<Ticket>(
        'tickets',
        query(collection(db, 'tickets'), where('reporterId', '==', userProfile.uid)),
        setTickets
      );
    } else {
      subscribeCol<Ticket>('tickets', buildSiteQuery('tickets'), setTickets);
    }

    // Technical, Info Center & Site Manager collections
    if (isAdmin || isInfoCenter || isItOfficer || isSiteManager) {
      if (hasGlobalRead) {
        subscribeCol<AssetMovement>('assetMovements', collection(db, 'assetMovements'), setAssetMovements);
      } else {
        // Listen to outgoing movements for user's site
        subscribeCol<AssetMovement>(
          'assetMovements',
          query(collection(db, 'assetMovements'), where('fromSiteId', '==', scopedSite)),
          setAssetMovements
        );
      }
      subscribeCol<NetworkDevice>('networkDevices', buildSiteQuery('networkDevices'), setNetworkDevices);
      subscribeCol<NetworkPoint>('networkPoints', buildSiteQuery('networkPoints'), setNetworkPoints);
      subscribeCol<InternetOutage>('internetOutages', buildSiteQuery('internetOutages'), setInternetOutages);
      subscribeCol<FingerprintDevice>('fingerprintDevices', buildSiteQuery('fingerprintDevices'), setFingerprintDevices);
      subscribeCol<FingerprintLog>('fingerprintLogs', buildSiteQuery('fingerprintLogs'), setFingerprintLogs);
      subscribeCol<LowCurrentSystem>('lowCurrentSystems', buildSiteQuery('lowCurrentSystems'), setLowCurrentSystems);
      subscribeCol<LowCurrentInspection>('lowCurrentInspections', buildSiteQuery('lowCurrentInspections'), setLowCurrentInspections);
      subscribeCol<UpsUnit>('upsUnits', buildSiteQuery('upsUnits'), setUpsUnits);
      subscribeCol<InventoryItem>('inventoryItems', buildSiteQuery('inventoryItems'), setInventoryItems);
      subscribeCol<InventoryMovement>('inventoryMovements', buildSiteQuery('inventoryMovements'), setInventoryMovements);
      subscribeCol<PreventiveTask>('preventiveTasks', buildSiteQuery('preventiveTasks'), setPreventiveTasks);
      subscribeCol<DocumentRecord>('documents', buildSiteQuery('documents'), setDocuments);

      if (hasGlobalRead) {
        subscribeCol<StaffProfile>('staffProfiles', collection(db, 'staffProfiles'), setStaffProfiles);
      } else {
        subscribeCol<StaffProfile>(
          'staffProfiles',
          query(collection(db, 'staffProfiles'), where('assignedSite', '==', scopedSite)),
          setStaffProfiles
        );
      }
    }

    // CCTV (Strictly authorized only)
    if (canAccessCctv) {
      subscribeCol<CctvSystem>('cctvSystems', buildSiteQuery('cctvSystems'), setCctvSystems);
      subscribeCol<CctvCheck>('cctvChecks', buildSiteQuery('cctvChecks'), setCctvChecks);
    } else {
      setCctvSystems([]);
      setCctvChecks([]);
    }

    // Admin collections
    if (isAdmin) {
      subscribeCol<UserProfile>('users', collection(db, 'users'), setAllUsers);
      subscribeCol<AuditLog>('auditLogs', collection(db, 'auditLogs'), setAuditLogs);
    } else {
      setAllUsers([]);
      setAuditLogs([]);
    }

    if (pendingInitial.size === 0) {
      setLoading(false);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser, userProfile, isAdmin, isInfoCenter, isItOfficer, isSiteManager, canAccessCctv]);

  const filterBySite = <T extends { siteId: string }>(items: T[]): T[] => {
    if (selectedSite === 'all') return items;
    return items.filter((i) => i.siteId === selectedSite);
  };

  const filteredAssets = useMemo(() => filterBySite(assets), [assets, selectedSite]);
  const filteredMovements = useMemo(
    () =>
      selectedSite === 'all'
        ? assetMovements
        : assetMovements.filter((m) => m.fromSiteId === selectedSite || m.toSiteId === selectedSite),
    [assetMovements, selectedSite]
  );
  const filteredTickets = useMemo(() => filterBySite(tickets), [tickets, selectedSite]);
  const filteredNetworkDevices = useMemo(() => filterBySite(networkDevices), [networkDevices, selectedSite]);
  const filteredNetworkPoints = useMemo(() => filterBySite(networkPoints), [networkPoints, selectedSite]);
  const filteredOutages = useMemo(() => filterBySite(internetOutages), [internetOutages, selectedSite]);
  const filteredCctvSystems = useMemo(() => filterBySite(cctvSystems), [cctvSystems, selectedSite]);
  const filteredCctvChecks = useMemo(() => filterBySite(cctvChecks), [cctvChecks, selectedSite]);
  const filteredFingerprintDevices = useMemo(() => filterBySite(fingerprintDevices), [fingerprintDevices, selectedSite]);
  const filteredFingerprintLogs = useMemo(() => filterBySite(fingerprintLogs), [fingerprintLogs, selectedSite]);
  const filteredLowCurrentSystems = useMemo(() => filterBySite(lowCurrentSystems), [lowCurrentSystems, selectedSite]);
  const filteredLowCurrentInspections = useMemo(() => filterBySite(lowCurrentInspections), [lowCurrentInspections, selectedSite]);
  const filteredUpsUnits = useMemo(() => filterBySite(upsUnits), [upsUnits, selectedSite]);
  const filteredInventoryItems = useMemo(() => filterBySite(inventoryItems), [inventoryItems, selectedSite]);
  const filteredInventoryMovements = useMemo(() => filterBySite(inventoryMovements), [inventoryMovements, selectedSite]);
  const filteredPreventiveTasks = useMemo(() => filterBySite(preventiveTasks), [preventiveTasks, selectedSite]);
  const filteredDocuments = useMemo(() => filterBySite(documents), [documents, selectedSite]);

  const siteName = (siteId: string): string => {
    if (siteId === 'all') return 'جميع المنشآت والوحدات الصحية';
    const found = sites.find((s) => s.id === siteId);
    return found ? found.nameAr : siteId;
  };

  const siteCode = (siteId: string): string => {
    const found = sites.find((s) => s.id === siteId);
    return found ? found.siteCode : siteId.toUpperCase().slice(0, 4);
  };

  const alerts = useMemo<SystemAlert[]>(() => {
    const list: SystemAlert[] = [];
    const today = new Date().toISOString().slice(0, 10);

    for (const t of filteredTickets) {
      if (t.status !== 'resolved' && t.status !== 'closed') {
        if (t.priority === 'urgent' || (t.dueAt && t.dueAt < today)) {
          list.push({
            id: `tkt_${t.id}`,
            severity: 'urgent',
            title: t.priority === 'urgent' ? `بلاغ عاجل: ${t.ticketNumber}` : `بلاغ متأخر: ${t.ticketNumber}`,
            detail: t.problemDescription.slice(0, 80),
            siteId: t.siteId,
            section: 'tickets',
          });
        }
      }
    }

    for (const item of filteredInventoryItems) {
      if (item.currentQuantity <= item.minThreshold) {
        list.push({
          id: `inv_${item.id}`,
          severity: item.currentQuantity === 0 ? 'urgent' : 'warning',
          title: `انخفاض مخزون: ${item.name}`,
          detail: `الرصيد الحالي ${item.currentQuantity} ${item.unit} (الحد الأدنى ${item.minThreshold})`,
          siteId: item.siteId,
          section: 'inventory',
        });
      }
    }

    for (const ups of filteredUpsUnits) {
      const maintSoon = ups.nextMaintenanceDate && ups.nextMaintenanceDate <= today;
      if (
        ups.operationalStatus === 'stopped' ||
        ups.batteryStatus !== 'healthy' ||
        ups.needsSpecialist ||
        maintSoon
      ) {
        list.push({
          id: `ups_${ups.id}`,
          severity: ups.operationalStatus === 'stopped' || ups.batteryStatus === 'replace_immediately' ? 'urgent' : 'warning',
          title: `تنبيه UPS: ${ups.name} (${ups.upsCode})`,
          detail:
            ups.operationalStatus === 'stopped'
              ? 'الوحدة متوقفة عن العمل'
              : ups.batteryStatus !== 'healthy'
              ? 'حالة البطارية تحتاج مراجعة أو استبدال'
              : ups.needsSpecialist
              ? 'تحتاج فحص فني متخصص'
              : 'موعد الصيانة الدورية مستحق',
          siteId: ups.siteId,
          section: 'ups',
        });
      }
    }

    for (const task of filteredPreventiveTasks) {
      if (task.status !== 'completed' && (task.status === 'overdue' || task.dueDate <= today)) {
        list.push({
          id: `pm_${task.id}`,
          severity: task.dueDate < today || task.status === 'overdue' ? 'urgent' : 'warning',
          title: `صيانة وقائية مستحقة: ${task.targetName}`,
          detail: `تاريخ الاستحقاق: ${task.dueDate}`,
          siteId: task.siteId,
          section: 'preventive',
        });
      }
    }

    for (const outage of filteredOutages) {
      if (outage.status === 'ongoing') {
        list.push({
          id: `out_${outage.id}`,
          severity: 'urgent',
          title: `انقطاع إنترنت مستمر (${outage.ispProvider})`,
          detail: outage.cause,
          siteId: outage.siteId,
          section: 'network',
        });
      }
    }

    return list;
  }, [
    filteredTickets,
    filteredInventoryItems,
    filteredUpsUnits,
    filteredPreventiveTasks,
    filteredOutages,
  ]);

  if (fatalError) {
    throw fatalError;
  }

  return (
    <DataContext.Provider
      value={{
        loading,
        assets: filteredAssets,
        assetMovements: filteredMovements,
        tickets: filteredTickets,
        networkDevices: filteredNetworkDevices,
        networkPoints: filteredNetworkPoints,
        internetOutages: filteredOutages,
        cctvSystems: filteredCctvSystems,
        cctvChecks: filteredCctvChecks,
        fingerprintDevices: filteredFingerprintDevices,
        fingerprintLogs: filteredFingerprintLogs,
        lowCurrentSystems: filteredLowCurrentSystems,
        lowCurrentInspections: filteredLowCurrentInspections,
        upsUnits: filteredUpsUnits,
        inventoryItems: filteredInventoryItems,
        inventoryMovements: filteredInventoryMovements,
        preventiveTasks: filteredPreventiveTasks,
        documents: filteredDocuments,
        staffProfiles,
        allUsers,
        auditLogs,
        alerts,
        siteName,
        siteCode,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
