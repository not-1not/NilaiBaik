import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultSchoolIdentity } from '../data/seedData';
import {
  clearAllLocalDatabases,
  DB_RESET_EPOCH_KEY,
  ensureRawDatabaseResetEpoch,
  RAW_DB_RESET_EPOCH,
} from '../services/indexedDb';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(k: string) {
      return store.has(k) ? store.get(k)! : null;
    },
    setItem(k: string, v: string) {
      store.set(k, String(v));
    },
    removeItem(k: string) {
      store.delete(k);
    },
    clear() {
      store.clear();
    },
    has(k: string) {
      return store.has(k);
    },
  };
}

test('createDefaultSchoolIdentity produces raw blank school identity without sample school name', () => {
  const identity = createDefaultSchoolIdentity();
  assert.equal(identity.schoolName, '');
  assert.equal(identity.npsn, '');
  assert.equal(identity.address, '');
  assert.equal(identity.principalName, '');
  assert.equal(identity.principalNip, '');
});

test('clearAllLocalDatabases and ensureRawDatabaseResetEpoch wipe legacy keys once per epoch', async () => {
  const prevLocal = (globalThis as Record<string, unknown>).localStorage;
  const prevSession = (globalThis as Record<string, unknown>).sessionStorage;

  const ls = createMemoryStorage({
    nilaikita_fallback_state: '{"classes":[{"meta":{"id":"k1"}}]}',
    nilaikita_rapor_templates_v1: '{"customTemplates":[{}]}',
    nilaikita_assistant_chats_v1: '{"k1":[]}',
    nilaibaik_auto_backup_v1_admin: '{"enabled":true}',
    unrelated_pref: 'keep',
  });
  const ss = createMemoryStorage({
    nilaibaik_local_role_session_v1: '{"role":"admin","selectedClassId":null}',
  });

  (globalThis as Record<string, unknown>).localStorage = ls;
  (globalThis as Record<string, unknown>).sessionStorage = ss;

  try {
    // First boot in new epoch wipes legacy data and writes epoch marker
    const didWipeFirst = await ensureRawDatabaseResetEpoch();
    assert.equal(didWipeFirst, true);
    assert.equal(ls.getItem(DB_RESET_EPOCH_KEY), RAW_DB_RESET_EPOCH);
    assert.equal(ls.has('nilaikita_fallback_state'), false);
    assert.equal(ls.has('nilaikita_rapor_templates_v1'), false);
    assert.equal(ls.has('nilaikita_assistant_chats_v1'), false);
    assert.equal(ls.has('nilaibaik_auto_backup_v1_admin'), false);
    assert.equal(ss.has('nilaibaik_local_role_session_v1'), false);
    assert.equal(ls.getItem('unrelated_pref'), 'keep');

    // Subsequent writes by user persist across reloads on same epoch
    ls.setItem('nilaikita_fallback_state', '{"classes":[{"meta":{"id":"baru"}}]}');
    const didWipeSecond = await ensureRawDatabaseResetEpoch();
    assert.equal(didWipeSecond, false);
    assert.equal(
      ls.getItem('nilaikita_fallback_state'),
      '{"classes":[{"meta":{"id":"baru"}}]}'
    );

    // Explicit clearAllLocalDatabases wipes everything again
    await clearAllLocalDatabases();
    assert.equal(ls.has('nilaikita_fallback_state'), false);
  } finally {
    (globalThis as Record<string, unknown>).localStorage = prevLocal;
    (globalThis as Record<string, unknown>).sessionStorage = prevSession;
  }
});
