# Security Specification (NILAIKITA Firestore Rules)

## 1. Data Invariants
1. All classroom data (`/users/{userId}/classes/{classId}`), subcollections (`students`, `subjects`, `scores`), and user Rapor template settings (`/users/{userId}/settings/raporTemplates`) belong strictly to the authenticated, email-verified user matching `userId == request.auth.uid`.
2. PII (`email`) is isolated to `/users/{userId}/private/info` and readable/writable only by `userId`.
3. Every document write enforces strict key allowlists (`hasAll` + `hasOnly`), type & size bounds, regex ID validation (`^[a-zA-Z0-9_\-]+$`), immutable `ownerId`/`createdAt`, and server timestamps (`request.time`), including bounded optional `eraporDescriptions` maps on score sheets.
4. Subcollection writes (`students`, `subjects`, `scores`) verify parent class existence via `exists()` and matching `classId` & `ownerId`.

## 2. Adversarial Payloads ("Dirty Dozen")
1. Cross-user read/write on `/users/otherUid/classes/class_1` -> PERMISSION_DENIED.
2. Unverified email user creating a class -> PERMISSION_DENIED.
3. Shadow field injection (`isAdmin: true`) in `ClassRecord` -> PERMISSION_DENIED.
4. Spoofed `ownerId` (`ownerId: "victimUid"`) inside `/users/attackerUid/classes/c1` -> PERMISSION_DENIED.
5. Client-forged `createdAt` timestamp instead of `request.time` -> PERMISSION_DENIED.
6. Mutating immutable `ownerId` or `createdAt` during `update` -> PERMISSION_DENIED.
7. Oversized `name` (> 80 chars) or junk document ID (`a$invalid`) -> PERMISSION_DENIED.
8. Orphaned student write when parent class does not exist -> PERMISSION_DENIED.
9. Mismatched `classId` inside student document vs path `{classId}` -> PERMISSION_DENIED.
10. Unbounded array (> 8 items) in `nhColumns` or (> 12 items) in `p5Dimensions` -> PERMISSION_DENIED.
11. Unauthenticated `list` query across `/users/{userId}/classes` -> PERMISSION_DENIED.
12. Accessing `/users/{userId}/private/info` by another signed-in user -> PERMISSION_DENIED.
