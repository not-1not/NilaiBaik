import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { createDefaultSchoolIdentity, stripSampleClasses } from '../data/seedData';
import type {
  ClassBundle,
  RaporTemplateConfig,
  RaporTemplateStore,
  SchoolIdentity,
  Student,
  Subject,
  SubjectScoreSheet,
  TeacherAccount,
  UserRole,
} from '../types/nilai';
import { DEFAULT_KATROL_FINAL, DEFAULT_KATROL_QUICK } from '../utils/calculations';
import { normalizeRaporTemplate, PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI } from '../utils/raporTemplates';
import {
  ADMIN_EMAIL,
  isAllowedAdminEmail,
  normalizeEmail,
  sanitizeDocId,
  syncAssignedEmailsAcrossClasses,
} from '../utils/workspaceMerge';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export { ADMIN_EMAIL };

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
] as const;

const adminProvider = new GoogleAuthProvider();
adminProvider.setCustomParameters({ prompt: 'select_account' });
for (const scope of WORKSPACE_SCOPES) {
  adminProvider.addScope(scope);
}

const teacherProvider = new GoogleAuthProvider();
teacherProvider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
// Access token is kept strictly in memory (never in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;

export interface AuthenticatedSession {
  user: User;
  role: UserRole;
  teacherAccount: TeacherAccount | null;
  hasWorkspaceToken: boolean;
}

export function isAdminUser(user: User | null | undefined): boolean {
  return Boolean(user && isAllowedAdminEmail(user.email, user.emailVerified));
}

export async function resolveAuthenticatedSession(user: User): Promise<
  | { ok: true; session: AuthenticatedSession }
  | { ok: false; status: 'inactive' | 'unauthorized'; message: string }
> {
  if (!user.email || !user.emailVerified) {
    return {
      ok: false,
      status: 'unauthorized',
      message: 'Email akun Google Anda belum terverifikasi.',
    };
  }

  if (isAdminUser(user)) {
    return {
      ok: true,
      session: {
        user,
        role: 'admin',
        teacherAccount: null,
        hasWorkspaceToken: Boolean(cachedAccessToken),
      },
    };
  }

  const emailLower = normalizeEmail(user.email);
  try {
    const accessSnap = await getDoc(doc(db, 'teacherAccess', emailLower));
    if (!accessSnap.exists()) {
      return {
        ok: false,
        status: 'unauthorized',
        message: `Email "${user.email}" belum terdaftar sebagai akun Guru atau Admin. Hubungi Admin sekolah (${ADMIN_EMAIL}) untuk mendaftarkan akun Anda.`,
      };
    }

    const accessData = accessSnap.data() as {
      active?: boolean;
      teacherId?: string;
      assignedClassIds?: unknown[];
    };

    if (accessData.active !== true) {
      return {
        ok: false,
        status: 'inactive',
        message: `Akun Guru "${user.email}" sedang dinonaktifkan oleh Admin. Hubungi Admin sekolah untuk mengaktifkan kembali.`,
      };
    }

    let teacherAccount: TeacherAccount | null = null;
    const accSnap = await getDocs(
      query(
        collection(db, 'teacherAccounts'),
        where('emailLower', '==', emailLower),
        limit(1)
      )
    );
    if (!accSnap.empty) {
      const d = accSnap.docs[0].data();
      teacherAccount = {
        id: typeof d.id === 'string' ? d.id : accSnap.docs[0].id,
        name: String(d.name ?? user.displayName ?? user.email),
        email: String(d.email ?? user.email),
        nip: String(d.nip ?? ''),
        active: Boolean(d.active),
        assignedClassIds: Array.isArray(d.assignedClassIds)
          ? d.assignedClassIds.map((x) => String(x))
          : [],
        updatedAt: String(d.updatedAt ?? new Date().toISOString()),
      };
    } else {
      teacherAccount = {
        id: typeof accessData.teacherId === 'string' ? accessData.teacherId : sanitizeDocId(emailLower, 'guru'),
        name: String(user.displayName || user.email),
        email: user.email,
        nip: '',
        active: true,
        assignedClassIds: Array.isArray(accessData.assignedClassIds)
          ? accessData.assignedClassIds.map((x) => String(x))
          : [],
        updatedAt: new Date().toISOString(),
      };
    }

    return {
      ok: true,
      session: {
        user,
        role: 'teacher',
        teacherAccount,
        hasWorkspaceToken: false,
      },
    };
  } catch (err) {
    console.error('Failed to resolve teacher access:', err);
    return {
      ok: false,
      status: 'unauthorized',
      message: 'Gagal memverifikasi hak akses akun di database. Pastikan koneksi internet stabil dan coba lagi.',
    };
  }
}

export function subscribeAuth(
  onSessionChanged: (session: AuthenticatedSession | null, rejectedMessage?: string) => void
): () => void {
  let activeToken = 0;

  return onAuthStateChanged(auth, (user) => {
    const myToken = ++activeToken;
    if (!user) {
      cachedAccessToken = null;
      onSessionChanged(null);
      return;
    }
    if (isSigningIn) {
      return;
    }

    void (async () => {
      const resolved = await resolveAuthenticatedSession(user);
      if (myToken !== activeToken) return;
      if (!resolved.ok) {
        cachedAccessToken = null;
        await signOut(auth);
        onSessionChanged(null, resolved.message);
        return;
      }
      onSessionChanged(resolved.session);
    })();
  });
}

export async function signInWithGoogleRole(
  mode: 'admin' | 'teacher' | 'auto' = 'auto'
): Promise<AuthenticatedSession> {
  try {
    isSigningIn = true;
    const chosenProvider = mode === 'admin' ? adminProvider : teacherProvider;
    const result = await signInWithPopup(auth, chosenProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);

    const resolved = await resolveAuthenticatedSession(result.user);
    if (!resolved.ok) {
      cachedAccessToken = null;
      await signOut(auth);
      throw new Error(resolved.message);
    }

    if (mode === 'admin' && resolved.session.role !== 'admin') {
      cachedAccessToken = null;
      await signOut(auth);
      throw new Error(
        `Email "${result.user.email}" adalah akun Guru, bukan Admin (${ADMIN_EMAIL}). Silakan masuk menggunakan tombol "Masuk sebagai Guru".`
      );
    }

    if (resolved.session.role === 'admin') {
      cachedAccessToken = credential?.accessToken ?? cachedAccessToken ?? null;
    } else {
      cachedAccessToken = null;
    }

    return {
      ...resolved.session,
      hasWorkspaceToken: Boolean(cachedAccessToken),
    };
  } finally {
    isSigningIn = false;
  }
}

export async function signInWithGoogleWorkspace(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  const session = await signInWithGoogleRole('admin');
  return { user: session.user, accessToken: cachedAccessToken };
}

export function getWorkspaceAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedAccessToken = null;
}

export async function signOutGoogle(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

// --- Firestore Persistence Helpers (Multi-Role Shared Classes, Accounts & Templates) ---

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export interface FirestoreSyncCache {
  initializedForUid: string | null;
  workspaceSignature: string;
  globalConfigSignature: string;
  knownClassIds: Set<string>;
  classOwnerUids: Map<string, string>;
  classSignatures: Map<string, string>;
  studentSignatures: Map<string, string>;
  subjectSignatures: Map<string, string>;
  scoreSignatures: Map<string, string>;
  templateIds: Set<string>;
  templateSignatures: Map<string, string>;
  teacherIds: Set<string>;
  teacherSignatures: Map<string, string>;
  teacherAccessById: Map<string, string>; // teacherId -> emailLower
  teacherAccessSignatures: Map<string, string>;
}

export function createFirestoreSyncCache(): FirestoreSyncCache {
  return {
    initializedForUid: null,
    workspaceSignature: '',
    globalConfigSignature: '',
    knownClassIds: new Set<string>(),
    classOwnerUids: new Map<string, string>(),
    classSignatures: new Map<string, string>(),
    studentSignatures: new Map<string, string>(),
    subjectSignatures: new Map<string, string>(),
    scoreSignatures: new Map<string, string>(),
    templateIds: new Set<string>(),
    templateSignatures: new Map<string, string>(),
    teacherIds: new Set<string>(),
    teacherSignatures: new Map<string, string>(),
    teacherAccessById: new Map<string, string>(),
    teacherAccessSignatures: new Map<string, string>(),
  };
}

function buildSafeSchoolIdentity(si: SchoolIdentity): Record<string, unknown> {
  const rawLogo = si.schoolLogoDataUrl;
  const safeLogo =
    typeof rawLogo === 'string' && rawLogo.length > 0 && rawLogo.length <= 195000
      ? rawLogo
      : undefined;

  const schoolIdentity: Record<string, unknown> = {
    schoolName: String(si.schoolName || 'SD Negeri').slice(0, 160),
    npsn: String(si.npsn || '').slice(0, 40),
    address: String(si.address || '').slice(0, 300),
    academicYear: String(si.academicYear || '2026/2027').slice(0, 40),
    semester: si.semester === '2' ? '2' : '1',
    principalName: String(si.principalName || '').slice(0, 160),
    principalNip: String(si.principalNip || '').slice(0, 60),
  };
  if (safeLogo) {
    schoolIdentity.schoolLogoDataUrl = safeLogo;
  }
  return schoolIdentity;
}

function buildClassMetaPayload(ownerUid: string, cls: ClassBundle) {
  const classId = sanitizeDocId(cls.meta.id, 'kelas');
  const assignedTeacherEmails = Array.from(
    new Set(
      (cls.meta.assignedTeacherEmails ?? [])
        .map((e) => normalizeEmail(e))
        .filter((e) => e.length > 0)
    )
  )
    .sort()
    .slice(0, 50);

  return {
    ownerUid,
    id: classId,
    name: String(cls.meta.name || 'Kelas').slice(0, 120),
    phase:
      cls.meta.phase === 'Fase A' ||
      cls.meta.phase === 'Fase B' ||
      cls.meta.phase === 'Fase C'
        ? cls.meta.phase
        : 'Fase C',
    schoolIdentity: buildSafeSchoolIdentity(cls.meta.schoolIdentity),
    classIdentity: {
      teacherName: String(cls.meta.classIdentity.teacherName || '').slice(0, 160),
      teacherNip: String(cls.meta.classIdentity.teacherNip || '').slice(0, 60),
      subjectTeacherName: String(cls.meta.classIdentity.subjectTeacherName || '').slice(0, 160),
    },
    gradingConfig: {
      weightNH: Number(cls.meta.gradingConfig.weightNH) || 0,
      weightASTS: Number(cls.meta.gradingConfig.weightASTS) || 0,
      weightASAS: Number(cls.meta.gradingConfig.weightASAS) || 0,
      roundingMode:
        cls.meta.gradingConfig.roundingMode === 'decimal2' ? 'decimal2' : 'integer',
    },
    reminders: stripUndefinedDeep((cls.meta.reminders ?? []).slice(0, 200)),
    assignedTeacherEmails,
    updatedAt: String(cls.meta.updatedAt || new Date().toISOString()).slice(0, 64),
  };
}

function buildStudentPayload(ownerUid: string, classId: string, stu: Student, idx: number) {
  const studentId = sanitizeDocId(stu.id, 'stu');
  return {
    ownerUid,
    classId,
    id: studentId,
    orderIndex: typeof stu.orderIndex === 'number' ? Math.max(0, Math.min(2000, stu.orderIndex)) : idx,
    nis: String(stu.nis ?? '').slice(0, 40),
    nisn: String(stu.nisn ?? '').slice(0, 40),
    name: String(stu.name || `Siswa ${idx + 1}`).slice(0, 150),
    gender: stu.gender === 'P' ? 'P' : 'L',
    attendanceByMonth: stripUndefinedDeep(stu.attendanceByMonth ?? {}),
    p5Dimensions: (stu.p5Dimensions ?? []).slice(0, 20).map((s) => String(s)),
    positiveTags: (stu.positiveTags ?? []).slice(0, 30).map((s) => String(s)),
    improvementTags: (stu.improvementTags ?? []).slice(0, 30).map((s) => String(s)),
    homeroomNote: String(stu.homeroomNote ?? '').slice(0, 2000),
    ekskulRecords: stripUndefinedDeep((stu.ekskulRecords ?? []).slice(0, 20)),
    achievements: (stu.achievements ?? []).slice(0, 30).map((s) => String(s)),
  };
}

function buildSubjectPayload(ownerUid: string, classId: string, subj: Subject, idx: number) {
  const subjectId = sanitizeDocId(subj.id, 'sub');
  const cols = Array.isArray(subj.nhColumns) ? subj.nhColumns.slice(0, 8) : [];
  while (cols.length < 8) {
    const cIdx = cols.length;
    cols.push({
      key: `NH${cIdx + 1}`,
      label: cIdx < 4 ? `NH ${cIdx + 1}` : `Tugas ${cIdx + 1}`,
      enabled: false,
      tp: '',
    });
  }
  return {
    ownerUid,
    classId,
    id: subjectId,
    orderIndex: typeof subj.orderIndex === 'number' ? Math.max(0, Math.min(500, subj.orderIndex)) : idx,
    name: String(subj.name || `Mapel ${idx + 1}`).slice(0, 120),
    kktp: Number.isFinite(subj.kktp) ? Math.max(0, Math.min(100, subj.kktp)) : 75,
    nhColumns: stripUndefinedDeep(cols),
  };
}

function buildScorePayload(
  ownerUid: string,
  classId: string,
  subjectId: string,
  sheet: SubjectScoreSheet,
  kktpFallback: number
) {
  const payload: Record<string, unknown> = {
    ownerUid,
    classId,
    subjectId,
    gradesByStudent: stripUndefinedDeep(sheet.gradesByStudent ?? {}),
    eraporDescriptions: stripUndefinedDeep(sheet.eraporDescriptions ?? {}),
    katrolFinal: stripUndefinedDeep(sheet.katrolFinal ?? DEFAULT_KATROL_FINAL(kktpFallback)),
    katrolQuick: stripUndefinedDeep(sheet.katrolQuick ?? DEFAULT_KATROL_QUICK(kktpFallback)),
  };
  if (sheet.reverseGrading) {
    payload.reverseGrading = stripUndefinedDeep(sheet.reverseGrading);
  }
  return payload;
}

function buildTemplatePayload(uid: string, tpl: RaporTemplateConfig) {
  const templateId = sanitizeDocId(tpl.id, 'tpl');
  return {
    ownerUid: uid,
    id: templateId,
    name: String(tpl.name || 'Template Rapor').slice(0, 160),
    source: tpl.source === 'ocr' || tpl.source === 'builtin' ? tpl.source : 'custom',
    config: stripUndefinedDeep({ ...tpl, id: templateId }),
    updatedAt: String(tpl.updatedAt || new Date().toISOString()).slice(0, 64),
  };
}

function buildTeacherAccountPayload(uid: string, acc: TeacherAccount) {
  const teacherId = sanitizeDocId(acc.id, 'guru');
  const emailLower = normalizeEmail(acc.email);
  return {
    ownerUid: uid,
    id: teacherId,
    name: String(acc.name || 'Guru').slice(0, 160),
    email: String(acc.email || emailLower).trim().slice(0, 254),
    emailLower: emailLower.slice(0, 254),
    nip: String(acc.nip ?? '').slice(0, 60),
    active: Boolean(acc.active),
    assignedClassIds: Array.from(new Set(acc.assignedClassIds ?? []))
      .map((id) => sanitizeDocId(id, 'kelas'))
      .slice(0, 50),
    updatedAt: String(acc.updatedAt || new Date().toISOString()).slice(0, 64),
  };
}

function buildTeacherAccessPayload(uid: string, acc: TeacherAccount) {
  const teacherId = sanitizeDocId(acc.id, 'guru');
  const emailLower = normalizeEmail(acc.email).slice(0, 254);
  return {
    ownerUid: uid,
    emailLower,
    teacherId,
    active: Boolean(acc.active),
    assignedClassIds: Array.from(new Set(acc.assignedClassIds ?? []))
      .map((id) => sanitizeDocId(id, 'kelas'))
      .slice(0, 50),
  };
}

export async function ensureUserRecords(
  user: User,
  role: UserRole
): Promise<void> {
  const uid = user.uid;

  if (role === 'admin') {
    const adminPath = `admins/${uid}`;
    try {
      const adminRef = doc(db, 'admins', uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid,
          email: user.email || ADMIN_EMAIL,
          role: 'admin',
          createdAt: serverTimestamp(),
          syncedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(adminRef, {
          email: user.email || ADMIN_EMAIL,
          syncedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, adminPath);
    }
  }

  const userPath = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    const safeDisplayName = String(
      user.displayName || (role === 'admin' ? 'Admin' : 'Guru')
    ).slice(0, 120);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        ownerUid: uid,
        displayName: safeDisplayName,
        role,
        createdAt: serverTimestamp(),
        syncedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName: safeDisplayName,
        syncedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  const privatePath = `users/${uid}/private/info`;
  try {
    const privateRef = doc(db, 'users', uid, 'private', 'info');
    await setDoc(privateRef, {
      ownerUid: uid,
      email: user.email || (role === 'admin' ? ADMIN_EMAIL : ''),
      syncedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, privatePath);
  }
}

async function readClassDocumentsFromCollection(
  classesCollectionPath: string,
  onlyForEmailLower?: string
): Promise<
  Array<{
    ownerUid: string;
    bundle: ClassBundle;
  }>
> {
  const q = onlyForEmailLower
    ? query(
        collection(db, classesCollectionPath),
        where('assignedTeacherEmails', 'array-contains', onlyForEmailLower),
        limit(50)
      )
    : query(collection(db, classesCollectionPath), limit(100));

  const classSnap = await getDocs(q);
  const results: Array<{ ownerUid: string; bundle: ClassBundle }> = [];

  for (const cDoc of classSnap.docs) {
    const cData = cDoc.data();
    const classId = cDoc.id;
    const ownerUid = typeof cData.ownerUid === 'string' ? cData.ownerUid : '';

    const studentsPath = `${classesCollectionPath}/${classId}/students`;
    const subjectsPath = `${classesCollectionPath}/${classId}/subjects`;
    const scoresPath = `${classesCollectionPath}/${classId}/scores`;

    let stuDocs;
    let subDocs;
    let scrDocs;
    try {
      [stuDocs, subDocs, scrDocs] = await Promise.all([
        getDocs(query(collection(db, studentsPath), limit(500))),
        getDocs(query(collection(db, subjectsPath), limit(200))),
        getDocs(query(collection(db, scoresPath), limit(200))),
      ]);
    } catch (subErr) {
      handleFirestoreError(subErr, OperationType.LIST, studentsPath);
    }

    const students: Student[] = stuDocs.docs
      .map((sd, idx) => {
        const d = sd.data();
        return {
          id: typeof d.id === 'string' ? d.id : sd.id,
          orderIndex: typeof d.orderIndex === 'number' ? d.orderIndex : idx,
          nis: String(d.nis ?? ''),
          nisn: String(d.nisn ?? ''),
          name: String(d.name ?? ''),
          gender: (d.gender === 'P' ? 'P' : 'L') as 'L' | 'P',
          attendanceByMonth:
            d.attendanceByMonth && typeof d.attendanceByMonth === 'object'
              ? d.attendanceByMonth
              : {},
          p5Dimensions: Array.isArray(d.p5Dimensions) ? d.p5Dimensions : [],
          positiveTags: Array.isArray(d.positiveTags) ? d.positiveTags : [],
          improvementTags: Array.isArray(d.improvementTags) ? d.improvementTags : [],
          homeroomNote: String(d.homeroomNote ?? ''),
          ekskulRecords: Array.isArray(d.ekskulRecords) ? d.ekskulRecords : [],
          achievements: Array.isArray(d.achievements) ? d.achievements : [],
        };
      })
      .sort((a, b) => a.orderIndex - b.orderIndex);

    const subjects: Subject[] = subDocs.docs
      .map((sd, idx) => {
        const d = sd.data();
        return {
          id: typeof d.id === 'string' ? d.id : sd.id,
          orderIndex: typeof d.orderIndex === 'number' ? d.orderIndex : idx,
          name: String(d.name ?? ''),
          kktp: typeof d.kktp === 'number' ? d.kktp : 75,
          nhColumns: Array.isArray(d.nhColumns) ? d.nhColumns : [],
        };
      })
      .sort((a, b) => a.orderIndex - b.orderIndex);

    const scores: Record<string, SubjectScoreSheet> = {};
    for (const scrDoc of scrDocs.docs) {
      const d = scrDoc.data();
      const subjectId = typeof d.subjectId === 'string' ? d.subjectId : scrDoc.id;
      const subjectKktp = subjects.find((s) => s.id === subjectId)?.kktp ?? 75;
      scores[subjectId] = {
        subjectId,
        gradesByStudent:
          d.gradesByStudent && typeof d.gradesByStudent === 'object'
            ? d.gradesByStudent
            : {},
        ...(d.eraporDescriptions && typeof d.eraporDescriptions === 'object'
          ? { eraporDescriptions: d.eraporDescriptions }
          : {}),
        katrolFinal:
          d.katrolFinal && typeof d.katrolFinal === 'object'
            ? d.katrolFinal
            : DEFAULT_KATROL_FINAL(subjectKktp),
        katrolQuick:
          d.katrolQuick && typeof d.katrolQuick === 'object'
            ? d.katrolQuick
            : DEFAULT_KATROL_QUICK(subjectKktp),
        ...(d.reverseGrading && typeof d.reverseGrading === 'object'
          ? { reverseGrading: d.reverseGrading }
          : {}),
      };
    }

    const bundle: ClassBundle = {
      meta: {
        id: classId,
        name: String(cData.name ?? 'Kelas'),
        phase:
          cData.phase === 'Fase A' || cData.phase === 'Fase B' || cData.phase === 'Fase C'
            ? cData.phase
            : 'Fase C',
        schoolIdentity: cData.schoolIdentity,
        classIdentity: cData.classIdentity,
        gradingConfig: cData.gradingConfig,
        reminders: Array.isArray(cData.reminders) ? cData.reminders : [],
        assignedTeacherEmails: Array.isArray(cData.assignedTeacherEmails)
          ? cData.assignedTeacherEmails.map((e) => normalizeEmail(String(e))).filter(Boolean)
          : [],
        updatedAt: String(cData.updatedAt ?? new Date().toISOString()),
      },
      students,
      subjects,
      scores,
    };

    results.push({ ownerUid, bundle });
  }

  return results;
}

export async function loadWorkspaceFromFirestore(
  session: AuthenticatedSession,
  syncCache?: FirestoreSyncCache
): Promise<{
  classes: ClassBundle[];
  activeClassId: string;
  raporTemplates: RaporTemplateStore | null;
  teacherAccounts: TeacherAccount[];
  globalSchoolIdentity: SchoolIdentity | null;
  migratedLegacyData: boolean;
}> {
  const { user, role } = session;
  const uid = user.uid;
  await ensureUserRecords(user, role);
  if (syncCache) {
    syncCache.initializedForUid = uid;
  }

  let activeClassId = '';
  let activeTemplateId = PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id;
  let globalSchoolIdentity: SchoolIdentity | null = null;
  let migratedLegacyData = false;

  // 1. User workspace preference
  const statePath = `users/${uid}/workspace/state`;
  try {
    const stateSnap = await getDoc(doc(db, 'users', uid, 'workspace', 'state'));
    if (stateSnap.exists()) {
      const data = stateSnap.data();
      activeClassId = typeof data.activeClassId === 'string' ? data.activeClassId : '';
      activeTemplateId =
        typeof data.activeTemplateId === 'string' && data.activeTemplateId
          ? data.activeTemplateId
          : activeTemplateId;
      if (syncCache) {
        syncCache.workspaceSignature = JSON.stringify({ activeClassId, activeTemplateId });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, statePath);
  }

  // 2. Global config (global school identity + default template)
  try {
    const globalSnap = await getDoc(doc(db, 'workspaceConfig', 'global'));
    if (globalSnap.exists()) {
      const g = globalSnap.data();
      if (g.schoolIdentity && typeof g.schoolIdentity === 'object') {
        globalSchoolIdentity = g.schoolIdentity as SchoolIdentity;
      }
      if (!activeTemplateId && typeof g.activeTemplateId === 'string' && g.activeTemplateId) {
        activeTemplateId = g.activeTemplateId;
      }
      if (role === 'admin' && !activeClassId && typeof g.activeClassId === 'string') {
        activeClassId = g.activeClassId;
      }
      if (syncCache && role === 'admin' && globalSchoolIdentity) {
        syncCache.globalConfigSignature = JSON.stringify({
          activeClassId: String(g.activeClassId || ''),
          activeTemplateId: String(g.activeTemplateId || activeTemplateId),
          schoolIdentity: buildSafeSchoolIdentity(globalSchoolIdentity),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'workspaceConfig/global');
  }

  // 3. Shared Rapor Templates
  const customTemplates: RaporTemplateConfig[] = [];
  const templateIdsSeen = new Set<string>();
  try {
    const tplSnap = await getDocs(query(collection(db, 'raporTemplates'), limit(100)));
    for (const d of tplSnap.docs) {
      const data = d.data() as { ownerUid?: string; config?: Record<string, unknown> };
      if (data?.config && typeof data.config === 'object') {
        const normalized = normalizeRaporTemplate(data.config);
        customTemplates.push(normalized);
        templateIdsSeen.add(normalized.id);
        if (syncCache && role === 'admin') {
          syncCache.templateIds.add(normalized.id);
          syncCache.templateSignatures.set(
            normalized.id,
            JSON.stringify(buildTemplatePayload(data.ownerUid || uid, normalized))
          );
        }
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'raporTemplates');
  }

  // Legacy template migration for Admin
  if (role === 'admin') {
    try {
      const legacyTplSnap = await getDocs(
        query(collection(db, `users/${uid}/raporTemplates`), limit(100))
      );
      for (const d of legacyTplSnap.docs) {
        const data = d.data() as { config?: Record<string, unknown> };
        if (data?.config && typeof data.config === 'object') {
          const normalized = normalizeRaporTemplate(data.config);
          if (!templateIdsSeen.has(normalized.id)) {
            customTemplates.push(normalized);
            templateIdsSeen.add(normalized.id);
            migratedLegacyData = true;
          }
        }
      }
    } catch {
      // Ignore if legacy path has no docs
    }
  }

  // 4. Teacher Accounts (Admin loads all; teacher only uses their own from session)
  const teacherAccounts: TeacherAccount[] = [];
  if (role === 'admin') {
    try {
      const teacherSnap = await getDocs(query(collection(db, 'teacherAccounts'), limit(200)));
      for (const d of teacherSnap.docs) {
        const data = d.data();
        const acc: TeacherAccount = {
          id: typeof data.id === 'string' ? data.id : d.id,
          name: String(data.name ?? 'Guru'),
          email: String(data.email ?? ''),
          nip: String(data.nip ?? ''),
          active: Boolean(data.active),
          assignedClassIds: Array.isArray(data.assignedClassIds)
            ? data.assignedClassIds.map((x) => String(x))
            : [],
          updatedAt: String(data.updatedAt ?? new Date().toISOString()),
        };
        teacherAccounts.push(acc);
        if (syncCache) {
          syncCache.teacherIds.add(acc.id);
          syncCache.teacherSignatures.set(
            acc.id,
            JSON.stringify(buildTeacherAccountPayload(String(data.ownerUid || uid), acc))
          );
          const emailLower = normalizeEmail(acc.email);
          syncCache.teacherAccessById.set(acc.id, emailLower);
          syncCache.teacherAccessSignatures.set(
            emailLower,
            JSON.stringify(buildTeacherAccessPayload(String(data.ownerUid || uid), acc))
          );
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'teacherAccounts');
    }
  } else if (session.teacherAccount) {
    teacherAccounts.push(session.teacherAccount);
  }

  // 5. Shared Classes (Admin loads all; Teacher loads ONLY assigned classes)
  const emailLower = role === 'teacher' ? normalizeEmail(user.email) : undefined;
  const loadedRecords = await readClassDocumentsFromCollection('classes', emailLower);

  const loadedMap = new Map<string, { ownerUid: string; bundle: ClassBundle; fromLegacy?: boolean }>();
  for (const rec of loadedRecords) {
    loadedMap.set(rec.bundle.meta.id, rec);
  }

  // Automatic legacy migration for Admin from /users/{uid}/classes -> /classes
  if (role === 'admin') {
    try {
      const legacyRecords = await readClassDocumentsFromCollection(`users/${uid}/classes`);
      for (const leg of legacyRecords) {
        if (!loadedMap.has(leg.bundle.meta.id)) {
          loadedMap.set(leg.bundle.meta.id, { ...leg, fromLegacy: true });
          migratedLegacyData = true;
        }
      }
    } catch {
      // No legacy classes or not readable
    }
  }

  const allBundles = Array.from(loadedMap.values()).map((r) => r.bundle);
  const { cleaned } = stripSampleClasses(allBundles);

  if (syncCache) {
    for (const cls of cleaned) {
      const rec = loadedMap.get(cls.meta.id);
      if (!rec || rec.fromLegacy) continue;
      const classId = cls.meta.id;
      const classOwner = rec.ownerUid || uid;
      syncCache.knownClassIds.add(classId);
      syncCache.classOwnerUids.set(classId, classOwner);
      syncCache.classSignatures.set(
        classId,
        JSON.stringify(buildClassMetaPayload(classOwner, cls))
      );
      cls.students.forEach((stu, idx) => {
        syncCache.studentSignatures.set(
          `${classId}:${stu.id}`,
          JSON.stringify(buildStudentPayload(classOwner, classId, stu, idx))
        );
      });
      cls.subjects.forEach((subj, idx) => {
        syncCache.subjectSignatures.set(
          `${classId}:${subj.id}`,
          JSON.stringify(buildSubjectPayload(classOwner, classId, subj, idx))
        );
      });
      Object.entries(cls.scores).forEach(([subjId, sheet]) => {
        const kktp = cls.subjects.find((s) => s.id === subjId)?.kktp ?? 75;
        syncCache.scoreSignatures.set(
          `${classId}:${subjId}`,
          JSON.stringify(buildScorePayload(classOwner, classId, subjId, sheet, kktp))
        );
      });
    }
  }

  if (!globalSchoolIdentity) {
    globalSchoolIdentity =
      cleaned[0]?.meta.schoolIdentity ?? createDefaultSchoolIdentity();
  }

  return {
    classes: cleaned,
    activeClassId,
    raporTemplates: {
      activeTemplateId,
      customTemplates,
    },
    teacherAccounts,
    globalSchoolIdentity,
    migratedLegacyData,
  };
}

export async function syncWorkspaceToFirestore(
  session: AuthenticatedSession,
  state: {
    classes: ClassBundle[];
    activeClassId: string;
    raporTemplates: RaporTemplateStore;
    teacherAccounts: TeacherAccount[];
    globalSchoolIdentity: SchoolIdentity;
  },
  syncCache: FirestoreSyncCache
): Promise<void> {
  const { user, role } = session;
  const uid = user.uid;

  if (syncCache.initializedForUid !== uid) {
    await ensureUserRecords(user, role);
    syncCache.initializedForUid = uid;
  }

  // 1. User workspace state doc
  const nextWorkspaceSig = JSON.stringify({
    activeClassId: state.activeClassId,
    activeTemplateId: state.raporTemplates.activeTemplateId,
  });
  if (syncCache.workspaceSignature !== nextWorkspaceSig) {
    const statePath = `users/${uid}/workspace/state`;
    try {
      await setDoc(doc(db, 'users', uid, 'workspace', 'state'), {
        ownerUid: uid,
        activeClassId: String(state.activeClassId || '').slice(0, 128),
        activeTemplateId: String(
          state.raporTemplates.activeTemplateId || PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id
        ).slice(0, 128),
        updatedAt: new Date().toISOString().slice(0, 64),
        syncedAt: serverTimestamp(),
      });
      syncCache.workspaceSignature = nextWorkspaceSig;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, statePath);
    }
  }

  // Admin-only collections: globalConfig, raporTemplates, teacherAccounts + teacherAccess
  if (role === 'admin') {
    const globalPayload = {
      ownerUid: uid,
      activeClassId: String(state.activeClassId || '').slice(0, 128),
      activeTemplateId: String(
        state.raporTemplates.activeTemplateId || PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id
      ).slice(0, 128),
      schoolIdentity: buildSafeSchoolIdentity(state.globalSchoolIdentity),
      updatedAt: new Date().toISOString().slice(0, 64),
    };
    const nextGlobalSig = JSON.stringify({
      activeClassId: globalPayload.activeClassId,
      activeTemplateId: globalPayload.activeTemplateId,
      schoolIdentity: globalPayload.schoolIdentity,
    });
    if (syncCache.globalConfigSignature !== nextGlobalSig) {
      try {
        await setDoc(doc(db, 'workspaceConfig', 'global'), {
          ...globalPayload,
          syncedAt: serverTimestamp(),
        });
        syncCache.globalConfigSignature = nextGlobalSig;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'workspaceConfig/global');
      }
    }

    // Rapor Templates
    const currentTplIds = new Set<string>();
    for (const tpl of state.raporTemplates.customTemplates) {
      const payload = buildTemplatePayload(uid, tpl);
      const tplId = payload.id;
      currentTplIds.add(tplId);
      const sig = JSON.stringify(payload);
      if (syncCache.templateSignatures.get(tplId) !== sig) {
        try {
          await setDoc(doc(db, 'raporTemplates', tplId), {
            ...payload,
            syncedAt: serverTimestamp(),
          });
          syncCache.templateIds.add(tplId);
          syncCache.templateSignatures.set(tplId, sig);
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `raporTemplates/${tplId}`);
        }
      }
    }
    for (const oldTplId of Array.from(syncCache.templateIds)) {
      if (!currentTplIds.has(oldTplId)) {
        try {
          await deleteDoc(doc(db, 'raporTemplates', oldTplId));
          syncCache.templateIds.delete(oldTplId);
          syncCache.templateSignatures.delete(oldTplId);
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `raporTemplates/${oldTplId}`);
        }
      }
    }

    // Teacher Accounts & Email-Keyed Teacher Access
    const currentTeacherIds = new Set<string>();
    const activeEmailsSet = new Set<string>();
    for (const acc of state.teacherAccounts) {
      const payload = buildTeacherAccountPayload(uid, acc);
      const accessPayload = buildTeacherAccessPayload(uid, acc);
      const teacherId = payload.id;
      const emailLower = payload.emailLower;
      currentTeacherIds.add(teacherId);
      if (emailLower) activeEmailsSet.add(emailLower);

      const prevEmailForId = syncCache.teacherAccessById.get(teacherId);
      if (prevEmailForId && prevEmailForId !== emailLower && !activeEmailsSet.has(prevEmailForId)) {
        try {
          await deleteDoc(doc(db, 'teacherAccess', prevEmailForId));
          syncCache.teacherAccessSignatures.delete(prevEmailForId);
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `teacherAccess/${prevEmailForId}`);
        }
      }

      const tSig = JSON.stringify(payload);
      if (syncCache.teacherSignatures.get(teacherId) !== tSig) {
        try {
          const ref = doc(db, 'teacherAccounts', teacherId);
          let exists = syncCache.teacherIds.has(teacherId);
          if (!exists) {
            exists = (await getDoc(ref)).exists();
          }
          if (!exists) {
            await setDoc(ref, {
              ...payload,
              createdAt: serverTimestamp(),
              syncedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(ref, {
              name: payload.name,
              email: payload.email,
              emailLower: payload.emailLower,
              nip: payload.nip,
              active: payload.active,
              assignedClassIds: payload.assignedClassIds,
              updatedAt: payload.updatedAt,
              syncedAt: serverTimestamp(),
            });
          }
          syncCache.teacherIds.add(teacherId);
          syncCache.teacherSignatures.set(teacherId, tSig);
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `teacherAccounts/${teacherId}`);
        }
      }

      if (emailLower) {
        const aSig = JSON.stringify(accessPayload);
        if (syncCache.teacherAccessSignatures.get(emailLower) !== aSig) {
          try {
            await setDoc(doc(db, 'teacherAccess', emailLower), {
              ...accessPayload,
              syncedAt: serverTimestamp(),
            });
            syncCache.teacherAccessById.set(teacherId, emailLower);
            syncCache.teacherAccessSignatures.set(emailLower, aSig);
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, `teacherAccess/${emailLower}`);
          }
        }
      }
    }

    for (const oldTeacherId of Array.from(syncCache.teacherIds)) {
      if (!currentTeacherIds.has(oldTeacherId)) {
        const oldEmail = syncCache.teacherAccessById.get(oldTeacherId);
        if (oldEmail && !activeEmailsSet.has(oldEmail)) {
          try {
            await deleteDoc(doc(db, 'teacherAccess', oldEmail));
            syncCache.teacherAccessSignatures.delete(oldEmail);
          } catch (err) {
            handleFirestoreError(err, OperationType.DELETE, `teacherAccess/${oldEmail}`);
          }
        }
        try {
          await deleteDoc(doc(db, 'teacherAccounts', oldTeacherId));
          syncCache.teacherIds.delete(oldTeacherId);
          syncCache.teacherSignatures.delete(oldTeacherId);
          syncCache.teacherAccessById.delete(oldTeacherId);
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `teacherAccounts/${oldTeacherId}`);
        }
      }
    }
  }

  // Sync classes & subcollections
  const { cleaned: rawCleanClasses } = stripSampleClasses(state.classes);
  const cleanClasses =
    role === 'admin'
      ? syncAssignedEmailsAcrossClasses(rawCleanClasses, state.teacherAccounts)
      : rawCleanClasses;

  if (role === 'admin') {
    const currentClassIds = new Set(
      cleanClasses.map((c) => sanitizeDocId(c.meta.id, 'kelas'))
    );
    for (const oldClassId of Array.from(syncCache.knownClassIds)) {
      if (!currentClassIds.has(oldClassId)) {
        const basePath = `classes/${oldClassId}`;
        try {
          const [stuSnap, subSnap, scrSnap] = await Promise.all([
            getDocs(query(collection(db, `${basePath}/students`), limit(500))),
            getDocs(query(collection(db, `${basePath}/subjects`), limit(200))),
            getDocs(query(collection(db, `${basePath}/scores`), limit(200))),
          ]);
          const delRefs = [
            ...stuSnap.docs.map((d) => d.ref),
            ...subSnap.docs.map((d) => d.ref),
            ...scrSnap.docs.map((d) => d.ref),
          ];
          for (let i = 0; i < delRefs.length; i += 400) {
            const batch = writeBatch(db);
            for (const ref of delRefs.slice(i, i + 400)) {
              batch.delete(ref);
            }
            await batch.commit();
          }
          await deleteDoc(doc(db, 'classes', oldClassId));
          syncCache.knownClassIds.delete(oldClassId);
          syncCache.classOwnerUids.delete(oldClassId);
          syncCache.classSignatures.delete(oldClassId);
          for (const key of Array.from(syncCache.studentSignatures.keys())) {
            if (key.startsWith(`${oldClassId}:`)) syncCache.studentSignatures.delete(key);
          }
          for (const key of Array.from(syncCache.subjectSignatures.keys())) {
            if (key.startsWith(`${oldClassId}:`)) syncCache.subjectSignatures.delete(key);
          }
          for (const key of Array.from(syncCache.scoreSignatures.keys())) {
            if (key.startsWith(`${oldClassId}:`)) syncCache.scoreSignatures.delete(key);
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, basePath);
        }
      }
    }
  }

  for (const cls of cleanClasses) {
    const classId = sanitizeDocId(cls.meta.id, 'kelas');
    // Teachers can only update classes that already exist and belong to them
    if (role === 'teacher' && !syncCache.knownClassIds.has(classId)) {
      continue;
    }

    const ownerUidForClass = syncCache.classOwnerUids.get(classId) ?? uid;
    const classMetaPayload = buildClassMetaPayload(ownerUidForClass, cls);
    const classPath = `classes/${classId}`;
    const classSig = JSON.stringify(classMetaPayload);

    if (syncCache.classSignatures.get(classId) !== classSig) {
      try {
        const classRef = doc(db, 'classes', classId);
        let existsOnServer = syncCache.knownClassIds.has(classId);
        if (!existsOnServer && role === 'admin') {
          const snap = await getDoc(classRef);
          existsOnServer = snap.exists();
        }
        if (!existsOnServer) {
          if (role !== 'admin') continue;
          await setDoc(classRef, {
            ...classMetaPayload,
            createdAt: serverTimestamp(),
            syncedAt: serverTimestamp(),
          });
        } else if (role === 'admin') {
          await updateDoc(classRef, {
            name: classMetaPayload.name,
            phase: classMetaPayload.phase,
            schoolIdentity: classMetaPayload.schoolIdentity,
            classIdentity: classMetaPayload.classIdentity,
            gradingConfig: classMetaPayload.gradingConfig,
            reminders: classMetaPayload.reminders,
            assignedTeacherEmails: classMetaPayload.assignedTeacherEmails,
            updatedAt: classMetaPayload.updatedAt,
            syncedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(classRef, {
            name: classMetaPayload.name,
            phase: classMetaPayload.phase,
            schoolIdentity: classMetaPayload.schoolIdentity,
            classIdentity: classMetaPayload.classIdentity,
            gradingConfig: classMetaPayload.gradingConfig,
            reminders: classMetaPayload.reminders,
            updatedAt: classMetaPayload.updatedAt,
            syncedAt: serverTimestamp(),
          });
        }
        syncCache.knownClassIds.add(classId);
        syncCache.classOwnerUids.set(classId, ownerUidForClass);
        syncCache.classSignatures.set(classId, classSig);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, classPath);
      }
    }

    // Batch subcollection writes + deletes for this class
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    const pendingCacheUpdates: Array<() => void> = [];

    // Students
    const activeStudentKeys = new Set<string>();
    const stuPayloads = cls.students.map((stu, idx) =>
      buildStudentPayload(ownerUidForClass, classId, stu, idx)
    );
    for (const sp of stuPayloads) {
      const cacheKey = `${classId}:${sp.id}`;
      activeStudentKeys.add(cacheKey);
      const sig = JSON.stringify(sp);
      if (syncCache.studentSignatures.get(cacheKey) !== sig) {
        const ref = doc(db, 'classes', classId, 'students', sp.id);
        ops.push((batch) => {
          batch.set(ref, { ...sp, syncedAt: serverTimestamp() });
        });
        pendingCacheUpdates.push(() => {
          syncCache.studentSignatures.set(cacheKey, sig);
        });
      }
    }
    for (const oldKey of Array.from(syncCache.studentSignatures.keys())) {
      if (oldKey.startsWith(`${classId}:`) && !activeStudentKeys.has(oldKey)) {
        const oldStuId = oldKey.slice(classId.length + 1);
        const ref = doc(db, 'classes', classId, 'students', oldStuId);
        ops.push((batch) => {
          batch.delete(ref);
        });
        pendingCacheUpdates.push(() => {
          syncCache.studentSignatures.delete(oldKey);
        });
      }
    }

    // Subjects
    const activeSubjectKeys = new Set<string>();
    const subPayloads = cls.subjects.map((sub, idx) =>
      buildSubjectPayload(ownerUidForClass, classId, sub, idx)
    );
    for (const sp of subPayloads) {
      const cacheKey = `${classId}:${sp.id}`;
      activeSubjectKeys.add(cacheKey);
      const sig = JSON.stringify(sp);
      if (syncCache.subjectSignatures.get(cacheKey) !== sig) {
        const ref = doc(db, 'classes', classId, 'subjects', sp.id);
        ops.push((batch) => {
          batch.set(ref, { ...sp, syncedAt: serverTimestamp() });
        });
        pendingCacheUpdates.push(() => {
          syncCache.subjectSignatures.set(cacheKey, sig);
        });
      }
    }
    for (const oldKey of Array.from(syncCache.subjectSignatures.keys())) {
      if (oldKey.startsWith(`${classId}:`) && !activeSubjectKeys.has(oldKey)) {
        const oldSubId = oldKey.slice(classId.length + 1);
        const ref = doc(db, 'classes', classId, 'subjects', oldSubId);
        ops.push((batch) => {
          batch.delete(ref);
        });
        pendingCacheUpdates.push(() => {
          syncCache.subjectSignatures.delete(oldKey);
        });
      }
    }

    // Scores
    const activeScoreKeys = new Set<string>();
    for (const [rawSubjId, sheet] of Object.entries(cls.scores ?? {})) {
      const subjectId = sanitizeDocId(rawSubjId, 'sub');
      const kktpFallback = cls.subjects.find((s) => s.id === rawSubjId)?.kktp ?? 75;
      const scrPayload = buildScorePayload(
        ownerUidForClass,
        classId,
        subjectId,
        sheet,
        kktpFallback
      );
      const cacheKey = `${classId}:${subjectId}`;
      activeScoreKeys.add(cacheKey);
      const sig = JSON.stringify(scrPayload);
      if (syncCache.scoreSignatures.get(cacheKey) !== sig) {
        const ref = doc(db, 'classes', classId, 'scores', subjectId);
        ops.push((batch) => {
          batch.set(ref, { ...scrPayload, syncedAt: serverTimestamp() });
        });
        pendingCacheUpdates.push(() => {
          syncCache.scoreSignatures.set(cacheKey, sig);
        });
      }
    }
    for (const oldKey of Array.from(syncCache.scoreSignatures.keys())) {
      if (oldKey.startsWith(`${classId}:`) && !activeScoreKeys.has(oldKey)) {
        const oldSubId = oldKey.slice(classId.length + 1);
        const ref = doc(db, 'classes', classId, 'scores', oldSubId);
        ops.push((batch) => {
          batch.delete(ref);
        });
        pendingCacheUpdates.push(() => {
          syncCache.scoreSignatures.delete(oldKey);
        });
      }
    }

    if (ops.length > 0) {
      try {
        for (let i = 0; i < ops.length; i += 400) {
          const batch = writeBatch(db);
          for (const op of ops.slice(i, i + 400)) {
            op(batch);
          }
          await batch.commit();
        }
        for (const fn of pendingCacheUpdates) fn();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `${classPath}/subcollections`);
      }
    }
  }
}
