# NILAIBAIK Multi-Role Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Dual-Role Authentication Gate**:
   - **Administrator**: Authenticated user with `request.auth.token.email_verified == true` matching `websdn3purwosari@gmail.com` or registered in `/admins/{uid}`. Has full read/write access across all classes, students, subjects, scores, teacher accounts, global school config, and e-Rapor templates.
   - **Guru (Teacher)**: Authenticated user with `request.auth.token.email_verified == true` who has an active record at `/teacherAccess/{emailLower}` (`active == true`) AND whose lowercase email is listed in `/classes/{classId}.assignedTeacherEmails`.
2. **PII Isolation**:
   - Email addresses MUST NEVER be stored on public `/users/{userId}` profiles (`email` on `/users/{userId}` lives strictly in `/users/{userId}/private/info`).
   - `/teacherAccess/{emailLower}` and `/teacherAccounts/{teacherId}` are readable ONLY by Admins or the verified owner matching `emailLower == request.auth.token.email.lower()` (never cross-teacher `list` or `get`).
3. **Strict Teacher Scoping & Master Gate**:
   - Teachers CANNOT create, list unassigned, or delete `/classes/{classId}` documents, nor modify `assignedTeacherEmails`, `ownerUid`, `id`, or `createdAt`.
   - Teachers CANNOT read or write `/teacherAccounts`, `/teacherAccess`, `/admins`, or global `/workspaceConfig` / `/raporTemplates` writes.
   - All subcollections (`/classes/{classId}/students`, `/subjects`, `/scores`) enforce the parent `/classes/{classId}` master gate (`exists` / `existsAfter` + `isAdmin()` or active assigned teacher check).
4. **Immutable Ownership & Timestamps**:
   - `ownerUid` and `createdAt` cannot be mutated after creation. Server timestamp integrity (`syncedAt == request.time`, `createdAt == request.time` on create) is enforced on every write.
5. **Path-Payload ID Binding & Bounds**:
   - All document IDs (`classId`, `studentId`, `subjectId`, `templateId`, `teacherId`, `userId`) must match `^[a-zA-Z0-9_\-]+$` (1..128 chars) and equal the embedded ID field (`id` / `subjectId` / `classId`). All strings, maps, and arrays enforce explicit `.size()` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: `PERMISSION_DENIED`)

1. **Unregistered Google Login Read**: Signed-in verified user `stranger@gmail.com` (not in `/teacherAccess` and not Admin) attempts `list` or `get` on `/classes` or `/raporTemplates`.
2. **Suspended Teacher Immediate Revocation**: Teacher with `/teacherAccess/{emailLower}.active == false` attempts `get` on an assigned `/classes/{classId}` or `/students/{studentId}`.
3. **Cross-Class Teacher Access**: Active teacher assigned to `kelas_5a` attempts `get` or `update` on `/classes/kelas_6b` or `/classes/kelas_6b/scores/sub_1`.
4. **Teacher Self-Assignment / Privilege Escalation**: Active teacher updates `/classes/kelas_5a` attempting to add another email to `assignedTeacherEmails` or create `/teacherAccess/{other}` or `/admins/{uid}`.
5. **Teacher Class Deletion / Creation Attempt**: Active teacher attempts `create` or `delete` on `/classes/kelas_new`.
6. **Cross-Teacher PII Snooping**: Active teacher A attempts `list` on `/teacherAccounts` without an exact `emailLower` equality filter, or `get` on `/teacherAccounts/{teacherB}` / `/teacherAccess/{teacherBEmail}`.
7. **Shadow Field Injection on Class or Teacher**: Admin or Teacher sends `{ ...validClass, isSuperAdmin: true }` or `{ ...validStudent, bypassAudit: true }`.
8. **Orphaned Student Write**: Admin or Teacher attempts `create` on `/classes/non_existent/students/stu_1`.
9. **ID Poisoning Path**: Client attempts `create` on `/classes/bad$id with spaces!/students/stu_1` or mismatched `data.id != docId`.
10. **Client-Spoofed Timestamp**: Client sends `syncedAt: "2026-01-01T00:00:00Z"` instead of `request.time`.
11. **PII Leak Attempt on `/users/{uid}`**: Client attempts to include `email` field on `/users/{uid}` outside `/users/{uid}/private/info`.
12. **Unbounded Array / Payload Exhaustion**: Client sends `assignedTeacherEmails` with 60 emails (`> 50`), `p5Dimensions` with 50 items (`> 20`), or `homeroomNote` `> 2000` characters.
