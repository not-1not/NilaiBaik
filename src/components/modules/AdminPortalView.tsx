import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  BarChart3,
  Building2,
  CheckCircle2,
  CloudUpload,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  HardDrive,
  ImagePlus,
  KeyRound,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Unlink,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Wand2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AutoDriveBackupController } from '../../hooks/useAutoDriveBackup';
import type { ThemeMode } from '../../hooks/useTheme';
import {
  getWorkspaceAccessToken,
  provisionTeacherAuthAccount,
} from '../../services/firebase';
import {
  backupJsonToGoogleDrive,
  createAllClassesGoogleSheet,
  deleteDriveBackup,
  downloadDriveBackup,
  listDriveBackups,
  listDriveSpreadsheets,
  readAndRestoreAllClassesGoogleSheet,
  updateAllClassesGoogleSheet,
  type DriveFileInfo,
  type SheetExportResult,
} from '../../services/googleWorkspace';
import type {
  ClassBundle,
  RaporTemplateStore,
  SchoolIdentity,
  Semester,
  TeacherAccount,
  WorkspaceBackupPayload,
} from '../../types/nilai';
import {
  buildCrossClassGradeRows,
  computeAdminDashboardSummary,
  type AdminClassMetric,
} from '../../utils/adminAnalytics';
import {
  DEFAULT_ADMIN_USERNAME,
  deriveUsernameFromTeacherAccount,
  isReservedAdminUsername,
  isSyntheticAuthEmail,
  isValidUsername,
  normalizeUsername,
} from '../../utils/workspaceMerge';
import { AutoDriveBackupCard } from '../common/AutoDriveBackupCard';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { GoogleSignInButton } from '../common/GoogleSignInButton';

interface AdminPortalViewProps {
  classes: ClassBundle[];
  activeClassId: string;
  teacherAccounts: TeacherAccount[];
  globalSchoolIdentity: SchoolIdentity;
  raporTemplates: RaporTemplateStore;
  user: User | null;
  adminUsername?: string;
  hasWorkspaceToken?: boolean;
  workspaceEmail?: string | null;
  autoBackup: AutoDriveBackupController;
  cloudSyncStatus: 'idle' | 'local' | 'syncing' | 'synced' | 'error';
  isCloudSyncEnabled?: boolean;
  theme: ThemeMode;
  onOpenClass: (classId: string, targetModule?: 'dashboard' | 'grades' | 'reports') => void;
  onCreateNewClass: () => void;
  onSaveTeacherAccounts: (accounts: TeacherAccount[]) => void;
  onSaveGlobalSchoolIdentity: (
    identity: SchoolIdentity,
    applyToAllClasses: boolean
  ) => void;
  onRestoreBackup: (payload: WorkspaceBackupPayload) => void;
  onRequestGoogleSignIn: () => Promise<string | null>;
  onDisconnectGoogleWorkspace?: () => void;
  onManualCloudSync?: () => Promise<void>;
  onResetFullDatabase?: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

type AdminTab = 'overview' | 'grades' | 'accounts' | 'database';

async function resizeLogoToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal memuat gambar logo sekolah.'));
      el.src = objectUrl;
    });
    const maxDim = 200;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Kanvas browser tidak tersedia.');
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/png', 0.9);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function AdminClassChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: AdminClassMetric }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="bg-white dark:bg-[#111A2E] border border-slate-200/90 dark:border-slate-700 rounded-xl shadow-lg px-3.5 py-2.5 text-xs space-y-1">
      <div className="font-bold text-slate-900 dark:text-slate-100">
        {pt.className} ({pt.phase})
      </div>
      <div className="text-[11px] text-slate-500 dark:text-slate-400">
        Wali: {pt.teacherName} · {pt.studentCount} siswa · {pt.subjectCount} mapel
      </div>
      <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800 tabular-nums">
        <span className="text-slate-500 dark:text-slate-400">Rata-rata Kelas</span>
        <span className="font-mono font-bold text-blue-700 dark:text-blue-400">
          {pt.hasScores ? pt.avgScore.toFixed(1) : 'Belum ada nilai'}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-slate-500 dark:text-slate-400">Ketuntasan KKTP</span>
        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
          {pt.hasScores ? `${pt.kktpPassRatePct}%` : '–'}
        </span>
      </div>
      {pt.hasScores && (
        <div className="flex items-center justify-between gap-3 text-[11px] pt-1 border-t border-slate-100 dark:border-slate-800 tabular-nums">
          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
            {pt.tuntasCells} Tuntas
          </span>
          <span className="text-amber-700 dark:text-amber-300 font-semibold">
            {pt.remedialCells} Remedial
          </span>
        </div>
      )}
    </div>
  );
}

function AdminBandChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: AdminClassMetric }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="bg-white dark:bg-[#111A2E] border border-slate-200/90 dark:border-slate-700 rounded-xl shadow-lg px-3.5 py-2.5 text-xs space-y-1">
      <div className="font-bold text-slate-900 dark:text-slate-100">{pt.className}</div>
      <div className="space-y-0.5 tabular-nums">
        <div className="flex items-center justify-between gap-5">
          <span className="text-emerald-700 dark:text-emerald-400">85 – 100 (Sangat Baik)</span>
          <span className="font-mono font-bold">{pt.band85to100}</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-blue-700 dark:text-blue-400">75 – 84 (Baik)</span>
          <span className="font-mono font-bold">{pt.band75to84}</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-amber-700 dark:text-amber-300">60 – 74 (Cukup)</span>
          <span className="font-mono font-bold">{pt.band60to74}</span>
        </div>
        <div className="flex items-center justify-between gap-5">
          <span className="text-red-600 dark:text-red-400">&lt; 60 (Perlu Bimbingan)</span>
          <span className="font-mono font-bold">{pt.bandBelow60}</span>
        </div>
      </div>
    </div>
  );
}

export function AdminPortalView({
  classes,
  activeClassId,
  teacherAccounts,
  globalSchoolIdentity,
  raporTemplates,
  user: _user,
  adminUsername = DEFAULT_ADMIN_USERNAME,
  hasWorkspaceToken = false,
  workspaceEmail = null,
  autoBackup,
  cloudSyncStatus,
  isCloudSyncEnabled = true,
  theme,
  onOpenClass,
  onCreateNewClass,
  onSaveTeacherAccounts,
  onSaveGlobalSchoolIdentity,
  onRestoreBackup,
  onRequestGoogleSignIn,
  onDisconnectGoogleWorkspace,
  onManualCloudSync,
  onResetFullDatabase,
  onNotify,
}: AdminPortalViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const isDark = theme === 'dark';

  // Cross-class analytics
  const summary = useMemo(() => computeAdminDashboardSummary(classes), [classes]);

  // Cross-class grade filters
  const [filterClassId, setFilterClassId] = useState<string>('all');
  const [filterSubjectName, setFilterSubjectName] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<
    'all' | 'tuntas' | 'remedial' | 'incomplete'
  >('all');
  const [gradeSearch, setGradeSearch] = useState('');

  const crossClassGrades = useMemo(
    () =>
      buildCrossClassGradeRows(classes, {
        classId: filterClassId,
        subjectName: filterSubjectName,
        status: filterStatus,
        searchQuery: gradeSearch,
      }),
    [classes, filterClassId, filterSubjectName, filterStatus, gradeSearch]
  );

  // Teacher Account Form State (Username & Password)
  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  const [teacherName, setTeacherName] = useState('');
  const [teacherUsername, setTeacherUsername] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');
  const [showTeacherPassword, setShowTeacherPassword] = useState(false);
  const [reprovisionCredentials, setReprovisionCredentials] = useState(false);
  const [isSavingTeacher, setIsSavingTeacher] = useState(false);
  const [teacherNip, setTeacherNip] = useState('');
  const [teacherActive, setTeacherActive] = useState(true);
  const [teacherClassIds, setTeacherClassIds] = useState<string[]>([]);
  const [pendingDeleteTeacher, setPendingDeleteTeacher] =
    useState<TeacherAccount | null>(null);

  // Global School Identity Form
  const [identityForm, setIdentityForm] = useState<SchoolIdentity>(globalSchoolIdentity);
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setIdentityForm(globalSchoolIdentity);
  }, [globalSchoolIdentity]);

  // Database Backup / Restore State (JSON + Google Drive & Sheets)
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const [pendingJsonRestore, setPendingJsonRestore] =
    useState<WorkspaceBackupPayload | null>(null);
  const [isDriveBusy, setIsDriveBusy] = useState(false);
  const [isSheetBusy, setIsSheetBusy] = useState(false);
  const [showAllSheetsConfirm, setShowAllSheetsConfirm] = useState(false);
  const [showDriveJsonConfirm, setShowDriveJsonConfirm] = useState(false);
  const [recentAllSheet, setRecentAllSheet] = useState<SheetExportResult | null>(null);
  const [driveFiles, setDriveFiles] = useState<DriveFileInfo[]>([]);
  const [pendingDriveJsonRestore, setPendingDriveJsonRestore] =
    useState<DriveFileInfo | null>(null);
  const [pendingAllSheetsRestore, setPendingAllSheetsRestore] = useState<{
    title: string;
    payload: WorkspaceBackupPayload;
  } | null>(null);
  const [pendingAllSheetsUpdate, setPendingAllSheetsUpdate] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [pendingDriveDelete, setPendingDriveDelete] =
    useState<DriveFileInfo | null>(null);
  const [showResetDbConfirm, setShowResetDbConfirm] = useState(false);
  const [isResettingDb, setIsResettingDb] = useState(false);

  const classNameMap = useMemo(
    () => new Map(classes.map((c) => [c.meta.id, c.meta.name])),
    [classes]
  );

  const resetTeacherForm = () => {
    setEditingTeacherId(null);
    setTeacherName('');
    setTeacherUsername('');
    setTeacherPassword('');
    setShowTeacherPassword(false);
    setReprovisionCredentials(false);
    setTeacherNip('');
    setTeacherActive(true);
    setTeacherClassIds([]);
  };

  const handleEditTeacher = (acc: TeacherAccount) => {
    setEditingTeacherId(acc.id);
    setTeacherName(acc.name);
    setTeacherUsername(deriveUsernameFromTeacherAccount(acc));
    setTeacherPassword('');
    setShowTeacherPassword(false);
    setReprovisionCredentials(false);
    setTeacherNip(acc.nip);
    setTeacherActive(acc.active);
    setTeacherClassIds(acc.assignedClassIds);
  };

  const handleGenerateRandomPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    let generated = '';
    for (let i = 0; i < 8; i += 1) {
      generated += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setTeacherPassword(generated);
    setShowTeacherPassword(true);
  };

  const handleToggleTeacherClass = (classId: string) => {
    setTeacherClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  };

  const handleSubmitTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = teacherName.trim();
    const fallbackDerived = normalizeUsername(cleanedName.replace(/[^a-z0-9]/gi, '.')) || `guru_${Date.now().toString(36)}`;
    const cleanedUsername = normalizeUsername(teacherUsername) || fallbackDerived;
    const cleanedNip = teacherNip.trim();

    if (!cleanedName) {
      onNotify('error', 'Nama guru wajib diisi.');
      return;
    }

    // Local directory mode (when Firebase Auth is paused/archived): save directly without password provisioning
    if (!isCloudSyncEnabled) {
      const now = new Date().toISOString();
      if (editingTeacherId) {
        const next = teacherAccounts.map((a) =>
          a.id === editingTeacherId
            ? {
                ...a,
                name: cleanedName,
                username: cleanedUsername,
                nip: cleanedNip,
                active: teacherActive,
                assignedClassIds: teacherClassIds,
                updatedAt: now,
              }
            : a
        );
        onSaveTeacherAccounts(next);
        onNotify(
          'success',
          `Data wali kelas "${cleanedName}" diperbarui dan ditautkan ke ${teacherClassIds.length} rombel.`
        );
      } else {
        const newAcc: TeacherAccount = {
          id: `guru_${Date.now().toString(36)}`,
          name: cleanedName,
          username: cleanedUsername,
          nip: cleanedNip,
          active: teacherActive,
          assignedClassIds: teacherClassIds,
          updatedAt: now,
        };
        onSaveTeacherAccounts([...teacherAccounts, newAcc]);
        onNotify(
          'success',
          `Wali kelas "${cleanedName}" berhasil ditambahkan ke direktori lokal (${teacherClassIds.length} rombel).`
        );
      }
      resetTeacherForm();
      return;
    }

    const needsAuthProvisioning = !editingTeacherId || reprovisionCredentials;

    if (needsAuthProvisioning) {
      if (!isValidUsername(cleanedUsername)) {
        onNotify(
          'error',
          'Username guru minimal 3 karakter dan hanya boleh huruf kecil, angka, titik (.), garis bawah (_), atau tanda hubung (-).'
        );
        return;
      }
      if (isReservedAdminUsername(cleanedUsername)) {
        onNotify(
          'error',
          'Username "admin" dicadangkan khusus untuk Administrator sekolah.'
        );
        return;
      }
      if (teacherPassword.length < 6) {
        onNotify('error', 'Kata sandi awal guru minimal 6 karakter.');
        return;
      }
      const duplicate = teacherAccounts.find(
        (a) =>
          deriveUsernameFromTeacherAccount(a) === cleanedUsername &&
          a.id !== editingTeacherId
      );
      if (duplicate) {
        onNotify(
          'error',
          `Username "@${cleanedUsername}" sudah digunakan oleh akun ${duplicate.name}.`
        );
        return;
      }
    }

    setIsSavingTeacher(true);
    try {
      const now = new Date().toISOString();
      if (editingTeacherId) {
        const existingAcc = teacherAccounts.find((a) => a.id === editingTeacherId);
        let nextAuthUid = existingAcc?.authUid;
        let nextUsername = existingAcc
          ? deriveUsernameFromTeacherAccount(existingAcc)
          : cleanedUsername;
        let nextEmail = existingAcc?.email;

        if (reprovisionCredentials) {
          const provisioned = await provisionTeacherAuthAccount({
            username: cleanedUsername,
            password: teacherPassword,
            displayName: cleanedName,
          });
          nextAuthUid = provisioned.authUid;
          nextUsername = provisioned.username;
          nextEmail = provisioned.authEmail;
        }

        const next = teacherAccounts.map((a) =>
          a.id === editingTeacherId
            ? {
                ...a,
                name: cleanedName,
                username: nextUsername,
                ...(nextAuthUid ? { authUid: nextAuthUid } : {}),
                ...(nextEmail ? { email: nextEmail } : {}),
                nip: cleanedNip,
                active: teacherActive,
                assignedClassIds: teacherClassIds,
                updatedAt: now,
              }
            : a
        );
        onSaveTeacherAccounts(next);
        onNotify(
          'success',
          reprovisionCredentials
            ? `Kredensial baru (@${nextUsername}) & hak kelas guru "${cleanedName}" disimpan.`
            : `Akun guru "${cleanedName}" diperbarui dan hak kelas disinkronkan.`
        );
      } else {
        const provisioned = await provisionTeacherAuthAccount({
          username: cleanedUsername,
          password: teacherPassword,
          displayName: cleanedName,
        });
        const newAcc: TeacherAccount = {
          id: `guru_${Date.now().toString(36)}`,
          name: cleanedName,
          username: provisioned.username,
          authUid: provisioned.authUid,
          email: provisioned.authEmail,
          nip: cleanedNip,
          active: teacherActive,
          assignedClassIds: teacherClassIds,
          updatedAt: now,
        };
        onSaveTeacherAccounts([...teacherAccounts, newAcc]);
        onNotify(
          'success',
          `Akun guru "${cleanedName}" (@${provisioned.username}) berhasil dibuat (${teacherClassIds.length} rombel).`
        );
      }
      resetTeacherForm();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan kredensial login akun guru.'
      );
    } finally {
      setIsSavingTeacher(false);
    }
  };

  const handleToggleTeacherStatus = (acc: TeacherAccount) => {
    const next = teacherAccounts.map((a) =>
      a.id === acc.id
        ? { ...a, active: !a.active, updatedAt: new Date().toISOString() }
        : a
    );
    onSaveTeacherAccounts(next);
    onNotify(
      'info',
      `Akun ${acc.name} ${!acc.active ? 'diaktifkan kembali' : 'dinonaktifkan'}.`
    );
  };

  const handleConfirmDeleteTeacher = () => {
    if (!pendingDeleteTeacher) return;
    const next = teacherAccounts.filter((a) => a.id !== pendingDeleteTeacher.id);
    onSaveTeacherAccounts(next);
    if (editingTeacherId === pendingDeleteTeacher.id) {
      resetTeacherForm();
    }
    onNotify('info', `Akun guru "${pendingDeleteTeacher.name}" dihapus.`);
    setPendingDeleteTeacher(null);
  };

  const handleUploadGlobalLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'Pilih file gambar PNG, JPG, atau WEBP untuk logo sekolah.');
      return;
    }
    try {
      const dataUrl = await resizeLogoToDataUrl(file);
      setIdentityForm((prev) => ({ ...prev, schoolLogoDataUrl: dataUrl }));
      onNotify('info', 'Logo sekolah dimuat. Klik Simpan Identitas Sekolah untuk menyimpan.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal memproses gambar logo sekolah.'
      );
    }
  };

  const buildBackupPayload = (): WorkspaceBackupPayload => ({
    version: 2,
    exportedAt: new Date().toISOString(),
    activeClassId,
    classes,
    raporTemplates,
    teacherAccounts,
    globalSchoolIdentity: identityForm,
  });

  const handleDownloadJson = () => {
    const payload = buildBackupPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `NILAIBAIK_Admin_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('success', 'Backup lengkap JSON berhasil diunduh.');
  };

  const handleSelectJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as WorkspaceBackupPayload;
      if (!Array.isArray(parsed.classes) || parsed.classes.length === 0) {
        onNotify('error', 'Format file backup JSON tidak valid.');
        return;
      }
      setPendingJsonRestore(parsed);
    } catch {
      onNotify('error', 'Gagal membaca file JSON backup.');
    }
  };

  const ensureWorkspaceToken = async (reason: string): Promise<string | null> => {
    let token = getWorkspaceAccessToken();
    if (!token) {
      token = await onRequestGoogleSignIn();
    }
    if (!token) {
      onNotify('error', reason);
      return null;
    }
    return token;
  };

  const handleConfirmBackupAllSheets = async () => {
    if (classes.length === 0) {
      onNotify('error', 'Belum ada kelas untuk dicadangkan ke Google Sheets.');
      setShowAllSheetsConfirm(false);
      return;
    }
    setIsSheetBusy(true);
    try {
      const token = await ensureWorkspaceToken(
        'Izin Google Drive & Sheets Admin diperlukan untuk menyimpan cadangan.'
      );
      if (!token) return;
      const created = await createAllClassesGoogleSheet(
        token,
        classes,
        activeClassId,
        raporTemplates,
        { teacherAccounts, globalSchoolIdentity }
      );
      setRecentAllSheet(created);
      setDriveFiles((prev) => [
        {
          id: created.spreadsheetId,
          name: created.title,
          mimeType: 'application/vnd.google-apps.spreadsheet',
          modifiedTime: new Date().toISOString(),
          webViewLink: created.spreadsheetUrl,
          appProperties: {
            app: 'nilaibaik',
            kind: 'all_classes_database',
            classCount: String(classes.length),
          },
        },
        ...prev.filter((f) => f.id !== created.spreadsheetId),
      ]);
      onNotify(
        'success',
        `Database lengkap (${classes.length} kelas) tersimpan ke Google Sheets "${created.title}".`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal membuat Google Sheets database lengkap.'
      );
    } finally {
      setIsSheetBusy(false);
      setShowAllSheetsConfirm(false);
    }
  };

  const handleConfirmBackupJsonDrive = async () => {
    setIsDriveBusy(true);
    try {
      const token = await ensureWorkspaceToken(
        'Izin Google Drive Admin diperlukan untuk mengunggah cadangan JSON.'
      );
      if (!token) return;
      const fileName = `NILAIBAIK_Admin_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      const uploaded = await backupJsonToGoogleDrive(token, buildBackupPayload(), fileName);
      setDriveFiles((prev) => [uploaded, ...prev.filter((f) => f.id !== uploaded.id)]);
      onNotify('success', `Cadangan JSON "${uploaded.name}" tersimpan di Google Drive.`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal mengunggah cadangan JSON ke Drive.'
      );
    } finally {
      setIsDriveBusy(false);
      setShowDriveJsonConfirm(false);
    }
  };

  const handleLoadDriveFiles = async () => {
    setIsDriveBusy(true);
    try {
      const token = await ensureWorkspaceToken(
        'Masuk dengan Google Admin diperlukan untuk melihat file di Google Drive.'
      );
      if (!token) return;
      const [sheets, jsons] = await Promise.all([
        listDriveSpreadsheets(token),
        listDriveBackups(token),
      ]);
      const combined = [...sheets, ...jsons].sort((a, b) => {
        const ta = a.modifiedTime ? Date.parse(a.modifiedTime) : 0;
        const tb = b.modifiedTime ? Date.parse(b.modifiedTime) : 0;
        return tb - ta;
      });
      setDriveFiles(combined);
      onNotify(
        'info',
        combined.length > 0
          ? `Ditemukan ${combined.length} file cadangan di Google Drive.`
          : 'Belum ada file cadangan NILAIBAIK di Google Drive.'
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal memuat daftar file Google Drive.'
      );
    } finally {
      setIsDriveBusy(false);
    }
  };

  const handlePreviewRestoreAllSheets = async (fileId: string, fileName: string) => {
    setIsSheetBusy(true);
    try {
      const token = await ensureWorkspaceToken(
        'Masuk dengan Google Admin diperlukan untuk memulihkan Google Sheets.'
      );
      if (!token) return;
      const restored = await readAndRestoreAllClassesGoogleSheet(
        token,
        fileId,
        raporTemplates
      );
      setPendingAllSheetsRestore(restored);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : `Gagal membaca file Google Sheets "${fileName}".`
      );
    } finally {
      setIsSheetBusy(false);
    }
  };

  const handleConfirmRestoreDriveJson = async () => {
    if (!pendingDriveJsonRestore) return;
    setIsDriveBusy(true);
    try {
      const token = await ensureWorkspaceToken(
        'Masuk dengan Google Admin diperlukan untuk memulihkan file Drive.'
      );
      if (!token) return;
      const payload = await downloadDriveBackup(token, pendingDriveJsonRestore.id);
      if (!Array.isArray(payload.classes) || payload.classes.length === 0) {
        onNotify('error', 'File JSON cadangan tidak valid.');
        return;
      }
      onRestoreBackup(payload);
      onNotify(
        'success',
        `Seluruh database dipulihkan dari "${pendingDriveJsonRestore.name}".`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal memulihkan file dari Drive.'
      );
    } finally {
      setIsDriveBusy(false);
      setPendingDriveJsonRestore(null);
    }
  };

  const handleConfirmDeleteDriveFile = async () => {
    if (!pendingDriveDelete) return;
    setIsDriveBusy(true);
    try {
      const token = await ensureWorkspaceToken(
        'Masuk dengan Google Admin diperlukan untuk menghapus file Drive.'
      );
      if (!token) return;
      await deleteDriveBackup(token, pendingDriveDelete.id);
      setDriveFiles((prev) => prev.filter((f) => f.id !== pendingDriveDelete.id));
      if (recentAllSheet?.spreadsheetId === pendingDriveDelete.id) {
        setRecentAllSheet(null);
      }
      onNotify('info', `File "${pendingDriveDelete.name}" dihapus dari Google Drive.`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal menghapus file di Drive.'
      );
    } finally {
      setIsDriveBusy(false);
      setPendingDriveDelete(null);
    }
  };

  const handleConfirmUpdateAllSheets = async () => {
    if (!pendingAllSheetsUpdate) return;
    if (classes.length === 0) {
      onNotify('error', 'Belum ada kelas untuk diperbarui ke Google Sheets.');
      setPendingAllSheetsUpdate(null);
      return;
    }
    setIsSheetBusy(true);
    try {
      const token = await ensureWorkspaceToken(
        'Otorisasi Google Drive & Sheets Admin diperlukan untuk memperbarui file Google Sheets.'
      );
      if (!token) return;
      const updated = await updateAllClassesGoogleSheet(
        token,
        pendingAllSheetsUpdate.id,
        classes,
        activeClassId,
        raporTemplates,
        { teacherAccounts, globalSchoolIdentity }
      );
      setRecentAllSheet(updated);
      setDriveFiles((prev) =>
        prev.map((f) =>
          f.id === updated.spreadsheetId
            ? {
                ...f,
                name: updated.title,
                webViewLink: updated.spreadsheetUrl,
                modifiedTime: new Date().toISOString(),
                appProperties: {
                  ...f.appProperties,
                  app: 'nilaibaik',
                  kind: 'all_classes_database',
                  classCount: String(classes.length),
                },
              }
            : f
        )
      );
      onNotify(
        'success',
        `Google Sheets "${updated.title}" (${classes.length} kelas) berhasil diperbarui langsung.`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal memperbarui Google Sheets multi-kelas.'
      );
    } finally {
      setIsSheetBusy(false);
      setPendingAllSheetsUpdate(null);
    }
  };

  const activeTeachersCount = teacherAccounts.filter((t) => t.active).length;

  return (
    <div className="space-y-6">
      {/* Top Admin Banner + Action Strip */}
      <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 sm:p-6 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
              {isCloudSyncEnabled
                ? `Portal Administrator Sekolah · @${adminUsername}`
                : 'Portal Administrator Sekolah · Mode Penyimpanan Lokal'}
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5">
              {globalSchoolIdentity.schoolName || 'NILAIBAIK Admin Center'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              {isCloudSyncEnabled
                ? 'Kelola seluruh database rombel, pantau grafik & rekap nilai semua kelas, buat akun guru (username & kata sandi), dan kelola cadangan Drive/Sheets.'
                : 'Kelola seluruh database rombel, pantau grafik & rekap nilai semua kelas, atur direktori wali kelas, serta cadangkan data ke JSON & Google Sheets.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasWorkspaceToken ? (
            <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="max-w-[180px] truncate">
                Google: {workspaceEmail || 'Drive Terhubung'}
              </span>
              {onDisconnectGoogleWorkspace && (
                <button
                  type="button"
                  onClick={onDisconnectGoogleWorkspace}
                  title="Putuskan koneksi Google Drive & Sheets"
                  className="inline-flex items-center gap-1 pl-2 ml-1 border-l border-emerald-200 dark:border-emerald-800 text-red-700 dark:text-red-300 hover:underline whitespace-nowrap"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  Putuskan
                </button>
              )}
            </div>
          ) : (
            <GoogleSignInButton
              onClick={onRequestGoogleSignIn}
              label="Hubung Google (Drive & Sheets)"
              title="Hubungkan akun Google Admin terpisah untuk fitur backup Google Drive & Google Sheets"
            />
          )}

          <button
            type="button"
            onClick={onCreateNewClass}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Tambah Kelas Baru
          </button>
          {isCloudSyncEnabled && onManualCloudSync ? (
            <button
              type="button"
              disabled={cloudSyncStatus === 'syncing'}
              onClick={() => {
                void onManualCloudSync();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-4 h-4 ${cloudSyncStatus === 'syncing' ? 'animate-spin' : ''}`}
              />
              {cloudSyncStatus === 'syncing' ? 'Menyinkronkan...' : 'Sinkronkan Cloud'}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              Unduh Backup JSON
            </button>
          )}
        </div>
      </section>

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Total Rombel &amp; Guru
            </span>
            <Layers className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono">
              {summary.totalClasses}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              kelas · {activeTeachersCount} guru aktif
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Total Siswa Seluruh Kelas
            </span>
            <Users className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono">
              {summary.totalStudents}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              siswa · {summary.totalSubjects} mapel
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Rata-rata Nilai Sekolah
            </span>
            <BarChart3 className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono">
              {summary.schoolAvgScore !== null ? summary.schoolAvgScore.toFixed(1) : '–'}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {summary.completenessPct}% nilai terisi
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Ketuntasan KKTP Sekolah
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono">
              {summary.schoolKktpPassRatePct !== null
                ? `${summary.schoolKktpPassRatePct}%`
                : '–'}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {summary.totalTuntasCells} tuntas · {summary.totalRemedialCells} remedial
            </span>
          </div>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-2 shadow-xs overflow-x-auto">
        <div className="flex flex-wrap items-center gap-1.5 min-w-max">
          {[
            { id: 'overview' as AdminTab, label: 'Ringkasan & Grafik Semua Kelas', icon: BarChart3 },
            { id: 'grades' as AdminTab, label: 'Nilai Seluruh Kelas', icon: Layers },
            {
              id: 'accounts' as AdminTab,
              label: isCloudSyncEnabled
                ? `Pengaturan Akun Guru (${teacherAccounts.length})`
                : `Direktori Wali Kelas (${teacherAccounts.length})`,
              icon: Users,
            },
            { id: 'database' as AdminTab, label: 'Identitas Sekolah & Database', icon: Database },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#0F172A] dark:bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: OVERVIEW & ALL-CLASS CHARTS */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {classes.length === 0 ? (
            <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 py-14 px-6 text-center shadow-xs">
              <Layers className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Belum Ada Kelas di Database
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                Tambahkan rombel/kelas baru atau pulihkan cadangan JSON / Google Sheets pada tab Identitas Sekolah &amp; Database.
              </p>
              <button
                type="button"
                onClick={onCreateNewClass}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Buat Kelas Pertama
              </button>
            </div>
          ) : (
            <>
              {/* Two All-Class Charts */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Grafik Rata-rata &amp; Ketuntasan Semua Kelas
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Membandingkan rata-rata nilai akhir dan persentase ketuntasan KKTP di seluruh {classes.length} kelas.
                    </p>
                  </div>
                  <div className="w-full h-[280px]" data-testid="admin-chart-class-averages">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart
                        data={summary.perClass}
                        margin={{ top: 10, right: 12, left: -12, bottom: 8 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke={isDark ? '#1E293B' : '#E2E8F0'}
                          vertical={false}
                        />
                        <XAxis
                          dataKey="shortName"
                          tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#475569' }}
                          axisLine={{ stroke: isDark ? '#1E293B' : '#E2E8F0' }}
                          tickLine={false}
                          interval={0}
                        />
                        <YAxis
                          domain={[0, 100]}
                          ticks={[0, 25, 50, 75, 100]}
                          tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          content={<AdminClassChartTooltip />}
                          cursor={{
                            fill: isDark ? 'rgba(30, 58, 138, 0.25)' : 'rgba(239, 246, 255, 0.5)',
                          }}
                        />
                        <Legend
                          wrapperStyle={{
                            fontSize: '12px',
                            paddingTop: '8px',
                            color: isDark ? '#CBD5E1' : '#475569',
                          }}
                        />
                        <Bar
                          dataKey="avgScore"
                          name="Rata-rata Nilai"
                          fill="#2563EB"
                          radius={[8, 8, 0, 0]}
                          maxBarSize={36}
                          isAnimationActive={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="kktpPassRatePct"
                          name="% Tuntas KKTP"
                          stroke="#10B981"
                          strokeWidth={2.5}
                          dot={{ r: 4, fill: '#10B981' }}
                          isAnimationActive={false}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Sebaran Capaian Nilai Semua Kelas
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Jumlah capaian nilai per kelas berdasarkan kategori rentang nilai akhir (Kurikulum Merdeka).
                    </p>
                  </div>
                  <div className="w-full h-[280px]" data-testid="admin-chart-score-bands">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={summary.perClass}
                        margin={{ top: 10, right: 12, left: -12, bottom: 8 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke={isDark ? '#1E293B' : '#E2E8F0'}
                          vertical={false}
                        />
                        <XAxis
                          dataKey="shortName"
                          tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#475569' }}
                          axisLine={{ stroke: isDark ? '#1E293B' : '#E2E8F0' }}
                          tickLine={false}
                          interval={0}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          content={<AdminBandChartTooltip />}
                          cursor={{
                            fill: isDark ? 'rgba(30, 58, 138, 0.2)' : 'rgba(239, 246, 255, 0.5)',
                          }}
                        />
                        <Legend
                          wrapperStyle={{
                            fontSize: '12px',
                            paddingTop: '8px',
                            color: isDark ? '#CBD5E1' : '#475569',
                          }}
                        />
                        <Bar
                          dataKey="band85to100"
                          name="85–100"
                          stackId="bands"
                          fill="#10B981"
                          maxBarSize={38}
                          isAnimationActive={false}
                        />
                        <Bar
                          dataKey="band75to84"
                          name="75–84"
                          stackId="bands"
                          fill="#2563EB"
                          maxBarSize={38}
                          isAnimationActive={false}
                        />
                        <Bar
                          dataKey="band60to74"
                          name="60–74"
                          stackId="bands"
                          fill="#F59E0B"
                          maxBarSize={38}
                          isAnimationActive={false}
                        />
                        <Bar
                          dataKey="bandBelow60"
                          name="< 60"
                          stackId="bands"
                          fill="#EF4444"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={38}
                          isAnimationActive={false}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>

              {/* All Classes Directory Table */}
              <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs">
                <div className="px-5 py-4 bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Direktori &amp; Ringkasan Seluruh Kelas ({classes.length} Rombel)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Pilih kelas untuk mengedit nilai, data siswa, mapel, atau mencetak e-Rapor.
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm text-left border-collapse">
                    <thead className="bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-4 py-3">Kelas &amp; Fase</th>
                        <th className="px-4 py-3">Wali Kelas &amp; Akun Guru</th>
                        <th className="px-3 py-3 text-center">Siswa</th>
                        <th className="px-3 py-3 text-center">Mapel</th>
                        <th className="px-3 py-3 text-center">Kelengkapan</th>
                        <th className="px-3 py-3 text-center">Rata-rata</th>
                        <th className="px-3 py-3 text-center">Tuntas KKTP</th>
                        <th className="px-4 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {summary.perClass.map((cls) => (
                        <tr
                          key={cls.classId}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                        >
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {cls.className}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {cls.phase}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-800 dark:text-slate-200">
                              {cls.teacherName}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                              {cls.assignedUsernames.length > 0
                                ? cls.assignedUsernames.map((u) => `@${u}`).join(', ')
                                : cls.assignedEmails.length > 0
                                ? cls.assignedEmails.join(', ')
                                : 'Belum ditautkan ke akun guru'}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {cls.studentCount}
                          </td>
                          <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {cls.subjectCount}
                          </td>
                          <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {cls.completenessPct}%
                          </td>
                          <td className="px-3 py-3 text-center font-mono font-bold tabular-nums text-blue-700 dark:text-blue-400">
                            {cls.hasScores ? cls.avgScore.toFixed(1) : '–'}
                          </td>
                          <td className="px-3 py-3 text-center font-mono font-bold tabular-nums">
                            {cls.hasScores ? (
                              <span
                                className={
                                  cls.kktpPassRatePct >= 75
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-300'
                                }
                              >
                                {cls.kktpPassRatePct}%
                              </span>
                            ) : (
                              <span className="text-slate-400 dark:text-slate-500">–</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => onOpenClass(cls.classId, 'dashboard')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/50 whitespace-nowrap shrink-0"
                            >
                              Buka Kelas
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      )}

      {/* TAB 2: ALL-CLASSES GRADES LEDGER */}
      {activeTab === 'grades' && (
        <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs">
          <div className="px-5 py-4 bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Daftar Nilai Seluruh Kelas ({crossClassGrades.rows.length} Siswa)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pantau nilai akhir per mata pelajaran, rata-rata siswa, dan status ketuntasan KKTP lintas rombel.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={gradeSearch}
                  onChange={(e) => setGradeSearch(e.target.value)}
                  placeholder="Cari nama siswa, NIS, atau wali..."
                  aria-label="Cari siswa lintas kelas"
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <select
                aria-label="Filter kelas"
                value={filterClassId}
                onChange={(e) => setFilterClassId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="all">Semua Kelas ({classes.length})</option>
                {classes.map((c) => (
                  <option key={c.meta.id} value={c.meta.id}>
                    {c.meta.name} ({c.meta.phase})
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter mata pelajaran"
                value={filterSubjectName}
                onChange={(e) => setFilterSubjectName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="all">Semua Mata Pelajaran</option>
                {crossClassGrades.availableSubjectNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter status ketuntasan"
                value={filterStatus}
                onChange={(e) =>
                  setFilterStatus(
                    e.target.value as 'all' | 'tuntas' | 'remedial' | 'incomplete'
                  )
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="all">Semua Status Nilai</option>
                <option value="tuntas">Semua Mapel Tuntas</option>
                <option value="remedial">Ada Mapel Remedial</option>
                <option value="incomplete">Belum Ada Nilai</option>
              </select>
            </div>
          </div>

          {crossClassGrades.rows.length === 0 ? (
            <div className="py-14 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
              Tidak ada data siswa atau nilai yang cocok dengan filter yang dipilih.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left border-collapse">
                <thead className="bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-3 text-center w-12">No</th>
                    <th className="px-4 py-3 min-w-[180px]">Nama Siswa</th>
                    <th className="px-4 py-3 min-w-[130px]">Kelas</th>
                    <th className="px-4 py-3 min-w-[260px]">Rincian Nilai Mapel</th>
                    <th className="px-3 py-3 text-center">Rata-rata</th>
                    <th className="px-3 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {crossClassGrades.rows.map((row, idx) => (
                    <tr
                      key={row.rowKey}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top"
                    >
                      <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {row.studentName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          NIS {row.nis || '-'} · NISN {row.nisn || '-'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {row.className}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.phase} · {row.teacherName}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {row.subjectScores.length === 0 ? (
                          <span className="text-xs text-slate-400 dark:text-slate-500">
                            Belum ada mapel
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {row.subjectScores.map((sc) => (
                              <span
                                key={sc.subjectId}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] tabular-nums ${
                                  sc.tuntas === false
                                    ? 'border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                                    : sc.tuntas === true
                                    ? 'border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#17223B] text-slate-800 dark:text-slate-200'
                                    : 'border-slate-200/80 dark:border-slate-800 text-slate-400 dark:text-slate-500'
                                }`}
                              >
                                <span className="truncate max-w-[110px]">{sc.subjectName}:</span>
                                <strong className="font-mono">
                                  {sc.finalScore !== null ? sc.finalScore : '–'}
                                </strong>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center font-mono font-bold tabular-nums text-blue-700 dark:text-blue-400">
                        {row.avgScore !== null ? row.avgScore.toFixed(1) : '–'}
                      </td>
                      <td className="px-3 py-3 text-center text-xs font-semibold whitespace-nowrap">
                        {row.overallStatus === 'incomplete' ? (
                          <span className="text-slate-400 dark:text-slate-500">Belum Dinilai</span>
                        ) : row.overallStatus === 'tuntas' ? (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            Tuntas ({row.tuntasCount}/{row.totalSubjectsCount})
                          </span>
                        ) : (
                          <span className="text-red-600 dark:text-red-400">
                            {row.remedialCount} Remedial
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenClass(row.classId, 'grades')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                        >
                          Olahan Nilai
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: TEACHER DIRECTORY / ACCOUNTS */}
      {activeTab === 'accounts' && (
        <div className="space-y-4">
          {!isCloudSyncEnabled && (
            <div className="rounded-2xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/35 px-4 py-3 text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
              <strong>Mode Tanpa Akun Aktif:</strong> Data di bawah ini disimpan secara lokal sebagai direktori wali kelas &amp; penugasan rombel. Pengaturan kata sandi login &amp; layanan Firebase sedang diarsipkan dan dapat diaktifkan kembali di lain waktu.
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Add / Edit Teacher Account Form */}
          <form
            onSubmit={handleSubmitTeacher}
            className="lg:col-span-5 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-4 self-start"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {editingTeacherId
                    ? isCloudSyncEnabled
                      ? 'Edit Akun Guru'
                      : 'Edit Data Wali Kelas'
                    : isCloudSyncEnabled
                    ? 'Tambah Akun Guru Baru'
                    : 'Tambah Wali Kelas Baru'}
                </h3>
              </div>
              {editingTeacherId && (
                <button
                  type="button"
                  onClick={resetTeacherForm}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Batal Edit
                </button>
              )}
            </div>

            <div>
              <label
                htmlFor="teacher-acc-name"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Nama Lengkap Guru
              </label>
              <input
                id="teacher-acc-name"
                type="text"
                required
                value={teacherName}
                onChange={(e) => setTeacherName(e.target.value)}
                placeholder="Contoh: Siti Aminah, S.Pd."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="teacher-acc-username"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                {isCloudSyncEnabled ? 'Username Login Guru' : 'Kode / Username Wali (Opsional)'}
              </label>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-400 select-none"
                >
                  @
                </span>
                <input
                  id="teacher-acc-username"
                  type="text"
                  required={isCloudSyncEnabled && (!editingTeacherId || reprovisionCredentials)}
                  disabled={
                    (isCloudSyncEnabled && Boolean(editingTeacherId && !reprovisionCredentials)) ||
                    isSavingTeacher
                  }
                  autoCapitalize="none"
                  spellCheck={false}
                  value={teacherUsername}
                  onChange={(e) => setTeacherUsername(e.target.value.toLowerCase())}
                  placeholder="contoh: siti.aminah"
                  className="w-full pl-7 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 dark:disabled:bg-slate-800/70 disabled:text-slate-500"
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Huruf kecil, angka, titik (.), garis bawah (_), atau tanda hubung (-).
              </p>
            </div>

            {isCloudSyncEnabled && editingTeacherId && (
              <label className="flex items-start gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#17223B] p-3 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reprovisionCredentials}
                  disabled={isSavingTeacher}
                  onChange={(e) => setReprovisionCredentials(e.target.checked)}
                  className="w-4 h-4 mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-700"
                />
                <span>
                  <strong className="block text-slate-900 dark:text-slate-100">
                    Buat ulang username &amp; kata sandi baru (Reset Akses)
                  </strong>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Centang opsi ini jika guru lupa kata sandi. Gunakan username variasi baru (mis. <code className="font-mono">siti.aminah2</code>).
                  </span>
                </span>
              </label>
            )}

            {isCloudSyncEnabled && (!editingTeacherId || reprovisionCredentials) && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="teacher-acc-password"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {editingTeacherId ? 'Kata Sandi Baru Guru' : 'Kata Sandi Awal Guru'}
                  </label>
                  <button
                    type="button"
                    disabled={isSavingTeacher}
                    onClick={handleGenerateRandomPassword}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    <Wand2 className="w-3 h-3" />
                    Buat Acak
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="teacher-acc-password"
                    type={showTeacherPassword ? 'text' : 'password'}
                    required={!editingTeacherId || reprovisionCredentials}
                    minLength={6}
                    disabled={isSavingTeacher}
                    value={teacherPassword}
                    onChange={(e) => setTeacherPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full pl-3 pr-10 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowTeacherPassword((v) => !v)}
                    aria-label={
                      showTeacherPassword
                        ? 'Sembunyikan kata sandi guru'
                        : 'Tampilkan kata sandi guru'
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showTeacherPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="teacher-acc-nip"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                NIP (Opsional)
              </label>
              <input
                id="teacher-acc-nip"
                type="text"
                disabled={isSavingTeacher}
                value={teacherNip}
                onChange={(e) => setTeacherNip(e.target.value)}
                placeholder="1985..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Kelas / Rombel yang Diampu
              </span>
              {classes.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#17223B] px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                  Belum ada kelas tersedia. Buat kelas terlebih dahulu agar dapat ditugaskan ke guru.
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-1.5 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 bg-[#F8FAFC] dark:bg-[#17223B]">
                  {classes.map((cls) => {
                    const checked = teacherClassIds.includes(cls.meta.id);
                    return (
                      <label
                        key={cls.meta.id}
                        className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 font-semibold'
                            : 'hover:bg-white dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={isSavingTeacher}
                            onChange={() => handleToggleTeacherClass(cls.meta.id)}
                            className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-700"
                          />
                          <span className="truncate">{cls.meta.name}</span>
                        </span>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                          {cls.meta.phase}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={teacherActive}
                disabled={isSavingTeacher}
                onChange={(e) => setTeacherActive(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-700"
              />
              Aktif bertugas di rombel ini
            </label>

            <button
              type="submit"
              disabled={isSavingTeacher}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
            >
              {isSavingTeacher ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {isSavingTeacher
                ? 'Menyimpan...'
                : editingTeacherId
                ? 'Simpan Perubahan'
                : isCloudSyncEnabled
                ? 'Daftarkan Akun Guru'
                : 'Simpan ke Direktori'}
            </button>
          </form>

          {/* Teacher Accounts List */}
          <section className="lg:col-span-7 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs self-start">
            <div className="px-5 py-4 bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {isCloudSyncEnabled
                  ? `Daftar Akun Guru Terdaftar (${teacherAccounts.length})`
                  : `Daftar Wali Kelas Terdaftar (${teacherAccounts.length})`}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isCloudSyncEnabled
                  ? 'Guru masuk dengan username & kata sandi langsung ke kelas yang ditugaskan di bawah ini. Guru dapat mengganti kata sandinya sendiri dari bilah atas / Pengaturan.'
                  : 'Catatan penugasan wali kelas untuk masing-masing rombel (tersimpan lokal di perangkat).'}
              </p>
            </div>

            {teacherAccounts.length === 0 ? (
              <div className="py-14 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
                Belum ada data wali kelas di direktori. Tambahkan data guru di formulir sebelah kiri untuk mencatat pengampu tiap rombel.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {teacherAccounts.map((acc) => {
                  const assignedNames = acc.assignedClassIds
                    .map((id) => classNameMap.get(id))
                    .filter((n): n is string => Boolean(n));
                  const uname = deriveUsernameFromTeacherAccount(acc);
                  const needsPasswordResetMigration =
                    !acc.authUid && Boolean(acc.email) && !isSyntheticAuthEmail(acc.email);
                  return (
                    <div
                      key={acc.id}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">
                            {acc.name}
                          </span>
                          <span
                            className={`text-[11px] font-bold ${
                              acc.active
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            · {acc.active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>
                        <div className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-semibold">
                            <KeyRound className="w-3 h-3 shrink-0" />@{uname}
                          </span>
                          {acc.nip && <span>· NIP {acc.nip}</span>}
                        </div>
                        {needsPasswordResetMigration && (
                          <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                            Akun lama ({acc.email}) · Klik Edit &amp; centang &quot;Reset Akses&quot; untuk membuat kata sandi username.
                          </div>
                        )}
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Kelas diampu:{' '}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {assignedNames.length > 0
                              ? assignedNames.join(', ')
                              : 'Belum ada kelas ditugaskan'}
                          </strong>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditTeacher(acc)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleTeacherStatus(acc)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap ${
                            acc.active
                              ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40'
                              : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40'
                          }`}
                        >
                          {acc.active ? (
                            <>
                              <UserX className="w-3.5 h-3.5" />
                              Nonaktifkan
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3.5 h-3.5" />
                              Aktifkan
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label={`Hapus akun ${acc.name}`}
                          onClick={() => setPendingDeleteTeacher(acc)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
        </div>
      )}

      {/* TAB 4: SCHOOL IDENTITY & FULL DATABASE MANAGEMENT */}
      {activeTab === 'database' && (
        <div className="space-y-6">
          {/* Global School Identity */}
          <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-4">
            <div className="flex items-start gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Identitas Sekolah Global
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Identitas ini digunakan sebagai acuan default kelas baru dan dapat langsung diselaraskan ke seluruh {classes.length} kelas yang ada.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="sm:col-span-2 lg:col-span-2">
                <label
                  htmlFor="admin-school-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Nama Sekolah
                </label>
                <input
                  id="admin-school-name"
                  type="text"
                  value={identityForm.schoolName}
                  onChange={(e) =>
                    setIdentityForm({ ...identityForm, schoolName: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-school-npsn"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  NPSN
                </label>
                <input
                  id="admin-school-npsn"
                  type="text"
                  value={identityForm.npsn}
                  onChange={(e) =>
                    setIdentityForm({ ...identityForm, npsn: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label
                  htmlFor="admin-school-address"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Alamat Sekolah
                </label>
                <input
                  id="admin-school-address"
                  type="text"
                  value={identityForm.address}
                  onChange={(e) =>
                    setIdentityForm({ ...identityForm, address: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-school-year"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Tahun Pelajaran
                </label>
                <input
                  id="admin-school-year"
                  type="text"
                  value={identityForm.academicYear}
                  onChange={(e) =>
                    setIdentityForm({ ...identityForm, academicYear: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-school-semester"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Semester Aktif
                </label>
                <select
                  id="admin-school-semester"
                  value={identityForm.semester}
                  onChange={(e) =>
                    setIdentityForm({
                      ...identityForm,
                      semester: e.target.value as Semester,
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="1">Semester 1 (Ganjil)</option>
                  <option value="2">Semester 2 (Genap)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="admin-principal-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Nama Kepala Sekolah
                </label>
                <input
                  id="admin-principal-name"
                  type="text"
                  value={identityForm.principalName}
                  onChange={(e) =>
                    setIdentityForm({ ...identityForm, principalName: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-principal-nip"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  NIP Kepala Sekolah
                </label>
                <input
                  id="admin-principal-nip"
                  type="text"
                  value={identityForm.principalNip}
                  onChange={(e) =>
                    setIdentityForm({ ...identityForm, principalNip: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center gap-3 pt-2">
                <div className="w-12 h-12 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
                  {identityForm.schoolLogoDataUrl ? (
                    <img
                      src={identityForm.schoolLogoDataUrl}
                      alt="Logo Sekolah"
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <ImagePlus className="w-5 h-5 text-slate-400" />
                  )}
                </div>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadGlobalLogo}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                  {identityForm.schoolLogoDataUrl ? 'Ganti Logo Sekolah' : 'Unggah Logo Sekolah'}
                </button>
                {identityForm.schoolLogoDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setIdentityForm((prev) => ({
                        ...prev,
                        schoolLogoDataUrl: undefined,
                      }))
                    }
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 text-xs font-semibold hover:bg-red-100 dark:hover:bg-red-900/50 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Logo
                  </button>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onSaveGlobalSchoolIdentity(identityForm, false);
                  onNotify('success', 'Identitas sekolah global disimpan.');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Save className="w-4 h-4" />
                Simpan Default Sekolah
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveGlobalSchoolIdentity(identityForm, true);
                  onNotify(
                    'success',
                    `Identitas sekolah disimpan dan diterapkan ke seluruh ${classes.length} kelas.`
                  );
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
              >
                <Save className="w-4 h-4" />
                Simpan &amp; Terapkan ke Semua Kelas
              </button>
            </div>
          </section>

          {/* 5-Minute Automatic + Manual Google Drive Backup */}
          <AutoDriveBackupCard
            autoBackup={autoBackup}
            isAdmin={true}
            classLabel="Semua Kelas"
            classCount={classes.length}
            hasWorkspaceToken={hasWorkspaceToken}
            workspaceEmail={workspaceEmail}
            onRequestGoogleSignIn={onRequestGoogleSignIn}
          />

          {/* Database Cloud, Google Sheets & JSON Backup */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {isCloudSyncEnabled
                      ? 'Database Cloud & Arsip Lokal (.json)'
                      : 'Penyimpanan Lokal & Arsip (.json)'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isCloudSyncEnabled ? 'Status Cloud Firestore: ' : 'Penyimpanan Perangkat (IndexedDB): '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {!isCloudSyncEnabled
                        ? `Tersimpan Lokal (${classes.length} kelas)`
                        : cloudSyncStatus === 'syncing'
                        ? 'Menyinkronkan...'
                        : cloudSyncStatus === 'error'
                        ? 'Menunggu koneksi'
                        : `Tersinkron (${classes.length} kelas)`}
                    </strong>
                  </p>
                </div>
                {!hasWorkspaceToken ? (
                  <GoogleSignInButton
                    onClick={onRequestGoogleSignIn}
                    label="Hubung Google (Drive & Sheets)"
                  />
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    Drive Terhubung
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  Unduh Backup JSON
                </button>
                <input
                  ref={jsonInputRef}
                  type="file"
                  accept=".json"
                  onChange={handleSelectJsonFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => jsonInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F172A] dark:bg-slate-700 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 dark:hover:bg-slate-600 whitespace-nowrap shrink-0"
                >
                  <Upload className="w-4 h-4" />
                  Pulihkan dari JSON
                </button>
              </div>
            </section>

            <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Cadangan Google Drive (Google Sheets &amp; JSON)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Simpan salinan seluruh {classes.length} kelas dalam format Google Sheets atau JSON ke{' '}
                    <strong className="font-mono text-slate-700 dark:text-slate-200">
                      {workspaceEmail || 'akun Google Drive Anda'}
                    </strong>.
                  </p>
                </div>
                {hasWorkspaceToken && onDisconnectGoogleWorkspace && (
                  <button
                    type="button"
                    onClick={onDisconnectGoogleWorkspace}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 whitespace-nowrap"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    Putuskan Google
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={isSheetBusy || isDriveBusy}
                  onClick={() => setShowAllSheetsConfirm(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Backup Semua Kelas ke Sheets
                </button>
                <button
                  type="button"
                  disabled={isDriveBusy || isSheetBusy}
                  onClick={() => setShowDriveJsonConfirm(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <CloudUpload className="w-4 h-4" />
                  Backup JSON ke Drive
                </button>
                <button
                  type="button"
                  disabled={isDriveBusy || isSheetBusy}
                  onClick={handleLoadDriveFiles}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-4 h-4 ${isDriveBusy ? 'animate-spin' : ''}`} />
                  Lihat File di Drive
                </button>
              </div>

              {recentAllSheet && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-emerald-900 dark:text-emerald-200 truncate">
                    Sheets aktif: {recentAllSheet.title}
                  </span>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <a
                      href={recentAllSheet.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-emerald-800 dark:text-emerald-300 hover:underline whitespace-nowrap"
                    >
                      Buka Sheets <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      disabled={isSheetBusy}
                      onClick={() =>
                        setPendingAllSheetsUpdate({
                          id: recentAllSheet.spreadsheetId,
                          name: recentAllSheet.title,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      <ArrowUpFromLine className="w-3 h-3" />
                      Update Sheets Ini
                    </button>
                  </div>
                </div>
              )}

              {driveFiles.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                  {driveFiles.map((f) => {
                    const isSheet =
                      f.mimeType === 'application/vnd.google-apps.spreadsheet';
                    const isLinkedToAuto = autoBackup.linkedSheetId === f.id;
                    return (
                      <div
                        key={f.id}
                        className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {isSheet ? (
                              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <HardDrive className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                            )}
                            <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {f.name}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 dark:text-slate-500 pl-5">
                            {isSheet ? 'Google Sheets' : 'JSON'}
                            {f.appProperties?.autoScope ? ' · Auto-Backup' : ''}
                            {isLinkedToAuto ? ' · Tertaut 5 Menit' : ''}
                            {f.modifiedTime
                              ? ` · ${new Date(f.modifiedTime).toLocaleString('id-ID')}`
                              : ''}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-5 sm:pl-0">
                          {f.webViewLink && (
                            <a
                              href={f.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Buka ${f.name}`}
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {isSheet && (
                            <>
                              <button
                                type="button"
                                disabled={isSheetBusy || isDriveBusy}
                                onClick={() =>
                                  setPendingAllSheetsUpdate({ id: f.id, name: f.name })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-50 whitespace-nowrap shrink-0"
                              >
                                <ArrowUpFromLine className="w-3 h-3" />
                                Update
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  autoBackup.setLinkedSheet(
                                    isLinkedToAuto ? null : { id: f.id, title: f.name }
                                  )
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold whitespace-nowrap shrink-0 ${
                                  isLinkedToAuto
                                    ? 'border-blue-300 dark:border-blue-700 bg-blue-100 dark:bg-blue-950/70 text-blue-800 dark:text-blue-200'
                                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                }`}
                                title={
                                  isLinkedToAuto
                                    ? 'Lepas tautan pembaruan otomatis 5 menit'
                                    : 'Perbarui Google Sheets ini otomatis setiap 5 menit saat ada perubahan'
                                }
                              >
                                {isLinkedToAuto ? 'Lepas 5m' : 'Tautkan 5m'}
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            disabled={isSheetBusy || isDriveBusy}
                            onClick={() => {
                              if (isSheet) {
                                void handlePreviewRestoreAllSheets(f.id, f.name);
                              } else {
                                setPendingDriveJsonRestore(f);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/60 disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            <ArrowDownToLine className="w-3 h-3" />
                            Pulihkan
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDriveDelete(f)}
                            aria-label={`Hapus ${f.name}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {onResetFullDatabase && (
            <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-red-200/90 dark:border-red-900/60 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-red-700 dark:text-red-400">
                  Kosongkan Seluruh Database (Reset Aplikasi Mentah)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
                  Menghapus seluruh kelas ({classes.length} rombel), siswa, mata pelajaran, nilai, daftar guru, identitas sekolah, template kustom, dan riwayat asisten di perangkat ini agar aplikasi kembali bersih tanpa data contoh. Cadangan JSON/Google Drive tidak terhapus.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowResetDbConfirm(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-600 text-white text-xs sm:text-sm font-semibold hover:bg-red-700 whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-4 h-4" />
                Kosongkan Seluruh Database
              </button>
            </section>
          )}
        </div>
      )}

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={Boolean(pendingDeleteTeacher)}
        title={`Hapus Akun Guru "${pendingDeleteTeacher?.name}"?`}
        description={`Guru dengan username @${
          pendingDeleteTeacher
            ? deriveUsernameFromTeacherAccount(pendingDeleteTeacher)
            : ''
        } tidak akan bisa login lagi ke NILAIBAIK sampai didaftarkan ulang oleh Admin.`}
        confirmLabel="Ya, Hapus Akun Guru"
        onConfirm={handleConfirmDeleteTeacher}
        onCancel={() => setPendingDeleteTeacher(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingJsonRestore)}
        title="Pulihkan Database dari File JSON?"
        description={`File ini memuat ${pendingJsonRestore?.classes.length ?? 0} kelas. Memulihkan backup akan memperbarui seluruh kelas aktif dan menyinkronkannya ke database.`}
        confirmLabel="Ya, Pulihkan"
        onConfirm={() => {
          if (pendingJsonRestore) {
            onRestoreBackup(pendingJsonRestore);
            onNotify('success', 'Database berhasil dipulihkan dari file JSON.');
          }
          setPendingJsonRestore(null);
        }}
        onCancel={() => setPendingJsonRestore(null)}
      />

      <ConfirmDialog
        open={showAllSheetsConfirm}
        variant="primary"
        busy={isSheetBusy}
        title="Backup Seluruh Database ke Google Sheets?"
        description={`Aplikasi akan membuat 1 file Google Sheets terformat rapi di Google Drive Admin (penamaan berdasarkan nama kelas & waktu) berisi seluruh ${classes.length} rombel, direktori guru, siswa, mapel, nilai, dan template rapor.`}
        confirmLabel="Ya, Simpan ke Google Sheets"
        onConfirm={handleConfirmBackupAllSheets}
        onCancel={() => setShowAllSheetsConfirm(false)}
      />

      <ConfirmDialog
        open={showDriveJsonConfirm}
        variant="primary"
        busy={isDriveBusy}
        title="Cadangkan Database JSON ke Google Drive?"
        description={`Mengunggah file backup JSON berisi ${classes.length} kelas dan ${teacherAccounts.length} akun guru ke Google Drive Admin.`}
        confirmLabel="Ya, Unggah ke Drive"
        onConfirm={handleConfirmBackupJsonDrive}
        onCancel={() => setShowDriveJsonConfirm(false)}
      />

      <ConfirmDialog
        open={Boolean(pendingDriveJsonRestore)}
        title="Pulihkan Data dari Google Drive?"
        description={`Apakah Anda yakin ingin memulihkan seluruh data dari "${pendingDriveJsonRestore?.name}"?`}
        confirmLabel="Ya, Pulihkan"
        busy={isDriveBusy}
        onConfirm={handleConfirmRestoreDriveJson}
        onCancel={() => setPendingDriveJsonRestore(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingAllSheetsRestore)}
        title="Pulihkan Database dari Google Sheets?"
        description={`File "${pendingAllSheetsRestore?.title}" memuat ${
          pendingAllSheetsRestore?.payload.classes.length ?? 0
        } kelas. Memulihkan data ini akan mengganti data kelas saat ini.`}
        confirmLabel="Ya, Pulihkan Semua Kelas"
        onConfirm={() => {
          if (pendingAllSheetsRestore) {
            onRestoreBackup(pendingAllSheetsRestore.payload);
            onNotify(
              'success',
              `Berhasil memulihkan ${pendingAllSheetsRestore.payload.classes.length} kelas dari Google Sheets.`
            );
          }
          setPendingAllSheetsRestore(null);
        }}
        onCancel={() => setPendingAllSheetsRestore(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingAllSheetsUpdate)}
        variant="primary"
        busy={isSheetBusy}
        title="Perbarui Google Sheets Multi-Kelas?"
        description={`Seluruh tab pada "${pendingAllSheetsUpdate?.name}" akan diperbarui langsung sesuai ${classes.length} kelas dan template rapor di aplikasi saat ini.`}
        confirmLabel="Ya, Update Google Sheets"
        onConfirm={handleConfirmUpdateAllSheets}
        onCancel={() => setPendingAllSheetsUpdate(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDriveDelete)}
        title="Hapus File dari Google Drive?"
        description={`File "${pendingDriveDelete?.name}" akan dihapus permanen dari Google Drive Admin.`}
        confirmLabel="Ya, Hapus"
        busy={isDriveBusy}
        onConfirm={handleConfirmDeleteDriveFile}
        onCancel={() => setPendingDriveDelete(null)}
      />

      <ConfirmDialog
        open={showResetDbConfirm}
        busy={isResettingDb}
        title="Kosongkan Seluruh Database Menjadi Aplikasi Mentah?"
        description={`Seluruh ${classes.length} kelas, siswa, mapel, nilai, direktori guru, identitas sekolah global, dan template kustom di perangkat ini akan dihapus permanen. Pastikan Anda sudah mengunduh cadangan JSON atau Google Sheets jika diperlukan.`}
        confirmLabel="Ya, Kosongkan Semua Database"
        onConfirm={async () => {
          if (!onResetFullDatabase) return;
          setIsResettingDb(true);
          try {
            await onResetFullDatabase();
          } finally {
            setIsResettingDb(false);
            setShowResetDbConfirm(false);
          }
        }}
        onCancel={() => setShowResetDbConfirm(false)}
      />
    </div>
  );
}
