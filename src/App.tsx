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
  deleteClassFromCloudSQL,
  deleteClassFromFirestore,
  fetchClassesFromCloudSQL,
  fetchRaporTemplatesFromCloudSQL,
  loadClassesFromFirestore,
  signInWithGoogleWorkspace,
  signOutGoogle,
  subscribeAuth,
  syncClassBundleToFirestore,
  syncClassesToCloudSQL,
  syncRaporTemplatesToCloudSQL,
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
      normalizedScores[subjId] = {
        ...sheet,
        subjectId: sheet.subjectId || subjId,
        gradesByStudent: cleanGrades,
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

  // Rapor template store (persisted to IndexedDB + synced to Cloud SQL)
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
  const syncTimeoutRef = useRef<number | null>(null);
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

  // Boot: test Firestore connection + load IndexedDB (workspace + rapor templates)
  useEffect(() => {
    testFirestoreConnection();
    let cancelled = false;
    (async () => {
      const [saved, savedTemplates] = await Promise.all([
        loadWorkspaceFromIndexedDB(),
        loadRaporTemplateStore(),
      ]);
      if (cancelled) return;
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
    });
    return unsubscribe;
  }, []);

  const activeClass =
    classes.find((c) => c.meta.id === activeClassId) ?? classes[0] ?? null;

  // Debounced dual-cloud sync (Cloud SQL + Firestore) for active class when signed in
  const scheduleCloudSync = useCallback(
    (bundleToSync: ClassBundle) => {
      if (!user) return;
      if (syncTimeoutRef.current) {
        window.clearTimeout(syncTimeoutRef.current);
      }
      syncTimeoutRef.current = window.setTimeout(async () => {
        try {
          setIsSyncing(true);
          await Promise.allSettled([
            syncClassBundleToFirestore(user.uid, bundleToSync),
            syncClassesToCloudSQL([bundleToSync]),
          ]);
        } catch (err) {
          console.error('Auto cloud sync error:', err);
        } finally {
          setIsSyncing(false);
        }
      }, 1500);
    },
    [user]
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
    try {
      const { user: signedUser, accessToken } = await signInWithGoogleWorkspace();
      setUser(signedUser);

      // Load classes + rapor templates from Cloud SQL & Firestore
      setIsSyncing(true);
      const [sqlRes, firestoreRes, sqlTplRes] = await Promise.allSettled([
        fetchClassesFromCloudSQL(),
        loadClassesFromFirestore(signedUser.uid),
        fetchRaporTemplatesFromCloudSQL(),
      ]);

      const sqlClasses = sqlRes.status === 'fulfilled' ? sqlRes.value : [];
      const firestoreClasses = firestoreRes.status === 'fulfilled' ? firestoreRes.value : [];
      const remoteMerged = mergeClassBundles([sqlClasses, firestoreClasses]);

      // Merge rapor templates if remote exists
      const remoteTpl = sqlTplRes.status === 'fulfilled' ? sqlTplRes.value : null;
      const currentTpl = templatesRef.current;
      let mergedTplStore: RaporTemplateStore = currentTpl;
      if (remoteTpl && Array.isArray(remoteTpl.customTemplates)) {
        const byId = new Map<string, RaporTemplateConfig>();
        for (const t of currentTpl.customTemplates) byId.set(t.id, t);
        for (const t of remoteTpl.customTemplates) {
          byId.set(t.id, normalizeRaporTemplate(t as unknown as Record<string, unknown>));
        }
        mergedTplStore = {
          activeTemplateId:
            remoteTpl.activeTemplateId || currentTpl.activeTemplateId,
          customTemplates: Array.from(byId.values()),
        };
        setRaporTemplates(mergedTplStore);
      }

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
        await Promise.allSettled([
          syncClassesToCloudSQL(merged),
          syncRaporTemplatesToCloudSQL(mergedTplStore),
          ...merged.map((b) => syncClassBundleToFirestore(signedUser.uid, b)),
        ]);
        notify(
          'success',
          `Terhubung sebagai ${signedUser.displayName || signedUser.email}. Data cloud dimuat.`
        );
      } else {
        const localClasses = classesRef.current;
        await Promise.allSettled([
          syncClassesToCloudSQL(localClasses),
          syncRaporTemplatesToCloudSQL(mergedTplStore),
          ...localClasses.map((b) => syncClassBundleToFirestore(signedUser.uid, b)),
        ]);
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
      setIsLoggingIn(false);
      setIsSyncing(false);
    }
  }, [notify]);

  const handleSignOut = async () => {
    if (syncTimeoutRef.current) {
      window.clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = null;
    }
    await signOutGoogle();
    setUser(null);
    notify(
      'info',
      'Anda telah keluar dari akun Google. Data tetap tersimpan lokal di browser.'
    );
  };

  const handleManualSync = async () => {
    if (!user || !activeClass) return;
    setIsSyncing(true);
    try {
      const results = await Promise.allSettled([
        syncClassBundleToFirestore(user.uid, activeClass),
        syncClassesToCloudSQL([activeClass]),
      ]);
      const anySuccess = results.some((r) => r.status === 'fulfilled');
      if (!anySuccess) {
        throw new Error('Gagal menyinkronkan kelas ke database cloud.');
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
    setIsSyncing(true);
    try {
      await Promise.allSettled([
        syncClassesToCloudSQL(classes),
        syncRaporTemplatesToCloudSQL(raporTemplates),
        ...classes.map((b) => syncClassBundleToFirestore(user.uid, b)),
      ]);
      notify('success', `${classes.length} kelas & template rapor berhasil disinkronkan ke Cloud.`);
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
      const [sqlRes, fsRes, tplRes] = await Promise.allSettled([
        fetchClassesFromCloudSQL(),
        loadClassesFromFirestore(user.uid),
        fetchRaporTemplatesFromCloudSQL(),
      ]);
      const sqlClasses = sqlRes.status === 'fulfilled' ? sqlRes.value : [];
      const fsClasses = fsRes.status === 'fulfilled' ? fsRes.value : [];
      const merged = mergeClassBundles([sqlClasses, fsClasses]);
      if (tplRes.status === 'fulfilled' && tplRes.value) {
        setRaporTemplates({
          activeTemplateId:
            tplRes.value.activeTemplateId ||
            PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id,
          customTemplates: Array.isArray(tplRes.value.customTemplates)
            ? tplRes.value.customTemplates.map((t) =>
                normalizeRaporTemplate(t as unknown as Record<string, unknown>)
              )
            : [],
        });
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
      Promise.allSettled([
        syncClassBundleToFirestore(user.uid, newBundle),
        syncClassesToCloudSQL([newBundle]),
      ]).catch((err) => console.error('Create class cloud sync error:', err));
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
    const remaining = classes.filter((c) => c.meta.id !== targetId);
    setClasses(remaining);
    setActiveClassId(remaining[0].meta.id);
    setShowDeleteClassConfirm(false);
    if (user) {
      await Promise.allSettled([
        deleteClassFromFirestore(user.uid, targetId),
        deleteClassFromCloudSQL(targetId),
      ]);
    }
    notify('info', `Kelas "${targetName}" telah dihapus.`);
  };

  const handleConfirmCloneClass = (cloned: ClassBundle) => {
    setClasses((prev) => [...prev, cloned]);
    setActiveClassId(cloned.meta.id);
    setActiveModule('dashboard');
    if (user) {
      Promise.allSettled([
        syncClassBundleToFirestore(user.uid, cloned),
        syncClassesToCloudSQL([cloned]),
      ]).catch((err) => console.error('Clone class cloud sync error:', err));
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
          void syncRaporTemplatesToCloudSQL(next).catch((err) =>
            console.error('Template Cloud SQL sync error:', err)
          );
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
      Promise.allSettled([
        syncClassesToCloudSQL(sanitizedClasses),
        syncRaporTemplatesToCloudSQL(nextTplStore),
        ...sanitizedClasses.map((bundle) => syncClassBundleToFirestore(user.uid, bundle)),
      ]).catch((err) => console.error('Sync after restore failed:', err));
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
                    nextScores[subjId] = {
                      ...sheet,
                      gradesByStudent: nextGrades,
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
            <ERaporView activeClass={activeClass} onNotify={notify} />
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
