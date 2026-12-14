export type Phase = 'Fase A' | 'Fase B' | 'Fase C';
export type Semester = '1' | '2';
export type RoundingMode = 'integer' | 'decimal2';
export type Gender = 'L' | 'P';

export type UserRole = 'admin' | 'teacher';

export type AppModuleId =
  | 'admin'
  | 'dashboard'
  | 'students'
  | 'subjects'
  | 'grades'
  | 'katrol'
  | 'erapor'
  | 'analysis'
  | 'attendance'
  | 'groups'
  | 'turns'
  | 'kisikisi'
  | 'timer'
  | 'assistant'
  | 'reports'
  | 'settings';

export interface TeacherAccount {
  id: string;
  name: string;
  username: string;
  authUid?: string;
  email?: string;
  nip: string;
  active: boolean;
  assignedClassIds: string[];
  updatedAt: string;
}

export interface SchoolIdentity {
  schoolName: string;
  npsn: string;
  address: string;
  academicYear: string;
  semester: Semester;
  principalName: string;
  principalNip: string;
  schoolLogoDataUrl?: string;
}

export interface ClassIdentity {
  teacherName: string;
  teacherNip: string;
  subjectTeacherName: string;
}

export interface GradingConfig {
  weightNH: number;
  weightASTS: number;
  weightASAS: number;
  roundingMode: RoundingMode;
}

export type AcademicReminderCategory =
  | 'ASTS'
  | 'ASAS'
  | 'Remedial'
  | 'Rapor'
  | 'Lainnya';

export interface AcademicReminder {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  category: AcademicReminderCategory;
  notes?: string;
  completed?: boolean;
}

export interface ClassMetadata {
  id: string;
  name: string;
  phase: Phase;
  schoolIdentity: SchoolIdentity;
  classIdentity: ClassIdentity;
  gradingConfig: GradingConfig;
  reminders?: AcademicReminder[];
  assignedTeacherUsernames?: string[];
  assignedTeacherEmails?: string[];
  updatedAt: string;
}

export interface AttendanceMonth {
  sakit: number;
  izin: number;
  alpa: number;
}

export interface Student {
  id: string;
  orderIndex: number;
  nis: string;
  nisn: string;
  name: string;
  gender: Gender;
  attendanceByMonth: Record<string, AttendanceMonth>;
  p5Dimensions: string[];
  positiveTags: string[];
  improvementTags: string[];
  homeroomNote: string;
  ekskulRecords?: RaporEkskulItem[];
  achievements?: string[];
}

export interface NhColumnConfig {
  key: string; // NH1..NH8
  label: string; // e.g. "Tugas 1", "Kuis 1", "NH 1"
  enabled: boolean;
  tp: string; // Tujuan Pembelajaran
}

export interface Subject {
  id: string;
  orderIndex: number;
  name: string;
  kktp: number;
  nhColumns: NhColumnConfig[]; // Always length 8
}

export interface StudentScoreEntry {
  nh: (number | null)[]; // Always length 8
  asts: number | null;
  asas: number | null;
  reverseTarget?: number | null;
  reverseAutoCols?: AssessmentColumnKey[];
}

export type KatrolFinalMethod = 'to_kktp' | 'tiered' | 'proportional' | 'manual';

export interface KatrolFinalConfig {
  enabled: boolean;
  method: KatrolFinalMethod;
  alpha: number; // 0.1 - 1.0 for to_kktp
  kktpTarget: number; // override or subject kktp
  tierLowBoost: number; // for < kktp - 15
  tierMidBoost: number; // for < kktp
  tierHighBoost: number; // for >= kktp
  propMinTarget: number;
  propMaxTarget: number;
  manualBoost: number;
}

export type KatrolQuickMethod = 'sqrt' | 'flat_add' | 'raise_to_kktp';

export type AssessmentColumnKey =
  | 'NH1'
  | 'NH2'
  | 'NH3'
  | 'NH4'
  | 'NH5'
  | 'NH6'
  | 'NH7'
  | 'NH8'
  | 'ASTS'
  | 'ASAS';

export interface KatrolQuickConfig {
  enabled: boolean;
  targetColumn: AssessmentColumnKey;
  method: KatrolQuickMethod;
  flatPoints: number;
  kktpTarget: number;
}

export interface ReverseGradingConfig {
  enabled: boolean;
  manualCols: AssessmentColumnKey[];
  defaultTarget: number;
}

export interface SubjectScoreSheet {
  subjectId: string;
  gradesByStudent: Record<string, StudentScoreEntry>;
  eraporDescriptions?: Record<string, string>;
  katrolFinal: KatrolFinalConfig;
  katrolQuick: KatrolQuickConfig;
  reverseGrading?: ReverseGradingConfig;
}

export interface ClassBundle {
  meta: ClassMetadata;
  students: Student[];
  subjects: Subject[];
  scores: Record<string, SubjectScoreSheet>; // keyed by subjectId
}

export interface WorkspaceBackupPayload {
  version: number;
  exportedAt: string;
  activeClassId: string;
  classes: ClassBundle[];
  raporTemplates?: RaporTemplateStore;
  teacherAccounts?: TeacherAccount[];
  globalSchoolIdentity?: SchoolIdentity;
}

export interface ComputedStudentSubjectResult {
  rawNhAvg: number | null;
  effectiveNhAvg: number | null;
  rawAsts: number | null;
  effectiveAsts: number | null;
  rawAsas: number | null;
  effectiveAsas: number | null;
  rawFinal: number | null;
  quickAdjustedFinal: number | null;
  finalScore: number | null;
  delta: number;
  isKatrolApplied: boolean;
  predikat: 'A' | 'B' | 'C' | 'D' | '-';
  tuntas: boolean | null;
}

export interface AssistantChatMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  model?: string;
  createdAt: string;
}

export interface RaporEkskulItem {
  name: string;
  description: string;
}

export interface RaporMetadataLabels {
  studentNameLabel: string;
  nisNisnLabel: string;
  schoolLabel: string;
  addressLabel: string;
  classLabel: string;
  phaseLabel: string;
  semesterLabel: string;
  academicYearLabel: string;
}

export interface RaporTemplateConfig {
  id: string;
  name: string;
  source: 'builtin' | 'ocr' | 'custom';
  sourceFileName?: string;
  description?: string;
  twoPageLayout: boolean;
  repeatHeaderOnPage2: boolean;
  documentTitle: string;
  showSchoolBanner: boolean;
  showSchoolLogo?: boolean;
  metadataLabels: RaporMetadataLabels;
  subjectGroupLabel: string;
  showSubjectNumbers: boolean;
  firstSubjectNumberOnly: boolean;
  showKktpSubtext: boolean;
  showKokurikuler: boolean;
  kokurikulerTitle: string;
  kokurikulerActivityName: string;
  kokurikulerCustomText: string;
  showEkstrakurikuler: boolean;
  ekstrakurikulerTitle: string;
  ekstrakurikulerItems: RaporEkskulItem[];
  showAchievements?: boolean;
  achievementsTitle?: string;
  showAttendance: boolean;
  attendanceTitle: string;
  showHomeroomNote: boolean;
  homeroomNoteTitle: string;
  showPromotionBanner: boolean;
  promotionPrefix: string;
  promotionTextOverride: string;
  showParentResponse: boolean;
  parentResponseTitle: string;
  cityDateText: string;
  signatureLeftLabel: string;
  signatureCenterLabel: string;
  signatureRightLabel: string;
  showPageFooter: boolean;
  detectedSubjectsSummary?: string[];
  ocrNotes?: string;
  updatedAt: string;
}

export interface RaporTemplateStore {
  activeTemplateId: string;
  customTemplates: RaporTemplateConfig[];
}

