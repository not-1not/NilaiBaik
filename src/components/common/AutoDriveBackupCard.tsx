import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CloudUpload,
  FileSpreadsheet,
  Link2Off,
  PauseCircle,
  PlayCircle,
  RefreshCw,
} from 'lucide-react';
import type { AutoDriveBackupController } from '../../hooks/useAutoDriveBackup';
import { formatAutoBackupCountdown } from '../../utils/autoDriveBackup';
import { ConfirmDialog } from './ConfirmDialog';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AutoDriveBackupCardProps {
  autoBackup: AutoDriveBackupController;
  isAdmin: boolean;
  classLabel: string;
  classCount: number;
  hasWorkspaceToken: boolean;
  workspaceEmail?: string | null;
  onRequestGoogleSignIn: () => Promise<string | null>;
}

export function AutoDriveBackupCard({
  autoBackup,
  isAdmin,
  classLabel,
  classCount,
  hasWorkspaceToken,
  workspaceEmail,
  onRequestGoogleSignIn,
}: AutoDriveBackupCardProps) {
  const [showEnableConfirm, setShowEnableConfirm] = useState(false);
  const [showManualBackupConfirm, setShowManualBackupConfirm] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!autoBackup.enabled || !autoBackup.nextBackupAt || !hasWorkspaceToken) {
      return;
    }
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [autoBackup.enabled, autoBackup.nextBackupAt, hasWorkspaceToken]);

  const countdownLabel =
    autoBackup.enabled && autoBackup.nextBackupAt && hasWorkspaceToken
      ? formatAutoBackupCountdown(autoBackup.nextBackupAt - nowMs)
      : null;

  const isBusy = autoBackup.status === 'backing_up';
  const scopeDesc = isAdmin
    ? `seluruh ${classCount} kelas & template rapor`
    : `kelas ${classLabel}`;

  const lastBackupFormatted = autoBackup.lastBackupAt
    ? new Date(autoBackup.lastBackupAt).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Belum pernah dicadangkan';

  return (
    <>
      <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Backup Otomatis Google Drive (Setiap 5 Menit) &amp; Manual
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed max-w-2xl">
                Memperbarui 1 file cadangan bergulir (JSON) untuk {scopeDesc} di Google Drive secara otomatis setiap 5 menit saat ada perubahan data, atau langsung melalui tombol backup manual.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {autoBackup.enabled ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={autoBackup.pauseAutoBackup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs sm:text-sm font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <PauseCircle className="w-4 h-4 shrink-0" />
                Jeda Otomatis
              </button>
            ) : (
              <button
                type="button"
                disabled={isBusy || classCount === 0}
                onClick={() => setShowEnableConfirm(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <PlayCircle className="w-4 h-4 shrink-0" />
                Aktifkan Otomatis 5 Menit
              </button>
            )}

            <button
              type="button"
              disabled={isBusy || classCount === 0}
              onClick={() => setShowManualBackupConfirm(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isBusy ? (
                <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <CloudUpload className="w-4 h-4 shrink-0" />
              )}
              {isBusy ? 'Mencadangkan...' : 'Backup Sekarang'}
            </button>
          </div>
        </div>

        {/* Status summary strip (flat editorial blocks, zero pill capsules) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] px-3.5 py-3 space-y-1">
            <div className="text-slate-500 dark:text-slate-400 font-medium">
              Status Jadwal Otomatis
            </div>
            <div className="font-bold flex items-center gap-1.5 text-slate-900 dark:text-slate-100 tabular-nums">
              {autoBackup.status === 'backing_up' ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
                  <span>Menyimpan ke Drive...</span>
                </>
              ) : autoBackup.enabled && autoBackup.status === 'needs_reauth' ? (
                <>
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="text-amber-800 dark:text-amber-300">
                    Perlu Hubung Ulang Google
                  </span>
                </>
              ) : autoBackup.enabled ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="text-emerald-800 dark:text-emerald-300">
                    Aktif 5 Menit{countdownLabel ? ` · ${countdownLabel}` : ''}
                  </span>
                </>
              ) : (
                <span className="text-slate-600 dark:text-slate-300">
                  Dijeda (Manual Saja)
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] px-3.5 py-3 space-y-1">
            <div className="text-slate-500 dark:text-slate-400 font-medium">
              Cadangan Drive Terakhir
            </div>
            <div className="font-bold text-slate-900 dark:text-slate-100 tabular-nums truncate">
              {lastBackupFormatted}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {autoBackup.hasUnsavedChanges
                ? 'Ada perubahan baru menunggu sinkronisasi'
                : 'Semua perubahan tersinkron'}
            </div>
          </div>

          <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] px-3.5 py-3 space-y-1">
            <div className="text-slate-500 dark:text-slate-400 font-medium">
              Target File Drive &amp; Sheets
            </div>
            <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
              {autoBackup.rollingJsonFileName || 'File JSON Bergulir (Otomatis)'}
            </div>
            {autoBackup.linkedSheetId ? (
              <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-300">
                <span className="inline-flex items-center gap-1 truncate">
                  <FileSpreadsheet className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    Sheets: {autoBackup.linkedSheetTitle || 'Terhubung'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => autoBackup.setLinkedSheet(null)}
                  className="inline-flex items-center gap-0.5 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 whitespace-nowrap shrink-0"
                >
                  <Link2Off className="w-3 h-3" />
                  Lepas
                </button>
              </div>
            ) : (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Opsional: tautkan file Google Sheets dari daftar di bawah
              </div>
            )}
          </div>
        </div>

        {(autoBackup.status === 'needs_reauth' ||
          autoBackup.status === 'error' ||
          (!hasWorkspaceToken && autoBackup.enabled)) && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
              <div className="text-amber-900 dark:text-amber-200 leading-relaxed">
                {autoBackup.lastError ||
                  'Sesi Google Drive belum aktif di jendela browser ini. Klik Hubung Google untuk melanjutkan backup otomatis.'}
              </div>
            </div>
            <GoogleSignInButton
              onClick={() => {
                void onRequestGoogleSignIn();
              }}
              label="Hubung Ulang Google"
            />
          </div>
        )}
      </section>

      <ConfirmDialog
        open={showEnableConfirm}
        variant="primary"
        busy={isBusy}
        title="Aktifkan Backup Otomatis Setiap 5 Menit?"
        description={`NILAIBAIK akan menjaga 1 file cadangan bergulir (JSON)${
          autoBackup.linkedSheetTitle
            ? ` dan memperbarui Google Sheets "${autoBackup.linkedSheetTitle}"`
            : ''
        } untuk ${scopeDesc} di Google Drive (${
          workspaceEmail || 'akun Google terpilih'
        }) setiap 5 menit saat ada perubahan data.`}
        confirmLabel="Ya, Aktifkan & Backup Sekarang"
        onConfirm={() => {
          void autoBackup.enableAutoBackup().finally(() => {
            setShowEnableConfirm(false);
          });
        }}
        onCancel={() => setShowEnableConfirm(false)}
      />

      <ConfirmDialog
        open={showManualBackupConfirm}
        variant="primary"
        busy={isBusy}
        title="Jalankan Backup Drive Sekarang?"
        description={`Aplikasi akan memperbarui file cadangan bergulir (${scopeDesc})${
          autoBackup.linkedSheetTitle
            ? ` serta Google Sheets "${autoBackup.linkedSheetTitle}"`
            : ''
        } di Google Drive Anda sekarang juga.`}
        confirmLabel="Ya, Backup Sekarang"
        onConfirm={() => {
          void autoBackup.runManualBackupNow().finally(() => {
            setShowManualBackupConfirm(false);
          });
        }}
        onCancel={() => setShowManualBackupConfirm(false)}
      />
    </>
  );
}
