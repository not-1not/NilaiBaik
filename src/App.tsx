import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { ConfirmDialog } from './components/common/ConfirmDialog';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ToastContainer, type ToastItem } from './components/common/Toast';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { AnalysisView } from './components/modules/AnalysisView';
import { AssistantView } from './components/modules/AssistantView';
import { AttendanceView } from './components/modules/AttendanceView';
import { DashboardView } from './components/modules/DashboardView';
import { ERaporView } from './components/modules/ERaporView';
import { GradesView } from './components/modules/GradesView';
import { GroupFormationView } from './components/modules/GroupFormationView';
import { KatrolView } from './components/modules/KatrolView';
import { KisiKisiView } from './components/modules/KisiKisiView';
import { CloneClassModal } from './components/modules/CloneClassModal';
import { ReportsView } from './components/modules/ReportsView';
import { SettingsView } from './components/modules/SettingsView';
import { StudentsView } from './components/modules/StudentsView';
import { SubjectsView } from './components/modules/SubjectsView';
import { TimerStopwatchView } from './components/modules/TimerStopwatchView';
import { TurnPickerView } from './components/modules/TurnPickerView';
import { createEmptyClassBundle, createSeedClassBundle } from './data/seedData';
import { useClassroomTimers } from './hooks/useClassroomTimers';
import { useTheme } from './hooks/useTheme';
import { formatCountdownMs } from './utils/timerUtils';
import {
  DEFAULT_KATROL_FINAL,
  DEFAULT_KATROL_QUICK,
} from './utils/calculations';
import {
  deleteClassFromCloudSQL,
  deleteClassFromFirestore,
  ensureUserDocs,
  fetchClassesFromCloudSQL,
  fetchRaporTemplatesFromCloudSQL,
  fetchServerHealth,
  loadClassesFromFirestore,
  loadRaporTemplatesFromFirestore,
  signInWithGoogleWorkspace,
  signOutGoogle,
  subscribeAuth,
  syncClassBundleToFirestore,
  syncClassesToCloudSQL,
  syncRaporTemplatesToCloudSQL,
  syncRaporTemplatesToFirestore,
  testFirestoreConnection,
} from './services/firebase';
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
  RaporTemplateConfig,
  RaporTemplateStore,
  Student,
  Subject,
  SubjectScoreSheet,
  WorkspaceBackupPayload,
} from './types/nilai';
import {
  BUILTIN_RAPOR_TEMPLATES,
  normalizeRaporTemplate,
  PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI,
} from './utils/raporTemplates';

function mergeClassBundles(lists: ClassBundle[][]): ClassBundle[] {
  const byId = new Map<string, ClassBundle>();
  for (const list of lists) {
    for (const bundle of list) {
      if (!bundle?.meta?.id) continue;
      const existing = byId.get(bundle.meta.id);
      if (!existing) {
        byId.set(bundle.meta.id, bundle);
      } else {
        const tA = new Date(existing.meta.updatedAt || 0).getTime();
        const tB = new Date(bundle.meta.updatedAt || 0).getTime();
        if (tB >= tA) {
          byId.set(bundle.meta.id, bundle);
        }
      }
    }
  }
  return Array.from(byId.values());
}

function normalizeRestoredClassBundle(raw: unknown): ClassBundle | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<ClassBundle>;
  if (!candidate.meta || typeof candidate.meta.id !== 'string' || !candidate.meta.id.trim()) {
    return null;
  }

  const template = createEmptyClassBundle({
    name: candidate.meta.name || 'Kelas',
    phase:
      candidate.meta.phase === 'Fase A' ||
      candidate.meta.phase === 'Fase B' ||
      candidate.meta.phase === 'Fase C'
        ? candidate.meta.phase
        : 'Fase C',
    schoolName: candidate.meta.schoolIdentity?.schoolName,
  });

  const normalizedStudents: Student[] = Array.isArray(candidate.students)
    ? candidate.students
        .filter((s): s is Student => Boolean(s && typeof s.id === 'string' && s.id.trim()))
        .map((s, idx) => ({
          id: s.id,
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
        }))
    : [];

  const normalizedSubjects: Subject[] = Array.isArray(candidate.subjects)
    ? candidate.subjects
        .filter((sub): sub is Subject => Boolean(sub && typeof sub.id === 'string' && sub.id.trim()))
        .map((sub, idx) => {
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
            id: sub.id,
            orderIndex: typeof sub.orderIndex === 'number' ? sub.orderIndex : idx,
            name: String(sub.name || `Mapel ${idx + 1}`),
            kktp: Number.isFinite(sub.kktp) ? Math.max(0, Math.min(100, sub.kktp)) : 75,
            nhColumns: cols,
          };
        })
    : [];

  const normalizedScores: Record<string, SubjectScoreSheet> = {};
  if (candidate.scores && typeof candidate.scores === 'object') {
    for (const [subjId, sheet] of Object.entries(candidate.scores)) {
      if (!sheet || typeof sheet !== 'object') continue;
      const cleanGrades: SubjectScoreSheet['gradesByStudent'] = {};
      for (const [stuId, entry] of Object.entries(sheet.gradesByStudent ?? {})) {
        if (!entry || typeof entry !== 'object') continue;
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
        for (const [stuId, descText] of Object.entries(sheet.eraporDescriptions)) {
          if (typeof descText === 'string' && descText.trim()) {
            cleanDescriptions[stuId] = descText.trim();
          }
        }
      }
      const subjectKktp =
        normalizedSubjects.find((sub) => sub.id === subjId)?.kktp ?? 75;
      normalizedScores[subjId] = {
        ...sheet,
        subjectId: sheet.subjectId || subjId,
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

function mergeTemplateStores(
  stores: (RaporTemplateStore | null | undefined)[]
): RaporTemplateStore | null {
  const valid = stores.filter(
    (s): s is RaporTemplateStore => Boolean(s && Array.isArray(s.customTemplates))
  );
  if (valid.length === 0) return null;

  const byId = new Map<string, RaporTemplateConfig>();
  let activeId = '';
  for (const st of valid) {
    if (st.activeTemplateId) activeId = st.activeTemplateId;
    for (const rawTpl of st.customTemplates) {
      const normalized = normalizeRaporTemplate(
        rawTpl as unknown as Record<string, unknown>
      );
      const existing = byId.get(normalized.id);
      if (!existing) {
        byId.set(normalized.id, normalized);
      } else {
        const tA = new Date(existing.updatedAt || 0).getTime();
        const tB = new Date(normalized.updatedAt || 0).getTime();
        if (tB >= tA) {
          byId.set(normalized.id, normalized);
        }
      }
    }
  }

  const customTemplates = Array.from(byId.values());
  const validIds = new Set([
    ...BUILTIN_RAPOR_TEMPLATES.map((t) => t.id),
    ...customTemplates.map((t) => t.id),
  ]);

  return {
    activeTemplateId: validIds.has(activeId)
      ? activeId
      : PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id,
    customTemplates,
  };
}

function NilaiBaikWorkspace() {
  const [classes, setClasses] = useState<ClassBundle[]>([]);
  const [activeClassId, setActiveClassId] = useState<string>('');
  const [activeModule, setActiveModule] = useState<AppModuleId>('dashboard');
  const [isLoaded, setIsLoaded] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Auth & Cloud Sync state
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [sqlConfigured, setSqlConfigured] = useState(false);
  const [healthChecked, setHealthChecked] = useState(false);

  // Rapor template store (persisted to IndexedDB + synced to Firestore / Cloud SQL)
  const [raporTemplates, setRaporTemplates] = useState<RaporTemplateStore>({
    activeTemplateId: PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id,
    customTemplates: [],
  });
  const [templatesLoaded, setTemplatesLoaded] = useState(false);

  // Confirm & Clone dialogs
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showDeleteClassConfirm, setShowDeleteClassConfirm] = useState(false);
  const [showCloneClassModal, setShowCloneClassModal] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const syncTimersByClassRef = useRef<Map<string, number>>(new Map());
  const pendingSyncBundlesRef = useRef<Map<string, ClassBundle>>(new Map());
  const sqlConfiguredRef = useRef(false);
  sqlConfiguredRef.current = sqlConfigured;
  const hydratedRemoteUidRef = useRef<string | null>(null);
  const handleSignInActiveRef = useRef(false);
  const classesRef = useRef<ClassBundle[]>([]);
  classesRef.current = classes;
  const templatesRef = useRef<RaporTemplateStore>(raporTemplates);
  templatesRef.current = raporTemplates;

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

  // Boot: check server health + load IndexedDB (workspace + rapor templates)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [health, saved, savedTemplates] = await Promise.all([
        fetchServerHealth(),
        loadWorkspaceFromIndexedDB(),
        loadRaporTemplateStore(),
      ]);
      if (cancelled) return;
      setSqlConfigured(health.sqlConfigured);
      setHealthChecked(true);

      if (saved && saved.initialized && saved.classes.length > 0) {
        setClasses(saved.classes);
        const validActive = saved.classes.some(
          (c) => c.meta.id === saved.activeClassId
        )
          ? saved.activeClassId
          : saved.classes[0].meta.id;
        setActiveClassId(validActive);
      } else {
        const seed = createSeedClassBundle();
        setClasses([seed]);
        setActiveClassId(seed.meta.id);
        await saveWorkspaceToIndexedDB({
          activeClassId: seed.meta.id,
          classes: [seed],
          initialized: true,
        });
      }
      if (savedTemplates) {
        setRaporTemplates({
          activeTemplateId:
            savedTemplates.activeTemplateId ||
            PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id,
          customTemplates: Array.isArray(savedTemplates.customTemplates)
            ? savedTemplates.customTemplates.map((t) =>
                normalizeRaporTemplate(t as unknown as Record<string, unknown>)
              )
            : [],
        });
      }
      setTemplatesLoaded(true);
      setIsLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist every state change to IndexedDB immediately
  useEffect(() => {
    if (!isLoaded || classes.length === 0) return;
    saveWorkspaceToIndexedDB({
      activeClassId,
      classes,
      initialized: true,
    });
  }, [isLoaded, activeClassId, classes]);

  useEffect(() => {
    if (!templatesLoaded) return;
    void saveRaporTemplateStore(raporTemplates);
  }, [templatesLoaded, raporTemplates]);

  // Subscribe to Firebase Auth changes
  useEffect(() => {
    const unsubscribe = subscribeAuth((nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        hydratedRemoteUidRef.current = null;
      }
    });
    return unsubscribe;
  }, []);

  const syncAllBackends = useCallback(
    async (
      uid: string,
      bundles: ClassBundle[],
      templateStore?: RaporTemplateStore
    ): Promise<{ firestoreOk: boolean; sqlOk: boolean; firestoreError?: unknown }> => {
      const fsTasks: Promise<unknown>[] = bundles.map((b) =>
        syncClassBundleToFirestore(uid, b)
      );
      if (templateStore) {
        fsTasks.push(syncRaporTemplatesToFirestore(uid, templateStore));
      }

      const fsPromise = Promise.allSettled(fsTasks);
      const sqlTasks: Promise<unknown>[] = [];
      if (sqlConfiguredRef.current) {
        if (bundles.length > 0) sqlTasks.push(syncClassesToCloudSQL(bundles));
        if (templateStore) sqlTasks.push(syncRaporTemplatesToCloudSQL(templateStore));
      }
      const sqlPromise = Promise.allSettled(sqlTasks);

      const [fsResults, sqlResults] = await Promise.all([fsPromise, sqlPromise]);
      const firstFsFailure = fsResults.find((r) => r.status === 'rejected');
      const firestoreOk = !firstFsFailure;
      const sqlOk =
        sqlTasks.length === 0 || sqlResults.every((r) => r.status === 'fulfilled');

      return {
        firestoreOk,
        sqlOk,
        firestoreError:
          firstFsFailure && firstFsFailure.status === 'rejected'
            ? firstFsFailure.reason
            : undefined,
      };
    },
    []
  );

  // Hydrate cloud state automatically when a persisted Google session is restored on load
  useEffect(() => {
    if (
      !isLoaded ||
      !healthChecked ||
      !user ||
      handleSignInActiveRef.current ||
      hydratedRemoteUidRef.current === user.uid
    ) {
      return;
    }

    let cancelled = false;
    hydratedRemoteUidRef.current = user.uid;

    (async () => {
      try {
        setIsSyncing(true);
        void testFirestoreConnection();
        await ensureUserDocs(user);

        const useSql = sqlConfiguredRef.current;
        const [fsClassesRes, fsTplRes, sqlClassesRes, sqlTplRes] =
          await Promise.allSettled([
            loadClassesFromFirestore(user.uid),
            loadRaporTemplatesFromFirestore(user.uid),
            useSql ? fetchClassesFromCloudSQL() : Promise.resolve([]),
            useSql ? fetchRaporTemplatesFromCloudSQL() : Promise.resolve(null),
          ]);
        if (cancelled) return;

        const fsClasses = fsClassesRes.status === 'fulfilled' ? fsClassesRes.value : [];
        const sqlClasses =
          useSql && sqlClassesRes.status === 'fulfilled' ? sqlClassesRes.value : [];
        const remoteMerged = mergeClassBundles([sqlClasses, fsClasses]);

        const mergedTpl = mergeTemplateStores([
          templatesRef.current,
          fsTplRes.status === 'fulfilled' ? fsTplRes.value : null,
          useSql && sqlTplRes.status === 'fulfilled' ? sqlTplRes.value : null,
        ]);
        if (mergedTpl) {
          setRaporTemplates(mergedTpl);
        }

        if (remoteMerged.length > 0) {
          const localClasses = classesRef.current;
          const remoteIds = new Set(remoteMerged.map((c) => c.meta.id));
          const localOnly = localClasses.filter(
            (c) => !remoteIds.has(c.meta.id) && c.meta.id !== 'kelas_5a_contoh'
          );
          const merged = mergeClassBundles([
            [...remoteMerged, ...localOnly],
            localClasses.filter((c) => remoteIds.has(c.meta.id)),
          ]);
          setClasses(merged);
          setActiveClassId((prev) =>
            merged.some((c) => c.meta.id === prev) ? prev : merged[0].meta.id
          );
        }
      } catch (err) {
        console.warn('Persisted session cloud hydration warning:', err);
      } finally {
        if (!cancelled) {
          setIsSyncing(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isLoaded, healthChecked, user]);

  const activeClass =
    classes.find((c) => c.meta.id === activeClassId) ?? classes[0] ?? null;

  // Debounced per-class cloud sync when signed in
  const scheduleCloudSync = useCallback(
    (bundleToSync: ClassBundle) => {
      if (!user) return;
      const targetClassId = bundleToSync.meta.id;
      const existingTimer = syncTimersByClassRef.current.get(targetClassId);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }
      pendingSyncBundlesRef.current.set(targetClassId, bundleToSync);

      const timerId = window.setTimeout(async () => {
        syncTimersByClassRef.current.delete(targetClassId);
        const latestBundle =
          pendingSyncBundlesRef.current.get(targetClassId) ?? bundleToSync;
        pendingSyncBundlesRef.current.delete(targetClassId);
        try {
          setIsSyncing(true);
          const res = await syncAllBackends(user.uid, [latestBundle]);
          if (!res.firestoreOk && res.firestoreError) {
            console.error('Auto Firestore sync error:', res.firestoreError);
          }
        } catch (err) {
          console.error('Auto cloud sync error:', err);
        } finally {
          setIsSyncing(false);
        }
      }, 1500);

      syncTimersByClassRef.current.set(targetClassId, timerId);
    },
    [user, syncAllBackends]
  );

  const updateActiveClass = useCallback(
    (updater: (prev: ClassBundle) => ClassBundle) => {
      setClasses((prevClasses) => {
        let updatedBundle: ClassBundle | null = null;
        const nextClasses = prevClasses.map((c) => {
          if (c.meta.id !== activeClassId) return c;
          const next = updater(c);
          updatedBundle = {
            ...next,
            meta: {
              ...next.meta,
              updatedAt: new Date().toISOString(),
            },
          };
          return updatedBundle;
        });
        if (updatedBundle) {
          scheduleCloudSync(updatedBundle);
        }
        return nextClasses;
      });
    },
    [activeClassId, scheduleCloudSync]
  );

  const handleApplyClassBundle = useCallback(
    (nextBundle: ClassBundle) => {
      updateActiveClass(() => nextBundle);
    },
    [updateActiveClass]
  );

  const handleSignIn = useCallback(async (): Promise<string | null> => {
    setIsLoggingIn(true);
    handleSignInActiveRef.current = true;
    try {
      const { user: signedUser, accessToken } = await signInWithGoogleWorkspace();
      hydratedRemoteUidRef.current = signedUser.uid;
      setUser(signedUser);

      // Load classes + rapor templates from Firestore (and Cloud SQL if configured)
      setIsSyncing(true);
      const useSql = sqlConfiguredRef.current;
      const [sqlRes, firestoreRes, fsTplRes, sqlTplRes] = await Promise.allSettled([
        useSql ? fetchClassesFromCloudSQL() : Promise.resolve([]),
        loadClassesFromFirestore(signedUser.uid),
        loadRaporTemplatesFromFirestore(signedUser.uid),
        useSql ? fetchRaporTemplatesFromCloudSQL() : Promise.resolve(null),
      ]);

      const sqlClasses = useSql && sqlRes.status === 'fulfilled' ? sqlRes.value : [];
      const firestoreClasses =
        firestoreRes.status === 'fulfilled' ? firestoreRes.value : [];
      const remoteMerged = mergeClassBundles([sqlClasses, firestoreClasses]);

      const mergedTplStore =
        mergeTemplateStores([
          templatesRef.current,
          fsTplRes.status === 'fulfilled' ? fsTplRes.value : null,
          useSql && sqlTplRes.status === 'fulfilled' ? sqlTplRes.value : null,
        ]) ?? templatesRef.current;
      setRaporTemplates(mergedTplStore);

      if (remoteMerged.length > 0) {
        const localClasses = classesRef.current;
        const remoteIds = new Set(remoteMerged.map((c) => c.meta.id));
        const localOnly = localClasses.filter(
          (c) => !remoteIds.has(c.meta.id) && c.meta.id !== 'kelas_5a_contoh'
        );
        const merged = [...remoteMerged, ...localOnly];
        setClasses(merged);
        setActiveClassId((prev) =>
          merged.some((c) => c.meta.id === prev) ? prev : merged[0].meta.id
        );
        await syncAllBackends(signedUser.uid, merged, mergedTplStore);
        notify(
          'success',
          `Terhubung sebagai ${signedUser.displayName || signedUser.email}. Data cloud dimuat.`
        );
      } else {
        const localClasses = classesRef.current;
        await syncAllBackends(signedUser.uid, localClasses, mergedTplStore);
        notify(
          'success',
          `Terhubung sebagai ${signedUser.displayName || signedUser.email}. Data lokal disinkronkan ke cloud.`
        );
      }
      return accessToken;
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Login Google dibatalkan atau gagal.'
      );
      return null;
    } finally {
      handleSignInActiveRef.current = false;
      setIsLoggingIn(false);
      setIsSyncing(false);
    }
  }, [notify, syncAllBackends]);

  const handleSignOut = async () => {
    for (const timerId of syncTimersByClassRef.current.values()) {
      window.clearTimeout(timerId);
    }
    syncTimersByClassRef.current.clear();

    const pendingBundles = Array.from(pendingSyncBundlesRef.current.values());
    pendingSyncBundlesRef.current.clear();

    if (user && pendingBundles.length > 0) {
      try {
        await syncAllBackends(user.uid, pendingBundles);
      } catch (err) {
        console.warn('Flush pending sync on sign-out failed:', err);
      }
    }

    await signOutGoogle();
    hydratedRemoteUidRef.current = null;
    setUser(null);
    notify(
      'info',
      'Anda telah keluar dari akun Google. Data tetap tersimpan lokal di browser.'
    );
  };

  const handleManualSync = async () => {
    if (!user || !activeClass) return;
    const pendingTimer = syncTimersByClassRef.current.get(activeClass.meta.id);
    if (pendingTimer !== undefined) {
      window.clearTimeout(pendingTimer);
      syncTimersByClassRef.current.delete(activeClass.meta.id);
    }
    pendingSyncBundlesRef.current.delete(activeClass.meta.id);

    setIsSyncing(true);
    try {
      const res = await syncAllBackends(user.uid, [activeClass]);
      if (!res.firestoreOk) {
        throw res.firestoreError instanceof Error
          ? res.firestoreError
          : new Error('Gagal menyinkronkan kelas ke database Firestore.');
      }
      if (!res.sqlOk && sqlConfiguredRef.current) {
        notify(
          'info',
          `Kelas ${activeClass.meta.name} tersimpan ke Firestore (Cloud SQL sedang tidak terjangkau).`
        );
        return;
      }
      notify('success', `Kelas ${activeClass.meta.name} berhasil disinkronkan ke Cloud.`);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Gagal menyinkronkan data ke Cloud.'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleManualSyncAll = async () => {
    if (!user || classes.length === 0) return;
    for (const timerId of syncTimersByClassRef.current.values()) {
      window.clearTimeout(timerId);
    }
    syncTimersByClassRef.current.clear();
    pendingSyncBundlesRef.current.clear();

    setIsSyncing(true);
    try {
      const res = await syncAllBackends(user.uid, classes, raporTemplates);
      if (!res.firestoreOk) {
        throw res.firestoreError instanceof Error
          ? res.firestoreError
          : new Error('Gagal menyinkronkan seluruh kelas ke Firestore.');
      }
      if (!res.sqlOk && sqlConfiguredRef.current) {
        notify(
          'info',
          `${classes.length} kelas & template tersinkron ke Firestore (Cloud SQL gagal dijangkau).`
        );
        return;
      }
      notify(
        'success',
        `${classes.length} kelas & template rapor berhasil disinkronkan ke Cloud.`
      );
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Gagal menyinkronkan seluruh kelas.'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePullFromCloudSQL = async () => {
    if (!user) return;
    setIsSyncing(true);
    try {
      const useSql = sqlConfiguredRef.current;
      const [sqlRes, fsRes, fsTplRes, sqlTplRes] = await Promise.allSettled([
        useSql ? fetchClassesFromCloudSQL() : Promise.resolve([]),
        loadClassesFromFirestore(user.uid),
        loadRaporTemplatesFromFirestore(user.uid),
        useSql ? fetchRaporTemplatesFromCloudSQL() : Promise.resolve(null),
      ]);

      const fsFailed = fsRes.status === 'rejected';
      const sqlFailed = useSql && sqlRes.status === 'rejected';
      if (fsFailed && (!useSql || sqlFailed)) {
        throw fsRes.reason instanceof Error
          ? fsRes.reason
          : new Error('Gagal memuat data dari database cloud.');
      }

      const sqlClasses = useSql && sqlRes.status === 'fulfilled' ? sqlRes.value : [];
      const fsClasses = fsRes.status === 'fulfilled' ? fsRes.value : [];
      const merged = mergeClassBundles([sqlClasses, fsClasses]);

      const mergedTpl = mergeTemplateStores([
        fsTplRes.status === 'fulfilled' ? fsTplRes.value : null,
        useSql && sqlTplRes.status === 'fulfilled' ? sqlTplRes.value : null,
      ]);
      if (mergedTpl) {
        setRaporTemplates(mergedTpl);
      }

      if (merged.length === 0) {
        notify('info', 'Belum ada kelas tersimpan di database cloud untuk akun ini.');
        return;
      }
      setClasses(merged);
      setActiveClassId((prev) =>
        merged.some((c) => c.meta.id === prev) ? prev : merged[0].meta.id
      );
      notify('success', `${merged.length} kelas berhasil dimuat dari database cloud.`);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Gagal memuat data dari database cloud.'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleCreateClass = (name: string, phase: Phase) => {
    const schoolTemplate = activeClass?.meta.schoolIdentity;
    const newBundle = createEmptyClassBundle({
      name,
      phase,
      schoolName: schoolTemplate?.schoolName,
    });
    if (schoolTemplate) {
      newBundle.meta.schoolIdentity = { ...schoolTemplate };
    }
    setClasses((prev) => [...prev, newBundle]);
    setActiveClassId(newBundle.meta.id);
    setActiveModule('students');
    if (user) {
      void syncAllBackends(user.uid, [newBundle]).catch((err) =>
        console.error('Create class cloud sync error:', err)
      );
    }
    notify('success', `Kelas "${name}" berhasil dibuat.`);
  };

  const handleConfirmClearClass = () => {
    if (!activeClass) return;
    updateActiveClass((prev) => ({
      ...prev,
      students: [],
      subjects: [],
      scores: {},
    }));
    setShowClearConfirm(false);
    notify('info', `Kelas ${activeClass.meta.name} dikosongkan dan siap diisi ulang.`);
  };

  const handleConfirmDeleteClass = async () => {
    if (!activeClass || classes.length <= 1) return;
    const targetId = activeClass.meta.id;
    const targetName = activeClass.meta.name;

    const pendingTimer = syncTimersByClassRef.current.get(targetId);
    if (pendingTimer !== undefined) {
      window.clearTimeout(pendingTimer);
      syncTimersByClassRef.current.delete(targetId);
    }
    pendingSyncBundlesRef.current.delete(targetId);

    const remaining = classes.filter((c) => c.meta.id !== targetId);
    setClasses(remaining);
    setActiveClassId(remaining[0].meta.id);
    setShowDeleteClassConfirm(false);
    if (user) {
      const delTasks: Promise<unknown>[] = [deleteClassFromFirestore(user.uid, targetId)];
      if (sqlConfiguredRef.current) {
        delTasks.push(deleteClassFromCloudSQL(targetId));
      }
      await Promise.allSettled(delTasks);
    }
    notify('info', `Kelas "${targetName}" telah dihapus.`);
  };

  const handleConfirmCloneClass = (cloned: ClassBundle) => {
    setClasses((prev) => [...prev, cloned]);
    setActiveClassId(cloned.meta.id);
    setActiveModule('dashboard');
    if (user) {
      void syncAllBackends(user.uid, [cloned]).catch((err) =>
        console.error('Clone class cloud sync error:', err)
      );
    }
    notify(
      'success',
      `Rombel "${cloned.meta.name}" (Semester ${cloned.meta.schoolIdentity.semester} · ${cloned.meta.schoolIdentity.academicYear}) berhasil dibuat.`
    );
  };

  const updateTemplateStore = useCallback(
    (updater: (prev: RaporTemplateStore) => RaporTemplateStore) => {
      setRaporTemplates((prev) => {
        const next = updater(prev);
        if (user) {
          void syncRaporTemplatesToFirestore(user.uid, next).catch((err) =>
            console.error('Template Firestore sync error:', err)
          );
          if (sqlConfiguredRef.current) {
            void syncRaporTemplatesToCloudSQL(next).catch((err) =>
              console.error('Template Cloud SQL sync error:', err)
            );
          }
        }
        return next;
      });
    },
    [user]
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

    setClasses(sanitizedClasses);
    const nextActive = sanitizedClasses.some(
      (c) => c.meta.id === payload.activeClassId
    )
      ? payload.activeClassId
      : sanitizedClasses[0].meta.id;
    setActiveClassId(nextActive);

    let nextTplStore = raporTemplates;
    if (payload.raporTemplates && Array.isArray(payload.raporTemplates.customTemplates)) {
      const normalizedCustom = payload.raporTemplates.customTemplates.map((t) =>
        normalizeRaporTemplate(t as unknown as Record<string, unknown>)
      );
      const validIds = new Set([
        ...BUILTIN_RAPOR_TEMPLATES.map((t) => t.id),
        ...normalizedCustom.map((t) => t.id),
      ]);
      nextTplStore = {
        activeTemplateId: validIds.has(payload.raporTemplates.activeTemplateId)
          ? payload.raporTemplates.activeTemplateId
          : PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id,
        customTemplates: normalizedCustom,
      };
      setRaporTemplates(nextTplStore);
    }

    if (user) {
      void syncAllBackends(user.uid, sanitizedClasses, nextTplStore).catch((err) =>
        console.error('Sync after restore failed:', err)
      );
    }
  };

  if (!isLoaded || !activeClass) {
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

  return (
    <div className="min-h-screen flex bg-[#F4F6FA] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <Sidebar
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        classes={classes}
        activeClassId={activeClass.meta.id}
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
          user={user}
          isSyncing={isSyncing}
          isLoggingIn={isLoggingIn}
          sqlConfigured={sqlConfigured}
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
          onNotify={notify}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onManualSync={handleManualSync}
        />

        <main className="flex-1 p-4 sm:p-5 lg:p-6 max-w-[1440px] w-full mx-auto">
          {activeModule === 'dashboard' && (
            <DashboardView activeClass={activeClass} theme={theme} onNavigate={setActiveModule} />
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
                      ...(nextDescriptions ? { eraporDescriptions: nextDescriptions } : {}),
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
              userEmail={user?.email ?? null}
              onUpdateScoreSheet={(subjectId: string, sheet: SubjectScoreSheet) =>
                updateActiveClass((prev) => ({
                  ...prev,
                  scores: { ...prev.scores, [subjectId]: sheet },
                }))
              }
              onApplyClassBundle={handleApplyClassBundle}
              onRequestGoogleSignIn={handleSignIn}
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
          {activeModule === 'analysis' && <AnalysisView activeClass={activeClass} theme={theme} />}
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
            <AssistantView
              activeClass={activeClass}
              user={user}
              sqlConfigured={sqlConfigured}
              onNotify={notify}
            />
          )}
          {activeModule === 'reports' && (
            <ReportsView
              activeClass={activeClass}
              userEmail={user?.email ?? null}
              isSignedIn={Boolean(user)}
              templateStore={raporTemplates}
              onUpdateTemplateStore={updateTemplateStore}
              onApplyClassBundle={handleApplyClassBundle}
              onRequestGoogleSignIn={handleSignIn}
              onNotify={notify}
            />
          )}
          {activeModule === 'settings' && (
            <SettingsView
              activeClass={activeClass}
              allClasses={classes}
              raporTemplates={raporTemplates}
              user={user}
              isSyncing={isSyncing}
              sqlConfigured={sqlConfigured}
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
              onRequestGoogleSignIn={handleSignIn}
              onManualSyncAll={handleManualSyncAll}
              onPullFromCloudSQL={handlePullFromCloudSQL}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Clone Class / Next Semester / Next Grade Modal */}
      <CloneClassModal
        open={showCloneClassModal}
        sourceClass={activeClass}
        onConfirmClone={handleConfirmCloneClass}
        onClose={() => setShowCloneClassModal(false)}
      />

      {/* Confirm Clear Class */}
      <ConfirmDialog
        open={showClearConfirm}
        title={`Kosongkan ${activeClass.meta.name}?`}
        description="Tindakan ini akan menghapus seluruh daftar siswa, mata pelajaran, nilai, dan catatan absensi pada kelas aktif ini untuk memulai rombel baru. Identitas sekolah tetap dipertahankan."
        confirmLabel="Ya, Kosongkan Kelas"
        onConfirm={handleConfirmClearClass}
        onCancel={() => setShowClearConfirm(false)}
      />

      {/* Confirm Delete Class */}
      <ConfirmDialog
        open={showDeleteClassConfirm}
        title={`Hapus Permanen ${activeClass.meta.name}?`}
        description="Seluruh data kelas ini akan dihapus dari perangkat dan cloud. Tindakan ini tidak dapat dibatalkan."
        confirmLabel="Ya, Hapus Kelas"
        onConfirm={handleConfirmDeleteClass}
        onCancel={() => setShowDeleteClassConfirm(false)}
      />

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
