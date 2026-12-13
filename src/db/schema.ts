import { relations } from 'drizzle-orm';
import {
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type {
  AcademicReminder,
  ClassIdentity,
  GradingConfig,
  RaporTemplateConfig,
  SchoolIdentity,
  Student,
  Subject,
  SubjectScoreSheet,
} from '../types/nilai.ts';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  photoUrl: text('photo_url').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const classes = pgTable(
  'classes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    clientId: text('client_id').notNull(),
    name: text('name').notNull(),
    phase: text('phase').notNull(),
    schoolIdentity: jsonb('school_identity').$type<SchoolIdentity>().notNull(),
    classIdentity: jsonb('class_identity').$type<ClassIdentity>().notNull(),
    gradingConfig: jsonb('grading_config').$type<GradingConfig>().notNull(),
    reminders: jsonb('reminders').$type<AcademicReminder[]>().notNull().default([]),
    students: jsonb('students').$type<Student[]>().notNull().default([]),
    subjects: jsonb('subjects').$type<Subject[]>().notNull().default([]),
    scores: jsonb('scores').$type<Record<string, SubjectScoreSheet>>().notNull().default({}),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('classes_user_client_unique_idx').on(table.userId, table.clientId),
  ]
);

export const raporTemplates = pgTable('rapor_templates', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  activeTemplateId: text('active_template_id')
    .notNull()
    .default('builtin_km_resmi_2hal'),
  customTemplates: jsonb('custom_templates')
    .$type<RaporTemplateConfig[]>()
    .notNull()
    .default([]),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const assistantMessages = pgTable('assistant_messages', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  classClientId: text('class_client_id').notNull(),
  role: text('role').notNull(),
  content: text('content').notNull(),
  model: text('model').notNull().default('gemini-4-hydrogen'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many, one }) => ({
  classes: many(classes),
  assistantMessages: many(assistantMessages),
  raporTemplateStore: one(raporTemplates),
}));

export const classesRelations = relations(classes, ({ one }) => ({
  owner: one(users, {
    fields: [classes.userId],
    references: [users.id],
  }),
}));

export const raporTemplatesRelations = relations(raporTemplates, ({ one }) => ({
  owner: one(users, {
    fields: [raporTemplates.userId],
    references: [users.id],
  }),
}));

export const assistantMessagesRelations = relations(assistantMessages, ({ one }) => ({
  owner: one(users, {
    fields: [assistantMessages.userId],
    references: [users.id],
  }),
}));
