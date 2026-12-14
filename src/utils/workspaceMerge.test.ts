import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyClassBundle, stripSampleClasses } from '../data/seedData';
import type { TeacherAccount } from '../types/nilai';
import {
  ADMIN_EMAIL,
  computeAssignedTeacherEmailsForClass,
  getAccessibleClassesForRole,
  isAllowedAdminEmail,
  mergeCloudAndLocalWorkspaces,
  resolveUserRoleFromAccount,
  sanitizeDocId,
  syncAssignedEmailsAcrossClasses,
} from './workspaceMerge';
import { PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI } from './raporTemplates';

test('isAllowedAdminEmail restricts Google login strictly to verified admin email', () => {
  assert.equal(isAllowedAdminEmail(ADMIN_EMAIL, true), true);
  assert.equal(isAllowedAdminEmail('WebSDN3Purwosari@GMAIL.COM ', true), true);
  assert.equal(isAllowedAdminEmail(ADMIN_EMAIL, false), false);
  assert.equal(isAllowedAdminEmail('guru@sdn3.sch.id', true), false);
  assert.equal(isAllowedAdminEmail(null, true), false);
});

test('resolveUserRoleFromAccount resolves admin, active teacher, inactive teacher, and unauthorized', () => {
  const activeTeacher: TeacherAccount = {
    id: 'guru_1',
    name: 'Ibu Sari',
    email: 'sari@sdn3.sch.id',
    nip: '19880101',
    active: true,
    assignedClassIds: ['kelas_1a'],
    updatedAt: '2026-12-10T00:00:00Z',
  };
  const inactiveTeacher: TeacherAccount = { ...activeTeacher, active: false };

  assert.deepEqual(resolveUserRoleFromAccount(ADMIN_EMAIL, true, null), {
    status: 'admin',
    role: 'admin',
  });
  assert.deepEqual(
    resolveUserRoleFromAccount('SARI@sdn3.sch.id', true, activeTeacher),
    { status: 'teacher', role: 'teacher' }
  );
  assert.deepEqual(
    resolveUserRoleFromAccount('sari@sdn3.sch.id', true, inactiveTeacher),
    { status: 'inactive', role: null }
  );
  assert.deepEqual(
    resolveUserRoleFromAccount('other@gmail.com', true, activeTeacher),
    { status: 'unauthorized', role: null }
  );
  assert.deepEqual(
    resolveUserRoleFromAccount('sari@sdn3.sch.id', false, activeTeacher),
    { status: 'unauthorized', role: null }
  );
});

test('syncAssignedEmailsAcrossClasses and getAccessibleClassesForRole scope teachers strictly', () => {
  const c1 = createEmptyClassBundle({ id: 'kelas_1a', name: 'Kelas 1A' });
  const c2 = createEmptyClassBundle({ id: 'kelas_2b', name: 'Kelas 2B' });

  const accounts: TeacherAccount[] = [
    {
      id: 'guru_1',
      name: 'Pak Budi',
      email: 'Budi@Gmail.com',
      nip: '',
      active: true,
      assignedClassIds: ['kelas_1a'],
      updatedAt: '2026-12-10T00:00:00Z',
    },
    {
      id: 'guru_2',
      name: 'Ibu Nonaktif',
      email: 'nonaktif@gmail.com',
      nip: '',
      active: false,
      assignedClassIds: ['kelas_1a', 'kelas_2b'],
      updatedAt: '2026-12-10T00:00:00Z',
    },
  ];

  assert.deepEqual(computeAssignedTeacherEmailsForClass('kelas_1a', accounts), [
    'budi@gmail.com',
  ]);
  const synced = syncAssignedEmailsAcrossClasses([c1, c2], accounts);
  assert.deepEqual(synced[0].meta.assignedTeacherEmails, ['budi@gmail.com']);
  assert.deepEqual(synced[1].meta.assignedTeacherEmails, []);

  assert.equal(
    getAccessibleClassesForRole(synced, 'admin', ADMIN_EMAIL).length,
    2
  );
  const budiClasses = getAccessibleClassesForRole(
    synced,
    'teacher',
    'budi@gmail.com',
    accounts[0]
  );
  assert.equal(budiClasses.length, 1);
  assert.equal(budiClasses[0].meta.id, 'kelas_1a');
});

test('stripSampleClasses removes kelas_5a_contoh sample class while keeping real classes', () => {
  const sample = createEmptyClassBundle({ id: 'kelas_5a_contoh', name: 'Kelas V-A' });
  const realClass = createEmptyClassBundle({ id: 'kelas_4b_real', name: 'Kelas IV-B' });

  const { cleaned, removedSample } = stripSampleClasses([sample, realClass]);
  assert.equal(removedSample, true);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].meta.id, 'kelas_4b_real');
});

test('mergeCloudAndLocalWorkspaces preserves all classes from cloud and unsynced local classes', () => {
  const cloudClass = createEmptyClassBundle({ id: 'kelas_cloud_1', name: 'Kelas 1A' });
  cloudClass.meta.updatedAt = '2026-12-10T08:00:00.000Z';

  const localNewClass = createEmptyClassBundle({ id: 'kelas_local_2', name: 'Kelas 2A' });
  localNewClass.meta.updatedAt = '2026-12-12T08:00:00.000Z';

  const result = mergeCloudAndLocalWorkspaces({
    cloudClasses: [cloudClass],
    cloudActiveClassId: 'kelas_cloud_1',
    cloudTemplates: {
      activeTemplateId: PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id,
      customTemplates: [],
    },
    localClasses: [localNewClass],
    localActiveClassId: 'kelas_local_2',
    localTemplates: {
      activeTemplateId: PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id,
      customTemplates: [],
    },
  });

  assert.equal(result.classes.length, 2);
  assert.equal(result.hasLocalAdditionsForCloud, true);
  assert.equal(result.activeClassId, 'kelas_cloud_1');
  assert.ok(result.classes.some((c) => c.meta.id === 'kelas_cloud_1'));
  assert.ok(result.classes.some((c) => c.meta.id === 'kelas_local_2'));
});

test('sanitizeDocId converts invalid characters into Firestore-safe document IDs', () => {
  assert.equal(sanitizeDocId('kelas 5A/2026'), 'kelas_5A_2026');
  assert.match(sanitizeDocId('valid_id-1'), /^[a-zA-Z0-9_-]+$/);
});
