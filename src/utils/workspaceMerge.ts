import { stripSampleClasses } from '../data/seedData';
import type {
  ClassBundle,
  RaporTemplateConfig,
  RaporTemplateStore,
  TeacherAccount,
  UserRole,
} from '../types/nilai';

export const ADMIN_EMAIL = 'websdn3purwosari@gmail.com';

export function normalizeEmail(email: string | null | undefined): string {
  return String(email ?? '').trim().toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  const cleaned = normalizeEmail(email);
  return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(cleaned) && cleaned.length <= 254;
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
  teacherAccount: TeacherAccount | null | undefined
): {
  status: 'admin' | 'teacher' | 'inactive' | 'unauthorized';
  role: UserRole | null;
} {
  if (!emailVerified || !email) {
    return { status: 'unauthorized', role: null };
  }
  if (isAllowedAdminEmail(email, true)) {
    return { status: 'admin', role: 'admin' };
  }
  const lower = normalizeEmail(email);
  if (teacherAccount && normalizeEmail(teacherAccount.email) === lower) {
    if (!teacherAccount.active) {
      return { status: 'inactive', role: null };
    }
    return { status: 'teacher', role: 'teacher' };
  }
  return { status: 'unauthorized', role: null };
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
    }
  }
  return Array.from(emails).sort();
}

export function syncAssignedEmailsAcrossClasses(
  classes: ClassBundle[],
  teacherAccounts: TeacherAccount[]
): ClassBundle[] {
  return classes.map((cls) => {
    const nextEmails = computeAssignedTeacherEmailsForClass(
      cls.meta.id,
      teacherAccounts
    );
    const hasArray = Array.isArray(cls.meta.assignedTeacherEmails);
    const prevEmails = (cls.meta.assignedTeacherEmails ?? []).map(normalizeEmail).sort();
    if (
      hasArray &&
      nextEmails.length === prevEmails.length &&
      nextEmails.every((e, i) => e === prevEmails[i])
    ) {
      return cls;
    }
    return {
      ...cls,
      meta: {
        ...cls.meta,
        assignedTeacherEmails: nextEmails,
      },
    };
  });
}

export function getAccessibleClassesForRole(
  classes: ClassBundle[],
  role: UserRole | null,
  userEmail: string | null | undefined,
  teacherAccount?: TeacherAccount | null
): ClassBundle[] {
  if (role === 'admin') return classes;
  if (role !== 'teacher') return [];
  const lower = normalizeEmail(userEmail);
  const assignedIds = new Set(teacherAccount?.assignedClassIds ?? []);
  return classes.filter(
    (cls) =>
      assignedIds.has(cls.meta.id) ||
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
