import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { AppModuleId, ClassBundle } from '../../types/nilai';
import { computeSubjectResultsForClass, formatScoreDisplay } from '../../utils/calculations';
import { SubjectAverageChart } from '../charts/SubjectAverageChart';

interface DashboardViewProps {
  activeClass: ClassBundle;
  onNavigate: (module: AppModuleId) => void;
}

export function DashboardView({ activeClass, onNavigate }: DashboardViewProps) {
  const { students, subjects, scores, meta } = activeClass;
  const rounding = meta.gradingConfig.roundingMode;

  const subjectSummaries = subjects.map((subj) => {
    const computed = computeSubjectResultsForClass(
      students,
      subj,
      scores[subj.id],
      meta.gradingConfig
    );
    const validScores = Object.values(computed).filter((r) => r.finalScore !== null);
    const avg =
      validScores.length > 0
        ? validScores.reduce((acc, r) => acc + (r.finalScore ?? 0), 0) / validScores.length
        : null;
    const tuntasCount = validScores.filter((r) => r.tuntas === true).length;
    const remedialCount = validScores.filter((r) => r.tuntas === false).length;

    return {
      subject: subj,
      avg,
      tuntasCount,
      remedialCount,
      totalScored: validScores.length,
      katrolActive:
        Boolean(scores[subj.id]?.katrolFinal?.enabled) ||
        Boolean(scores[subj.id]?.katrolQuick?.enabled),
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
  if (students.length > 0 && subjects.length > 0) {
    const perSubjectResults = subjects.map((subj) =>
      computeSubjectResultsForClass(students, subj, scores[subj.id], meta.gradingConfig)
    );
    for (const stu of students) {
      let hasAnyScore = false;
      let hasRemedial = false;
      for (const map of perSubjectResults) {
        const res = map[stu.id];
        if (res && res.finalScore !== null) {
          hasAnyScore = true;
          if (res.tuntas === false) {
            hasRemedial = true;
          }
        }
      }
      if (hasAnyScore) {
        if (hasRemedial) studentsWithRemedial++;
        else studentsAllTuntas++;
      }
    }
  }

  const subjectsWithTp = subjects.filter((s) =>
    s.nhColumns.some((c) => c.enabled && c.tp.trim().length > 0)
  ).length;
  const studentsWithNote = students.filter((s) => s.homeroomNote.trim().length > 0).length;

  const upcomingReminders = [...(meta.reminders ?? [])]
    .filter((r) => !r.completed)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 3);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">Jumlah Siswa</span>
            <Users className="w-4 h-4 text-blue-700" />
          </div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums">
            {students.length}
          </div>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {students.filter((s) => s.gender === 'L').length} Laki-laki ·{' '}
            {students.filter((s) => s.gender === 'P').length} Perempuan
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">Mata Pelajaran</span>
            <BookOpen className="w-4 h-4 text-blue-700" />
          </div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums">
            {subjects.length}
          </div>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Bobot NH {meta.gradingConfig.weightNH}% · ASTS {meta.gradingConfig.weightASTS}% ·
            ASAS {meta.gradingConfig.weightASAS}%
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">Rata-rata Kelas</span>
            <TrendingUp className="w-4 h-4 text-blue-700" />
          </div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums">
            {overallClassAvg !== null
              ? formatScoreDisplay(overallClassAvg, rounding)
              : '–'}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Pembulatan: {rounding === 'integer' ? 'Bilangan Bulat' : '2 Desimal'}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">
              Ketuntasan KKTP Siswa
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="flex items-baseline gap-3 tabular-nums">
            <span className="text-2xl font-bold text-emerald-700">
              {studentsAllTuntas} Tuntas
            </span>
            <span className="text-sm font-semibold text-amber-700">
              {studentsWithRemedial} Remedial
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {studentsWithNote}/{students.length} siswa memiliki catatan wali
          </p>
        </div>
      </section>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Subject Averages Recharts Graph & KKTP Detail */}
        <section className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Distribusi Nilai Rata-rata Kelas per Mata Pelajaran
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Grafik perbandingan rata-rata nilai akhir kelas terhadap ambang KKTP masing-masing mapel.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('grades')}
              className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-800 hover:bg-blue-100 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              Input Nilai
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {subjectSummaries.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <AlertCircle className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-600">
                Belum ada mata pelajaran pada kelas ini.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('subjects')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap"
              >
                Tambah Mata Pelajaran
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-6">
              <SubjectAverageChart activeClass={activeClass} height={260} />

              <div className="pt-4 border-t border-slate-100 space-y-3.5">
                {subjectSummaries.map((item) => {
                const avgVal = item.avg ?? 0;
                const meetsKktp = item.avg !== null && item.avg >= item.subject.kktp;
                return (
                  <div key={item.subject.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-slate-900 truncate">
                          {item.subject.name}
                        </span>
                        <span className="text-xs text-slate-400 tabular-nums whitespace-nowrap">
                          · KKTP {item.subject.kktp}
                        </span>
                        {item.katrolActive && (
                          <span className="text-xs font-semibold text-blue-700 whitespace-nowrap">
                            · Katrol Aktif
                          </span>
                        )}
                      </div>
                      <span
                        className={`font-mono font-semibold tabular-nums whitespace-nowrap ${
                          item.avg === null
                            ? 'text-slate-400'
                            : meetsKktp
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {item.avg !== null ? formatScoreDisplay(item.avg, rounding) : '–'}
                      </span>
                    </div>

                    <div className="relative h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          item.avg === null
                            ? 'bg-slate-300'
                            : meetsKktp
                            ? 'bg-blue-700'
                            : 'bg-amber-500'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, avgVal))}%` }}
                      />
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-slate-900/70"
                        style={{ left: `${Math.min(100, item.subject.kktp)}%` }}
                        title={`Batas KKTP ${item.subject.kktp}`}
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                      <span>
                        {item.tuntasCount} Tuntas · {item.remedialCount} Perlu Remedial
                      </span>
                      <span>
                        {item.totalScored}/{students.length} siswa dinilai
                      </span>
                    </div>
                  </div>
                );
              })}
              </div>
            </div>
          )}
        </section>

        {/* Right Column: Summary + Academic Agenda + Quick Actions */}
        <div className="space-y-6">
          <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between gap-5">
            <div>
              <h2 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
                Ringkasan Kelas &amp; Kesiapan
              </h2>
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Sekolah</dt>
                  <dd className="font-semibold text-slate-900 text-right truncate">
                    {meta.schoolIdentity.schoolName}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Wali Kelas</dt>
                  <dd className="font-semibold text-slate-900 text-right truncate">
                    {meta.classIdentity.teacherName}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Fase / Semester</dt>
                  <dd className="font-semibold text-slate-900 text-right">
                    {meta.phase} · Sem {meta.schoolIdentity.semester}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Kelengkapan TP Mapel</dt>
                  <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                    {subjectsWithTp}/{subjects.length} Mapel
                  </dd>
                </div>
              </dl>
            </div>

            <div className="space-y-2 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                className="w-full flex items-center justify-between px-4 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-sm font-semibold text-blue-900 hover:bg-blue-100/70 transition-colors whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-700" />
                  Tanya Asisten AI Guru
                </span>
                <ArrowRight className="w-4 h-4 text-blue-700" />
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('katrol')}
                  className="flex items-center justify-center px-3 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  Katrol Nilai
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('erapor')}
                  className="flex items-center justify-center px-3 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  Deskripsi e-Rapor
                </button>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="w-full flex items-center justify-between px-4 py-2.5 rounded-lg bg-[#0F172A] text-white text-sm font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <span>Leger, Rapor &amp; Slip ASTS</span>
                <ArrowRight className="w-4 h-4 text-blue-300" />
              </button>
            </div>
          </section>

          {/* Academic Reminders Preview Card */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-blue-700" />
                Agenda Akademik Mendatang
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
              >
                Kelola Jadwal
              </button>
            </div>

            {upcomingReminders.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                Belum ada pengingat tenggat ASTS, ASAS, atau pembagian rapor. Klik{' '}
                <strong>Kelola Jadwal</strong> untuk menambahkan atau mengekspor kalender (.ics).
              </p>
            ) : (
              <ul className="space-y-2">
                {upcomingReminders.map((rem) => (
                  <li
                    key={rem.id}
                    className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {rem.title}
                      </div>
                      <div className="text-[11px] text-slate-500">{rem.category}</div>
                    </div>
                    <span className="font-mono font-bold text-blue-800 tabular-nums shrink-0">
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
