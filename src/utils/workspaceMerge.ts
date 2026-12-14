import { stripSampleClasses } from '../data/seedData';
import type {
  ClassBundle,
  RaporTemplateConfig,
  RaporTemplateStore,
  TeacherAccount,
  UserRole,
} from '../types/nilai';

export const ADMIN_EMAIL = 'websdn3purwosari@gmail.com';
export const DEFAULT_ADMIN_USERNAME = 'admin';
export const SYNTHETIC_AUTH_DOMAIN = 'akun.nilaibaik.local';

export function normalizeEmail(email: string | null | undefined): string {
  return String(email ?? '').trim().toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  const cleaned = normalizeEmail(email);
  return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(cleaned) && cleaned.length <= 254;
}

export function normalizeUsername(username: string | null | undefined): string {
  return String(username ?? '').trim().toLowerCase();
}

export function isValidUsername(username: string | null | undefined): boolean {
  const cleaned = normalizeUsername(username);
  return (
    cleaned.length >= 3 &&
    cleaned.length <= 32 &&
    /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(cleaned)
  );
}

export function isReservedAdminUsername(username: string | null | undefined): boolean {
  const cleaned = normalizeUsername(username);
  return cleaned === 'admin' || cleaned === 'administrator' || cleaned === 'superadmin';
}

export function usernameToAuthEmail(username: string): string {
  const cleaned = normalizeUsername(username);
  return `${cleaned}@${SYNTHETIC_AUTH_DOMAIN}`;
}

export function isSyntheticAuthEmail(email: string | null | undefined): boolean {
  const cleaned = normalizeEmail(email);
  return cleaned.endsWith(`@${SYNTHETIC_AUTH_DOMAIN}`);
}

export function extractUsernameFromAuthEmail(email: string | null | undefined): string {
  const cleaned = normalizeEmail(email);
  const suffix = `@${SYNTHETIC_AUTH_DOMAIN}`;
  if (!cleaned.endsWith(suffix)) return '';
  const candidate = cleaned.slice(0, -suffix.length);
  return isValidUsername(candidate) ? candidate : '';
}

export function deriveUsernameFromTeacherAccount(
  acc: Pick<TeacherAccount, 'id' | 'username' | 'email'>
): string {
  const direct = normalizeUsername(acc.username);
  if (isValidUsername(direct)) return direct;

  const fromSynthetic = extractUsernameFromAuthEmail(acc.email);
  if (fromSynthetic) return fromSynthetic;

  const emailLocal = normalizeEmail(acc.email).split('@')[0] ?? '';
  const sanitized = emailLocal
    .replace(/[^a-z0-9._-]+/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '')
    .replace(/[._-]{2,}/g, '.')
    .slice(0, 32);
  if (isValidUsername(sanitized)) return sanitized;

  const idFallback = normalizeUsername(acc.id).replace(/[^a-z0-9_-]/g, '_').slice(0, 32);
  if (isValidUsername(idFallback)) return idFallback;

  return `guru_${Date.now().toString(36)}`.slice(0, 32);
}

export function resolveAdminLoginCandidateEmails(identifier: string): string[] {
  const raw = normalizeEmail(identifier);
  if (!raw) return [];

  if (raw.includes('@')) {
    if (raw === ADMIN_EMAIL) {
      return [ADMIN_EMAIL, usernameToAuthEmail(DEFAULT_ADMIN_USERNAME)];
    }
    if (isSyntheticAuthEmail(raw)) {
      return [raw];
    }
    return [];
  }

  if (!isValidUsername(raw)) return [];
  const synthetic = usernameToAuthEmail(raw);
  if (raw === DEFAULT_ADMIN_USERNAME) {
    return [synthetic, ADMIN_EMAIL];
  }
  return [synthetic];
}

export function isAllowedAdminEmail(
  email: string | null | undefined,
  emailVerified = true
): boolean {
  if (!emailVerified || !email) return false;
  return normalizeEmail(email) === ADMIN_EMAIL;
}

export function resolveUserRoleFromAccount(
  email: string | null | undefined,
  emailVerified: boolean,
  teacherAccount: TeacherAccount | null | undefined,
  options?: { isClaimedAdmin?: boolean }
): {
  status: 'admin' | 'teacher' | 'inactive' | 'unauthorized';
  role: UserRole | null;
} {
  if (options?.isClaimedAdmin) {
    return { status: 'admin', role: 'admin' };
  }

  const lower = normalizeEmail(email);
  if (!lower) {
    return { status: 'unauthorized', role: null };
  }

  if (isAllowedAdminEmail(lower, emailVerified)) {
    return { status: 'admin', role: 'admin' };
  }

  const syntheticUsername = extractUsernameFromAuthEmail(lower);
  if (teacherAccount) {
    const teacherUsername = deriveUsernameFromTeacherAccount(teacherAccount);
    const matchesUsername =
      Boolean(syntheticUsername) && teacherUsername === syntheticUsername;
    const matchesVerifiedEmail =
      emailVerified &&
      Boolean(teacherAccount.email) &&
      normalizeEmail(teacherAccount.email) === lower;

    if (matchesUsername || matchesVerifiedEmail) {
      if (!teacherAccount.active) {
        return { status: 'inactive', role: null };
      }
      return { status: 'teacher', role: 'teacher' };
    }
  }

  return { status: 'unauthorized', role: null };
}

export function computeAssignedTeacherUsernamesForClass(
  classId: string,
  teacherAccounts: TeacherAccount[]
): string[] {
  const usernames = new Set<string>();
  for (const acc of teacherAccounts) {
    if (!acc.active) continue;
    if (!acc.assignedClassIds.includes(classId)) continue;
    const uname = deriveUsernameFromTeacherAccount(acc);
    if (isValidUsername(uname)) {
      usernames.add(uname);
    }
  }
  return Array.from(usernames).sort();
}

export function computeAssignedTeacherEmailsForClass(
  classId: string,
  teacherAccounts: TeacherAccount[]
): string[] {
  const emails = new Set<string>();
  for (const acc of teacherAccounts) {
    if (!acc.active) continue;
    if (!acc.assignedClassIds.includes(classId)) continue;
    const normalized = normalizeEmail(acc.email);
    if (isValidEmailAddress(normalized)) {
      emails.add(normalized);
    } else {
      const uname = deriveUsernameFromTeacherAccount(acc);
      if (isValidUsername(uname)) {
        emails.add(usernameToAuthEmail(uname));
      }
    }
  }
  return Array.from(emails).sort();
}

export function syncAssignedTeachersAcrossClasses(
  classes: ClassBundle[],
  teacherAccounts: TeacherAccount[]
): ClassBundle[] {
  return classes.map((cls) => {
    const nextEmails = computeAssignedTeacherEmailsForClass(
      cls.meta.id,
      teacherAccounts
    );
    const nextUsernames = computeAssignedTeacherUsernamesForClass(
      cls.meta.id,
      teacherAccounts
    );

    const hasEmailsArray = Array.isArray(cls.meta.assignedTeacherEmails);
    const prevEmails = (cls.meta.assignedTeacherEmails ?? [])
      .map(normalizeEmail)
      .sort();
    const emailsSame =
      hasEmailsArray &&
      nextEmails.length === prevEmails.length &&
      nextEmails.every((e, i) => e === prevEmails[i]);

    const hasUsernamesArray = Array.isArray(cls.meta.assignedTeacherUsernames);
    const prevUsernames = (cls.meta.assignedTeacherUsernames ?? [])
      .map(normalizeUsername)
      .sort();
    const usernamesSame =
      hasUsernamesArray &&
      nextUsernames.length === prevUsernames.length &&
      nextUsernames.every((u, i) => u === prevUsernames[i]);

    if (emailsSame && usernamesSame) {
      return cls;
    }

    return {
      ...cls,
      meta: {
        ...cls.meta,
        assignedTeacherUsernames: nextUsernames,
        assignedTeacherEmails: nextEmails,
      },
    };
  });
}

export const syncAssignedEmailsAcrossClasses = syncAssignedTeachersAcrossClasses;

export function getAccessibleClassesForRole(
  classes: ClassBundle[],
  role: UserRole | null,
  userEmailOrUsername: string | null | undefined,
  teacherAccount?: TeacherAccount | null
): ClassBundle[] {
  if (role === 'admin') return classes;
  if (role !== 'teacher') return [];

  const lower = normalizeEmail(userEmailOrUsername);
  const usernameFromEmail = extractUsernameFromAuthEmail(lower);
  const directUsername =
    usernameFromEmail ||
    normalizeUsername(teacherAccount?.username) ||
    (!lower.includes('@') ? normalizeUsername(lower) : '');

  const assignedIds = new Set(teacherAccount?.assignedClassIds ?? []);
  return classes.filter(
    (cls) =>
      assignedIds.has(cls.meta.id) ||
      (directUsername.length > 0 &&
        (cls.meta.assignedTeacherUsernames ?? [])
          .map(normalizeUsername)
          .includes(directUsername)) ||
      (lower.length > 0 &&
        (cls.meta.assignedTeacherEmails ?? [])
          .map(normalizeEmail)
          .includes(lower))
  );
}

export function sanitizeDocId(raw: string, fallbackPrefix = 'doc'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned || `${fallbackPrefix}_${Date.now()}`;
}

export interface MergedWorkspaceResult {
  classes: ClassBundle[];
  activeClassId: string;
  raporTemplates: RaporTemplateStore;
  hasLocalAdditionsForCloud: boolean;
}

function parseIsoTime(val: string | undefined): number {
  if (!val) return 0;
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? ms : 0;
}

export function mergeCloudAndLocalWorkspaces(params: {
  cloudClasses: ClassBundle[];
  cloudActiveClassId: string;
  cloudTemplates: RaporTemplateStore | null;
  localClasses: ClassBundle[];
  localActiveClassId: string;
  localTemplates: RaporTemplateStore;
}): MergedWorkspaceResult {
  const { cleaned: cleanCloudClasses } = stripSampleClasses(params.cloudClasses);
  const { cleaned: cleanLocalClasses } = stripSampleClasses(params.localClasses);

  const mergedMap = new Map<string, ClassBundle>();
  let hasLocalAdditionsForCloud = false;

  for (const cls of cleanCloudClasses) {
    mergedMap.set(cls.meta.id, cls);
  }

  for (const localCls of cleanLocalClasses) {
    const cloudMatch = mergedMap.get(localCls.meta.id);
    if (!cloudMatch) {
      mergedMap.set(localCls.meta.id, localCls);
      hasLocalAdditionsForCloud = true;
    } else {
      const localTime = parseIsoTime(localCls.meta.updatedAt);
      const cloudTime = parseIsoTime(cloudMatch.meta.updatedAt);
      if (localTime > cloudTime) {
        mergedMap.set(localCls.meta.id, localCls);
        hasLocalAdditionsForCloud = true;
      }
    }
  }

  const classes = Array.from(mergedMap.values());
  const validClassIds = new Set(classes.map((c) => c.meta.id));
  const activeClassId = validClassIds.has(params.cloudActiveClassId)
    ? params.cloudActiveClassId
    : validClassIds.has(params.localActiveClassId)
    ? params.localActiveClassId
    : classes[0]?.meta.id ?? '';

  // Merge custom rapor templates
  const templateMap = new Map<string, RaporTemplateConfig>();
  for (const tpl of params.cloudTemplates?.customTemplates ?? []) {
    templateMap.set(tpl.id, tpl);
  }
  for (const localTpl of params.localTemplates.customTemplates ?? []) {
    const existing = templateMap.get(localTpl.id);
    if (!existing) {
      templateMap.set(localTpl.id, localTpl);
      hasLocalAdditionsForCloud = true;
    } else if (parseIsoTime(localTpl.updatedAt) > parseIsoTime(existing.updatedAt)) {
      templateMap.set(localTpl.id, localTpl);
      hasLocalAdditionsForCloud = true;
    }
  }

  const activeTemplateId =
    params.cloudTemplates?.activeTemplateId ||
    params.localTemplates.activeTemplateId;

  return {
    classes,
    activeClassId,
    raporTemplates: {
      activeTemplateId,
      customTemplates: Array.from(templateMap.values()),
    },
    hasLocalAdditionsForCloud,
  };
}
