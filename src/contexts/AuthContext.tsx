import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  sendResetPassword,
  signInWithEmail,
  signOutUser,
  testConnection,
} from '../lib/firebase';
import { BOOTSTRAPPED_ADMIN_EMAIL, clampString } from '../lib/validation';
import { DEFAULT_SITES, Site, UserProfile } from '../types';

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  needsOnboarding: boolean;
  sites: Site[];
  selectedSite: string;
  setSelectedSite: (siteId: string) => void;
  canSwitchSites: boolean;
  isAdmin: boolean;
  isInfoCenter: boolean;
  isItOfficer: boolean;
  isSiteManager: boolean;
  canManageTech: boolean;
  canAccessCctv: boolean;
  connectionOk: boolean;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  completeOnboarding: (data: {
    displayName: string;
    assignedSite: string;
    department: string;
    phone: string;
  }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [sites, setSites] = useState<Site[]>([]);
  const [selectedSite, setSelectedSiteState] = useState<string>('all');
  const [connectionOk, setConnectionOk] = useState(true);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const reportAsyncError = (error: unknown, op: OperationType, path: string | null) => {
    try {
      handleFirestoreError(error, op, path);
    } catch (wrapped) {
      setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      setAuthReady(true);
    }
  };

  useEffect(() => {
    testConnection().then(setConnectionOk);
  }, []);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubSites: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      setFatalError(null);
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (unsubSites) {
        unsubSites();
        unsubSites = null;
      }

      setFirebaseUser(user);

      if (!user) {
        setUserProfile(null);
        setNeedsOnboarding(false);
        setSites([]);
        setAuthReady(true);
        return;
      }

      let currentOp = OperationType.GET;
      let currentPath = `users/${user.uid}`;

      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);

        const isBootstrapAdmin =
          Boolean(user.email) &&
          user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

        if (!snap.exists() && isBootstrapAdmin) {
          currentOp = OperationType.WRITE;
          currentPath = `users/${user.uid}`;
          const batch = writeBatch(db);
          const displayName = clampString(user.displayName || 'مدير النظام', 120);
          batch.set(userRef, {
            uid: user.uid,
            displayName,
            email: clampString(user.email || BOOTSTRAPPED_ADMIN_EMAIL, 160),
            phone: '',
            role: 'admin',
            assignedSite: 'all',
            department: 'الإدارة المركزية لتكنولوجيا المعلومات',
            isActive: true,
            cctvAuthorized: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'staffProfiles', user.uid), {
            uid: user.uid,
            displayName,
            role: 'admin',
            assignedSite: 'all',
            department: 'الإدارة المركزية لتكنولوجيا المعلومات',
            isActive: true,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        }

        if (isBootstrapAdmin) {
          // Ensure the 2 official healthcare sites exist if database is brand new
          currentOp = OperationType.GET;
          currentPath = 'sites/abu_karim';
          const siteChecks = await Promise.all(
            DEFAULT_SITES.map((s) => getDoc(doc(db, 'sites', s.id)))
          );
          const missingSites = DEFAULT_SITES.filter((_, idx) => !siteChecks[idx].exists());
          if (missingSites.length > 0) {
            currentOp = OperationType.WRITE;
            currentPath = 'sites';
            const siteBatch = writeBatch(db);
            for (const s of missingSites) {
              siteBatch.set(doc(db, 'sites', s.id), {
                siteCode: s.siteCode,
                nameAr: s.nameAr,
                nameEn: s.nameEn,
                directorate: s.directorate,
                siteType: s.siteType,
                address: '',
                isActive: true,
                createdBy: user.uid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            await siteBatch.commit();
          }
        }

        const profileRole = snap.data()?.role;
        const sitesQuery =
          isBootstrapAdmin || profileRole === 'admin' || profileRole === 'info_center'
            ? collection(db, 'sites')
            : query(collection(db, 'sites'), where('isActive', '==', true));

        unsubSites = onSnapshot(
          sitesQuery,
          (siteSnap) => {
            const loaded = siteSnap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<Site, 'id'>),
            }));
            setSites(loaded);
          },
          (err) => reportAsyncError(err, OperationType.LIST, 'sites')
        );

        unsubProfile = onSnapshot(
          userRef,
          (docSnap) => {
            if (!docSnap.exists()) {
              setUserProfile(null);
              setNeedsOnboarding(true);
            } else {
              const profile = {
                id: docSnap.id,
                ...(docSnap.data() as Omit<UserProfile, 'id'>),
              };
              setUserProfile(profile);
              setNeedsOnboarding(false);
              if (
                profile.role !== 'admin' &&
                profile.role !== 'info_center' &&
                profile.assignedSite !== 'all'
              ) {
                setSelectedSiteState(profile.assignedSite);
              }
            }
            setAuthReady(true);
          },
          (err) => reportAsyncError(err, OperationType.GET, `users/${user.uid}`)
        );
      } catch (error) {
        reportAsyncError(error, currentOp, currentPath);
      }
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
      if (unsubSites) unsubSites();
    };
  }, []);

  const isAdmin = Boolean(
    userProfile?.isActive &&
      (userProfile.role === 'admin' ||
        (Boolean(firebaseUser?.email) &&
          firebaseUser?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()))
  );

  const isInfoCenter = Boolean(userProfile?.isActive && userProfile.role === 'info_center');
  const isItOfficer = Boolean(userProfile?.isActive && (isAdmin || userProfile.role === 'it_officer'));
  const isSiteManager = Boolean(userProfile?.isActive && userProfile.role === 'site_manager');
  const canManageTech = isAdmin || isItOfficer;
  const canAccessCctv = Boolean(
    userProfile?.isActive &&
      (isAdmin || (userProfile.cctvAuthorized && (isItOfficer || isSiteManager || isInfoCenter)))
  );

  const canSwitchSites = Boolean(
    isAdmin || isInfoCenter || (isItOfficer && userProfile?.assignedSite === 'all')
  );

  const effectiveSelectedSite = useMemo(() => {
    const fallbackSite = sites.find((s) => s.isActive)?.id || 'abu_karim';
    if (!userProfile) return fallbackSite;
    if (canSwitchSites) return selectedSite;
    return userProfile.assignedSite || fallbackSite;
  }, [canSwitchSites, selectedSite, sites, userProfile]);

  const setSelectedSite = (siteId: string) => {
    if (!canSwitchSites) return;
    setSelectedSiteState(siteId);
  };

  const loginWithEmail = async (email: string, password: string) => {
    await signInWithEmail(email, password);
  };

  const resetPassword = async (email: string) => {
    await sendResetPassword(email);
  };

  const logout = async () => {
    await signOutUser();
  };

  const completeOnboarding = async (data: {
    displayName: string;
    assignedSite: string;
    department: string;
    phone: string;
  }) => {
    if (!firebaseUser || !firebaseUser.email) return;
    const batch = writeBatch(db);
    const userRef = doc(db, 'users', firebaseUser.uid);
    const staffRef = doc(db, 'staffProfiles', firebaseUser.uid);
    const displayName = clampString(data.displayName || firebaseUser.displayName || 'مستخدم', 120);
    const validSiteIds = new Set(
      (sites.length > 0 ? sites : DEFAULT_SITES.map((s) => ({ ...s, isActive: true })))
        .filter((s) => s.isActive)
        .map((s) => s.id)
    );
    const assignedSite = validSiteIds.has(data.assignedSite)
      ? data.assignedSite
      : Array.from(validSiteIds)[0] || 'abu_karim';

    batch.set(userRef, {
      uid: firebaseUser.uid,
      displayName,
      email: clampString(firebaseUser.email, 160),
      phone: clampString(data.phone, 32),
      role: 'user',
      assignedSite,
      department: clampString(data.department, 100),
      isActive: true,
      cctvAuthorized: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(staffRef, {
      uid: firebaseUser.uid,
      displayName,
      role: 'user',
      assignedSite,
      department: clampString(data.department, 100),
      isActive: true,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}`);
    }
  };

  const effectiveSites = useMemo(() => {
    if (sites.length > 0) return sites;
    return DEFAULT_SITES.map((s) => ({
      ...s,
      isActive: true,
      createdBy: 'system',
    }));
  }, [sites]);

  if (fatalError) {
    throw fatalError;
  }

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        userProfile,
        needsOnboarding,
        sites: effectiveSites,
        selectedSite: effectiveSelectedSite,
        setSelectedSite,
        canSwitchSites,
        isAdmin,
        isInfoCenter,
        isItOfficer,
        isSiteManager,
        canManageTech,
        canAccessCctv,
        connectionOk,
        loginWithEmail,
        resetPassword,
        logout,
        completeOnboarding,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
