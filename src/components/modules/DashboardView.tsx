import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CalendarClock,
  FileSpreadsheet,
  Shuffle,
  Timer,
  Users,
  UsersRound,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ThemeMode } from '../../hooks/useTheme';
import type { AppModuleId, ClassBundle } from '../../types/nilai';
import {
  computeSubjectResultsForClass,
  formatScoreDisplay,
  getStudentTotalAttendance,
} from '../../utils/calculations';
import { SubjectAverageChart } from '../charts/SubjectAverageChart';

interface DashboardViewProps {
  activeClass: ClassBundle;
  onNavigate: (module: AppModuleId) => void;
  theme?: ThemeMode;
}

function CircularProgressRing({
  percentage,
  label,
  sublabel,
  strokeColor,
  trackColor = '#E2E8F0',
}: {
  percentage: number | null;
  label: string;
  sublabel: string;
  strokeColor: string;
  trackColor?: string;
}) {
  const safePct = percentage !== null ? Math.min(100, Math.max(0, percentage)) : 0;
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (safePct / 100) * circumference;

  return (
    <div className="flex flex-col items-center text-center gap-2">
      <div className="relative w-24 h-24 flex items-center justify-center">
        <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96" aria-hidden="true">
          <circle
            cx="48"
            cy="48"
            r={radius}
            fill="none"
            stroke={trackColor}
            strokeWidth="8"
          />
          <circle
            cx="48"
            cy="48"
            r={radius}
            fill="none"
            stroke={percentage !== null ? strokeColor : '#CBD5E1'}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-lg font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            {percentage !== null ? `${Math.round(safePct)}%` : '–'}
          </span>
        </div>
      </div>
      <div>
        <div className="text-xs font-bold text-slate-800 dark:text-slate-200">{label}</div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">{sublabel}</div>
      </div>
    </div>
  );
}

interface AreaTrendPoint {
  name: string;
  fullName: string;
  avg: number;
  kktp: number;
}

function AreaTrendTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: AreaTrendPoint }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;
  return (
    <div className="bg-[#0F172A] border border-slate-700 text-white rounded-xl px-3 py-2 text-xs shadow-lg space-y-0.5">
      <div className="font-bold">{point.fullName}</div>
      <div className="font-mono tabular-nums text-blue-300">
        Rata-rata: {point.avg.toFixed(1)} (KKTP {point.kktp})
      </div>
    </div>
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function DashboardView({ activeClass, onNavigate, theme = 'light' }: DashboardViewProps) {
  const isDark = theme === 'dark';
  const { students, subjects, scores, meta } = activeClass;
  const rounding = meta.gradingConfig.roundingMode;
  const [studentFilter, setStudentFilter] = useState<'priority' | 'all'>('priority');
  const [showAllRows, setShowAllRows] = useState(false);

  const dashboardStats = useMemo(() => {
    const perSubjectMaps = subjects.map((subj) => ({
      subject: subj,
      map: computeSubjectResultsForClass(
        students,
        subj,
        scores[subj.id],
        meta.gradingConfig
      ),
    }));

    const subjectSummaries = perSubjectMaps.map(({ subject, map }) => {
      const validScores = Object.values(map).filter((r) => r.finalScore !== null);
      const avg =
        validScores.length > 0
          ? validScores.reduce((acc, r) => acc + (r.finalScore ?? 0), 0) /
            validScores.length
          : null;
      const tuntasCount = validScores.filter((r) => r.tuntas === true).length;
      const remedialCount = validScores.filter((r) => r.tuntas === false).length;

      return {
        subject,
        avg,
        tuntasCount,
        remedialCount,
        totalScored: validScores.length,
        katrolActive:
          Boolean(scores[subject.id]?.katrolFinal?.enabled) ||
          Boolean(scores[subject.id]?.katrolQuick?.enabled),
      };
    });

    const allSubjectAverages = subjectSummaries
      .map((s) => s.avg)
      .filter((v): v is number => v !== null);

    const overallClassAvg =
      allSubjectAverages.length > 0
        ? allSubjectAverages.reduce((a, b) => a + b, 0) / allSubjectAverages.length
        : null;

    let studentsAllTuntas = 0;
    let studentsWithRemedial = 0;
    let studentsUnscored = 0;
    let totalScoredCells = 0;
    const totalPossibleCells = students.length * subjects.length;

    const studentRows = students.map((stu) => {
      let sum = 0;
      let count = 0;
      let remedialSubjects = 0;
      for (const { map } of perSubjectMaps) {
        const res = map[stu.id];
        if (res && res.finalScore !== null) {
          sum += res.finalScore;
          count++;
          totalScoredCells++;
          if (res.tuntas === false) {
            remedialSubjects++;
          }
        }
      }

      const avgScore = count > 0 ? sum / count : null;
      const status: 'tuntas' | 'remedial' | 'unscored' =
        count === 0 ? 'unscored' : remedialSubjects > 0 ? 'remedial' : 'tuntas';

      if (status === 'tuntas') studentsAllTuntas++;
      else if (status === 'remedial') studentsWithRemedial++;
      else studentsUnscored++;

      const attendance = getStudentTotalAttendance(stu);
      return {
        student: stu,
        avgScore,
        scoredCount: count,
        remedialSubjects,
        status,
        attendance,
        absenceTotal: attendance.sakit + attendance.izin + attendance.alpa,
      };
    });

    const scoredStudentCount = studentsAllTuntas + studentsWithRemedial;
    const masteryPct =
      scoredStudentCount > 0
        ? (studentsAllTuntas / scoredStudentCount) * 100
        : null;

    const completenessPct =
      totalPossibleCells > 0
        ? (totalScoredCells / totalPossibleCells) * 100
        : null;

    const zeroAlpaStudents = studentRows.filter((r) => r.attendance.alpa === 0).length;
    const attendanceCleanPct =
      students.length > 0 ? (zeroAlpaStudents / students.length) * 100 : null;

    const trendPoints: AreaTrendPoint[] = subjectSummaries
      .filter((s) => s.avg !== null)
      .map((s) => ({
        name:
          s.subject.name.length > 8
            ? `${s.subject.name.slice(0, 7)}…`
            : s.subject.name,
        fullName: s.subject.name,
        avg: Number((s.avg ?? 0).toFixed(1)),
        kktp: s.subject.kktp,
      }));

    return {
      subjectSummaries,
      overallClassAvg,
      studentsAllTuntas,
      studentsWithRemedial,
      studentsUnscored,
      totalScoredCells,
      totalPossibleCells,
      masteryPct,
      completenessPct,
      attendanceCleanPct,
      zeroAlpaStudents,
      studentRows,
      trendPoints,
    };
  }, [students, subjects, scores, meta.gradingConfig]);

  const subjectsWithTp = subjects.filter((s) =>
    s.nhColumns.some((c) => c.enabled && c.tp.trim().length > 0)
  ).length;

  const upcomingReminders = [...(meta.reminders ?? [])]
    .filter((r) => !r.completed)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 3);

  const filteredStudents = useMemo(() => {
    const base =
      studentFilter === 'priority'
        ? [...dashboardStats.studentRows].sort((a, b) => {
            const rank = { remedial: 0, unscored: 1, tuntas: 2 };
            if (rank[a.status] !== rank[b.status]) {
              return rank[a.status] - rank[b.status];
            }
            return (a.avgScore ?? 999) - (b.avgScore ?? 999);
          })
        : dashboardStats.studentRows;
    return showAllRows ? base : base.slice(0, 6);
  }, [dashboardStats.studentRows, studentFilter, showAllRows]);

  const maleCount = students.filter((s) => s.gender === 'L').length;
  const femaleCount = students.filter((s) => s.gender === 'P').length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT PRIMARY BENTO COLUMN (~58%) */}
        <div className="xl:col-span-7 space-y-5">
          {/* Card 1: Class Hero & Highlight Rata-rata Kelas Tile */}
          <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight truncate">
                  {meta.name}
                </h2>
                <span className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                  · {meta.phase}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate">
                {meta.schoolIdentity.schoolName} · Wali: {meta.classIdentity.teacherName} · Sem{' '}
                {meta.schoolIdentity.semester} ({meta.schoolIdentity.academicYear})
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('grades')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
                >
                  Input Nilai
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('katrol')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Katrol Nilai
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('erapor')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Deskripsi e-Rapor
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-blue-50/90 dark:bg-blue-950/50 border border-blue-200/70 dark:border-blue-800/60 px-5 py-3.5 sm:min-w-[200px] shrink-0">
              <div className="text-[11px] font-semibold text-blue-800 dark:text-blue-300">
                Rata-rata Kelas
              </div>
              <div className="font-mono text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                {dashboardStats.overallClassAvg !== null
                  ? formatScoreDisplay(dashboardStats.overallClassAvg, rounding)
                  : '–'}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums mt-1">
                NH {meta.gradingConfig.weightNH}% · ASTS {meta.gradingConfig.weightASTS}% · ASAS{' '}
                {meta.gradingConfig.weightASAS}%
              </div>
            </div>
          </section>

          {/* Card 2: Distribusi Nilai per Mata Pelajaran (Capsule Bar Chart + KKTP Bars) */}
          <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Distribusi Nilai per Mata Pelajaran
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Perbandingan rata-rata nilai akhir kelas terhadap ambang KKTP masing-masing mapel.
                </p>
              </div>
              <div className="text-right tabular-nums">
                <div className="font-mono text-base font-extrabold text-blue-700 dark:text-blue-400">
                  {dashboardStats.totalScoredCells}/{dashboardStats.totalPossibleCells}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">sel nilai terisi</div>
              </div>
            </div>

            {dashboardStats.subjectSummaries.length === 0 ? (
              <div className="py-10 text-center space-y-2.5">
                <AlertCircle className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  Belum ada mata pelajaran pada kelas ini.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('subjects')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                >
                  Tambah Mata Pelajaran
                </button>
              </div>
            ) : (
              <>
                <SubjectAverageChart activeClass={activeClass} height={240} theme={theme} />

                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {dashboardStats.subjectSummaries.map((item) => {
                    const avgVal = item.avg ?? 0;
                    const meetsKktp = item.avg !== null && item.avg >= item.subject.kktp;
                    return (
                      <div
                        key={item.subject.id}
                        className="rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/75 dark:border-slate-800 p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0 truncate">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {item.subject.name}
                            </span>
                            <span className="text-slate-400 dark:text-slate-500 tabular-nums">
                              {' '}
                              · KKTP {item.subject.kktp}
                            </span>
                          </div>
                          <span
                            className={`font-mono font-bold tabular-nums shrink-0 ${
                              item.avg === null
                                ? 'text-slate-400 dark:text-slate-500'
                                : meetsKktp
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {item.avg !== null
                              ? formatScoreDisplay(item.avg, rounding)
                              : '–'}
                          </span>
                        </div>

                        <div className="relative h-2 bg-slate-200/80 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              item.avg === null
                                ? 'bg-slate-300 dark:bg-slate-700'
                                : meetsKktp
                                ? 'bg-blue-600 dark:bg-blue-500'
                                : 'bg-amber-500'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(0, avgVal))}%` }}
                          />
                          <div
                            className="absolute top-0 bottom-0 w-0.5 bg-slate-900/75 dark:bg-slate-200/85"
                            style={{ left: `${Math.min(100, item.subject.kktp)}%` }}
                            title={`Batas KKTP ${item.subject.kktp}`}
                          />
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>
                            {item.tuntasCount} Tuntas · {item.remedialCount} Remedial
                            {item.katrolActive ? ' · Katrol' : ''}
                          </span>
                          <span>
                            {item.totalScored}/{students.length} dinilai
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          {/* Card 3: Daftar Siswa & Status Ketuntasan (Adapts Reference "Last tasks" Table) */}
          <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Pantauan Ketuntasan Siswa
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {students.length} siswa total · {dashboardStats.studentsAllTuntas} tuntas ·{' '}
                  {dashboardStats.studentsWithRemedial} perlu pendampingan
                </p>
              </div>

              <div className="inline-flex rounded-xl bg-slate-100/90 dark:bg-slate-800/90 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setStudentFilter('priority')}
                  className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                    studentFilter === 'priority'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Prioritas Remedial
                </button>
                <button
                  type="button"
                  onClick={() => setStudentFilter('all')}
                  className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                    studentFilter === 'all'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Urutan Kelas
                </button>
              </div>
            </div>

            {students.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <Users className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Belum ada data siswa di kelas ini.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('students')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-semibold hover:bg-blue-800 dark:hover:bg-blue-500"
                >
                  Tambah Data Siswa
                </button>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto -mx-2 px-2">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                        <th className="py-2.5 pr-3">Siswa</th>
                        <th className="py-2.5 px-2 whitespace-nowrap">Mapel Dinilai</th>
                        <th className="py-2.5 px-2 whitespace-nowrap">Kehadiran</th>
                        <th className="py-2.5 px-2 whitespace-nowrap">Status</th>
                        <th className="py-2.5 pl-2 text-right whitespace-nowrap">Rata-rata</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {filteredStudents.map((row) => (
                        <tr
                          key={row.student.id}
                          className={`transition-colors ${
                            row.status === 'remedial'
                              ? 'bg-amber-50/40 dark:bg-amber-950/20 hover:bg-amber-50/70 dark:hover:bg-amber-950/35'
                              : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <td className="py-2.5 pr-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                                  row.status === 'remedial'
                                    ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                                    : row.status === 'tuntas'
                                    ? 'bg-blue-100 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {getInitials(row.student.name)}
                              </div>
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[190px]">
                                  {row.student.name}
                                </div>
                                <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                                  NIS {row.student.nis || '-'}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-2 font-mono text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {row.scoredCount}/{subjects.length}
                          </td>
                          <td className="py-2.5 px-2 text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {row.absenceTotal === 0
                              ? 'Hadir Penuh'
                              : `S:${row.attendance.sakit} I:${row.attendance.izin} A:${row.attendance.alpa}`}
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap">
                            {row.status === 'tuntas' && (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 font-semibold text-[11px]">
                                Tuntas
                              </span>
                            )}
                            {row.status === 'remedial' && (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold text-[11px]">
                                {row.remedialSubjects} Mapel Remedial
                              </span>
                            )}
                            {row.status === 'unscored' && (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium text-[11px]">
                                Belum Dinilai
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                            {row.avgScore !== null
                              ? formatScoreDisplay(row.avgScore, rounding)
                              : '–'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {students.length > 6 && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => setShowAllRows((prev) => !prev)}
                      className="font-semibold text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300"
                    >
                      {showAllRows
                        ? 'Tampilkan ringkas (6 siswa)'
                        : `Tampilkan seluruh ${students.length} siswa`}
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('analysis')}
                      className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    >
                      Buka Analisis &amp; Remedial
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        {/* RIGHT SECONDARY BENTO COLUMN (~42%) */}
        <div className="xl:col-span-5 space-y-5">
          {/* Card 1: Ketuntasan & Area Sebaran Mapel (Adapts Top-Right "Task" Card) */}
          <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Ketuntasan Belajar
                </div>
                <div className="font-mono text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                  {dashboardStats.masteryPct !== null
                    ? `${Math.round(dashboardStats.masteryPct)}%`
                    : '–'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Siswa mencapai seluruh KKTP
                </div>
              </div>

              <div className="space-y-1.5 min-w-[140px]">
                <div className="flex items-center justify-between gap-3 px-2.5 py-1 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/50 text-xs">
                  <span className="text-emerald-800 dark:text-emerald-300 font-medium">Tuntas</span>
                  <span className="font-mono font-bold text-emerald-900 dark:text-emerald-200 tabular-nums">
                    {dashboardStats.studentsAllTuntas}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 px-2.5 py-1 rounded-xl bg-amber-50/90 dark:bg-amber-950/50 text-xs">
                  <span className="text-amber-800 dark:text-amber-300 font-medium">Remedial</span>
                  <span className="font-mono font-bold text-amber-900 dark:text-amber-200 tabular-nums">
                    {dashboardStats.studentsWithRemedial}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs">
                  <span className="text-slate-600 dark:text-slate-300 font-medium">Belum</span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                    {dashboardStats.studentsUnscored}
                  </span>
                </div>
              </div>
            </div>

            {dashboardStats.trendPoints.length > 0 ? (
              <div className="h-[145px] w-full pt-1">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={dashboardStats.trendPoints}
                    margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="nilaiBaikAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563EB" stopOpacity={isDark ? 0.38 : 0.28} />
                        <stop offset="95%" stopColor="#2563EB" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10, fill: isDark ? '#94A3B8' : '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 10, fill: isDark ? '#64748B' : '#94A3B8' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<AreaTrendTooltip />} />
                    <Area
                      type="monotone"
                      dataKey="avg"
                      stroke="#2563EB"
                      strokeWidth={2.5}
                      fill="url(#nilaiBaikAreaGrad)"
                      dot={{ r: 3, fill: '#2563EB', strokeWidth: 2, stroke: isDark ? '#111A2E' : '#FFFFFF' }}
                      activeDot={{ r: 5, fill: '#1D4ED8' }}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[110px] rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] border border-dashed border-slate-200 dark:border-slate-700 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                Kurva tren rata-rata mapel tampil setelah nilai diinput.
              </div>
            )}
          </section>

          {/* Card 2: Progres Kelas — 3 Circular SVG Rings (Adapts Reference "Progress" Card) */}
          <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Progres Kelas</h2>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap"
              >
                Kelola Absensi
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-1">
              <CircularProgressRing
                percentage={dashboardStats.masteryPct}
                label="Tuntas KKTP"
                sublabel={`${dashboardStats.studentsAllTuntas}/${
                  dashboardStats.studentsAllTuntas + dashboardStats.studentsWithRemedial
                } siswa`}
                strokeColor="#2563EB"
                trackColor={isDark ? '#1E293B' : '#E2E8F0'}
              />
              <CircularProgressRing
                percentage={dashboardStats.completenessPct}
                label="Kelengkapan"
                sublabel={`${dashboardStats.totalScoredCells}/${dashboardStats.totalPossibleCells} nilai`}
                strokeColor="#0EA5E9"
                trackColor={isDark ? '#1E293B' : '#E2E8F0'}
              />
              <CircularProgressRing
                percentage={dashboardStats.attendanceCleanPct}
                label="Tanpa Alpa"
                sublabel={`${dashboardStats.zeroAlpaStudents}/${students.length} siswa`}
                strokeColor="#10B981"
                trackColor={isDark ? '#1E293B' : '#E2E8F0'}
              />
            </div>
          </section>

          {/* Row 3: High-Contrast Dark Card + Quick Classroom Tools Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {/* Dark Contrast Bento Summary Card (Adapts Reference "Per month" Dark Card) */}
            <section className="bg-[#0F172A] dark:border dark:border-slate-800 text-white rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-300">
                  Ringkasan Rombel
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('students')}
                  className="text-[11px] font-semibold text-blue-300 hover:text-blue-200 whitespace-nowrap"
                >
                  Data Kelas →
                </button>
              </div>

              <div className="space-y-4">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <div className="font-mono text-2xl font-extrabold tabular-nums">
                      {students.length}
                    </div>
                    <div className="text-xs text-slate-300">
                      Siswa ({maleCount} L · {femaleCount} P)
                    </div>
                  </div>
                  <div className="flex items-end gap-1 h-7" aria-hidden="true">
                    <span className="w-1 h-3 rounded-full bg-white/35" />
                    <span className="w-1 h-5 rounded-full bg-white/60" />
                    <span className="w-1 h-4 rounded-full bg-white/45" />
                    <span className="w-1 h-7 rounded-full bg-blue-400" />
                    <span className="w-1 h-5 rounded-full bg-white/80" />
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800 flex items-end justify-between gap-3">
                  <div>
                    <div className="font-mono text-2xl font-extrabold tabular-nums">
                      {subjects.length}
                    </div>
                    <div className="text-xs text-slate-300">
                      Mapel ({subjectsWithTp} TP siap)
                    </div>
                  </div>
                  <div className="flex items-end gap-1 h-7" aria-hidden="true">
                    <span className="w-1 h-4 rounded-full bg-white/45" />
                    <span className="w-1 h-7 rounded-full bg-white/85" />
                    <span className="w-1 h-5 rounded-full bg-blue-400" />
                    <span className="w-1 h-3 rounded-full bg-white/35" />
                    <span className="w-1 h-6 rounded-full bg-white/70" />
                  </div>
                </div>
              </div>
            </section>

            {/* Quick Tools & Reports Bento Card (Adapts Reference "Achievements" 2x2 Grid) */}
            <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Akses Cepat</h2>
                <BookOpen className="w-4 h-4 text-slate-400 dark:text-slate-500" />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('groups')}
                  className="p-3 rounded-2xl bg-blue-50/80 dark:bg-blue-950/45 border border-blue-100 dark:border-blue-800/50 hover:bg-blue-100/70 dark:hover:bg-blue-950/75 transition-colors flex flex-col items-center justify-center gap-1.5 text-center"
                >
                  <UsersRound className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                  <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">Kelompok</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('turns')}
                  className="p-3 rounded-2xl bg-sky-50/80 dark:bg-sky-950/45 border border-sky-100 dark:border-sky-800/50 hover:bg-sky-100/70 dark:hover:bg-sky-950/75 transition-colors flex flex-col items-center justify-center gap-1.5 text-center"
                >
                  <Shuffle className="w-5 h-5 text-sky-700 dark:text-sky-400" />
                  <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">Undi Giliran</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('timer')}
                  className="p-3 rounded-2xl bg-amber-50/80 dark:bg-amber-950/45 border border-amber-100 dark:border-amber-800/50 hover:bg-amber-100/70 dark:hover:bg-amber-950/75 transition-colors flex flex-col items-center justify-center gap-1.5 text-center"
                >
                  <Timer className="w-5 h-5 text-amber-700 dark:text-amber-300" />
                  <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">Timer Kelas</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('reports')}
                  className="p-3 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/45 border border-emerald-100 dark:border-emerald-800/50 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/75 transition-colors flex flex-col items-center justify-center gap-1.5 text-center"
                >
                  <FileSpreadsheet className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                  <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">Rapor &amp; Leger</span>
                </button>
              </div>
            </section>
          </div>

          {/* Card 4: Academic Reminders Preview Card */}
          <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                Agenda Akademik Mendatang
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap shrink-0"
              >
                Kelola Jadwal
              </button>
            </div>

            {upcomingReminders.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Belum ada pengingat tenggat ASTS, ASAS, atau pembagian rapor. Klik{' '}
                <strong>Kelola Jadwal</strong> untuk menambahkan atau mengekspor kalender (.ics).
              </p>
            ) : (
              <ul className="space-y-2">
                {upcomingReminders.map((rem) => (
                  <li
                    key={rem.id}
                    className="p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {rem.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{rem.category}</div>
                    </div>
                    <span className="font-mono font-bold text-blue-800 dark:text-blue-300 tabular-nums shrink-0">
                      {rem.date}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
