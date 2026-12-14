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
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  initializeFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type FirestoreSettings,
  type WriteBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { DEFAULT_KATROL_FINAL, DEFAULT_KATROL_QUICK } from '../utils/calculations';
import type {
  AssessmentColumnKey,
  AssistantChatMessage,
  ClassBundle,
  NhColumnConfig,
  RaporTemplateConfig,
  RaporTemplateStore,
  Student,
  Subject,
  SubjectScoreSheet,
} from '../types/nilai';
import {
  normalizeRaporTemplate,
  PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI,
} from '../utils/raporTemplates';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

const firestoreSettings: FirestoreSettings & { useFetchStreams?: boolean } = {
  experimentalForceLongPolling: true,
  experimentalLongPollingOptions: { timeoutSeconds: 5 },
  useFetchStreams: false,
  ignoreUndefinedProperties: true,
};

export const db = initializeFirestore(
  app,
  firestoreSettings,
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
] as const;

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}

let isSigningIn = false;
// Access token is kept strictly in memory (never in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;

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
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function fetchServerHealth(): Promise<{ sqlConfigured: boolean }> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return { sqlConfigured: false };
    const data = (await res.json()) as { ok?: boolean; sqlConfigured?: boolean };
    return { sqlConfigured: Boolean(data.sqlConfigured) };
  } catch {
    return { sqlConfigured: false };
  }
}

export async function testFirestoreConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  try {
    await auth.authStateReady();
    if (!auth.currentUser) {
      return;
    }
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firebase client is offline. Periksa konfigurasi Firebase Anda.');
    }
  }
}

export function subscribeAuth(
  onUserChanged: (user: User | null, hasWorkspaceToken: boolean) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedAccessToken = null;
      onUserChanged(null, false);
    } else if (!isSigningIn) {
      onUserChanged(user, Boolean(cachedAccessToken));
    }
  });
}

export async function signInWithGoogleWorkspace(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedAccessToken = credential?.accessToken ?? null;
    await ensureUserDocs(result.user);
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getWorkspaceAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGoogle(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

/**
 * Authenticated fetch helper for Cloud SQL & server-side protected routes.
 * Sends fresh Firebase ID token in Authorization: Bearer <idToken> header.
 */
export async function authFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Pengguna belum masuk dengan akun Google.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

export async function fetchClassesFromCloudSQL(): Promise<ClassBundle[]> {
  const res = await authFetch('/api/classes');
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Gagal memuat kelas dari Cloud SQL.');
  }
  const data = (await res.json()) as { classes?: ClassBundle[] };
  return Array.isArray(data.classes) ? data.classes : [];
}

export async function syncClassesToCloudSQL(bundles: ClassBundle[]): Promise<void> {
  if (bundles.length === 0) return;
  const res = await authFetch('/api/classes/sync', {
    method: 'POST',
    body: JSON.stringify({ bundles }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Gagal menyinkronkan kelas ke Cloud SQL.');
  }
}

export async function deleteClassFromCloudSQL(clientId: string): Promise<void> {
  const res = await authFetch(`/api/classes/${encodeURIComponent(clientId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Gagal menghapus kelas dari Cloud SQL.');
  }
}

export async function fetchAssistantHistoryFromSQL(
  classId: string
): Promise<AssistantChatMessage[]> {
  const res = await authFetch(
    `/api/assistant/history?classId=${encodeURIComponent(classId)}`
  );
  if (!res.ok) return [];
  const data = (await res.json()) as { messages?: AssistantChatMessage[] };
  return Array.isArray(data.messages) ? data.messages : [];
}

export async function clearAssistantHistoryFromSQL(classId: string): Promise<void> {
  await authFetch(`/api/assistant/history?classId=${encodeURIComponent(classId)}`, {
    method: 'DELETE',
  });
}

export async function fetchRaporTemplatesFromCloudSQL(): Promise<RaporTemplateStore | null> {
  const res = await authFetch('/api/templates');
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Gagal memuat template rapor dari Cloud SQL.');
  }
  const data = (await res.json()) as { store?: RaporTemplateStore | null };
  return data.store ?? null;
}

export async function syncRaporTemplatesToCloudSQL(
  store: RaporTemplateStore
): Promise<void> {
  const res = await authFetch('/api/templates/sync', {
    method: 'POST',
    body: JSON.stringify({ store }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Gagal menyinkronkan template rapor ke Cloud SQL.');
  }
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || `id_${Date.now()}`;
}

function normalizeNhColumns(cols: NhColumnConfig[]): NhColumnConfig[] {
  const padded = [...(cols || [])].slice(0, 8);
  while (padded.length < 8) {
    const idx = padded.length;
    padded.push({
      key: `NH${idx + 1}`,
      label: idx < 4 ? `NH ${idx + 1}` : `Tugas ${idx + 1}`,
      enabled: false,
      tp: '',
    });
  }
  return padded;
}

const MAX_BATCH_OPS = 350;

async function commitChunkedOperations(
  ops: ((batch: WriteBatch) => void)[]
): Promise<void> {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const op of chunk) {
      op(batch);
    }
    await batch.commit();
  }
}

export async function ensureUserDocs(user: User): Promise<void> {
  if (!user.uid) return;
  const profilePath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;
  try {
    const profileRef = doc(db, 'users', user.uid);
    const profileSnap = await getDoc(profileRef);
    if (!profileSnap.exists()) {
      await setDoc(profileRef, {
        uid: user.uid,
        displayName: (user.displayName || 'Guru NILAIBAIK').slice(0, 120),
        ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 500) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(profileRef, {
        displayName: (user.displayName || 'Guru NILAIBAIK').slice(0, 120),
        ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 500) } : {}),
        updatedAt: serverTimestamp(),
      });
    }

    if (user.email) {
      const privRef = doc(db, 'users', user.uid, 'private', 'info');
      const privSnap = await getDoc(privRef);
      if (!privSnap.exists()) {
        await setDoc(privRef, {
          uid: user.uid,
          email: user.email.slice(0, 200),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(privRef, {
          email: user.email.slice(0, 200),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${profilePath} | ${privatePath}`);
  }
}

function toIsoTimestamp(val: unknown, fallbackIso: string): string {
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      return (val as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return fallbackIso;
    }
  }
  if (typeof val === 'string' && val.trim()) {
    return val;
  }
  return fallbackIso;
}

export async function loadRaporTemplatesFromFirestore(
  uid: string
): Promise<RaporTemplateStore | null> {
  const path = `users/${uid}/settings/raporTemplates`;
  try {
    const ref = doc(db, 'users', uid, 'settings', 'raporTemplates');
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      activeTemplateId:
        typeof data.activeTemplateId === 'string' && data.activeTemplateId.trim()
          ? data.activeTemplateId.trim()
          : PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id,
      customTemplates: Array.isArray(data.customTemplates)
        ? (data.customTemplates as Record<string, unknown>[])
            .slice(0, 40)
            .map((t) => normalizeRaporTemplate(t))
        : [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncRaporTemplatesToFirestore(
  uid: string,
  store: RaporTemplateStore
): Promise<void> {
  const path = `users/${uid}/settings/raporTemplates`;
  const activeTemplateId =
    typeof store.activeTemplateId === 'string' && store.activeTemplateId.trim()
      ? store.activeTemplateId.trim().slice(0, 128)
      : PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id;
  const customTemplates: RaporTemplateConfig[] = Array.isArray(store.customTemplates)
    ? store.customTemplates
        .slice(0, 40)
        .map((t) => normalizeRaporTemplate(t as unknown as Record<string, unknown>))
    : [];

  try {
    const ref = doc(db, 'users', uid, 'settings', 'raporTemplates');
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        activeTemplateId,
        customTemplates,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        activeTemplateId,
        customTemplates,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadClassesFromFirestore(uid: string): Promise<ClassBundle[]> {
  const classesPath = `users/${uid}/classes`;
  try {
    const classesSnap = await getDocs(collection(db, 'users', uid, 'classes'));
    const bundles: ClassBundle[] = [];

    for (const classDoc of classesSnap.docs) {
      const cData = classDoc.data();
      const classId = classDoc.id;

      const [studentsSnap, subjectsSnap, scoresSnap] = await Promise.all([
        getDocs(collection(db, 'users', uid, 'classes', classId, 'students')),
        getDocs(collection(db, 'users', uid, 'classes', classId, 'subjects')),
        getDocs(collection(db, 'users', uid, 'classes', classId, 'scores')),
      ]);

      const students: Student[] = studentsSnap.docs
        .map((d) => {
          const s = d.data();
          return {
            id: String(s.id ?? d.id),
            orderIndex: Number(s.orderIndex ?? 0),
            nis: String(s.nis ?? ''),
            nisn: String(s.nisn ?? ''),
            name: String(s.name ?? ''),
            gender: s.gender === 'P' ? 'P' : 'L',
            attendanceByMonth: s.attendanceByMonth ?? {},
            p5Dimensions: Array.isArray(s.p5Dimensions) ? s.p5Dimensions : [],
            positiveTags: Array.isArray(s.positiveTags) ? s.positiveTags : [],
            improvementTags: Array.isArray(s.improvementTags) ? s.improvementTags : [],
            homeroomNote: String(s.homeroomNote ?? ''),
            ekskulRecords: Array.isArray(s.ekskulRecords) ? s.ekskulRecords : [],
            achievements: Array.isArray(s.achievements) ? s.achievements : [],
          } as Student;
        })
        .sort((a, b) => a.orderIndex - b.orderIndex);

      const subjects: Subject[] = subjectsSnap.docs
        .map((d) => {
          const sub = d.data();
          return {
            id: String(sub.id ?? d.id),
            orderIndex: Number(sub.orderIndex ?? 0),
            name: String(sub.name ?? ''),
            kktp: Number(sub.kktp ?? 75),
            nhColumns: normalizeNhColumns(Array.isArray(sub.nhColumns) ? sub.nhColumns : []),
          } as Subject;
        })
        .sort((a, b) => a.orderIndex - b.orderIndex);

      const scores: Record<string, SubjectScoreSheet> = {};
      for (const d of scoresSnap.docs) {
        const sc = d.data();
        const eraporDescriptions: Record<string, string> = {};
        if (sc.eraporDescriptions && typeof sc.eraporDescriptions === 'object') {
          for (const [stuKey, descVal] of Object.entries(
            sc.eraporDescriptions as Record<string, unknown>
          )) {
            if (typeof descVal === 'string' && descVal.trim()) {
              eraporDescriptions[stuKey] = descVal;
            }
          }
        }
        scores[d.id] = {
          subjectId: String(sc.subjectId ?? d.id),
          gradesByStudent: sc.gradesByStudent ?? {},
          ...(Object.keys(eraporDescriptions).length > 0 ? { eraporDescriptions } : {}),
          katrolFinal:
            sc.katrolFinal && typeof sc.katrolFinal === 'object'
              ? { ...DEFAULT_KATROL_FINAL, ...sc.katrolFinal }
              : { ...DEFAULT_KATROL_FINAL },
          katrolQuick:
            sc.katrolQuick && typeof sc.katrolQuick === 'object'
              ? { ...DEFAULT_KATROL_QUICK, ...sc.katrolQuick }
              : { ...DEFAULT_KATROL_QUICK },
          ...(sc.reverseGrading && typeof sc.reverseGrading === 'object'
            ? { reverseGrading: sc.reverseGrading }
            : {}),
        };
      }

      bundles.push({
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
          updatedAt: toIsoTimestamp(cData.updatedAt, new Date(0).toISOString()),
        },
        students,
        subjects,
        scores,
      });
    }

    return bundles;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, classesPath);
  }
}

export async function syncClassBundleToFirestore(
  uid: string,
  bundle: ClassBundle
): Promise<void> {
  const classId = sanitizeId(bundle.meta.id);
  const classPath = `users/${uid}/classes/${classId}`;
  const safeClassName = (bundle.meta.name || 'Kelas').trim().slice(0, 80) || 'Kelas';

  try {
    const classRef = doc(db, 'users', uid, 'classes', classId);
    const classSnap = await getDoc(classRef);

    if (!classSnap.exists()) {
      await setDoc(classRef, {
        id: classId,
        ownerId: uid,
        name: safeClassName,
        phase: bundle.meta.phase,
        schoolIdentity: bundle.meta.schoolIdentity,
        classIdentity: bundle.meta.classIdentity,
        gradingConfig: bundle.meta.gradingConfig,
        reminders: (bundle.meta.reminders ?? []).slice(0, 100),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(classRef, {
        name: safeClassName,
        phase: bundle.meta.phase,
        schoolIdentity: bundle.meta.schoolIdentity,
        classIdentity: bundle.meta.classIdentity,
        gradingConfig: bundle.meta.gradingConfig,
        reminders: (bundle.meta.reminders ?? []).slice(0, 100),
        updatedAt: serverTimestamp(),
      });
    }

    const [existingStuSnap, existingSubSnap, existingScoSnap] = await Promise.all([
      getDocs(collection(db, 'users', uid, 'classes', classId, 'students')),
      getDocs(collection(db, 'users', uid, 'classes', classId, 'subjects')),
      getDocs(collection(db, 'users', uid, 'classes', classId, 'scores')),
    ]);

    const existingStuIds = new Set(existingStuSnap.docs.map((d) => d.id));
    const existingSubIds = new Set(existingSubSnap.docs.map((d) => d.id));
    const existingScoIds = new Set(existingScoSnap.docs.map((d) => d.id));

    const ops: ((batch: WriteBatch) => void)[] = [];

    const currentStuIds = new Set<string>();
    for (const student of bundle.students) {
      const sid = sanitizeId(student.id);
      currentStuIds.add(sid);
      const ref = doc(db, 'users', uid, 'classes', classId, 'students', sid);
      const baseFields = {
        orderIndex: student.orderIndex,
        nis: (student.nis ?? '').slice(0, 30),
        nisn: (student.nisn ?? '').slice(0, 30),
        name: (student.name || 'Siswa').trim().slice(0, 120) || 'Siswa',
        gender: student.gender === 'P' ? 'P' : 'L',
        attendanceByMonth: student.attendanceByMonth ?? {},
        p5Dimensions: (student.p5Dimensions ?? []).slice(0, 10),
        positiveTags: (student.positiveTags ?? []).slice(0, 15),
        improvementTags: (student.improvementTags ?? []).slice(0, 15),
        homeroomNote: (student.homeroomNote ?? '').slice(0, 1200),
        ekskulRecords: (student.ekskulRecords ?? []).slice(0, 15),
        achievements: (student.achievements ?? []).slice(0, 20),
      };
      if (!existingStuIds.has(sid)) {
        ops.push((batch) =>
          batch.set(ref, {
            id: sid,
            ownerId: uid,
            classId,
            ...baseFields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      } else {
        ops.push((batch) =>
          batch.update(ref, {
            ...baseFields,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    for (const oldId of existingStuIds) {
      if (!currentStuIds.has(oldId)) {
        const delRef = doc(db, 'users', uid, 'classes', classId, 'students', oldId);
        ops.push((batch) => batch.delete(delRef));
      }
    }

    const currentSubIds = new Set<string>();
    for (const subject of bundle.subjects) {
      const subId = sanitizeId(subject.id);
      currentSubIds.add(subId);
      const ref = doc(db, 'users', uid, 'classes', classId, 'subjects', subId);
      const baseFields = {
        orderIndex: subject.orderIndex,
        name: (subject.name || 'Mapel').trim().slice(0, 100) || 'Mapel',
        kktp: subject.kktp,
        nhColumns: normalizeNhColumns(subject.nhColumns),
      };
      if (!existingSubIds.has(subId)) {
        ops.push((batch) =>
          batch.set(ref, {
            id: subId,
            ownerId: uid,
            classId,
            ...baseFields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      } else {
        ops.push((batch) =>
          batch.update(ref, {
            ...baseFields,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    for (const oldSubId of existingSubIds) {
      if (!currentSubIds.has(oldSubId)) {
        const delRef = doc(db, 'users', uid, 'classes', classId, 'subjects', oldSubId);
        ops.push((batch) => batch.delete(delRef));
      }
    }

    const currentScoIds = new Set<string>();
    const validCols = new Set<string>([
      'NH1',
      'NH2',
      'NH3',
      'NH4',
      'NH5',
      'NH6',
      'NH7',
      'NH8',
      'ASTS',
      'ASAS',
    ]);
    for (const [subKey, sheet] of Object.entries(bundle.scores)) {
      const subId = sanitizeId(subKey);
      currentScoIds.add(subId);
      const ref = doc(db, 'users', uid, 'classes', classId, 'scores', subId);
      const cleanGrades: Record<
        string,
        {
          nh: (number | null)[];
          asts: number | null;
          asas: number | null;
          reverseTarget?: number | null;
          reverseAutoCols?: AssessmentColumnKey[];
        }
      > = {};
      for (const [stuId, entry] of Object.entries(sheet.gradesByStudent ?? {})) {
        const sid = sanitizeId(stuId);
        if (!currentStuIds.has(sid) || Object.keys(cleanGrades).length >= 120) {
          continue;
        }
        const nhPadded = [...(entry.nh ?? [])]
          .slice(0, 8)
          .map((v) => (v === undefined ? null : v));
        while (nhPadded.length < 8) nhPadded.push(null);
        const cleanedEntry: {
          nh: (number | null)[];
          asts: number | null;
          asas: number | null;
          reverseTarget?: number | null;
          reverseAutoCols?: AssessmentColumnKey[];
        } = {
          nh: nhPadded,
          asts: entry.asts === undefined ? null : entry.asts,
          asas: entry.asas === undefined ? null : entry.asas,
        };
        if (
          entry.reverseTarget !== undefined &&
          (entry.reverseTarget === null || Number.isFinite(entry.reverseTarget))
        ) {
          cleanedEntry.reverseTarget = entry.reverseTarget;
        }
        if (Array.isArray(entry.reverseAutoCols)) {
          cleanedEntry.reverseAutoCols = entry.reverseAutoCols
            .filter((c): c is AssessmentColumnKey => validCols.has(c))
            .slice(0, 10);
        }
        cleanGrades[sid] = cleanedEntry;
      }

      const cleanDescriptions: Record<string, string> = {};
      for (const [stuId, descText] of Object.entries(sheet.eraporDescriptions ?? {})) {
        const sid = sanitizeId(stuId);
        if (
          !currentStuIds.has(sid) ||
          typeof descText !== 'string' ||
          !descText.trim() ||
          Object.keys(cleanDescriptions).length >= 120
        ) {
          continue;
        }
        cleanDescriptions[sid] = descText.trim().slice(0, 1000);
      }

      const cleanKatrolFinal =
        sheet.katrolFinal && typeof sheet.katrolFinal === 'object'
          ? { ...DEFAULT_KATROL_FINAL, ...sheet.katrolFinal }
          : { ...DEFAULT_KATROL_FINAL };
      const cleanKatrolQuick =
        sheet.katrolQuick && typeof sheet.katrolQuick === 'object'
          ? { ...DEFAULT_KATROL_QUICK, ...sheet.katrolQuick }
          : { ...DEFAULT_KATROL_QUICK };

      const cleanReverseGrading = sheet.reverseGrading
        ? {
            enabled: Boolean(sheet.reverseGrading.enabled),
            manualCols: Array.isArray(sheet.reverseGrading.manualCols)
              ? sheet.reverseGrading.manualCols
                  .filter((c): c is AssessmentColumnKey => validCols.has(c))
                  .slice(0, 10)
              : [],
            defaultTarget: Number.isFinite(sheet.reverseGrading.defaultTarget)
              ? Math.max(0, Math.min(100, sheet.reverseGrading.defaultTarget))
              : 75,
          }
        : undefined;

      if (!existingScoIds.has(subId)) {
        ops.push((batch) =>
          batch.set(ref, {
            subjectId: subId,
            ownerId: uid,
            classId,
            gradesByStudent: cleanGrades,
            eraporDescriptions: cleanDescriptions,
            katrolFinal: cleanKatrolFinal,
            katrolQuick: cleanKatrolQuick,
            ...(cleanReverseGrading ? { reverseGrading: cleanReverseGrading } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      } else {
        ops.push((batch) =>
          batch.update(ref, {
            gradesByStudent: cleanGrades,
            eraporDescriptions: cleanDescriptions,
            katrolFinal: cleanKatrolFinal,
            katrolQuick: cleanKatrolQuick,
            ...(cleanReverseGrading ? { reverseGrading: cleanReverseGrading } : {}),
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    for (const oldScoId of existingScoIds) {
      if (!currentScoIds.has(oldScoId)) {
        const delRef = doc(db, 'users', uid, 'classes', classId, 'scores', oldScoId);
        ops.push((batch) => batch.delete(delRef));
      }
    }

    if (ops.length > 0) {
      await commitChunkedOperations(ops);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, classPath);
  }
}

export async function deleteClassFromFirestore(
  uid: string,
  classIdRaw: string
): Promise<void> {
  const classId = sanitizeId(classIdRaw);
  const classPath = `users/${uid}/classes/${classId}`;
  try {
    const [stuSnap, subSnap, scoSnap] = await Promise.all([
      getDocs(collection(db, 'users', uid, 'classes', classId, 'students')),
      getDocs(collection(db, 'users', uid, 'classes', classId, 'subjects')),
      getDocs(collection(db, 'users', uid, 'classes', classId, 'scores')),
    ]);
    const ops: ((batch: WriteBatch) => void)[] = [];
    stuSnap.docs.forEach((d) => ops.push((batch) => batch.delete(d.ref)));
    subSnap.docs.forEach((d) => ops.push((batch) => batch.delete(d.ref)));
    scoSnap.docs.forEach((d) => ops.push((batch) => batch.delete(d.ref)));
    const classDocRef = doc(db, 'users', uid, 'classes', classId);
    ops.push((batch) => batch.delete(classDocRef));
    await commitChunkedOperations(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, classPath);
  }
}
