import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  FileSpreadsheet,
  GraduationCap,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { LoginView } from './components/auth/LoginView';
import { ConfirmDialog } from './components/common/ConfirmDialog';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ToastContainer, type ToastItem } from './components/common/Toast';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { AdminPortalView } from './components/modules/AdminPortalView';
import { AnalysisView } from './components/modules/AnalysisView';
import { AssistantView } from './components/modules/AssistantView';
import { AttendanceView } from './components/modules/AttendanceView';
import { CloneClassModal } from './components/modules/CloneClassModal';
import { DashboardView } from './components/modules/DashboardView';
import { ERaporView } from './components/modules/ERaporView';
import { GradesView } from './components/modules/GradesView';
import { GroupFormationView } from './components/modules/GroupFormationView';
import { KatrolView } from './components/modules/KatrolView';
import { KisiKisiView } from './components/modules/KisiKisiView';
import { ReportsView } from './components/modules/ReportsView';
import { SettingsView } from './components/modules/SettingsView';
import { StudentsView } from './components/modules/StudentsView';
import { SubjectsView } from './components/modules/SubjectsView';
import { TimerStopwatchView } from './components/modules/TimerStopwatchView';
import { TurnPickerView } from './components/modules/TurnPickerView';
import {
  createDefaultSchoolIdentity,
  createEmptyClassBundle,
  stripSampleClasses,
} from './data/seedData';
import { useClassroomTimers } from './hooks/useClassroomTimers';
import { useTheme } from './hooks/useTheme';
import {
  activateAdminAccount,
  changeCurrentUserPassword,
  checkAdminBootstrapStatus,
  clearWorkspaceAccessToken,
  connectGoogleWorkspaceForAdmin,
  createFirestoreSyncCache,
  getWorkspaceAccessToken,
  loadWorkspaceFromFirestore,
  sendAdminPasswordReset,
  signInAdminWithIdentifierPassword,
  signInTeacherWithUsernamePassword,
  signOutGoogle,
  subscribeAuth,
  syncWorkspaceToFirestore,
  type AuthenticatedSession,
  type FirestoreSyncCache,
} from './services/firebase';
import {
  listDriveSpreadsheets,
  readAndRestoreAllClassesGoogleSheet,
  type DriveFileInfo,
} from './services/googleWorkspace';
import {
  loadRaporTemplateStore,
  loadWorkspaceFromIndexedDB,
  saveRaporTemplateStore,
  saveWorkspaceToIndexedDB,
} from './services/indexedDb';
import type {
  AppModuleId,
  ClassBundle,
  ClassMetadata,
  Phase,
  RaporTemplateStore,
  SchoolIdentity,
  Student,
  Subject,
  SubjectScoreSheet,
  TeacherAccount,
  WorkspaceBackupPayload,
} from './types/nilai';
import {
  DEFAULT_KATROL_FINAL,
  DEFAULT_KATROL_QUICK,
} from './utils/calculations';
import {
  BUILTIN_RAPOR_TEMPLATES,
  normalizeRaporTemplate,
  PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI,
} from './utils/raporTemplates';
import { formatCountdownMs } from './utils/timerUtils';
import {
  ADMIN_EMAIL,
  getAccessibleClassesForRole,
  mergeCloudAndLocalWorkspaces,
  sanitizeDocId,
  syncAssignedTeachersAcrossClasses,
} from './utils/workspaceMerge';

function normalizeRestoredClassBundle(raw: unknown): ClassBundle | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<ClassBundle>;
  if (!candidate.meta || typeof candidate.meta.id !== 'string' || !candidate.meta.id.trim()) {
    return null;
  }

  const safeClassId = sanitizeDocId(candidate.meta.id, 'kelas');
  const template = createEmptyClassBundle({
    id: safeClassId,
    name: candidate.meta.name || 'Kelas',
    phase:
      candidate.meta.phase === 'Fase A' ||
      candidate.meta.phase === 'Fase B' ||
      candidate.meta.phase === 'Fase C'
        ? candidate.meta.phase
        : 'Fase C',
    schoolName: candidate.meta.schoolIdentity?.schoolName,
  });

  const studentIdMap = new Map<string, string>();
  const normalizedStudents: Student[] = Array.isArray(candidate.students)
    ? candidate.students
        .filter((s): s is Student => Boolean(s && typeof s.id === 'string' && s.id.trim()))
        .map((s, idx) => {
          const safeStuId = sanitizeDocId(s.id, `stu_${idx + 1}`);
          studentIdMap.set(s.id, safeStuId);
          return {
            id: safeStuId,
            orderIndex: typeof s.orderIndex === 'number' ? s.orderIndex : idx,
            nis: String(s.nis ?? ''),
            nisn: String(s.nisn ?? ''),
            name: String(s.name || `Siswa ${idx + 1}`),
            gender: s.gender === 'P' ? 'P' : 'L',
            attendanceByMonth:
              s.attendanceByMonth && typeof s.attendanceByMonth === 'object'
                ? s.attendanceByMonth
                : {},
            p5Dimensions: Array.isArray(s.p5Dimensions) ? s.p5Dimensions : [],
            positiveTags: Array.isArray(s.positiveTags) ? s.positiveTags : [],
            improvementTags: Array.isArray(s.improvementTags) ? s.improvementTags : [],
            homeroomNote: String(s.homeroomNote ?? ''),
            ekskulRecords: Array.isArray(s.ekskulRecords) ? s.ekskulRecords : [],
            achievements: Array.isArray(s.achievements) ? s.achievements : [],
          };
        })
    : [];

  const subjectIdMap = new Map<string, string>();
  const normalizedSubjects: Subject[] = Array.isArray(candidate.subjects)
    ? candidate.subjects
        .filter((sub): sub is Subject => Boolean(sub && typeof sub.id === 'string' && sub.id.trim()))
        .map((sub, idx) => {
          const safeSubId = sanitizeDocId(sub.id, `sub_${idx + 1}`);
          subjectIdMap.set(sub.id, safeSubId);
          const cols = Array.isArray(sub.nhColumns) ? sub.nhColumns.slice(0, 8) : [];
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
            id: safeSubId,
            orderIndex: typeof sub.orderIndex === 'number' ? sub.orderIndex : idx,
            name: String(sub.name || `Mapel ${idx + 1}`),
            kktp: Number.isFinite(sub.kktp) ? Math.max(0, Math.min(100, sub.kktp)) : 75,
            nhColumns: cols,
          };
        })
    : [];

  const normalizedScores: Record<string, SubjectScoreSheet> = {};
  if (candidate.scores && typeof candidate.scores === 'object') {
    for (const [rawSubjId, sheet] of Object.entries(candidate.scores)) {
      if (!sheet || typeof sheet !== 'object') continue;
      const subjId = subjectIdMap.get(rawSubjId) ?? sanitizeDocId(rawSubjId, 'sub');
      const cleanGrades: SubjectScoreSheet['gradesByStudent'] = {};
      for (const [rawStuId, entry] of Object.entries(sheet.gradesByStudent ?? {})) {
        if (!entry || typeof entry !== 'object') continue;
        const stuId = studentIdMap.get(rawStuId) ?? sanitizeDocId(rawStuId, 'stu');
        const nhArr = Array.isArray(entry.nh) ? entry.nh.slice(0, 8) : [];
        while (nhArr.length < 8) nhArr.push(null);
        cleanGrades[stuId] = {
          nh: nhArr.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)),
          asts: typeof entry.asts === 'number' && Number.isFinite(entry.asts) ? entry.asts : null,
          asas: typeof entry.asas === 'number' && Number.isFinite(entry.asas) ? entry.asas : null,
          ...(entry.reverseTarget !== undefined ? { reverseTarget: entry.reverseTarget } : {}),
          ...(Array.isArray(entry.reverseAutoCols)
            ? { reverseAutoCols: entry.reverseAutoCols }
            : {}),
        };
      }
      const cleanDescriptions: Record<string, string> = {};
      if (sheet.eraporDescriptions && typeof sheet.eraporDescriptions === 'object') {
        for (const [rawStuId, descText] of Object.entries(sheet.eraporDescriptions)) {
          if (typeof descText === 'string' && descText.trim()) {
            const stuId = studentIdMap.get(rawStuId) ?? sanitizeDocId(rawStuId, 'stu');
            cleanDescriptions[stuId] = descText.trim();
          }
        }
      }
      const subjectKktp =
        normalizedSubjects.find((sub) => sub.id === subjId)?.kktp ?? 75;
      normalizedScores[subjId] = {
        ...sheet,
        subjectId: subjId,
        gradesByStudent: cleanGrades,
        ...(Object.keys(cleanDescriptions).length > 0
          ? { eraporDescriptions: cleanDescriptions }
          : {}),
        katrolFinal:
          sheet.katrolFinal && typeof sheet.katrolFinal === 'object'
            ? { ...DEFAULT_KATROL_FINAL(subjectKktp), ...sheet.katrolFinal }
            : DEFAULT_KATROL_FINAL(subjectKktp),
        katrolQuick:
          sheet.katrolQuick && typeof sheet.katrolQuick === 'object'
            ? { ...DEFAULT_KATROL_QUICK(subjectKktp), ...sheet.katrolQuick }
            : DEFAULT_KATROL_QUICK(subjectKktp),
      };
    }
  }

  return {
    meta: {
      ...template.meta,
      ...candidate.meta,
      id: safeClassId,
      assignedTeacherUsernames: Array.isArray(candidate.meta.assignedTeacherUsernames)
        ? candidate.meta.assignedTeacherUsernames
        : [],
      assignedTeacherEmails: Array.isArray(candidate.meta.assignedTeacherEmails)
        ? candidate.meta.assignedTeacherEmails
        : [],
      schoolIdentity: {
        ...template.meta.schoolIdentity,
        ...(candidate.meta.schoolIdentity ?? {}),
      },
      classIdentity: {
        ...template.meta.classIdentity,
        ...(candidate.meta.classIdentity ?? {}),
      },
      gradingConfig: {
        ...template.meta.gradingConfig,
        ...(candidate.meta.gradingConfig ?? {}),
      },
      reminders: Array.isArray(candidate.meta.reminders) ? candidate.meta.reminders : [],
    },
    students: normalizedStudents,
    subjects: normalizedSubjects,
    scores: normalizedScores,
  };
}

function purgeSampleFromLocalFallbackStorage(): void {
  try {
    const raw = window.localStorage.getItem('nilaikita_fallback_state');
    if (!raw) return;
    const parsed = JSON.parse(raw) as {
      activeClassId?: string;
      classes?: ClassBundle[];
      initialized?: boolean;
      teacherAccounts?: TeacherAccount[];
      globalSchoolIdentity?: SchoolIdentity;
    };
    if (!Array.isArray(parsed.classes)) return;
    const { cleaned, removedSample } = stripSampleClasses(parsed.classes);
    if (!removedSample) return;
    const validActive = cleaned.some((c) => c.meta.id === parsed.activeClassId)
      ? parsed.activeClassId ?? ''
      : cleaned[0]?.meta.id ?? '';
    window.localStorage.setItem(
      'nilaikita_fallback_state',
      JSON.stringify({
        ...parsed,
        activeClassId: validActive,
        classes: cleaned,
        initialized: true,
      })
    );
  } catch {
    // ignore storage access issues
  }
}

interface LocalAdminCache {
  classes: ClassBundle[];
  activeClassId: string;
  teacherAccounts: TeacherAccount[];
  globalSchoolIdentity: SchoolIdentity;
  raporTemplates: RaporTemplateStore;
}

function NilaiBaikWorkspace() {
  const [classes, setClasses] = useState<ClassBundle[]>([]);
  const [activeClassId, setActiveClassId] = useState<string>('');
  const [activeModule, setActiveModule] = useState<AppModuleId>('dashboard');
  const [teacherAccounts, setTeacherAccounts] = useState<TeacherAccount[]>([]);
  const [globalSchoolIdentity, setGlobalSchoolIdentity] = useState<SchoolIdentity>(() =>
    createDefaultSchoolIdentity()
  );

  const [isLoaded, setIsLoaded] = useState(false);
  const [templatesLoaded, setTemplatesLoaded] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Dual-Role Authentication & Cloud Sync State
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState<AuthenticatedSession | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authBusyRole, setAuthBusyRole] = useState<'admin' | 'teacher' | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [bootstrapCodeRequired, setBootstrapCodeRequired] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'error'
  >('idle');
  const [isLoadingCloudWorkspace, setIsLoadingCloudWorkspace] = useState(false);
  const syncCacheRef = useRef<FirestoreSyncCache>(createFirestoreSyncCache());
  const cloudLoadedUidRef = useRef<string | null>(null);

  // Local Admin cache loaded from IndexedDB for safe merging when Admin signs in
  const localAdminCacheRef = useRef<LocalAdminCache>({
    classes: [],
    activeClassId: '',
    teacherAccounts: [],
    globalSchoolIdentity: createDefaultSchoolIdentity(),
    raporTemplates: {
      activeTemplateId: PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id,
      customTemplates: [],
    },
  });

  // Empty-workspace Admin onboarding & Create Class Modal
  const [firstClassName, setFirstClassName] = useState('');
  const [firstClassPhase, setFirstClassPhase] = useState<Phase>('Fase C');
  const [firstSchoolName, setFirstSchoolName] = useState('SD Negeri 3 Purwosari');
  const [emptyDriveSheets, setEmptyDriveSheets] = useState<DriveFileInfo[]>([]);
  const [isLoadingEmptySheets, setIsLoadingEmptySheets] = useState(false);
  const emptyJsonInputRef = useRef<HTMLInputElement>(null);

  const [showCreateClassModal, setShowCreateClassModal] = useState(false);
  const [modalClassName, setModalClassName] = useState('');
  const [modalClassPhase, setModalClassPhase] = useState<Phase>('Fase C');

  // Rapor template store
  const [raporTemplates, setRaporTemplates] = useState<RaporTemplateStore>({
    activeTemplateId: PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id,
    customTemplates: [],
  });

  // Confirm & Clone dialogs
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showDeleteClassConfirm, setShowDeleteClassConfirm] = useState(false);
  const [showCloneClassModal, setShowCloneClassModal] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback(
    (type: 'success' | 'error' | 'info', message: string) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, type, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const { theme, setTheme, toggleTheme } = useTheme();
  const timers = useClassroomTimers(notify);
  const activeTimerBadge = timers.countdownRunning
    ? formatCountdownMs(timers.countdownRemainingMs).formatted
    : null;

  // Check whether optional server ADMIN_BOOTSTRAP_CODE is configured
  useEffect(() => {
    void checkAdminBootstrapStatus().then(setBootstrapCodeRequired);
  }, []);

  // Boot: load IndexedDB local Admin cache & strip any residual sample class
  useEffect(() => {
    let cancelled = false;
    (async () => {
      purgeSampleFromLocalFallbackStorage();
      const [saved, savedTemplates] = await Promise.all([
        loadWorkspaceFromIndexedDB(),
        loadRaporTemplateStore(),
      ]);
      if (cancelled) return;

      const parsedTemplates: RaporTemplateStore = savedTemplates
        ? {
            activeTemplateId:
              savedTemplates.activeTemplateId ||
              PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id,
            customTemplates: Array.isArray(savedTemplates.customTemplates)
              ? savedTemplates.customTemplates.map((t) =>
                  normalizeRaporTemplate(t as unknown as Record<string, unknown>)
                )
              : [],
          }
        : {
            activeTemplateId: PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id,
            customTemplates: [],
          };

      if (saved && saved.initialized) {
        const { cleaned, removedSample } = stripSampleClasses(saved.classes ?? []);
        const validActive = cleaned.some((c) => c.meta.id === saved.activeClassId)
          ? saved.activeClassId
          : cleaned[0]?.meta.id ?? '';
        localAdminCacheRef.current = {
          classes: cleaned,
          activeClassId: validActive,
          teacherAccounts: Array.isArray(saved.teacherAccounts)
            ? saved.teacherAccounts
            : [],
          globalSchoolIdentity:
            saved.globalSchoolIdentity ??
            cleaned[0]?.meta.schoolIdentity ??
            createDefaultSchoolIdentity(),
          raporTemplates: parsedTemplates,
        };
        if (removedSample) {
          await saveWorkspaceToIndexedDB({
            activeClassId: validActive,
            classes: cleaned,
            initialized: true,
            teacherAccounts: localAdminCacheRef.current.teacherAccounts,
            globalSchoolIdentity: localAdminCacheRef.current.globalSchoolIdentity,
          });
        }
      } else {
        localAdminCacheRef.current = {
          classes: [],
          activeClassId: '',
          teacherAccounts: [],
          globalSchoolIdentity: createDefaultSchoolIdentity(),
          raporTemplates: parsedTemplates,
        };
      }

      setRaporTemplates(parsedTemplates);
      setTemplatesLoaded(true);
      setIsLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Subscribe to Firebase Auth changes (Admin & Registered Teachers)
  useEffect(() => {
    const unsubscribe = subscribeAuth((nextSession, rejectedMessage) => {
      if (rejectedMessage) {
        setAuthError(rejectedMessage);
        notify('error', rejectedMessage);
      } else if (nextSession) {
        setAuthError(null);
      }

      if (!nextSession) {
        syncCacheRef.current = createFirestoreSyncCache();
        cloudLoadedUidRef.current = null;
        setCloudSyncStatus('idle');
        setClasses([]);
        setActiveClassId('');
        setTeacherAccounts([]);
      }
      setSession(nextSession);
      setAuthReady(true);
    });
    return unsubscribe;
  }, [notify]);

  // Load workspace from Firestore once authenticated session & local cache are ready
  useEffect(() => {
    if (!session || !isLoaded || !templatesLoaded) return;
    if (cloudLoadedUidRef.current === session.user.uid) return;

    let cancelled = false;
    cloudLoadedUidRef.current = session.user.uid;
    setCloudSyncStatus('syncing');
    setIsLoadingCloudWorkspace(true);

    (async () => {
      try {
        const cloud = await loadWorkspaceFromFirestore(session, syncCacheRef.current);
        if (cancelled) return;

        if (session.role === 'admin') {
          const localCache = localAdminCacheRef.current;
          const merged = mergeCloudAndLocalWorkspaces({
            cloudClasses: cloud.classes,
            cloudActiveClassId: cloud.activeClassId,
            cloudTemplates: cloud.raporTemplates,
            localClasses: localCache.classes,
            localActiveClassId: localCache.activeClassId,
            localTemplates: localCache.raporTemplates,
          });

          const resolvedTeachers =
            cloud.teacherAccounts.length > 0
              ? cloud.teacherAccounts
              : localCache.teacherAccounts;
          const resolvedGlobalIdentity: SchoolIdentity =
            cloud.globalSchoolIdentity &&
            (cloud.classes.length > 0 || cloud.globalSchoolIdentity.schoolName)
              ? cloud.globalSchoolIdentity
              : localCache.globalSchoolIdentity;

          const syncedClasses = syncAssignedTeachersAcrossClasses(
            merged.classes,
            resolvedTeachers
          );
          const emailsChanged = syncedClasses.some(
            (c, idx) => c !== merged.classes[idx]
          );

          setClasses(syncedClasses);
          setActiveClassId(merged.activeClassId);
          setRaporTemplates(merged.raporTemplates);
          setTeacherAccounts(resolvedTeachers);
          setGlobalSchoolIdentity(resolvedGlobalIdentity);
          setActiveModule('admin');

          localAdminCacheRef.current = {
            classes: syncedClasses,
            activeClassId: merged.activeClassId,
            teacherAccounts: resolvedTeachers,
            globalSchoolIdentity: resolvedGlobalIdentity,
            raporTemplates: merged.raporTemplates,
          };

          await Promise.all([
            saveWorkspaceToIndexedDB({
              activeClassId: merged.activeClassId,
              classes: syncedClasses,
              initialized: true,
              teacherAccounts: resolvedTeachers,
              globalSchoolIdentity: resolvedGlobalIdentity,
            }),
            saveRaporTemplateStore(merged.raporTemplates),
          ]);

          if (
            merged.hasLocalAdditionsForCloud ||
            cloud.migratedLegacyData ||
            emailsChanged
          ) {
            await syncWorkspaceToFirestore(
              session,
              {
                classes: syncedClasses,
                activeClassId: merged.activeClassId,
                raporTemplates: merged.raporTemplates,
                teacherAccounts: resolvedTeachers,
                globalSchoolIdentity: resolvedGlobalIdentity,
              },
              syncCacheRef.current
            );
          }
        } else {
          // Teacher: strictly scoped to assigned classes and routed directly to class Dashboard
          const accessible = getAccessibleClassesForRole(
            cloud.classes,
            'teacher',
            session.username || session.user.email,
            session.teacherAccount
          );
          const validTeacherActive = accessible.some(
            (c) => c.meta.id === cloud.activeClassId
          )
            ? cloud.activeClassId
            : accessible[0]?.meta.id ?? '';

          setClasses(accessible);
          setActiveClassId(validTeacherActive);
          setRaporTemplates(
            cloud.raporTemplates ?? localAdminCacheRef.current.raporTemplates
          );
          setTeacherAccounts(
            session.teacherAccount ? [session.teacherAccount] : []
          );
          setGlobalSchoolIdentity(
            cloud.globalSchoolIdentity ??
              accessible[0]?.meta.schoolIdentity ??
              createDefaultSchoolIdentity()
          );
          setActiveModule('dashboard');
        }

        if (!cancelled) {
          setCloudSyncStatus('synced');
        }
      } catch (err) {
        if (!cancelled) {
          cloudLoadedUidRef.current = null;
          setCloudSyncStatus('error');
          const rawMsg =
            err instanceof Error
              ? err.message
              : 'Gagal memuat data dari Database Cloud.';
          const isPermissionIssue = rawMsg.toLowerCase().includes('permission');
          notify(
            'error',
            isPermissionIssue
              ? 'Akses database ditolak aturan keamanan Firestore. Pastikan firestore.rules terbaru sudah dipublikasikan di Firebase Console.'
              : rawMsg
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingCloudWorkspace(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [session, isLoaded, templatesLoaded, notify]);

  // Keep Admin IndexedDB cache synchronized (never overwrite Admin cache during Teacher sessions)
  useEffect(() => {
    if (!session || session.role !== 'admin') return;
    if (!isLoaded || !templatesLoaded) return;
    if (cloudLoadedUidRef.current !== session.user.uid) return;

    localAdminCacheRef.current = {
      classes,
      activeClassId,
      teacherAccounts,
      globalSchoolIdentity,
      raporTemplates,
    };

    void saveWorkspaceToIndexedDB({
      activeClassId,
      classes,
      initialized: true,
      teacherAccounts,
      globalSchoolIdentity,
    });
    void saveRaporTemplateStore(raporTemplates);
  }, [
    session,
    isLoaded,
    templatesLoaded,
    classes,
    activeClassId,
    teacherAccounts,
    globalSchoolIdentity,
    raporTemplates,
  ]);

  // Debounced background sync to Firestore for both Admin and assigned Teachers
  useEffect(() => {
    if (!session || !isLoaded || !templatesLoaded) return;
    if (cloudLoadedUidRef.current !== session.user.uid) return;

    const timerId = window.setTimeout(async () => {
      try {
        setCloudSyncStatus('syncing');
        await syncWorkspaceToFirestore(
          session,
          {
            classes,
            activeClassId,
            raporTemplates,
            teacherAccounts,
            globalSchoolIdentity,
          },
          syncCacheRef.current
        );
        setCloudSyncStatus('synced');
      } catch (err) {
        setCloudSyncStatus('error');
        console.error('Background Firestore sync failed:', err);
      }
    }, 1200);

    return () => window.clearTimeout(timerId);
  }, [
    session,
    isLoaded,
    templatesLoaded,
    classes,
    activeClassId,
    raporTemplates,
    teacherAccounts,
    globalSchoolIdentity,
  ]);

  // Prevent teachers from landing on Admin Portal
  useEffect(() => {
    if (session?.role === 'teacher' && activeModule === 'admin') {
      setActiveModule('dashboard');
    }
  }, [session, activeModule]);

  const activeClass =
    classes.find((c) => c.meta.id === activeClassId) ?? classes[0] ?? null;
  const resolvedActiveClassId = activeClass?.meta.id ?? activeClassId;

  const updateActiveClass = useCallback(
    (updater: (prev: ClassBundle) => ClassBundle) => {
      const targetId = resolvedActiveClassId;
      if (!targetId) return;
      setClasses((prevClasses) =>
        prevClasses.map((c) => {
          if (c.meta.id !== targetId) return c;
          const next = updater(c);
          return {
            ...next,
            meta: {
              ...next.meta,
              updatedAt: new Date().toISOString(),
            },
          };
        })
      );
    },
    [resolvedActiveClassId]
  );

  const handleApplyClassBundle = useCallback(
    (nextBundle: ClassBundle) => {
      updateActiveClass(() => nextBundle);
    },
    [updateActiveClass]
  );

  const handleSignInTeacher = useCallback(
    async (username: string, password: string) => {
      setAuthBusy(true);
      setAuthBusyRole('teacher');
      setAuthError(null);
      try {
        const nextSession = await signInTeacherWithUsernamePassword(username, password);
        setSession(nextSession);
        notify(
          'success',
          `Selamat datang, ${
            nextSession.teacherAccount?.name || '@' + nextSession.username
          }. Mengarahkan ke kelas Anda.`
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal masuk sebagai Guru. Silakan coba lagi.';
        setAuthError(msg);
        notify('error', msg);
      } finally {
        setAuthBusy(false);
        setAuthBusyRole(null);
      }
    },
    [notify]
  );

  const handleSignInAdmin = useCallback(
    async (identifier: string, password: string) => {
      setAuthBusy(true);
      setAuthBusyRole('admin');
      setAuthError(null);
      try {
        const nextSession = await signInAdminWithIdentifierPassword(identifier, password);
        setSession(nextSession);
        notify(
          'success',
          `Selamat datang Admin (@${nextSession.username}). Portal Admin siap.`
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal masuk sebagai Admin. Silakan coba lagi.';
        setAuthError(msg);
        notify('error', msg);
      } finally {
        setAuthBusy(false);
        setAuthBusyRole(null);
      }
    },
    [notify]
  );

  const handleActivateAdmin = useCallback(
    async (params: {
      username: string;
      email: string;
      password: string;
      bootstrapCode?: string;
    }) => {
      setAuthBusy(true);
      setAuthBusyRole('admin');
      setAuthError(null);
      try {
        const nextSession = await activateAdminAccount(params);
        setSession(nextSession);
        notify(
          'success',
          `Akun Admin (@${nextSession.username}) berhasil diaktifkan! Selamat datang di Portal Admin.`
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal mengaktifkan akun Admin.';
        setAuthError(msg);
        notify('error', msg);
      } finally {
        setAuthBusy(false);
        setAuthBusyRole(null);
      }
    },
    [notify]
  );

  const handleResetAdminPassword = useCallback(async (): Promise<boolean> => {
    setAuthBusy(true);
    setAuthBusyRole('admin');
    setAuthError(null);
    try {
      await sendAdminPasswordReset();
      notify(
        'success',
        `Email reset kata sandi dikirim ke ${ADMIN_EMAIL}.`
      );
      return true;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal mengirim email reset kata sandi Admin.';
      setAuthError(msg);
      notify('error', msg);
      return false;
    } finally {
      setAuthBusy(false);
      setAuthBusyRole(null);
    }
  }, [notify]);

  const handleChangePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      try {
        await changeCurrentUserPassword(currentPassword, newPassword);
        notify('success', 'Kata sandi akun berhasil diperbarui.');
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.';
        notify('error', msg);
        throw err;
      }
    },
    [notify]
  );

  const handleSignInWorkspace = useCallback(async (): Promise<string | null> => {
    setAuthBusy(true);
    setAuthBusyRole('admin');
    try {
      const { googleEmail, accessToken } = await connectGoogleWorkspaceForAdmin();
      setSession((prev) =>
        prev
          ? {
              ...prev,
              hasWorkspaceToken: Boolean(accessToken),
              workspaceEmail: googleEmail,
            }
          : prev
      );
      if (accessToken) {
        notify(
          'success',
          `Google Drive & Sheets terhubung (${googleEmail || ADMIN_EMAIL}).`
        );
      } else {
        notify('info', 'Otorisasi Google selesai, tetapi token akses tidak diterima.');
      }
      return accessToken;
    } catch (err) {
      notify(
        'error',
        err instanceof Error
          ? err.message
          : 'Koneksi Google Drive & Sheets dibatalkan atau gagal.'
      );
      return null;
    } finally {
      setAuthBusy(false);
      setAuthBusyRole(null);
    }
  }, [notify]);

  const handleDisconnectGoogleWorkspace = useCallback(() => {
    clearWorkspaceAccessToken();
    setSession((prev) =>
      prev
        ? {
            ...prev,
            hasWorkspaceToken: false,
            workspaceEmail: null,
          }
        : prev
    );
    notify('info', 'Koneksi Google Drive & Sheets diputuskan.');
  }, [notify]);

  const handleSignOut = async () => {
    await signOutGoogle();
    syncCacheRef.current = createFirestoreSyncCache();
    cloudLoadedUidRef.current = null;
    setCloudSyncStatus('idle');
    setSession(null);
    setClasses([]);
    setActiveClassId('');
    setTeacherAccounts([]);
    setAuthError(null);
    notify('info', 'Anda telah keluar dari sesi NILAIBAIK.');
  };

  const handleManualCloudSync = useCallback(async () => {
    if (!session || session.role !== 'admin') {
      notify('error', 'Hanya Admin yang dapat memicu sinkronisasi penuh Cloud.');
      return;
    }
    setCloudSyncStatus('syncing');
    try {
      await syncWorkspaceToFirestore(
        session,
        {
          classes,
          activeClassId: resolvedActiveClassId,
          raporTemplates,
          teacherAccounts,
          globalSchoolIdentity,
        },
        syncCacheRef.current
      );
      setCloudSyncStatus('synced');
      notify(
        'success',
        `Seluruh database (${classes.length} rombel & ${teacherAccounts.length} akun guru) berhasil disinkronkan ke Cloud.`
      );
    } catch (err) {
      setCloudSyncStatus('error');
      notify(
        'error',
        err instanceof Error ? err.message : 'Gagal menyinkronkan ke Database Cloud.'
      );
    }
  }, [
    session,
    classes,
    resolvedActiveClassId,
    raporTemplates,
    teacherAccounts,
    globalSchoolIdentity,
    notify,
  ]);

  const handleCreateClass = (
    name: string,
    phase: Phase,
    schoolNameOverride?: string
  ) => {
    if (session?.role !== 'admin') return;
    const baseIdentity =
      globalSchoolIdentity.schoolName
        ? globalSchoolIdentity
        : activeClass?.meta.schoolIdentity ?? createDefaultSchoolIdentity();

    const newBundle = createEmptyClassBundle({
      name,
      phase,
      schoolName: schoolNameOverride || baseIdentity.schoolName,
    });
    newBundle.meta.schoolIdentity = {
      ...baseIdentity,
      schoolName: schoolNameOverride || baseIdentity.schoolName,
    };

    setClasses((prev) =>
      syncAssignedTeachersAcrossClasses([...prev, newBundle], teacherAccounts)
    );
    setActiveClassId(newBundle.meta.id);
    setActiveModule('students');
    notify('success', `Kelas "${name}" berhasil dibuat.`);
  };

  const handleConfirmClearClass = () => {
    if (!activeClass || session?.role !== 'admin') return;
    updateActiveClass((prev) => ({
      ...prev,
      students: [],
      subjects: [],
      scores: {},
    }));
    setShowClearConfirm(false);
    notify('info', `Kelas ${activeClass.meta.name} dikosongkan dan siap diisi ulang.`);
  };

  const handleConfirmDeleteClass = () => {
    if (!activeClass || session?.role !== 'admin') return;
    const targetId = activeClass.meta.id;
    const targetName = activeClass.meta.name;

    const remaining = classes.filter((c) => c.meta.id !== targetId);
    setClasses(remaining);
    setActiveClassId(remaining[0]?.meta.id ?? '');
    if (remaining.length === 0) {
      setActiveModule('admin');
    }
    setShowDeleteClassConfirm(false);
    notify('info', `Kelas "${targetName}" telah dihapus.`);
  };

  const handleConfirmCloneClass = (cloned: ClassBundle) => {
    if (session?.role !== 'admin') return;
    setClasses((prev) =>
      syncAssignedTeachersAcrossClasses([...prev, cloned], teacherAccounts)
    );
    setActiveClassId(cloned.meta.id);
    setActiveModule('dashboard');
    notify(
      'success',
      `Rombel "${cloned.meta.name}" (Semester ${cloned.meta.schoolIdentity.semester} · ${cloned.meta.schoolIdentity.academicYear}) berhasil dibuat.`
    );
  };

  const handleSaveTeacherAccounts = useCallback(
    (nextAccounts: TeacherAccount[]) => {
      if (session?.role !== 'admin') return;
      setTeacherAccounts(nextAccounts);
      setClasses((prevClasses) =>
        syncAssignedTeachersAcrossClasses(prevClasses, nextAccounts)
      );
    },
    [session]
  );

  const handleSaveGlobalSchoolIdentity = useCallback(
    (nextIdentity: SchoolIdentity, applyToAllClasses: boolean) => {
      if (session?.role !== 'admin') return;
      setGlobalSchoolIdentity(nextIdentity);
      if (applyToAllClasses) {
        const nowIso = new Date().toISOString();
        setClasses((prev) =>
          prev.map((cls) => ({
            ...cls,
            meta: {
              ...cls.meta,
              schoolIdentity: { ...nextIdentity },
              updatedAt: nowIso,
            },
          }))
        );
        notify(
          'success',
          'Identitas sekolah disimpan & diterapkan ke seluruh kelas.'
        );
      } else {
        notify('success', 'Identitas sekolah global disimpan.');
      }
    },
    [session, notify]
  );

  const updateTemplateStore = useCallback(
    (updater: (prev: RaporTemplateStore) => RaporTemplateStore) => {
      setRaporTemplates((prev) => updater(prev));
    },
    []
  );

  const handleRestoreBackup = (payload: WorkspaceBackupPayload) => {
    if (!Array.isArray(payload.classes) || payload.classes.length === 0) return;
    const sanitizedClasses = payload.classes
      .map((c) => normalizeRestoredClassBundle(c))
      .filter((c): c is ClassBundle => c !== null);

    if (sanitizedClasses.length === 0) {
      notify('error', 'Format data kelas pada file backup tidak valid.');
      return;
    }

    const nextTeachers = Array.isArray(payload.teacherAccounts)
      ? payload.teacherAccounts
      : teacherAccounts;

    setTeacherAccounts(nextTeachers);
    if (payload.globalSchoolIdentity) {
      setGlobalSchoolIdentity(payload.globalSchoolIdentity);
    }

    setClasses(syncAssignedTeachersAcrossClasses(sanitizedClasses, nextTeachers));
    const nextActive = sanitizedClasses.some(
      (c) => c.meta.id === payload.activeClassId
    )
      ? payload.activeClassId
      : sanitizedClasses[0].meta.id;
    setActiveClassId(nextActive);

    if (payload.raporTemplates && Array.isArray(payload.raporTemplates.customTemplates)) {
      const normalizedCustom = payload.raporTemplates.customTemplates.map((t) =>
        normalizeRaporTemplate(t as unknown as Record<string, unknown>)
      );
      const validIds = new Set([
        ...BUILTIN_RAPOR_TEMPLATES.map((t) => t.id),
        ...normalizedCustom.map((t) => t.id),
      ]);
      setRaporTemplates({
        activeTemplateId: validIds.has(payload.raporTemplates.activeTemplateId)
          ? payload.raporTemplates.activeTemplateId
          : PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id,
        customTemplates: normalizedCustom,
      });
    }
  };

  const handleEmptyJsonRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as WorkspaceBackupPayload;
      if (!Array.isArray(parsed.classes) || parsed.classes.length === 0) {
        notify('error', 'Format file JSON backup tidak valid atau kosong.');
        return;
      }
      handleRestoreBackup(parsed);
      notify('success', `Berhasil memulihkan ${parsed.classes.length} kelas dari JSON.`);
    } catch {
      notify('error', 'Gagal membaca file JSON backup.');
    }
  };

  const handleLoadEmptyDriveSheets = async () => {
    setIsLoadingEmptySheets(true);
    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        token = await handleSignInWorkspace();
      }
      if (!token) return;
      const files = await listDriveSpreadsheets(token);
      setEmptyDriveSheets(files);
      if (files.length === 0) {
        notify('info', 'Belum ada file Google Sheets NILAIBAIK di Google Drive Admin.');
      }
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Gagal memuat daftar Google Sheets di Drive.'
      );
    } finally {
      setIsLoadingEmptySheets(false);
    }
  };

  const handleRestoreEmptyFromSheet = async (sheet: DriveFileInfo) => {
    setIsLoadingEmptySheets(true);
    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        token = await handleSignInWorkspace();
      }
      if (!token) return;
      const { payload } = await readAndRestoreAllClassesGoogleSheet(
        token,
        sheet.id,
        raporTemplates
      );
      if (!payload.classes || payload.classes.length === 0) {
        notify(
          'error',
          `File "${sheet.name}" tidak memuat format database lengkap multi-kelas.`
        );
        return;
      }
      handleRestoreBackup(payload);
      notify(
        'success',
        `Berhasil memulihkan ${payload.classes.length} rombel dari Google Sheets "${sheet.name}".`
      );
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Gagal memulihkan database Google Sheets.'
      );
    } finally {
      setIsLoadingEmptySheets(false);
    }
  };

  if (!isLoaded || !authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6FA] dark:bg-[#0B1120] flex items-center justify-center p-6">
        <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 shadow-xs px-8 py-7 text-center space-y-3">
          <div className="w-10 h-10 border-4 border-blue-700 dark:border-blue-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Memuat ruang kerja NILAIBAIK...
          </p>
        </div>
      </div>
    );
  }

  // Gate entire workspace behind dedicated Login screen when not signed in
  if (!session) {
    return (
      <>
        <LoginView
          theme={theme}
          isBusy={authBusy}
          busyRole={authBusyRole}
          errorMessage={authError}
          bootstrapCodeRequired={bootstrapCodeRequired}
          onToggleTheme={toggleTheme}
          onSignInTeacher={handleSignInTeacher}
          onSignInAdmin={handleSignInAdmin}
          onActivateAdmin={handleActivateAdmin}
          onResetAdminPassword={handleResetAdminPassword}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (isLoadingCloudWorkspace && cloudLoadedUidRef.current === session.user.uid) {
    return (
      <div className="min-h-screen bg-[#F4F6FA] dark:bg-[#0B1120] flex items-center justify-center p-6">
        <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 shadow-xs px-8 py-7 text-center space-y-3">
          <div className="w-10 h-10 border-4 border-blue-700 dark:border-blue-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {session.role === 'admin'
              ? 'Memuat Portal Admin & Database Sekolah...'
              : 'Memuat data kelas yang Anda ampu...'}
          </p>
        </div>
      </div>
    );
  }

  const isAdmin = session.role === 'admin';

  return (
    <div className="min-h-screen flex bg-[#F4F6FA] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <Sidebar
        userRole={session.role}
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        classes={classes}
        activeClassId={resolvedActiveClassId}
        onSelectClass={(id) => setActiveClassId(id)}
        onCreateClass={handleCreateClass}
        onRequestCloneClass={() => setShowCloneClassModal(true)}
        onRequestClearClass={() => setShowClearConfirm(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        activeTimerBadge={activeTimerBadge}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeModule={activeModule}
          activeClass={activeClass}
          totalClassCount={classes.length}
          user={session.user}
          userRole={session.role}
          username={session.username}
          workspaceEmail={session.workspaceEmail}
          teacherAccount={session.teacherAccount}
          syncStatus={cloudSyncStatus}
          timers={timers}
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onNavigate={setActiveModule}
          onUpdateReminders={(reminders) =>
            updateActiveClass((prev) => ({
              ...prev,
              meta: { ...prev.meta, reminders },
            }))
          }
          onChangePassword={handleChangePassword}
          onNotify={notify}
          onSignOut={() => void handleSignOut()}
        />

        <main className="flex-1 p-4 sm:p-5 lg:p-6 max-w-[1440px] w-full mx-auto">
          {isAdmin && activeModule === 'admin' ? (
            <AdminPortalView
              classes={classes}
              activeClassId={resolvedActiveClassId}
              teacherAccounts={teacherAccounts}
              globalSchoolIdentity={globalSchoolIdentity}
              raporTemplates={raporTemplates}
              user={session.user}
              adminUsername={session.username}
              hasWorkspaceToken={session.hasWorkspaceToken}
              workspaceEmail={session.workspaceEmail}
              cloudSyncStatus={cloudSyncStatus}
              theme={theme}
              onOpenClass={(classId, target = 'dashboard') => {
                setActiveClassId(classId);
                setActiveModule(target);
              }}
              onCreateNewClass={() => {
                setModalClassName('');
                setShowCreateClassModal(true);
              }}
              onSaveTeacherAccounts={handleSaveTeacherAccounts}
              onSaveGlobalSchoolIdentity={handleSaveGlobalSchoolIdentity}
              onRestoreBackup={handleRestoreBackup}
              onRequestGoogleSignIn={handleSignInWorkspace}
              onDisconnectGoogleWorkspace={handleDisconnectGoogleWorkspace}
              onManualCloudSync={handleManualCloudSync}
              onNotify={notify}
            />
          ) : !activeClass ? (
            activeModule === 'timer' ? (
              <TimerStopwatchView timers={timers} />
            ) : !isAdmin ? (
              <div className="max-w-xl mx-auto mt-8 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 sm:p-8 shadow-xs text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center mx-auto">
                  <GraduationCap className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    Belum Ada Kelas yang Ditugaskan
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Akun Guru Anda (<strong className="font-mono">@{session.username}</strong>) sudah aktif, namun Admin sekolah belum menugaskan kelas ke akun ini. Hubungi Admin (<strong>{ADMIN_EMAIL}</strong>) untuk menugaskan rombel Anda.
                  </p>
                </div>
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <LogOut className="w-4 h-4" />
                    Keluar &amp; Ganti Akun
                  </button>
                </div>
              </div>
            ) : (
              <div className="max-w-5xl mx-auto space-y-6">
                <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 sm:p-8 shadow-xs">
                  <div className="flex items-start gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
                    <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
                      <GraduationCap className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                        Selamat Datang di NILAIBAIK Admin
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                        Belum ada kelas terdaftar. Buat rombel pertama Anda, buka Portal Admin, atau pulihkan cadangan JSON / Google Sheets.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-6">
                    {/* Create First Class Form */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const trimmed = firstClassName.trim();
                        if (!trimmed) return;
                        handleCreateClass(
                          trimmed,
                          firstClassPhase,
                          firstSchoolName.trim() || undefined
                        );
                        setFirstClassName('');
                      }}
                      className="lg:col-span-7 bg-[#F8FAFC] dark:bg-[#17223B] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 space-y-4"
                    >
                      <div className="flex items-center gap-2">
                        <Plus className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                        <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                          Buat Kelas / Rombel Pertama
                        </h3>
                      </div>

                      <div className="space-y-3">
                        <div>
                          <label
                            htmlFor="first-class-name"
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                          >
                            Nama Kelas / Rombel
                          </label>
                          <input
                            id="first-class-name"
                            type="text"
                            required
                            value={firstClassName}
                            onChange={(e) => setFirstClassName(e.target.value)}
                            placeholder="Contoh: Kelas IV-B atau Kelas V-A"
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor="first-class-phase"
                              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                            >
                              Fase Kurikulum
                            </label>
                            <select
                              id="first-class-phase"
                              value={firstClassPhase}
                              onChange={(e) => setFirstClassPhase(e.target.value as Phase)}
                              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                            >
                              <option value="Fase A">Fase A (Kelas I – II)</option>
                              <option value="Fase B">Fase B (Kelas III – IV)</option>
                              <option value="Fase C">Fase C (Kelas V – VI)</option>
                            </select>
                          </div>

                          <div>
                            <label
                              htmlFor="first-school-name"
                              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                            >
                              Nama Sekolah
                            </label>
                            <input
                              id="first-school-name"
                              type="text"
                              value={firstSchoolName}
                              onChange={(e) => setFirstSchoolName(e.target.value)}
                              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                        </div>
                      </div>

                      <button
                        type="submit"
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                        Buat Kelas Pertama
                      </button>
                    </form>

                    {/* Restore Options & Portal Admin */}
                    <div className="lg:col-span-5 space-y-4">
                      <div className="rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 space-y-3">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            Portal Admin &amp; Akun Guru
                          </h3>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          Kelola akun guru, identitas sekolah, atau lihat grafik seluruh rombel melalui Portal Admin.
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveModule('admin')}
                          className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-[#0F172A] dark:bg-slate-800 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-700"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Buka Portal Admin
                        </button>
                      </div>

                      <div className="rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 space-y-3">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          Pulihkan dari Cadangan
                        </h3>
                        <input
                          ref={emptyJsonInputRef}
                          type="file"
                          accept=".json"
                          onChange={handleEmptyJsonRestore}
                          className="hidden"
                        />
                        <div className="flex flex-col gap-2">
                          <button
                            type="button"
                            onClick={() => emptyJsonInputRef.current?.click()}
                            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            Pulihkan dari File JSON
                          </button>
                          <button
                            type="button"
                            disabled={isLoadingEmptySheets}
                            onClick={handleLoadEmptyDriveSheets}
                            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-50"
                          >
                            {isLoadingEmptySheets ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <FileSpreadsheet className="w-3.5 h-3.5" />
                            )}
                            Pulihkan dari Google Sheets (Drive)
                          </button>
                        </div>

                        {emptyDriveSheets.length > 0 && (
                          <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 max-h-40 overflow-y-auto">
                            {emptyDriveSheets.map((s) => (
                              <div
                                key={s.id}
                                className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                                  {s.name}
                                </span>
                                <button
                                  type="button"
                                  disabled={isLoadingEmptySheets}
                                  onClick={() => void handleRestoreEmptyFromSheet(s)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-700 text-white text-[11px] font-semibold hover:bg-blue-800 shrink-0"
                                >
                                  <ArrowDownToLine className="w-3 h-3" />
                                  Pulihkan
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            )
          ) : (
            <>
              {activeModule === 'dashboard' && (
                <DashboardView
                  activeClass={activeClass}
                  theme={theme}
                  onNavigate={setActiveModule}
                />
              )}
              {activeModule === 'students' && (
                <StudentsView
                  activeClass={activeClass}
                  onUpdateStudents={(students: Student[]) =>
                    updateActiveClass((prev) => ({ ...prev, students }))
                  }
                  onDeleteStudentScores={(studentId: string) =>
                    updateActiveClass((prev) => {
                      const nextScores: Record<string, SubjectScoreSheet> = {};
                      for (const [subjId, sheet] of Object.entries(prev.scores)) {
                        const nextGrades = { ...(sheet.gradesByStudent ?? {}) };
                        delete nextGrades[studentId];
                        const nextDescriptions = sheet.eraporDescriptions
                          ? { ...sheet.eraporDescriptions }
                          : undefined;
                        if (nextDescriptions) {
                          delete nextDescriptions[studentId];
                        }
                        nextScores[subjId] = {
                          ...sheet,
                          gradesByStudent: nextGrades,
                          ...(nextDescriptions
                            ? { eraporDescriptions: nextDescriptions }
                            : {}),
                        };
                      }
                      return { ...prev, scores: nextScores };
                    })
                  }
                  onNotify={notify}
                />
              )}
              {activeModule === 'subjects' && (
                <SubjectsView
                  activeClass={activeClass}
                  onUpdateSubjects={(subjects: Subject[]) =>
                    updateActiveClass((prev) => ({ ...prev, subjects }))
                  }
                  onDeleteSubjectScores={(subjectId: string) =>
                    updateActiveClass((prev) => {
                      const nextScores = { ...prev.scores };
                      delete nextScores[subjectId];
                      return { ...prev, scores: nextScores };
                    })
                  }
                  onNotify={notify}
                />
              )}
              {activeModule === 'grades' && (
                <GradesView
                  activeClass={activeClass}
                  userEmail={session.workspaceEmail ?? null}
                  canUseGoogleWorkspace={isAdmin}
                  onUpdateScoreSheet={(subjectId: string, sheet: SubjectScoreSheet) =>
                    updateActiveClass((prev) => ({
                      ...prev,
                      scores: { ...prev.scores, [subjectId]: sheet },
                    }))
                  }
                  onApplyClassBundle={handleApplyClassBundle}
                  onRequestGoogleSignIn={handleSignInWorkspace}
                  onNotify={notify}
                />
              )}
              {activeModule === 'katrol' && (
                <KatrolView
                  activeClass={activeClass}
                  onUpdateScoreSheet={(subjectId: string, sheet: SubjectScoreSheet) =>
                    updateActiveClass((prev) => ({
                      ...prev,
                      scores: { ...prev.scores, [subjectId]: sheet },
                    }))
                  }
                  onNotify={notify}
                />
              )}
              {activeModule === 'erapor' && (
                <ERaporView
                  activeClass={activeClass}
                  onUpdateScoreSheet={(subjectId: string, sheet: SubjectScoreSheet) =>
                    updateActiveClass((prev) => ({
                      ...prev,
                      scores: { ...prev.scores, [subjectId]: sheet },
                    }))
                  }
                  onNotify={notify}
                />
              )}
              {activeModule === 'analysis' && (
                <AnalysisView activeClass={activeClass} theme={theme} />
              )}
              {activeModule === 'attendance' && (
                <AttendanceView
                  activeClass={activeClass}
                  onUpdateStudents={(students: Student[]) =>
                    updateActiveClass((prev) => ({ ...prev, students }))
                  }
                  onNotify={notify}
                />
              )}
              {activeModule === 'groups' && (
                <GroupFormationView activeClass={activeClass} onNotify={notify} />
              )}
              {activeModule === 'turns' && (
                <TurnPickerView
                  activeClass={activeClass}
                  timers={timers}
                  onNavigate={setActiveModule}
                  onNotify={notify}
                />
              )}
              {activeModule === 'kisikisi' && (
                <KisiKisiView activeClass={activeClass} onNotify={notify} />
              )}
              {activeModule === 'timer' && <TimerStopwatchView timers={timers} />}
              {activeModule === 'assistant' && (
                <AssistantView activeClass={activeClass} onNotify={notify} />
              )}
              {activeModule === 'reports' && (
                <ReportsView
                  activeClass={activeClass}
                  userEmail={session.workspaceEmail ?? null}
                  canUseGoogleWorkspace={isAdmin}
                  templateStore={raporTemplates}
                  onUpdateTemplateStore={updateTemplateStore}
                  onApplyClassBundle={handleApplyClassBundle}
                  onRequestGoogleSignIn={handleSignInWorkspace}
                  onNotify={notify}
                />
              )}
              {activeModule === 'settings' && (
                <SettingsView
                  activeClass={activeClass}
                  allClasses={classes}
                  raporTemplates={raporTemplates}
                  user={session.user}
                  userRole={session.role}
                  username={session.username}
                  hasWorkspaceToken={session.hasWorkspaceToken}
                  workspaceEmail={session.workspaceEmail}
                  cloudSyncStatus={cloudSyncStatus}
                  theme={theme}
                  onSetTheme={setTheme}
                  onUpdateClassMeta={(meta: ClassMetadata) =>
                    updateActiveClass((prev) => ({ ...prev, meta }))
                  }
                  onApplyClassBundle={handleApplyClassBundle}
                  onRestoreBackup={handleRestoreBackup}
                  onRequestCloneClass={() => setShowCloneClassModal(true)}
                  onRequestClearClass={() => setShowClearConfirm(true)}
                  onRequestDeleteClass={() => setShowDeleteClassConfirm(true)}
                  onRequestGoogleSignIn={handleSignInWorkspace}
                  onDisconnectGoogleWorkspace={handleDisconnectGoogleWorkspace}
                  onChangePassword={handleChangePassword}
                  onManualCloudSync={handleManualCloudSync}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Create New Class Modal launched from Admin Portal */}
      {isAdmin && showCreateClassModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="portal-new-class-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreateClassModal(false);
          }}
        >
          <div className="w-full max-w-md bg-white dark:bg-[#111A2E] text-slate-900 dark:text-slate-100 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <h2
                id="portal-new-class-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100"
              >
                Tambah Kelas / Rombel Baru
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateClassModal(false)}
                aria-label="Tutup dialog"
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = modalClassName.trim();
                if (!trimmed) return;
                handleCreateClass(trimmed, modalClassPhase);
                setModalClassName('');
                setShowCreateClassModal(false);
              }}
              className="p-6 space-y-4"
            >
              <div>
                <label
                  htmlFor="portal-new-class-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Nama Kelas / Rombel
                </label>
                <input
                  id="portal-new-class-name"
                  type="text"
                  required
                  value={modalClassName}
                  onChange={(e) => setModalClassName(e.target.value)}
                  placeholder="Contoh: Kelas V-A"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label
                  htmlFor="portal-new-class-phase"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Fase Kurikulum Merdeka
                </label>
                <select
                  id="portal-new-class-phase"
                  value={modalClassPhase}
                  onChange={(e) => setModalClassPhase(e.target.value as Phase)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="Fase A">Fase A (Kelas I – II)</option>
                  <option value="Fase B">Fase B (Kelas III – IV)</option>
                  <option value="Fase C">Fase C (Kelas V – VI)</option>
                </select>
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCreateClassModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                >
                  Buat Kelas
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isAdmin && activeClass && (
        <>
          <CloneClassModal
            open={showCloneClassModal}
            sourceClass={activeClass}
            onConfirmClone={handleConfirmCloneClass}
            onClose={() => setShowCloneClassModal(false)}
          />

          <ConfirmDialog
            open={showClearConfirm}
            title={`Kosongkan ${activeClass.meta.name}?`}
            description="Tindakan ini akan menghapus seluruh daftar siswa, mata pelajaran, nilai, dan catatan absensi pada kelas aktif ini untuk memulai rombel baru. Identitas sekolah tetap dipertahankan."
            confirmLabel="Ya, Kosongkan Kelas"
            onConfirm={handleConfirmClearClass}
            onCancel={() => setShowClearConfirm(false)}
          />

          <ConfirmDialog
            open={showDeleteClassConfirm}
            title={`Hapus Permanen ${activeClass.meta.name}?`}
            description="Seluruh data kelas ini akan dihapus dari perangkat dan database cloud. Tindakan ini tidak dapat dibatalkan."
            confirmLabel="Ya, Hapus Kelas"
            onConfirm={handleConfirmDeleteClass}
            onCancel={() => setShowDeleteClassConfirm(false)}
          />
        </>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <NilaiBaikWorkspace />
    </ErrorBoundary>
  );
}
