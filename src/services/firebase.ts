import { deleteApp, getApp, getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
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
import {
  normalizeRaporTemplate,
  PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI,
} from '../utils/raporTemplates';
import {
  ADMIN_EMAIL,
  DEFAULT_ADMIN_USERNAME,
  deriveUsernameFromTeacherAccount,
  extractUsernameFromAuthEmail,
  isAllowedAdminEmail,
  isReservedAdminUsername,
  isSyntheticAuthEmail,
  isValidUsername,
  normalizeEmail,
  normalizeUsername,
  resolveAdminLoginCandidateEmails,
  sanitizeDocId,
  syncAssignedTeachersAcrossClasses,
  usernameToAuthEmail,
} from '../utils/workspaceMerge';

/**
 * Penanda mode layanan cloud Firebase.
 * Saat `false`, aplikasi berjalan dengan Portal Peran tanpa akun dan penyimpanan lokal (+ JSON/Google Sheets),
 * namun seluruh konfigurasi proyek, aturan keamanan, skema, dan fungsi login tetap tersimpan utuh untuk diaktifkan kembali nanti.
 */
export const ENABLE_CLOUD_FIREBASE_SYNC = false;

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

const configuredDatabaseId = (
  firebaseConfig as { firestoreDatabaseId?: string }
).firestoreDatabaseId;
export const db = configuredDatabaseId
  ? getFirestore(app, configuredDatabaseId)
  : getFirestore(app);
export const auth = getAuth(app);

export { ADMIN_EMAIL, DEFAULT_ADMIN_USERNAME };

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

if (ENABLE_CLOUD_FIREBASE_SYNC) {
  void testConnection();
}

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

let isSigningIn = false;
// Google Workspace OAuth access token & email kept strictly in memory (never localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let cachedWorkspaceEmail: string | null = null;
let cachedTokenExpiresAt: number | null = null;
const workspaceTokenListeners = new Set<() => void>();

function notifyWorkspaceTokenListeners() {
  for (const listener of workspaceTokenListeners) {
    try {
      listener();
    } catch {
      // ignore listener error
    }
  }
}

export function subscribeWorkspaceTokenChanges(listener: () => void): () => void {
  workspaceTokenListeners.add(listener);
  return () => {
    workspaceTokenListeners.delete(listener);
  };
}

export interface AuthenticatedSession {
  user: User;
  role: UserRole;
  username: string;
  teacherAccount: TeacherAccount | null;
  hasWorkspaceToken: boolean;
  workspaceEmail: string | null;
}

function getFirebaseErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    return String((err as { code?: unknown }).code ?? '');
  }
  return '';
}

export function formatFirebaseAuthError(
  err: unknown,
  context: 'login' | 'activate' | 'provision' | 'password' | 'workspace' = 'login'
): string {
  const code = getFirebaseErrorCode(err);
  const currentHost =
    typeof window !== 'undefined' ? window.location.hostname : 'domain aplikasi';

  switch (code) {
    case 'auth/operation-not-allowed':
      return `Penyedia login Email/Password belum diaktifkan di Firebase Console. Buka Firebase Console (project ${firebaseConfig.projectId}) → Authentication → Sign-in method → aktifkan "Email/Password", lalu coba lagi.`;
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return context === 'password'
        ? 'Kata sandi saat ini tidak cocok. Periksa kembali lalu ulangi.'
        : 'Username/email atau kata sandi tidak cocok. Periksa kembali penulisan huruf dan angka.';
    case 'auth/email-already-in-use':
      if (context === 'provision') {
        return 'Username tersebut sudah terdaftar di sistem autentikasi. Gunakan variasi username lain yang unik.';
      }
      return 'Email/username tersebut sudah terdaftar di Firebase Authentication.';
    case 'auth/weak-password':
      return 'Kata sandi terlalu lemah. Gunakan minimal 6 karakter (disarankan 8+ karakter untuk Admin).';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan login gagal dalam waktu singkat. Tunggu beberapa menit lalu coba lagi.';
    case 'auth/network-request-failed':
      return 'Gagal terhubung ke layanan autentikasi. Periksa koneksi internet Anda.';
    case 'auth/user-disabled':
      return 'Akun ini telah dinonaktifkan pada layanan autentikasi.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Jendela otorisasi Google ditutup sebelum selesai.';
    case 'auth/popup-blocked':
      return 'Popup browser diblokir. Izinkan popup untuk situs ini agar dapat menghubungkan Google Drive & Sheets.';
    case 'auth/unauthorized-domain':
      return `Domain "${currentHost}" belum masuk Authorized Domains Firebase untuk otorisasi Google Drive/Sheets. Anda tetap bisa mengelola semua data aplikasi; untuk menghubungkan Google Drive, tambahkan "${currentHost}" di Firebase Console → Authentication → Settings → Authorized domains.`;
    default:
      return err instanceof Error && err.message
        ? err.message
        : 'Terjadi kendala saat memproses autentikasi. Silakan coba lagi.';
  }
}

export function isAdminUser(user: User | null | undefined): boolean {
  return Boolean(user && isAllowedAdminEmail(user.email, user.emailVerified));
}

function buildTeacherAccountFromFirestoreDoc(
  docId: string,
  d: Record<string, unknown>,
  fallbackEmail: string
): TeacherAccount {
  const rawEmail = String(d.email ?? fallbackEmail ?? '');
  const rawUsername = String(d.username ?? d.usernameLower ?? '');
  const username = deriveUsernameFromTeacherAccount({
    id: docId,
    username: rawUsername,
    email: rawEmail,
  });
  return {
    id: typeof d.id === 'string' ? d.id : docId,
    name: String(d.name ?? username),
    username,
    ...(typeof d.authUid === 'string' && d.authUid ? { authUid: d.authUid } : {}),
    ...(rawEmail ? { email: rawEmail } : {}),
    nip: String(d.nip ?? ''),
    active: Boolean(d.active),
    assignedClassIds: Array.isArray(d.assignedClassIds)
      ? d.assignedClassIds.map((x) => String(x))
      : [],
    updatedAt: String(d.updatedAt ?? new Date().toISOString()),
  };
}

export async function resolveAuthenticatedSession(user: User): Promise<
  | { ok: true; session: AuthenticatedSession }
  | { ok: false; status: 'inactive' | 'unauthorized'; message: string }
> {
  const emailLower = normalizeEmail(user.email);
  const syntheticUsername = extractUsernameFromAuthEmail(emailLower);

  // 1. Verified Gmail Admin (backward compatible)
  if (isAdminUser(user)) {
    return {
      ok: true,
      session: {
        user,
        role: 'admin',
        username: DEFAULT_ADMIN_USERNAME,
        teacherAccount: null,
        hasWorkspaceToken: Boolean(cachedAccessToken),
        workspaceEmail: cachedWorkspaceEmail,
      },
    };
  }

  // 2. Check TeacherAccess first if synthetic username or verified email (to avoid noisy permission errors)
  const accessKey = syntheticUsername || (user.emailVerified ? emailLower : '');
  if (accessKey) {
    try {
      const accessSnap = await getDoc(doc(db, 'teacherAccess', accessKey));
      if (accessSnap.exists()) {
        const accessData = accessSnap.data() as {
          active?: boolean;
          teacherId?: string;
          authUid?: string;
          usernameLower?: string;
          assignedClassIds?: unknown[];
        };

        if (accessData.authUid && accessData.authUid !== user.uid) {
          return {
            ok: false,
            status: 'unauthorized',
            message:
              'Kredensial login tidak cocok dengan UID guru yang terdaftar. Hubungi Admin sekolah untuk mengatur ulang akses.',
          };
        }

        if (accessData.active !== true) {
          return {
            ok: false,
            status: 'inactive',
            message: `Akun Guru "@${syntheticUsername || accessKey}" sedang dinonaktifkan oleh Admin. Hubungi Admin sekolah untuk mengaktifkan kembali.`,
          };
        }

        let teacherAccount: TeacherAccount | null = null;
        try {
          const queryField = syntheticUsername ? 'usernameLower' : 'emailLower';
          const accSnap = await getDocs(
            query(
              collection(db, 'teacherAccounts'),
              where(queryField, '==', accessKey),
              limit(1)
            )
          );
          if (!accSnap.empty) {
            teacherAccount = buildTeacherAccountFromFirestoreDoc(
              accSnap.docs[0].id,
              accSnap.docs[0].data() as Record<string, unknown>,
              emailLower
            );
          }
        } catch {
          // Fall back to access record fields if needed
        }

        if (!teacherAccount) {
          teacherAccount = {
            id:
              typeof accessData.teacherId === 'string'
                ? accessData.teacherId
                : sanitizeDocId(accessKey, 'guru'),
            name: String(user.displayName || syntheticUsername || accessKey),
            username: syntheticUsername || accessKey,
            authUid: user.uid,
            ...(emailLower ? { email: emailLower } : {}),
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
            username: teacherAccount.username,
            teacherAccount,
            hasWorkspaceToken: false,
            workspaceEmail: null,
          },
        };
      }
    } catch (err) {
      console.error('Failed to resolve teacherAccess:', err);
    }
  }

  // 3. Check Single-Claim Admin UID (/admins/{uid} + /workspaceConfig/adminClaim)
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists()) {
      let claimedUsername = syntheticUsername || DEFAULT_ADMIN_USERNAME;
      try {
        const claimSnap = await getDoc(doc(db, 'workspaceConfig', 'adminClaim'));
        if (claimSnap.exists()) {
          const cData = claimSnap.data() as { adminUsernameLower?: string };
          if (typeof cData.adminUsernameLower === 'string' && cData.adminUsernameLower) {
            claimedUsername = cData.adminUsernameLower;
          }
        }
      } catch {
        // Ignore optional claim read
      }
      return {
        ok: true,
        session: {
          user,
          role: 'admin',
          username: claimedUsername,
          teacherAccount: null,
          hasWorkspaceToken: Boolean(cachedAccessToken),
          workspaceEmail: cachedWorkspaceEmail,
        },
      };
    }
  } catch {
    // User is not an Admin
  }

  try {
    const claimSnap = await getDoc(doc(db, 'workspaceConfig', 'adminClaim'));
    if (claimSnap.exists()) {
      const claimData = claimSnap.data() as {
        adminUid?: string;
        adminUsernameLower?: string;
      };
      if (claimData.adminUid === user.uid) {
        return {
          ok: true,
          session: {
            user,
            role: 'admin',
            username: claimData.adminUsernameLower || DEFAULT_ADMIN_USERNAME,
            teacherAccount: null,
            hasWorkspaceToken: Boolean(cachedAccessToken),
            workspaceEmail: cachedWorkspaceEmail,
          },
        };
      }
    }
  } catch {
    // Not claimed admin
  }

  return {
    ok: false,
    status: 'unauthorized',
    message: syntheticUsername
      ? `Username "@${syntheticUsername}" belum terdaftar atau tidak memiliki izin aktif. Hubungi Admin sekolah (${ADMIN_EMAIL}).`
      : `Akun "${user.email || user.uid}" belum terdaftar sebagai Admin atau Guru aktif.`,
  };
}

export function subscribeAuth(
  onSessionChanged: (session: AuthenticatedSession | null, rejectedMessage?: string) => void
): () => void {
  let activeToken = 0;

  return onAuthStateChanged(auth, (user) => {
    const myToken = ++activeToken;
    if (!user) {
      cachedAccessToken = null;
      cachedWorkspaceEmail = null;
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
        cachedWorkspaceEmail = null;
        await signOut(auth);
        onSessionChanged(null, resolved.message);
        return;
      }
      onSessionChanged(resolved.session);
    })();
  });
}

export async function signInTeacherWithUsernamePassword(
  rawUsername: string,
  password: string
): Promise<AuthenticatedSession> {
  const username = normalizeUsername(rawUsername);
  if (!isValidUsername(username)) {
    throw new Error(
      'Username guru minimal 3 karakter dan hanya boleh huruf kecil, angka, titik (.), garis bawah (_), atau tanda hubung (-).'
    );
  }
  if (isReservedAdminUsername(username)) {
    throw new Error(
      'Username "admin" khusus untuk Portal Admin. Silakan masuk melalui kartu Admin.'
    );
  }
  if (!password) {
    throw new Error('Kata sandi wajib diisi.');
  }

  try {
    isSigningIn = true;
    const authEmail = usernameToAuthEmail(username);
    const cred = await signInWithEmailAndPassword(auth, authEmail, password);
    const resolved = await resolveAuthenticatedSession(cred.user);
    if (!resolved.ok) {
      await signOut(auth);
      throw new Error(resolved.message);
    }
    if (resolved.session.role !== 'teacher') {
      await signOut(auth);
      throw new Error('Akun ini terdaftar sebagai Admin. Silakan masuk melalui kartu Admin.');
    }
    cachedAccessToken = null;
    cachedWorkspaceEmail = null;
    return resolved.session;
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err, 'login'));
  } finally {
    isSigningIn = false;
  }
}

export async function signInAdminWithIdentifierPassword(
  rawIdentifier: string,
  password: string
): Promise<AuthenticatedSession> {
  const candidates = resolveAdminLoginCandidateEmails(rawIdentifier);
  if (candidates.length === 0) {
    throw new Error(
      `Masukkan username Admin (contoh: admin) atau email Admin terdaftar (${ADMIN_EMAIL}).`
    );
  }
  if (!password) {
    throw new Error('Kata sandi Admin wajib diisi.');
  }

  try {
    isSigningIn = true;
    let signedUser: User | null = null;
    let lastError: unknown = null;

    for (const candidateEmail of candidates) {
      try {
        const cred = await signInWithEmailAndPassword(auth, candidateEmail, password);
        signedUser = cred.user;
        break;
      } catch (err) {
        lastError = err;
        const code = getFirebaseErrorCode(err);
        if (code !== 'auth/invalid-credential' && code !== 'auth/user-not-found') {
          throw err;
        }
      }
    }

    if (!signedUser) {
      throw lastError ?? new Error('Username/email atau kata sandi Admin tidak cocok.');
    }

    const resolved = await resolveAuthenticatedSession(signedUser);
    if (!resolved.ok) {
      await signOut(auth);
      throw new Error(resolved.message);
    }
    if (resolved.session.role !== 'admin') {
      await signOut(auth);
      throw new Error(
        `Akun "@${resolved.session.username}" adalah akun Guru, bukan Admin. Silakan masuk melalui kartu Guru.`
      );
    }
    return resolved.session;
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err, 'login'));
  } finally {
    isSigningIn = false;
  }
}

export async function checkAdminBootstrapStatus(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/admin-bootstrap-status');
    if (!res.ok) return false;
    const data = (await res.json()) as { bootstrapCodeRequired?: boolean };
    return Boolean(data.bootstrapCodeRequired);
  } catch {
    return false;
  }
}

export async function activateAdminAccount(params: {
  username: string;
  email: string;
  password: string;
  bootstrapCode?: string;
}): Promise<AuthenticatedSession> {
  const username = normalizeUsername(params.username);
  const email = normalizeEmail(params.email);

  if (!isValidUsername(username)) {
    throw new Error(
      'Username Admin minimal 3 karakter dan hanya boleh huruf kecil, angka, titik (.), garis bawah (_), atau hubung (-).'
    );
  }
  if (email !== ADMIN_EMAIL) {
    throw new Error(
      `Email Admin harus sesuai email terdaftar sekolah (${ADMIN_EMAIL}).`
    );
  }
  if (params.password.length < 8) {
    throw new Error('Kata sandi Admin minimal 8 karakter.');
  }

  // Optional server bootstrap check when ADMIN_BOOTSTRAP_CODE is configured
  const verifyRes = await fetch('/api/auth/verify-admin-bootstrap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: params.bootstrapCode ?? '' }),
  });
  if (!verifyRes.ok) {
    const body = (await verifyRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || 'Kode aktivasi Admin tidak valid.');
  }

  try {
    isSigningIn = true;
    let user: User | null = null;
    const syntheticEmail = usernameToAuthEmail(username);

    // Prefer real ADMIN_EMAIL when username is 'admin' so email password reset also works on same UID
    const primaryCandidate =
      username === DEFAULT_ADMIN_USERNAME ? ADMIN_EMAIL : syntheticEmail;

    try {
      const cred = await createUserWithEmailAndPassword(
        auth,
        primaryCandidate,
        params.password
      );
      user = cred.user;
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/email-already-in-use' && primaryCandidate === ADMIN_EMAIL) {
        // Fallback: Gmail already existed (e.g. Google provider), create synthetic username credential
        const fallbackCred = await createUserWithEmailAndPassword(
          auth,
          syntheticEmail,
          params.password
        );
        user = fallbackCred.user;
      } else {
        throw err;
      }
    }

    await updateProfile(user, { displayName: `Admin (${username})` }).catch(() => {});

    // Atomically lock adminClaim + admins/{uid}
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'workspaceConfig', 'adminClaim'), {
        adminUid: user.uid,
        adminUsernameLower: username,
        adminEmail: ADMIN_EMAIL,
        createdAt: serverTimestamp(),
        syncedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'admins', user.uid), {
        uid: user.uid,
        email: user.email || ADMIN_EMAIL,
        role: 'admin',
        createdAt: serverTimestamp(),
        syncedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (claimErr) {
      await signOut(auth).catch(() => {});
      const msg = claimErr instanceof Error ? claimErr.message : String(claimErr);
      if (msg.toLowerCase().includes('permission')) {
        throw new Error(
          'Portal Admin sudah pernah diaktivasi sebelumnya (atau aturan firestore.rules terbaru belum dipublikasikan di Firebase Console). Silakan gunakan tab Masuk Admin jika sudah pernah aktivasi.'
        );
      }
      throw claimErr;
    }

    return {
      user,
      role: 'admin',
      username,
      teacherAccount: null,
      hasWorkspaceToken: Boolean(cachedAccessToken),
      workspaceEmail: cachedWorkspaceEmail,
    };
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err, 'activate'));
  } finally {
    isSigningIn = false;
  }
}

export async function sendAdminPasswordReset(): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, ADMIN_EMAIL);
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err, 'login'));
  }
}

export async function provisionTeacherAuthAccount(params: {
  username: string;
  password: string;
  displayName: string;
}): Promise<{ authUid: string; authEmail: string; username: string }> {
  const username = normalizeUsername(params.username);
  if (!isValidUsername(username)) {
    throw new Error(
      'Username guru minimal 3 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).'
    );
  }
  if (isReservedAdminUsername(username)) {
    throw new Error('Username tersebut dicadangkan untuk Admin sekolah.');
  }
  if (params.password.length < 6) {
    throw new Error('Password awal guru minimal 6 karakter.');
  }

  const provisionAppName = `provision_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const provisionApp = initializeApp(firebaseConfig, provisionAppName);
  const provisionAuth = getAuth(provisionApp);

  try {
    const authEmail = usernameToAuthEmail(username);
    const cred = await createUserWithEmailAndPassword(
      provisionAuth,
      authEmail,
      params.password
    );
    await updateProfile(cred.user, {
      displayName: params.displayName.trim().slice(0, 120) || username,
    }).catch(() => {});
    return {
      authUid: cred.user.uid,
      authEmail,
      username,
    };
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err, 'provision'));
  } finally {
    await signOut(provisionAuth).catch(() => {});
    await deleteApp(provisionApp).catch(() => {});
  }
}

export async function changeCurrentUserPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Tidak ada sesi pengguna yang aktif.');
  }
  if (!currentPassword) {
    throw new Error('Kata sandi saat ini wajib diisi.');
  }
  if (newPassword.length < 6) {
    throw new Error('Kata sandi baru minimal 6 karakter.');
  }

  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err, 'password'));
  }
}

// --- Isolated Secondary OAuth for Google Drive & Sheets ---
const WORKSPACE_APP_NAME = 'googleWorkspaceAuth';

function getWorkspaceAuthInstance() {
  const existing = getApps().find((a) => a.name === WORKSPACE_APP_NAME);
  const wsApp = existing ?? initializeApp(firebaseConfig, WORKSPACE_APP_NAME);
  return getAuth(wsApp);
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface GisWindow {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          prompt?: string;
          callback: (resp: GisTokenResponse) => void;
          error_callback?: (err: { type?: string; message?: string }) => void;
        }) => {
          requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
        };
      };
    };
  };
}

let gisScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityServicesScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser window tidak tersedia.'));
  }
  const win = window as unknown as GisWindow;
  if (win.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Gagal memuat skrip Google Identity Services.')),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error('Gagal memuat skrip Google Identity Services.'));
    };
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

async function fetchGoogleUserEmailWithToken(accessToken: string): Promise<string | null> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { email?: string };
    return typeof data.email === 'string' && data.email.trim() ? data.email.trim() : null;
  } catch {
    return null;
  }
}

async function connectViaGoogleIdentityServices(): Promise<{
  googleEmail: string | null;
  accessToken: string | null;
}> {
  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId?.trim();
  if (!clientId) {
    throw new Error('oAuthClientId belum tersedia di konfigurasi aplikasi.');
  }

  await loadGoogleIdentityServicesScript();
  const win = window as unknown as GisWindow;
  const oauth2 = win.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Layanan OAuth Google Identity Services tidak siap.');
  }

  const tokenResp = await new Promise<GisTokenResponse>((resolve, reject) => {
    const tokenClient = oauth2.initTokenClient({
      client_id: clientId,
      scope: `${WORKSPACE_SCOPES.join(' ')} https://www.googleapis.com/auth/userinfo.email`,
      prompt: 'select_account',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(
            new Error(
              resp.error_description ||
                resp.error ||
                'Otorisasi Google Drive & Sheets dibatalkan.'
            )
          );
          return;
        }
        resolve(resp);
      },
      error_callback: (err) => {
        reject(
          new Error(
            err.message ||
              (err.type === 'popup_closed'
                ? 'Jendela otorisasi Google ditutup sebelum selesai.'
                : 'Popup otorisasi Google diblokir atau dibatalkan.')
          )
        );
      },
    });
    tokenClient.requestAccessToken({ prompt: 'select_account' });
  });

  const accessToken = tokenResp.access_token ?? null;
  const expiresSec = Number(tokenResp.expires_in || 3500);
  const googleEmail = accessToken
    ? await fetchGoogleUserEmailWithToken(accessToken)
    : null;

  cachedAccessToken = accessToken;
  cachedWorkspaceEmail = googleEmail;
  cachedTokenExpiresAt = accessToken
    ? Date.now() + Math.max(60, expiresSec) * 1000
    : null;
  notifyWorkspaceTokenListeners();

  return { googleEmail, accessToken };
}

export async function connectGoogleWorkspaceForAdmin(): Promise<{
  googleEmail: string | null;
  accessToken: string | null;
}> {
  const wsAuth = getWorkspaceAuthInstance();
  try {
    const result = await signInWithPopup(wsAuth, adminProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const token = credential?.accessToken ?? null;
    const googleEmail = result.user.email ?? null;
    cachedAccessToken = token;
    cachedWorkspaceEmail = googleEmail;
    cachedTokenExpiresAt = token ? Date.now() + 55 * 60 * 1000 : null;
    notifyWorkspaceTokenListeners();
    return { googleEmail, accessToken: token };
  } catch (err) {
    const code = getFirebaseErrorCode(err);
    if (
      code === 'auth/unauthorized-domain' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      try {
        return await connectViaGoogleIdentityServices();
      } catch (gisErr) {
        const gisMsg = gisErr instanceof Error ? gisErr.message : String(gisErr);
        const currentHost =
          typeof window !== 'undefined' ? window.location.hostname : 'domain aplikasi';
        throw new Error(
          `${gisMsg} (Domain aktif: "${currentHost}"). Pastikan domain ini diizinkan pada Firebase Authorized Domains / OAuth Client.`
        );
      }
    }
    throw new Error(formatFirebaseAuthError(err, 'workspace'));
  } finally {
    await signOut(wsAuth).catch(() => {});
  }
}

export async function signInWithGoogleWorkspace(): Promise<{
  user: User;
  accessToken: string | null;
  googleEmail: string | null;
}> {
  const { googleEmail, accessToken } = await connectGoogleWorkspaceForAdmin();
  if (!auth.currentUser) {
    throw new Error('Silakan masuk sebagai Admin terlebih dahulu.');
  }
  return { user: auth.currentUser, accessToken, googleEmail };
}

export function getWorkspaceAccessToken(): string | null {
  if (
    cachedAccessToken &&
    cachedTokenExpiresAt !== null &&
    Date.now() >= cachedTokenExpiresAt - 15_000
  ) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = null;
    notifyWorkspaceTokenListeners();
    return null;
  }
  return cachedAccessToken;
}

export function getWorkspaceAccountEmail(): string | null {
  return cachedWorkspaceEmail;
}

export function clearWorkspaceAccessToken(): void {
  const hadToken = Boolean(cachedAccessToken || cachedWorkspaceEmail);
  cachedAccessToken = null;
  cachedWorkspaceEmail = null;
  cachedTokenExpiresAt = null;
  if (hadToken) {
    notifyWorkspaceTokenListeners();
  }
}

export async function signOutGoogle(): Promise<void> {
  clearWorkspaceAccessToken();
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
  teacherAccessById: Map<string, string>; // teacherId -> accessKey (usernameLower)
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
  const assignedTeacherUsernames = Array.from(
    new Set(
      (cls.meta.assignedTeacherUsernames ?? [])
        .map((u) => normalizeUsername(u))
        .filter((u) => isValidUsername(u))
    )
  )
    .sort()
    .slice(0, 50);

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
    assignedTeacherUsernames,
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
  const usernameLower = deriveUsernameFromTeacherAccount(acc);
  const resolvedEmail = normalizeEmail(acc.email) || usernameToAuthEmail(usernameLower);
  return {
    ownerUid: uid,
    id: teacherId,
    name: String(acc.name || 'Guru').slice(0, 160),
    username: usernameLower,
    usernameLower,
    authUid: String(acc.authUid ?? '').slice(0, 128),
    email: resolvedEmail.slice(0, 254),
    emailLower: resolvedEmail.slice(0, 254),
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
  const usernameLower = deriveUsernameFromTeacherAccount(acc);
  const resolvedEmail = normalizeEmail(acc.email) || usernameToAuthEmail(usernameLower);
  return {
    ownerUid: uid,
    usernameLower,
    authUid: String(acc.authUid ?? '').slice(0, 128),
    emailLower: resolvedEmail.slice(0, 254),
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

    // Ensure adminClaim is initialized if Admin entered via verified Gmail first
    try {
      const claimRef = doc(db, 'workspaceConfig', 'adminClaim');
      const claimSnap = await getDoc(claimRef);
      if (!claimSnap.exists()) {
        const claimedUsername =
          extractUsernameFromAuthEmail(user.email) || DEFAULT_ADMIN_USERNAME;
        await setDoc(claimRef, {
          adminUid: uid,
          adminUsernameLower: claimedUsername,
          adminEmail: ADMIN_EMAIL,
          createdAt: serverTimestamp(),
          syncedAt: serverTimestamp(),
        });
      }
    } catch {
      // Ignore if adminClaim already exists or is being initialized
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
  teacherFilter?: { usernameLower?: string; emailLower?: string }
): Promise<
  Array<{
    ownerUid: string;
    bundle: ClassBundle;
  }>
> {
  let q;
  if (teacherFilter?.usernameLower) {
    q = query(
      collection(db, classesCollectionPath),
      where('assignedTeacherUsernames', 'array-contains', teacherFilter.usernameLower),
      limit(50)
    );
  } else if (teacherFilter?.emailLower) {
    q = query(
      collection(db, classesCollectionPath),
      where('assignedTeacherEmails', 'array-contains', teacherFilter.emailLower),
      limit(50)
    );
  } else {
    q = query(collection(db, classesCollectionPath), limit(100));
  }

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
        assignedTeacherUsernames: Array.isArray(cData.assignedTeacherUsernames)
          ? cData.assignedTeacherUsernames
              .map((u) => normalizeUsername(String(u)))
              .filter(Boolean)
          : [],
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
        const data = d.data() as Record<string, unknown>;
        const acc = buildTeacherAccountFromFirestoreDoc(d.id, data, '');
        teacherAccounts.push(acc);
        if (syncCache) {
          syncCache.teacherIds.add(acc.id);
          syncCache.teacherSignatures.set(
            acc.id,
            JSON.stringify(buildTeacherAccountPayload(String(data.ownerUid || uid), acc))
          );
          const accessKey = deriveUsernameFromTeacherAccount(acc);
          syncCache.teacherAccessById.set(acc.id, accessKey);
          syncCache.teacherAccessSignatures.set(
            accessKey,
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
  let teacherFilter: { usernameLower?: string; emailLower?: string } | undefined;
  if (role === 'teacher') {
    const syntheticUsername = extractUsernameFromAuthEmail(user.email);
    teacherFilter = syntheticUsername
      ? { usernameLower: syntheticUsername }
      : { emailLower: normalizeEmail(user.email) };
  }
  const loadedRecords = await readClassDocumentsFromCollection('classes', teacherFilter);

  const loadedMap = new Map<
    string,
    { ownerUid: string; bundle: ClassBundle; fromLegacy?: boolean }
  >();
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

    // Teacher Accounts & Username-Keyed Teacher Access
    const currentTeacherIds = new Set<string>();
    const activeAccessKeysSet = new Set<string>();
    for (const acc of state.teacherAccounts) {
      const payload = buildTeacherAccountPayload(uid, acc);
      const accessPayload = buildTeacherAccessPayload(uid, acc);
      const teacherId = payload.id;
      const accessKey = payload.usernameLower;
      currentTeacherIds.add(teacherId);
      if (accessKey) activeAccessKeysSet.add(accessKey);

      const prevKeyForId = syncCache.teacherAccessById.get(teacherId);
      if (prevKeyForId && prevKeyForId !== accessKey && !activeAccessKeysSet.has(prevKeyForId)) {
        try {
          await deleteDoc(doc(db, 'teacherAccess', prevKeyForId));
          syncCache.teacherAccessSignatures.delete(prevKeyForId);
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `teacherAccess/${prevKeyForId}`);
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
              username: payload.username,
              usernameLower: payload.usernameLower,
              authUid: payload.authUid,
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

      if (accessKey) {
        const aSig = JSON.stringify(accessPayload);
        if (syncCache.teacherAccessSignatures.get(accessKey) !== aSig) {
          try {
            await setDoc(doc(db, 'teacherAccess', accessKey), {
              ...accessPayload,
              syncedAt: serverTimestamp(),
            });
            syncCache.teacherAccessById.set(teacherId, accessKey);
            syncCache.teacherAccessSignatures.set(accessKey, aSig);
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, `teacherAccess/${accessKey}`);
          }
        }
      }
    }

    for (const oldTeacherId of Array.from(syncCache.teacherIds)) {
      if (!currentTeacherIds.has(oldTeacherId)) {
        const oldKey = syncCache.teacherAccessById.get(oldTeacherId);
        if (oldKey && !activeAccessKeysSet.has(oldKey)) {
          try {
            await deleteDoc(doc(db, 'teacherAccess', oldKey));
            syncCache.teacherAccessSignatures.delete(oldKey);
          } catch (err) {
            handleFirestoreError(err, OperationType.DELETE, `teacherAccess/${oldKey}`);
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
      ? syncAssignedTeachersAcrossClasses(rawCleanClasses, state.teacherAccounts)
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
            assignedTeacherUsernames: classMetaPayload.assignedTeacherUsernames,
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
