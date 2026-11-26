# Security Specification — ABU KARIM & BAWIT – IT MANAGEMENT SYSTEM

## 1. Data Invariants
1. **Site Isolation**: Every operational record (`assets`, `tickets`, `networkDevices`, `networkPoints`, `internetOutages`, `cctvSystems`, `cctvChecks`, `fingerprintDevices`, `fingerprintLogs`, `lowCurrentSystems`, `lowCurrentInspections`, `upsUnits`, `inventoryItems`, `inventoryMovements`, `preventiveTasks`, `documents`, `auditLogs`) is bound to a valid `siteId` (`abu_karim`, `bawit`, or an active site in `/sites/{siteId}`). Users assigned to one site cannot read or write records belonging to another site.
2. **Identity & Email Verification**: All read and write operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Zero Self-Privilege Escalation**: On `/users/{userId}` creation, unless the caller is the bootstrapped admin or holds a matching `/invitations/{inviteId}` document verified by `get()`, `role` MUST be `'user'`, `cctvAuthorized` MUST be `false`, and `isActive` MUST be `true`. Non-admins can never update `role`, `assignedSite`, `isActive`, or `cctvAuthorized`.
4. **PII Isolation**: `/users/{userId}` (containing `email` and `phone`) is readable only by the profile owner or an admin. Non-PII display names and roles for technician dropdowns are stored in `/staffProfiles/{userId}`.
5. **CCTV Authorization Gate**: Only `admin` or staff with `cctvAuthorized == true` and site access may read or write `/cctvSystems` and `/cctvChecks`.
6. **Biometric Exclusion**: `/fingerprintDevices` and `/fingerprintLogs` store hardware/network metadata and sync logs only; no biometric templates or employee fingerprints are stored.
7. **Immutable Audit Trail & Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on update. `auditLogs` are append-only (no client update or delete).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Spoof**: Request with matching admin email where `token.email_verified == false`. Expected: `PERMISSION_DENIED`.
2. **Self-Role Escalation on Signup**: New user creates `/users/{uid}` with `role: "admin"`, `cctvAuthorized: true`. Expected: `PERMISSION_DENIED`.
3. **Shadow Field Injection on Asset Create**: Asset create payload includes extra ghost key `isApprovedByDirector: true`. Expected: `PERMISSION_DENIED`.
4. **Cross-Site Read/Write**: `site_manager` assigned to `abu_karim` attempts to create/read an asset with `siteId: "bawit"`. Expected: `PERMISSION_DENIED`.
5. **Client Timestamp Forgery**: Ticket create payload passes a backdated `createdAt` instead of `request.time`. Expected: `PERMISSION_DENIED`.
6. **Immutable `createdBy` Tampering**: Update payload attempts to change `createdBy` or `createdAt` on an existing asset. Expected: `PERMISSION_DENIED`.
7. **Oversized ID Poisoning**: Document ID with 200+ characters or invalid characters (`../etc/passwd`). Expected: `PERMISSION_DENIED`.
8. **Payload Exhaustion (Denial of Wallet)**: Asset `notes` or `imageDataUrl` exceeding maxLength boundary. Expected: `PERMISSION_DENIED`.
9. **Unauthorized CCTV Access**: Regular user or non-CCTV-authorized manager attempts to list/get `/cctvSystems`. Expected: `PERMISSION_DENIED`.
10. **Other User's Ticket Access**: Regular `user` attempts to read or update a ticket where `reporterId != request.auth.uid`. Expected: `PERMISSION_DENIED`.
11. **Terminal Ticket Tampering**: Non-admin/non-IT user attempts to modify a `closed` ticket. Expected: `PERMISSION_DENIED`.
12. **Audit Log Deletion/Tampering**: Any user attempts to `update` or `delete` a document in `/auditLogs`. Expected: `PERMISSION_DENIED`.
