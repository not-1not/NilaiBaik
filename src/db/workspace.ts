import { and, asc, eq } from 'drizzle-orm';
import { db, isSqlConfigured } from './index.ts';
import { assistantMessages, classes, raporTemplates, users } from './schema.ts';
import type {
  AssistantChatMessage,
  ClassBundle,
  Phase,
  RaporTemplateStore,
} from '../types/nilai.ts';

interface MemUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  createdAt: Date;
  updatedAt: Date;
}

let memNextUserId = 1;
let memNextMsgId = 1;
const memUsersByUid = new Map<string, MemUser>();
const memUidByUserId = new Map<number, string>();
const memClassesByUid = new Map<string, Map<string, ClassBundle>>();
const memChatsByUidAndClass = new Map<string, AssistantChatMessage[]>();
const memTemplatesByUid = new Map<string, RaporTemplateStore>();

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName = '',
  photoUrl = ''
) {
  if (!isSqlConfigured) {
    const existing = memUsersByUid.get(uid);
    const now = new Date();
    if (existing) {
      existing.email = email;
      existing.displayName = displayName;
      existing.photoUrl = photoUrl;
      existing.updatedAt = now;
      return existing;
    }
    const created: MemUser = {
      id: memNextUserId++,
      uid,
      email,
      displayName,
      photoUrl,
      createdAt: now,
      updatedAt: now,
    };
    memUsersByUid.set(uid, created);
    memUidByUserId.set(created.id, uid);
    return created;
  }

  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName,
        photoUrl,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName,
          photoUrl,
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Gagal menyinkronkan profil pengguna ke database.', { cause: error });
  }
}

export async function getClassesForUid(uid: string): Promise<ClassBundle[]> {
  if (!isSqlConfigured) {
    const map = memClassesByUid.get(uid);
    return map ? Array.from(map.values()) : [];
  }

  try {
    const rows = await db
      .select({
        clientId: classes.clientId,
        name: classes.name,
        phase: classes.phase,
        schoolIdentity: classes.schoolIdentity,
        classIdentity: classes.classIdentity,
        gradingConfig: classes.gradingConfig,
        reminders: classes.reminders,
        students: classes.students,
        subjects: classes.subjects,
        scores: classes.scores,
        updatedAt: classes.updatedAt,
      })
      .from(classes)
      .innerJoin(users, eq(classes.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(asc(classes.id));

    return rows.map((row) => ({
      meta: {
        id: row.clientId,
        name: row.name,
        phase: (row.phase === 'Fase A' || row.phase === 'Fase B' || row.phase === 'Fase C'
          ? row.phase
          : 'Fase C') as Phase,
        schoolIdentity: row.schoolIdentity,
        classIdentity: row.classIdentity,
        gradingConfig: row.gradingConfig,
        reminders: Array.isArray(row.reminders) ? row.reminders : [],
        updatedAt: row.updatedAt.toISOString(),
      },
      students: Array.isArray(row.students) ? row.students : [],
      subjects: Array.isArray(row.subjects) ? row.subjects : [],
      scores: row.scores ?? {},
    }));
  } catch (error) {
    console.error('Database fetch classes failed:', error);
    throw new Error('Gagal memuat data kelas dari database Cloud SQL.', { cause: error });
  }
}

export async function upsertClassForUid(
  userId: number,
  bundle: ClassBundle
): Promise<void> {
  if (!isSqlConfigured) {
    const uid = memUidByUserId.get(userId);
    if (!uid) return;
    let map = memClassesByUid.get(uid);
    if (!map) {
      map = new Map<string, ClassBundle>();
      memClassesByUid.set(uid, map);
    }
    map.set(bundle.meta.id, {
      ...bundle,
      meta: {
        ...bundle.meta,
        updatedAt: new Date().toISOString(),
      },
    });
    return;
  }

  try {
    const reminders = Array.isArray(bundle.meta.reminders) ? bundle.meta.reminders : [];
    await db
      .insert(classes)
      .values({
        userId,
        clientId: bundle.meta.id,
        name: bundle.meta.name.trim() || 'Kelas',
        phase: bundle.meta.phase,
        schoolIdentity: bundle.meta.schoolIdentity,
        classIdentity: bundle.meta.classIdentity,
        gradingConfig: bundle.meta.gradingConfig,
        reminders,
        students: bundle.students,
        subjects: bundle.subjects,
        scores: bundle.scores,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [classes.userId, classes.clientId],
        set: {
          name: bundle.meta.name.trim() || 'Kelas',
          phase: bundle.meta.phase,
          schoolIdentity: bundle.meta.schoolIdentity,
          classIdentity: bundle.meta.classIdentity,
          gradingConfig: bundle.meta.gradingConfig,
          reminders,
          students: bundle.students,
          subjects: bundle.subjects,
          scores: bundle.scores,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Database upsert class failed:', error);
    throw new Error('Gagal menyimpan data kelas ke database Cloud SQL.', { cause: error });
  }
}

export async function deleteClassForUid(uid: string, clientId: string): Promise<void> {
  if (!isSqlConfigured) {
    memClassesByUid.get(uid)?.delete(clientId);
    return;
  }

  try {
    const [owner] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    if (!owner) return;

    await db
      .delete(classes)
      .where(and(eq(classes.userId, owner.id), eq(classes.clientId, clientId)));
  } catch (error) {
    console.error('Database delete class failed:', error);
    throw new Error('Gagal menghapus kelas dari database Cloud SQL.', { cause: error });
  }
}

export async function getChatMessagesForUid(
  uid: string,
  classClientId: string
): Promise<AssistantChatMessage[]> {
  if (!isSqlConfigured) {
    return memChatsByUidAndClass.get(`${uid}::${classClientId}`) ?? [];
  }

  try {
    const rows = await db
      .select({
        id: assistantMessages.id,
        role: assistantMessages.role,
        content: assistantMessages.content,
        model: assistantMessages.model,
        createdAt: assistantMessages.createdAt,
      })
      .from(assistantMessages)
      .innerJoin(users, eq(assistantMessages.userId, users.id))
      .where(and(eq(users.uid, uid), eq(assistantMessages.classClientId, classClientId)))
      .orderBy(asc(assistantMessages.id))
      .limit(60);

    return rows.map((r) => ({
      id: `sql_msg_${r.id}`,
      role: r.role === 'model' ? 'model' : 'user',
      content: r.content,
      model: r.model,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database fetch chat messages failed:', error);
    throw new Error('Gagal memuat riwayat percakapan asisten.', { cause: error });
  }
}

export async function appendChatTurnForUid(
  userId: number,
  classClientId: string,
  userMessage: string,
  modelReply: string,
  model: string
): Promise<void> {
  if (!isSqlConfigured) {
    const uid = memUidByUserId.get(userId);
    if (!uid) return;
    const key = `${uid}::${classClientId}`;
    const list = memChatsByUidAndClass.get(key) ?? [];
    const now = new Date().toISOString();
    list.push(
      { id: `mem_msg_${memNextMsgId++}`, role: 'user', content: userMessage, model, createdAt: now },
      { id: `mem_msg_${memNextMsgId++}`, role: 'model', content: modelReply, model, createdAt: now }
    );
    memChatsByUidAndClass.set(key, list.slice(-60));
    return;
  }

  try {
    await db.insert(assistantMessages).values([
      {
        userId,
        classClientId,
        role: 'user',
        content: userMessage,
        model,
      },
      {
        userId,
        classClientId,
        role: 'model',
        content: modelReply,
        model,
      },
    ]);
  } catch (error) {
    console.error('Database append chat failed:', error);
    throw new Error('Gagal menyimpan riwayat percakapan asisten.', { cause: error });
  }
}

export async function clearChatMessagesForUid(
  uid: string,
  classClientId: string
): Promise<void> {
  if (!isSqlConfigured) {
    memChatsByUidAndClass.delete(`${uid}::${classClientId}`);
    return;
  }

  try {
    const [owner] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    if (!owner) return;

    await db
      .delete(assistantMessages)
      .where(
        and(
          eq(assistantMessages.userId, owner.id),
          eq(assistantMessages.classClientId, classClientId)
        )
      );
  } catch (error) {
    console.error('Database clear chat failed:', error);
    throw new Error('Gagal menghapus riwayat percakapan asisten.', { cause: error });
  }
}

export async function getRaporTemplateStoreForUid(
  uid: string
): Promise<RaporTemplateStore | null> {
  if (!isSqlConfigured) {
    return memTemplatesByUid.get(uid) ?? null;
  }

  try {
    const [row] = await db
      .select({
        activeTemplateId: raporTemplates.activeTemplateId,
        customTemplates: raporTemplates.customTemplates,
      })
      .from(raporTemplates)
      .innerJoin(users, eq(raporTemplates.userId, users.id))
      .where(eq(users.uid, uid))
      .limit(1);

    if (!row) return null;
    return {
      activeTemplateId: row.activeTemplateId,
      customTemplates: Array.isArray(row.customTemplates) ? row.customTemplates : [],
    };
  } catch (error) {
    console.error('Database fetch rapor templates failed:', error);
    throw new Error('Gagal memuat template rapor dari Cloud SQL.', { cause: error });
  }
}

export async function upsertRaporTemplateStoreForUid(
  userId: number,
  store: RaporTemplateStore
): Promise<void> {
  if (!isSqlConfigured) {
    const uid = memUidByUserId.get(userId);
    if (!uid) return;
    memTemplatesByUid.set(uid, {
      activeTemplateId:
        typeof store.activeTemplateId === 'string' && store.activeTemplateId.trim()
          ? store.activeTemplateId.trim()
          : 'builtin_km_resmi_2hal',
      customTemplates: Array.isArray(store.customTemplates) ? store.customTemplates : [],
    });
    return;
  }

  try {
    const activeId =
      typeof store.activeTemplateId === 'string' && store.activeTemplateId.trim()
        ? store.activeTemplateId.trim()
        : 'builtin_km_resmi_2hal';
    const customList = Array.isArray(store.customTemplates)
      ? store.customTemplates
      : [];

    await db
      .insert(raporTemplates)
      .values({
        userId,
        activeTemplateId: activeId,
        customTemplates: customList,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: raporTemplates.userId,
        set: {
          activeTemplateId: activeId,
          customTemplates: customList,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Database upsert rapor templates failed:', error);
    throw new Error('Gagal menyimpan template rapor ke Cloud SQL.', { cause: error });
  }
}
