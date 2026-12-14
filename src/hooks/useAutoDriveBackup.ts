import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getWorkspaceAccessToken } from '../services/firebase';
import {
  backupJsonToGoogleDrive,
  DriveFileNotFoundError,
  findAutoBackupDriveFile,
  updateAllClassesGoogleSheet,
  updateDriveJsonBackup,
  updateFullDatabaseGoogleSheet,
} from '../services/googleWorkspace';
import type { ClassBundle, WorkspaceBackupPayload } from '../types/nilai';
import {
  AUTO_BACKUP_INTERVAL_MS,
  computeBackupPayloadSignature,
} from '../utils/autoDriveBackup';

export type AutoBackupStatus =
  | 'idle'
  | 'backing_up'
  | 'synced'
  | 'needs_reauth'
  | 'error';

export interface AutoBackupPreferences {
  enabled: boolean;
  rollingJsonFileId: string | null;
  rollingJsonFileName: string | null;
  linkedSheetId: string | null;
  linkedSheetTitle: string | null;
  lastBackupAt: string | null;
  lastBackupHash: string | null;
  lastSheetHash: string | null;
}

const DEFAULT_PREFS: AutoBackupPreferences = {
  enabled: false,
  rollingJsonFileId: null,
  rollingJsonFileName: null,
  linkedSheetId: null,
  linkedSheetTitle: null,
  lastBackupAt: null,
  lastBackupHash: null,
  lastSheetHash: null,
};

function getStorageKey(scopeKey: string): string {
  return `nilaibaik_auto_backup_v1_${scopeKey}`;
}

function loadAutoBackupPrefs(scopeKey: string | null): AutoBackupPreferences {
  if (!scopeKey || typeof window === 'undefined') {
    return { ...DEFAULT_PREFS };
  }
  try {
    const raw = window.localStorage.getItem(getStorageKey(scopeKey));
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<AutoBackupPreferences>;
    return {
      enabled: Boolean(parsed.enabled),
      rollingJsonFileId:
        typeof parsed.rollingJsonFileId === 'string' && parsed.rollingJsonFileId
          ? parsed.rollingJsonFileId
          : null,
      rollingJsonFileName:
        typeof parsed.rollingJsonFileName === 'string' && parsed.rollingJsonFileName
          ? parsed.rollingJsonFileName
          : null,
      linkedSheetId:
        typeof parsed.linkedSheetId === 'string' && parsed.linkedSheetId
          ? parsed.linkedSheetId
          : null,
      linkedSheetTitle:
        typeof parsed.linkedSheetTitle === 'string' && parsed.linkedSheetTitle
          ? parsed.linkedSheetTitle
          : null,
      lastBackupAt:
        typeof parsed.lastBackupAt === 'string' && parsed.lastBackupAt
          ? parsed.lastBackupAt
          : null,
      lastBackupHash:
        typeof parsed.lastBackupHash === 'string' && parsed.lastBackupHash
          ? parsed.lastBackupHash
          : null,
      lastSheetHash:
        typeof parsed.lastSheetHash === 'string' && parsed.lastSheetHash
          ? parsed.lastSheetHash
          : null,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function saveAutoBackupPrefs(scopeKey: string | null, prefs: AutoBackupPreferences): void {
  if (!scopeKey || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(scopeKey), JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

function slugifyClassFileName(name: string): string {
  return (
    name
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'Kelas'
  );
}

export interface AutoDriveBackupController {
  enabled: boolean;
  status: AutoBackupStatus;
  lastBackupAt: string | null;
  nextBackupAt: number | null;
  hasUnsavedChanges: boolean;
  lastError: string | null;
  rollingJsonFileId: string | null;
  rollingJsonFileName: string | null;
  linkedSheetId: string | null;
  linkedSheetTitle: string | null;
  enableAutoBackup: (options?: {
    linkSheet?: { id: string; title: string } | null;
  }) => Promise<boolean>;
  pauseAutoBackup: () => void;
  setLinkedSheet: (sheet: { id: string; title: string } | null) => void;
  runManualBackupNow: () => Promise<boolean>;
  dismissError: () => void;
}

interface UseAutoDriveBackupOptions {
  scopeKey: string | null;
  isAdmin: boolean;
  activeClass: ClassBundle | null;
  payload: WorkspaceBackupPayload | null;
  hasWorkspaceToken: boolean;
  onRequestGoogleSignIn: () => Promise<string | null>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function useAutoDriveBackup({
  scopeKey,
  isAdmin,
  activeClass,
  payload,
  hasWorkspaceToken,
  onRequestGoogleSignIn,
  onNotify,
}: UseAutoDriveBackupOptions): AutoDriveBackupController {
  const [prefs, setPrefs] = useState<AutoBackupPreferences>(() =>
    loadAutoBackupPrefs(scopeKey)
  );
  const [status, setStatus] = useState<AutoBackupStatus>('idle');
  const [nextBackupAt, setNextBackupAt] = useState<number | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const isRunningRef = useRef(false);
  const scopeKeyRef = useRef(scopeKey);
  const isAdminRef = useRef(isAdmin);
  const activeClassRef = useRef(activeClass);
  const payloadRef = useRef(payload);
  const prefsRef = useRef(prefs);
  const prevHasTokenRef = useRef(hasWorkspaceToken);

  scopeKeyRef.current = scopeKey;
  isAdminRef.current = isAdmin;
  activeClassRef.current = activeClass;
  payloadRef.current = payload;
  prefsRef.current = prefs;

  const currentSignature = useMemo(
    () => computeBackupPayloadSignature(payload),
    [payload]
  );
  const currentSignatureRef = useRef(currentSignature);
  currentSignatureRef.current = currentSignature;

  const hasUnsavedChanges = useMemo(() => {
    if (!currentSignature) return false;
    if (!prefs.lastBackupHash) return true;
    if (prefs.lastBackupHash !== currentSignature) return true;
    if (prefs.linkedSheetId && prefs.lastSheetHash !== currentSignature) return true;
    return false;
  }, [
    currentSignature,
    prefs.lastBackupHash,
    prefs.linkedSheetId,
    prefs.lastSheetHash,
  ]);

  const updatePrefs = useCallback(
    (updater: (prev: AutoBackupPreferences) => AutoBackupPreferences) => {
      setPrefs((prev) => {
        const next = updater(prev);
        prefsRef.current = next;
        saveAutoBackupPrefs(scopeKeyRef.current, next);
        return next;
      });
    },
    []
  );

  // Reload scoped preferences when switching between Admin / Teacher / Classes
  useEffect(() => {
    const loaded = loadAutoBackupPrefs(scopeKey);
    prefsRef.current = loaded;
    setPrefs(loaded);
    setLastError(null);
    if (!scopeKey || !loaded.enabled) {
      setStatus('idle');
      setNextBackupAt(null);
    } else if (!getWorkspaceAccessToken()) {
      setStatus('needs_reauth');
      setNextBackupAt(null);
    } else {
      setStatus(loaded.lastBackupAt ? 'synced' : 'idle');
      setNextBackupAt(Date.now() + AUTO_BACKUP_INTERVAL_MS);
    }
  }, [scopeKey]);

  const performBackup = useCallback(
    async (options: {
      mode: 'auto' | 'manual';
      forceConnect?: boolean;
      overridePrefs?: AutoBackupPreferences;
    }): Promise<boolean> => {
      const currentScope = scopeKeyRef.current;
      const currentPayload = payloadRef.current;
      if (!currentScope || !currentPayload || currentPayload.classes.length === 0) {
        if (options.mode === 'manual') {
          onNotify('error', 'Belum ada data kelas untuk dicadangkan ke Google Drive.');
        }
        return false;
      }

      if (isRunningRef.current) {
        return false;
      }

      const activePrefs = options.overridePrefs ?? prefsRef.current;
      let token = getWorkspaceAccessToken();
      if (!token) {
        if (options.mode === 'auto') {
          setStatus('needs_reauth');
          setNextBackupAt(null);
          setLastError(
            'Sesi Google Drive berakhir. Klik "Hubung Google" untuk melanjutkan backup otomatis.'
          );
          return false;
        }
        if (options.forceConnect) {
          token = await onRequestGoogleSignIn();
        }
        if (!token) {
          onNotify(
            'error',
            'Otorisasi Google Drive & Sheets diperlukan untuk mencadangkan data.'
          );
          return false;
        }
      }

      const sig = currentSignatureRef.current || computeBackupPayloadSignature(currentPayload);
      const jsonUpToDate =
        Boolean(activePrefs.rollingJsonFileId) && activePrefs.lastBackupHash === sig;
      const sheetUpToDate =
        !activePrefs.linkedSheetId || activePrefs.lastSheetHash === sig;

      if (options.mode === 'auto' && jsonUpToDate && sheetUpToDate) {
        setStatus('synced');
        setLastError(null);
        if (activePrefs.enabled) {
          setNextBackupAt(Date.now() + AUTO_BACKUP_INTERVAL_MS);
        }
        return true;
      }

      isRunningRef.current = true;
      setStatus('backing_up');
      setLastError(null);

      try {
        const adminMode = isAdminRef.current;
        const currentClass = activeClassRef.current;
        const fileName = adminMode
          ? 'NILAIBAIK_AutoBackup_SemuaKelas.json'
          : `NILAIBAIK_AutoBackup_${slugifyClassFileName(currentClass?.meta.name ?? 'Kelas')}.json`;

        const tagOptions = {
          kind: 'auto_backup_json' as const,
          autoScope: currentScope,
          ...(adminMode || !currentClass ? {} : { classId: currentClass.meta.id }),
        };

        const stampedPayload: WorkspaceBackupPayload = {
          ...currentPayload,
          exportedAt: new Date().toISOString(),
        };

        let nextRollingId = activePrefs.rollingJsonFileId;
        let nextRollingName = activePrefs.rollingJsonFileName;

        if (!jsonUpToDate || options.mode === 'manual') {
          if (!nextRollingId) {
            const found = await findAutoBackupDriveFile(token, currentScope);
            if (found) {
              nextRollingId = found.id;
              nextRollingName = found.name;
            }
          }

          let savedFile;
          if (nextRollingId) {
            try {
              savedFile = await updateDriveJsonBackup(
                token,
                nextRollingId,
                stampedPayload,
                fileName,
                tagOptions
              );
            } catch (err) {
              if (err instanceof DriveFileNotFoundError) {
                savedFile = await backupJsonToGoogleDrive(
                  token,
                  stampedPayload,
                  fileName,
                  tagOptions
                );
              } else {
                throw err;
              }
            }
          } else {
            savedFile = await backupJsonToGoogleDrive(
              token,
              stampedPayload,
              fileName,
              tagOptions
            );
          }

          nextRollingId = savedFile.id;
          nextRollingName = savedFile.name;
        }

        let nextLinkedSheetId = activePrefs.linkedSheetId;
        let nextLinkedSheetTitle = activePrefs.linkedSheetTitle;
        let nextSheetHash = activePrefs.lastSheetHash;

        if (nextLinkedSheetId && (!sheetUpToDate || options.mode === 'manual')) {
          try {
            if (adminMode) {
              const updatedSheet = await updateAllClassesGoogleSheet(
                token,
                nextLinkedSheetId,
                currentPayload.classes,
                currentPayload.activeClassId,
                currentPayload.raporTemplates,
                {
                  teacherAccounts: currentPayload.teacherAccounts,
                  globalSchoolIdentity: currentPayload.globalSchoolIdentity,
                }
              );
              nextLinkedSheetTitle = updatedSheet.title;
              nextSheetHash = sig;
            } else if (currentClass) {
              const updatedSheet = await updateFullDatabaseGoogleSheet(
                token,
                nextLinkedSheetId,
                currentClass
              );
              nextLinkedSheetTitle = updatedSheet.title;
              nextSheetHash = sig;
            }
          } catch (sheetErr) {
            if (sheetErr instanceof DriveFileNotFoundError) {
              nextLinkedSheetId = null;
              nextLinkedSheetTitle = null;
              nextSheetHash = null;
              onNotify(
                'info',
                'Google Sheets yang ditautkan ke backup otomatis sudah dihapus di Drive. Tautan Sheets dilepas; cadangan JSON tetap berjalan.'
              );
            } else {
              throw sheetErr;
            }
          }
        }

        const nowIso = new Date().toISOString();
        updatePrefs((prev) => ({
          ...prev,
          rollingJsonFileId: nextRollingId,
          rollingJsonFileName: nextRollingName,
          linkedSheetId: nextLinkedSheetId,
          linkedSheetTitle: nextLinkedSheetTitle,
          lastBackupAt: nowIso,
          lastBackupHash: sig,
          lastSheetHash: nextLinkedSheetId ? nextSheetHash : null,
        }));

        setStatus('synced');
        setLastError(null);
        if (prefsRef.current.enabled) {
          setNextBackupAt(Date.now() + AUTO_BACKUP_INTERVAL_MS);
        }

        if (options.mode === 'manual') {
          onNotify(
            'success',
            nextLinkedSheetTitle
              ? `Cadangan Drive ("${nextRollingName}") & Google Sheets ("${nextLinkedSheetTitle}") berhasil diperbarui.`
              : `Cadangan Google Drive ("${nextRollingName}") berhasil diperbarui.`
          );
        }
        return true;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Gagal memperbarui cadangan otomatis ke Google Drive.';
        if (!getWorkspaceAccessToken()) {
          setStatus('needs_reauth');
          setNextBackupAt(null);
        } else {
          setStatus('error');
          if (prefsRef.current.enabled) {
            setNextBackupAt(Date.now() + AUTO_BACKUP_INTERVAL_MS);
          }
        }
        setLastError(message);
        if (options.mode === 'manual') {
          onNotify('error', message);
        }
        return false;
      } finally {
        isRunningRef.current = false;
      }
    },
    [onNotify, onRequestGoogleSignIn, updatePrefs]
  );

  // Sync token changes (e.g. disconnected / expired 401 -> needs_reauth; reconnected -> resume)
  useEffect(() => {
    const wasConnected = prevHasTokenRef.current;
    prevHasTokenRef.current = hasWorkspaceToken;

    if (!scopeKey || !prefsRef.current.enabled) {
      return;
    }

    if (!hasWorkspaceToken) {
      setStatus('needs_reauth');
      setNextBackupAt(null);
      return;
    }

    if (!wasConnected && hasWorkspaceToken) {
      setLastError(null);
      setNextBackupAt(Date.now() + AUTO_BACKUP_INTERVAL_MS);
      if (hasUnsavedChanges) {
        void performBackup({ mode: 'auto' });
      } else {
        setStatus(prefsRef.current.lastBackupAt ? 'synced' : 'idle');
      }
    }
  }, [hasWorkspaceToken, scopeKey, hasUnsavedChanges, performBackup]);

  // 5-minute periodic auto-backup scheduler
  useEffect(() => {
    if (!scopeKey || !prefs.enabled) {
      return;
    }

    if (!getWorkspaceAccessToken()) {
      setStatus('needs_reauth');
      setNextBackupAt(null);
      return;
    }

    setNextBackupAt((prev) => prev ?? Date.now() + AUTO_BACKUP_INTERVAL_MS);

    const intervalId = window.setInterval(() => {
      void performBackup({ mode: 'auto' });
    }, AUTO_BACKUP_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [scopeKey, prefs.enabled, hasWorkspaceToken, performBackup]);

  const enableAutoBackup = useCallback(
    async (options?: { linkSheet?: { id: string; title: string } | null }): Promise<boolean> => {
      let token = getWorkspaceAccessToken();
      if (!token) {
        token = await onRequestGoogleSignIn();
      }
      if (!token) {
        onNotify(
          'error',
          'Koneksi Google Drive & Sheets diperlukan untuk mengaktifkan backup otomatis setiap 5 menit.'
        );
        return false;
      }

      const nextLinkedSheet =
        options && 'linkSheet' in options
          ? options.linkSheet
          : prefsRef.current.linkedSheetId
          ? {
              id: prefsRef.current.linkedSheetId,
              title: prefsRef.current.linkedSheetTitle || 'Google Sheets',
            }
          : null;

      const nextPrefs: AutoBackupPreferences = {
        ...prefsRef.current,
        enabled: true,
        linkedSheetId: nextLinkedSheet ? nextLinkedSheet.id : null,
        linkedSheetTitle: nextLinkedSheet ? nextLinkedSheet.title : null,
        lastSheetHash: nextLinkedSheet ? null : null,
      };
      updatePrefs(() => nextPrefs);
      setNextBackupAt(Date.now() + AUTO_BACKUP_INTERVAL_MS);

      const ok = await performBackup({
        mode: 'manual',
        forceConnect: false,
        overridePrefs: nextPrefs,
      });
      if (ok) {
        onNotify(
          'info',
          'Backup otomatis Google Drive setiap 5 menit aktif selama jendela aplikasi terbuka.'
        );
      }
      return ok;
    },
    [onNotify, onRequestGoogleSignIn, performBackup, updatePrefs]
  );

  const pauseAutoBackup = useCallback(() => {
    updatePrefs((prev) => ({
      ...prev,
      enabled: false,
    }));
    setStatus('idle');
    setNextBackupAt(null);
    setLastError(null);
    onNotify('info', 'Backup otomatis Google Drive dijeda. Tombol backup manual tetap tersedia.');
  }, [onNotify, updatePrefs]);

  const setLinkedSheet = useCallback(
    (sheet: { id: string; title: string } | null) => {
      updatePrefs((prev) => ({
        ...prev,
        linkedSheetId: sheet ? sheet.id : null,
        linkedSheetTitle: sheet ? sheet.title : null,
        lastSheetHash: null,
      }));
      onNotify(
        'info',
        sheet
          ? `Google Sheets "${sheet.title}" ditautkan ke pembaruan otomatis 5 menit.`
          : 'Tautan Google Sheets untuk pembaruan otomatis dilepas.'
      );
    },
    [onNotify, updatePrefs]
  );

  const runManualBackupNow = useCallback(async (): Promise<boolean> => {
    return performBackup({ mode: 'manual', forceConnect: true });
  }, [performBackup]);

  const dismissError = useCallback(() => {
    setLastError(null);
  }, []);

  return {
    enabled: prefs.enabled,
    status,
    lastBackupAt: prefs.lastBackupAt,
    nextBackupAt,
    hasUnsavedChanges,
    lastError,
    rollingJsonFileId: prefs.rollingJsonFileId,
    rollingJsonFileName: prefs.rollingJsonFileName,
    linkedSheetId: prefs.linkedSheetId,
    linkedSheetTitle: prefs.linkedSheetTitle,
    enableAutoBackup,
    pauseAutoBackup,
    setLinkedSheet,
    runManualBackupNow,
    dismissError,
  };
}
