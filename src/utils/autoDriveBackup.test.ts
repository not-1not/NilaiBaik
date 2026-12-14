import assert from 'node:assert/strict';
import test from 'node:test';
import type { DriveFileInfo } from '../services/googleWorkspace';
import type { WorkspaceBackupPayload } from '../types/nilai';
import {
  AUTO_BACKUP_INTERVAL_MS,
  computeBackupPayloadSignature,
  filterDriveFilesForRole,
  formatAutoBackupCountdown,
} from './autoDriveBackup';
import { createTestClassFixture } from './testFixtures';

test('AUTO_BACKUP_INTERVAL_MS is exactly 5 minutes', () => {
  assert.equal(AUTO_BACKUP_INTERVAL_MS, 300_000);
});

test('computeBackupPayloadSignature ignores exportedAt changes and detects real edits', () => {
  const baseFixture = createTestClassFixture();
  const bundle = {
    ...baseFixture,
    meta: {
      ...baseFixture.meta,
      id: 'cls_5a',
      name: 'Kelas V-A',
    },
  };
  const basePayload: WorkspaceBackupPayload = {
    version: 2,
    exportedAt: '2026-12-14T08:00:00.000Z',
    activeClassId: 'cls_5a',
    classes: [bundle],
  };

  const laterTimestampPayload: WorkspaceBackupPayload = {
    ...basePayload,
    exportedAt: '2026-12-14T08:05:00.000Z',
  };

  assert.equal(
    computeBackupPayloadSignature(basePayload),
    computeBackupPayloadSignature(laterTimestampPayload)
  );

  const modifiedPayload: WorkspaceBackupPayload = {
    ...basePayload,
    classes: [
      {
        ...bundle,
        meta: {
          ...bundle.meta,
          name: 'Kelas V-B',
        },
      },
    ],
  };

  assert.notEqual(
    computeBackupPayloadSignature(basePayload),
    computeBackupPayloadSignature(modifiedPayload)
  );
});

test('filterDriveFilesForRole restricts Guru Kelas away from Admin and sibling-class files', () => {
  const files: DriveFileInfo[] = [
    { id: '1', name: 'NILAIBAIK Database Lengkap (3 Kelas).xlsx', appProperties: { kind: 'all_classes_database' } },
    { id: '2', name: 'NILAIBAIK_AutoBackup_SemuaKelas.json', appProperties: { autoScope: 'admin' } },
    { id: '3', name: 'NILAIBAIK - Kelas V-A', appProperties: { kind: 'database_crud', classId: 'cls_5a' } },
    { id: '4', name: 'NILAIBAIK - Kelas VI-A', appProperties: { kind: 'database_crud', classId: 'cls_6a' } },
    { id: '5', name: 'NILAIBAIK_AutoBackup_Kelas_V_A.json', appProperties: { autoScope: 'class_cls_5a', classId: 'cls_5a' } },
    { id: '6', name: 'NILAIBAIK_AutoBackup_Kelas_VI_A.json', appProperties: { autoScope: 'class_cls_6a', classId: 'cls_6a' } },
    { id: '7', name: 'NILAIBAIK_Admin_Backup_2026-12-14.json' },
  ];

  const adminFiles = filterDriveFilesForRole(files, { isAdmin: true });
  assert.equal(adminFiles.length, 7);

  const teacherFiles = filterDriveFilesForRole(files, {
    isAdmin: false,
    activeClassId: 'cls_5a',
  });
  assert.deepEqual(
    teacherFiles.map((f) => f.id),
    ['3', '5']
  );
});

test('formatAutoBackupCountdown formats mm:ss cleanly', () => {
  assert.equal(formatAutoBackupCountdown(300_000), '05:00');
  assert.equal(formatAutoBackupCountdown(61_200), '01:02');
  assert.equal(formatAutoBackupCountdown(0), '00:00');
});
