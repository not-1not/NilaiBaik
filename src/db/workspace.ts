import { and, asc, eq } from 'drizzle-orm';
import { db, isSqlConfigured } from './index.ts';
import { assistantMessages, classes, raporTemplates, users } from './schema.ts';
import type {
  AssistantChatMessage,
  ClassBundle,
  Phase,
  RaporTemplateStore,
} from '../types/nilai.ts';

function assertSqlConfigured(): void {
  if (!isSqlConfigured) {
    throw new Error('Cloud SQL belum dikonfigurasi pada server.');
  }
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName = '',
  photoUrl = ''
) {
  assertSqlConfigured();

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
  assertSqlConfigured();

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
  assertSqlConfigured();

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
  assertSqlConfigured();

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
  assertSqlConfigured();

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
  assertSqlConfigured();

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
  assertSqlConfigured();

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
  assertSqlConfigured();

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
  assertSqlConfigured();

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
