# NILAIBAIK Multi-Role Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Dual-Role Authentication Gate (Username & Password + Optional Google Admin)**:
   - **Administrator**: Authenticated user matching EITHER:
     - Claimed Admin UID recorded in singleton `/workspaceConfig/adminClaim.adminUid == request.auth.uid` (supports Admin signing in with username or `websdn3purwosari@gmail.com` + password across any URL without OAuth popup domain restrictions), OR
     - Verified Google Admin (`request.auth.token.email_verified == true` and `websdn3purwosari@gmail.com`), OR
     - Registered verified UID in `/admins/{uid}`.
   - **Guru (Teacher)**: Authenticated user signing in via Username + Password (`<username>@akun.nilaibaik.local`, or legacy verified Google email) who has an active record at `/teacherAccess/{usernameKey}` (`active == true` and `authUid == request.auth.uid` when bound) AND whose lowercase username (or legacy email) is listed in `/classes/{classId}.assignedTeacherUsernames` (or `assignedTeacherEmails`).
2. **Single-Claim Admin Lock**:
   - `/workspaceConfig/adminClaim` can only be created ONCE (`!exists(/workspaceConfig/adminClaim)`) and never deleted (`allow delete: if false`).
   - Subsequent attempts by any other user to claim `/workspaceConfig/adminClaim` or `/admins/{otherUid}` are denied (`PERMISSION_DENIED`).
3. **PII Isolation**:
   - Email addresses MUST NEVER be stored on public `/users/{userId}` profiles (`email` on `/users/{userId}` lives strictly in `/users/{userId}/private/info`).
   - `/teacherAccess/{accessKey}` and `/teacherAccounts/{teacherId}` are readable ONLY by Admins or the matching authenticated teacher (`authUsernameLower() == accessKey` / `authUid == request.auth.uid`).
4. **Strict Teacher Scoping & Master Gate**:
   - Teachers CANNOT create, list unassigned, or delete `/classes/{classId}` documents, nor modify `assignedTeacherUsernames`, `assignedTeacherEmails`, `ownerUid`, `id`, or `createdAt`.
   - Teachers CANNOT read or write `/teacherAccounts`, `/teacherAccess`, `/admins`, `/workspaceConfig/adminClaim`, global `/workspaceConfig/global`, or `/raporTemplates` writes.
   - All subcollections (`/classes/{classId}/students`, `/subjects`, `/scores`) enforce the parent `/classes/{classId}` master gate (`exists` / `existsAfter` + `isAdmin()` or active assigned teacher check).
5. **Immutable Ownership & Timestamps**:
   - `ownerUid` and `createdAt` cannot be mutated after creation. Server timestamp integrity (`syncedAt == request.time`, `createdAt == request.time` on create) is enforced on every write.
6. **Path-Payload ID Binding & Bounds**:
   - All document IDs (`classId`, `studentId`, `subjectId`, `templateId`, `teacherId`, `userId`) must match `^[a-zA-Z0-9_\-]+$` (1..128 chars) and equal the embedded ID field (`id` / `subjectId` / `classId`). Teacher access usernames match `^[a-z0-9]+([._\-][a-z0-9]+)*$` (3..32 chars). All strings, maps, and arrays enforce explicit `.size()` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: `PERMISSION_DENIED`)

1. **Unregistered Username / Stranger Read**: Signed-in user `stranger@akun.nilaibaik.local` (no `/teacherAccess` doc and not Admin) attempts `list` or `get` on `/classes` or `/raporTemplates`.
2. **Second Admin Claim Hijack**: Once `/workspaceConfig/adminClaim` exists, an attacker attempts `create` or `update` on `/workspaceConfig/adminClaim` or `/admins/{attackerUid}`.
3. **Suspended Teacher Immediate Revocation**: Teacher with `/teacherAccess/{usernameKey}.active == false` attempts `get` on an assigned `/classes/{classId}` or `/students/{studentId}`.
4. **UID Mismatch Teacher Spoof**: Account with synthetic email `sari@akun.nilaibaik.local` whose `request.auth.uid != teacherAccess/sari.authUid` attempts access.
5. **Cross-Class Teacher Access**: Active teacher assigned to `kelas_5a` attempts `get` or `update` on `/classes/kelas_6b` or `/classes/kelas_6b/scores/sub_1`.
6. **Teacher Self-Assignment / Privilege Escalation**: Active teacher updates `/classes/kelas_5a` attempting to mutate `assignedTeacherUsernames` or `assignedTeacherEmails`, or write `/teacherAccess/{other}`.
7. **Teacher Class Deletion / Creation Attempt**: Active teacher attempts `create` or `delete` on `/classes/kelas_new`.
8. **Cross-Teacher Account Snooping**: Active teacher A attempts `list` on `/teacherAccounts` without matching `usernameLower`/`authUid`, or `get` on `/teacherAccess/{teacherB}`.
9. **Shadow Field Injection on Class or Teacher**: Admin or Teacher sends `{ ...validClass, isSuperAdmin: true }` or `{ ...validTeacher, passwordPlaintext: "123456" }`.
10. **Orphaned Student Write**: Admin or Teacher attempts `create` on `/classes/non_existent/students/stu_1`.
11. **Client-Spoofed Timestamp**: Client sends `syncedAt: "2026-01-01T00:00:00Z"` instead of `request.time`.
12. **Unbounded Array / Payload Exhaustion**: Client sends `assignedTeacherUsernames` with 60 entries (`> 50`), `p5Dimensions` with 50 items (`> 20`), or `homeroomNote` `> 2000` characters.
