# Security Summary

## Scope & Reviewed Components
- **Reviewed Files**: `firebase-applet-config.json`, `firestore.rules`, `firestore.rules.test.ts`, `server.ts`, `src/lib/firebase.ts`, `src/lib/validation.ts`, `src/lib/audit.ts`, `src/lib/exportUtils.ts`, `src/contexts/AuthContext.tsx`, `src/contexts/DataContext.tsx`, `src/components/ErrorBoundary.tsx`, `src/components/LoginView.tsx`, `src/components/Layout.tsx`, `src/components/modules/AdminView.tsx`, `src/components/modules/AiMemosView.tsx`, `src/components/modules/AssetsView.tsx`, `src/components/modules/TicketsView.tsx`, `src/components/modules/NetworkView.tsx`, `src/components/modules/CctvView.tsx`, `src/components/modules/FingerprintView.tsx`, `src/components/modules/LowCurrentView.tsx`, `src/components/modules/UpsView.tsx`, `src/components/modules/InventoryView.tsx`, `src/components/modules/PreventiveView.tsx`, `src/components/modules/DocumentsView.tsx`, `src/components/modules/ReportsView.tsx`, `src/components/modules/DashboardView.tsx`, `src/types/index.ts`, `package.json`.
- **Dependency Audit (`bun audit`)**: Found 4 advisories in `bun.lock`:
  - `xlsx@0.18.5` (direct dependency): 2 high advisories (Prototype Pollution / ReDoS on malicious spreadsheet parsing). Currently used strictly for outbound Excel generation (`XLSX.utils.json_to_sheet` and `XLSX.writeFile`), not untrusted spreadsheet ingestion.
  - `@grpc/grpc-js@1.9.16` (transitive dependency under `firebase`): 1 high, 1 low advisory in Node gRPC transport; browser builds use Firebase WebChannel/REST.

## Issues Resolved

| Issue | Severity | Affected Location | Resolution |
| :--- | :--- | :--- | :--- |
| Single-site `it_officer` could read/list `staffProfiles` across other sites | Medium | `firestore.rules` (`match /staffProfiles/{userId}`) | Restricted `get` and `list` for `it_officer` so `assignedSite == 'all'` or `assignedSite == getUserDoc().assignedSite` is enforced. |
| Async Firestore auth/snapshot permission errors were not caught by `ErrorBoundary` | Medium | `src/contexts/AuthContext.tsx`, `src/contexts/DataContext.tsx` | Added `fatalError` React state bridge so async `onAuthStateChanged` / `onSnapshot` errors surface in `ErrorBoundary` instead of hanging on loading state. |
| Offline/unavailable check in `testConnection` only matched one error string | Low | `src/lib/firebase.ts` | Added `code === 'unavailable'` and case-insensitive `offline` matching in `testConnection()`. |
| Site `<select>` in two secondary modals remained editable for single-site staff | Low | `src/components/modules/CctvView.tsx`, `src/components/modules/FingerprintView.tsx` | Added `disabled={Boolean(userProfile?.assignedSite !== 'all' && !isAdmin)}` matching all other operational modals. |

## Safeguards & Needs Follow-Up

| Area | Status | Notes |
| :--- | :--- | :--- |
| Firebase Project & DB Binding | Verified | `firebase-applet-config.json` targets `projectId: "dairout-it"` and `firestoreDatabaseId: "(default)"`. `server.ts` verifies RS256 Firebase ID tokens against `dairout-it`. Zero references to `velvety-aggregator-w5v9p`. |
| Email/Password Auth Flow | Verified | `LoginView.tsx` and `AuthContext.tsx` use `signInWithEmailAndPassword` and `sendPasswordResetEmail` only; no public registration screen or Google login fallback. |
| Firestore-Backed CRUD (No LocalStorage) | Verified | All 18+ collections use Firestore SDK (`onSnapshot`, `setDoc`, `updateDoc`, `deleteDoc`, `writeBatch`, `getDoc`, `getDocs`). Zero `localStorage` / `sessionStorage` usage. |
| Global Deny & No Public Access | Verified | `firestore.rules` opens with `match /{document=**} { allow read, write: if false; }`. Unauthenticated REST check against `dairout-it` `(default)` returned HTTP `403`. |
| Unit Isolation & Anti-Self-Escalation | Verified | Operational collections enforce `siteId == getUserDoc().assignedSite` on `list` and `canAccessSite`/`canManageSiteTech` on writes; `/users/{uid}` updates block non-admins from altering `role`, `assignedSite`, `isActive`, or `cctvAuthorized`. |
| Publishing `firestore.rules` to `dairout-it` | Needs Follow-Up | External project `dairout-it` requires manually publishing `firestore.rules` in Firebase Console (or `firebase deploy --only firestore:rules`), enabling Email/Password Auth, and ensuring `abdo12smeet@gmail.com` exists in Authentication. |
| Hardening Self-Onboarding & Admin User Creation | Needs Follow-Up | Client-side `createUserAccountAsAdmin` requires Firebase Auth Sign-Up API to remain enabled; `needsOnboarding` (`users`/`staffProfiles` self-create with `role: 'user'`) should be disabled once Console accounts are seeded, or replaced with an Admin-only Cloud Function / Identity Platform sign-up restriction. `isBootstrappedAdmin()` should also require `email_verified == true` after initial admin sign-in. |

---

## PoC Verification

### 1. Single-Site `it_officer` Isolation on `staffProfiles`
- **Before**: In `firestore.rules`, `staffProfiles` `get` and `list` allowed `isItOfficer()` / `getUserDoc().role in ['admin', 'info_center', 'it_officer']` without checking `assignedSite`. An `it_officer` assigned to `abu_karim` could query `staffProfiles` directly via SDK and enumerate staff records belonging to `bawit`.
- **Fix Applied**: Updated `firestore.rules` lines 645–646 to require `getUserDoc().assignedSite == 'all' || existing().assignedSite == getUserDoc().assignedSite` (for `get`) and `resource.data.assignedSite == getUserDoc().assignedSite` (for `list`).
- **Verification**: Validated rules syntax and static security linting via `npx eslint firestore.rules` (pass) and confirmed alignment with `DataContext.tsx` line 201 (`where('assignedSite', '==', scopedSite)`).

### 2. Async Auth / Snapshot Permission & Connection Error Surfacing
- **Before**: `AuthContext.tsx` and `DataContext.tsx` invoked `handleFirestoreError(...)` (which throws synchronously) inside `onAuthStateChanged` async blocks and `onSnapshot` error callbacks. React `ErrorBoundary` cannot catch throws from asynchronous callbacks, leaving the app stuck on `"جارٍ التحقق من الجلسة وتهيئة قاعدة البيانات..."` if a permission or connection failure occurred during initial load.
- **Fix Applied**: Added `fatalError` state in both `AuthContext.tsx` and `DataContext.tsx` to capture wrapped Firestore errors, unblock loading spinners (`setAuthReady(true)` / `setLoading(false)`), and rethrow `fatalError` during render so `ErrorBoundary` displays the Arabic error panel and reload action. Also expanded `testConnection()` in `src/lib/firebase.ts` to detect `code === 'unavailable'`.
- **Verification**: Confirmed TypeScript type-checking (`tsc --noEmit`), Vite production build (`vite build`), and Firestore ESLint rules (`npx eslint firestore.rules`) all pass cleanly.

### 3. Secondary Modal Site Selector Lock (`CctvView` & `FingerprintView`)
- **Before**: Unlike other modules, `CctvView.tsx` (periodic check modal) and `FingerprintView.tsx` (device log modal) left the site `<select>` enabled for single-site users, allowing accidental selection of another unit before Firestore Rules rejected the write.
- **Fix Applied**: Added `disabled={Boolean(userProfile?.assignedSite !== 'all' && !isAdmin)}` to both `<select>` elements.
- **Verification**: Verified via `tsc --noEmit` and `vite build`.
