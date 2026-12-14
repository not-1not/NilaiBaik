import type { DriveFileInfo } from '../services/googleWorkspace';
import type { WorkspaceBackupPayload } from '../types/nilai';

export const AUTO_BACKUP_INTERVAL_MS = 5 * 60 * 1000;

function fnv1aHash(input: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Computes a fast deterministic signature of workspace data while ignoring
 * volatile fields such as `exportedAt` so periodic auto-backups skip unchanged state.
 */
export function computeBackupPayloadSignature(
  payload: WorkspaceBackupPayload | null
): string {
  if (!payload) return '';
  const canonical = JSON.stringify({
    version: payload.version ?? 2,
    activeClassId: payload.activeClassId ?? '',
    classes: payload.classes ?? [],
    raporTemplates: payload.raporTemplates ?? null,
    teacherAccounts: payload.teacherAccounts ?? null,
    globalSchoolIdentity: payload.globalSchoolIdentity ?? null,
  });
  return `${canonical.length.toString(36)}_${fnv1aHash(canonical, 0x811c9dc5)}_${fnv1aHash(
    canonical,
    0x9e3779b1
  )}`;
}

/**
 * Filters Drive backup files based on the active user's role & class scope.
 * Admin sees all files; Guru Kelas never sees multi-class Admin backups or other classes' scoped backups.
 */
export function filterDriveFilesForRole(
  files: DriveFileInfo[],
  options: { isAdmin: boolean; activeClassId?: string }
): DriveFileInfo[] {
  if (options.isAdmin) {
    return files;
  }

  const activeClassId = options.activeClassId?.trim() || '';
  const expectedTeacherScope = activeClassId ? `class_${activeClassId}` : '';

  return files.filter((file) => {
    const props = file.appProperties ?? {};
    const lowerName = file.name.toLowerCase();

    if (
      props.kind === 'all_classes_database' ||
      props.autoScope === 'admin' ||
      lowerName.includes('database lengkap') ||
      lowerName.includes('admin_backup') ||
      lowerName.includes('autobackup_semuakelas')
    ) {
      return false;
    }

    if (props.classId && activeClassId && props.classId !== activeClassId) {
      return false;
    }

    if (
      props.autoScope &&
      props.autoScope.startsWith('class_') &&
      expectedTeacherScope &&
      props.autoScope !== expectedTeacherScope
    ) {
      return false;
    }

    return true;
  });
}

export function formatAutoBackupCountdown(msRemaining: number): string {
  const safeSeconds = Math.max(0, Math.ceil(msRemaining / 1000));
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
