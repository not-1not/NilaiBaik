import { useEffect, useMemo, useState } from 'react';
import { Award, BarChart3, BookAlert, Grid3X3, ListChecks } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ThemeMode } from '../../hooks/useTheme';
import type { AssessmentColumnKey, ClassBundle } from '../../types/nilai';
import {
  calculateQuickAdjustedColumnValue,
  computeSubjectResultsForClass,
  formatScoreDisplay,
} from '../../utils/calculations';
import {
  computeAssessmentItemAnalysis,
  computeCrossSubjectRemedialMatrix,
} from '../../utils/itemAnalysis';
import { SubjectAverageChart } from '../charts/SubjectAverageChart';

interface AnalysisViewProps {
  activeClass: ClassBundle;
  theme?: ThemeMode;
}

export function AnalysisView({ activeClass, theme = 'light' }: AnalysisViewProps) {
  const isDark = theme === 'dark';
  const [activeTab, setActiveTab] = useState<'subject' | 'matrix' | 'items'>(
    'subject'
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    activeClass.subjects[0]?.id ?? ''
  );

  useEffect(() => {
    setSelectedSubjectId((prev) =>
      activeClass.subjects.some((s) => s.id === prev)
        ? prev
        : activeClass.subjects[0]?.id ?? ''
    );
  }, [activeClass.meta.id, activeClass.subjects]);

  const subject =
    activeClass.subjects.find((s) => s.id === selectedSubjectId) ??
    activeClass.subjects[0] ??
    null;

  const matrix = useMemo(
    () => computeCrossSubjectRemedialMatrix(activeClass),
    [activeClass]
  );

  const itemAnalysisRows = useMemo(() => {
    if (!subject) return [];
    return computeAssessmentItemAnalysis(
      activeClass.students,
      subject,
      activeClass.scores[subject.id]
    );
  }, [activeClass.students, activeClass.scores, subject]);

  if (!subject || activeClass.students.length === 0) {
    return (
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 shadow-xs py-14 px-6 text-center">
        <BarChart3 className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">
          Belum Ada Data untuk Dianalisis
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Lengkapi data siswa, mata pelajaran, dan nilai terlebih dahulu.
        </p>
      </div>
    );
  }

  const sheet = activeClass.scores[subject.id];
  const computed = computeSubjectResultsForClass(
    activeClass.students,
    subject,
    sheet,
    activeClass.meta.gradingConfig
  );
  const rounding = activeClass.meta.gradingConfig.roundingMode;

  const predikatCounts = { A: 0, B: 0, C: 0, D: 0 };
  const histogramBuckets = [
    { label: '< 60', min: 0, max: 59.999, count: 0, color: '#DC2626' },
    { label: '60 – 74', min: 60, max: 74.999, count: 0, color: '#D97706' },
    { label: '75 – 84', min: 75, max: 84.999, count: 0, color: '#059669' },
    { label: '85 – 100', min: 85, max: 100, count: 0, color: '#1D4ED8' },
  ];

  const remedialList: {
    id: string;
    name: string;
    finalScore: number;
    gap: number;
    weakTps: string[];
  }[] = [];
  const pengayaanList: { id: string; name: string; finalScore: number; predikat: string }[] =
    [];

  for (const stu of activeClass.students) {
    const res = computed[stu.id];
    if (!res || res.finalScore === null) continue;

    if (res.predikat !== '-') {
      predikatCounts[res.predikat]++;
    }

    const bucket = histogramBuckets.find(
      (b) => res.finalScore! >= b.min && res.finalScore! <= b.max
    );
    if (bucket) bucket.count++;

    if (res.finalScore < subject.kktp) {
      const entry = sheet?.gradesByStudent?.[stu.id];
      const weakTps: string[] = [];
      subject.nhColumns.forEach((col, i) => {
        if (!col.enabled || !col.tp.trim()) return;
        const raw = entry?.nh[i] ?? null;
        if (raw === null) return;
        const eff = sheet?.katrolQuick
          ? calculateQuickAdjustedColumnValue(
              raw,
              col.key as AssessmentColumnKey,
              sheet.katrolQuick
            ) ?? raw
          : raw;
        if (eff < subject.kktp) {
          weakTps.push(col.tp.trim());
        }
      });
      remedialList.push({
        id: stu.id,
        name: stu.name,
        finalScore: res.finalScore,
        gap: Number((subject.kktp - res.finalScore).toFixed(2)),
        weakTps,
      });
    } else {
      pengayaanList.push({
        id: stu.id,
        name: stu.name,
        finalScore: res.finalScore,
        predikat: res.predikat,
      });
    }
  }

  remedialList.sort((a, b) => a.finalScore - b.finalScore);
  pengayaanList.sort((a, b) => b.finalScore - a.finalScore);

  const totalScored =
    predikatCounts.A + predikatCounts.B + predikatCounts.C + predikatCounts.D;

  const predikatMeta: {
    key: 'A' | 'B' | 'C' | 'D';
    label: string;
    barColor: string;
    textColor: string;
  }[] = [
    { key: 'A', label: 'A · Sangat Baik', barColor: 'bg-blue-700 dark:bg-blue-500', textColor: 'text-blue-700 dark:text-blue-400' },
    { key: 'B', label: 'B · Baik', barColor: 'bg-emerald-600 dark:bg-emerald-500', textColor: 'text-emerald-700 dark:text-emerald-400' },
    { key: 'C', label: 'C · Cukup', barColor: 'bg-amber-500', textColor: 'text-amber-700 dark:text-amber-300' },
    {
      key: 'D',
      label: 'D · Perlu Bimbingan',
      barColor: 'bg-red-600 dark:bg-red-500',
      textColor: 'text-red-700 dark:text-red-400',
    },
  ];

  const studentsWithAnyRemedial = matrix.studentRows.filter(
    (r) => r.remedialCount > 0
  ).length;
  const hardestSubject = [...activeClass.subjects].sort(
    (a, b) =>
      (matrix.passRateBySubject[a.id] ?? 100) -
      (matrix.passRateBySubject[b.id] ?? 100)
  )[0];

  return (
    <div className="space-y-6">
      {/* Top Analysis Mode Tabs + Subject Selector */}
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-4 shadow-xs space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setActiveTab('subject')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'subject'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Analisis Per Mapel
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('matrix')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'matrix'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Grid3X3 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Matriks Remedial Lintas Mapel
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('items')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'items'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ListChecks className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Analisis Butir Soal &amp; Kesukaran
            </button>
          </div>

          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
            {activeTab === 'matrix'
              ? `${activeClass.students.length} Siswa · ${activeClass.subjects.length} Mapel`
              : `KKTP ${subject.kktp} · Dinilai ${totalScored}/${activeClass.students.length} Siswa`}
          </div>
        </div>

        {activeTab !== 'matrix' && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
            {activeClass.subjects.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedSubjectId(s.id)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  s.id === subject.id
                    ? 'bg-[#0F172A] dark:bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Class-wide Recharts Subject Average Distribution */}
      <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Distribusi Nilai Rata-rata Kelas per Mata Pelajaran
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Perbandingan rata-rata nilai akhir seluruh mata pelajaran terhadap standar KKTP masing-masing.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            {activeClass.subjects.length} Mata Pelajaran
          </span>
        </div>
        <SubjectAverageChart activeClass={activeClass} height={240} theme={theme} />
      </section>

      {/* TAB 1: Subject Distribution & Remedial/Pengayaan */}
      {activeTab === 'subject' && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-7 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-4">
                Distribusi Predikat Capaian · {subject.name}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {predikatMeta.map((item) => {
                  const count = predikatCounts[item.key];
                  const pct =
                    totalScored > 0 ? Math.round((count / totalScored) * 100) : 0;
                  return (
                    <div
                      key={item.key}
                      className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#17223B]"
                    >
                      <div className={`text-xs font-bold ${item.textColor}`}>
                        {item.label}
                      </div>
                      <div className="mt-2 flex items-baseline gap-2">
                        <span className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                          {count}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          siswa ({pct}%)
                        </span>
                      </div>
                      <div className="mt-3 w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${item.barColor}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="lg:col-span-5 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Sebaran Rentang Nilai · {subject.name}
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {totalScored} siswa
                </span>
              </div>
              <div className="w-full h-40">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={histogramBuckets}
                    margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={isDark ? '#1E293B' : '#E2E8F0'}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#475569' }}
                      axisLine={{ stroke: isDark ? '#1E293B' : '#E2E8F0' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(val: unknown) => [`${val} siswa`, 'Jumlah']}
                      cursor={{ fill: isDark ? 'rgba(30, 58, 138, 0.25)' : 'rgba(239, 246, 255, 0.5)' }}
                      contentStyle={{
                        fontSize: '12px',
                        borderRadius: '12px',
                        borderColor: isDark ? '#334155' : '#E2E8F0',
                        backgroundColor: isDark ? '#111A2E' : '#FFFFFF',
                        color: isDark ? '#F1F5F9' : '#0F172A',
                      }}
                    />
                    <Bar dataKey="count" name="Jumlah Siswa" radius={[8, 8, 8, 8]} maxBarSize={38} isAnimationActive={false}>
                      {histogramBuckets.map((bucket) => (
                        <Cell
                          key={bucket.label}
                          fill={bucket.count > 0 ? bucket.color : isDark ? '#334155' : '#E2E8F0'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs">
              <div className="px-5 py-4 bg-red-50/70 dark:bg-red-950/35 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookAlert className="w-4 h-4 text-red-600 dark:text-red-400" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Daftar Siswa Remedial (&lt; {subject.kktp})
                  </h3>
                </div>
                <span className="text-xs font-bold text-red-700 dark:text-red-400 tabular-nums">
                  {remedialList.length} Siswa
                </span>
              </div>
              {remedialList.length === 0 ? (
                <div className="p-8 text-center text-sm text-emerald-700 dark:text-emerald-400 font-medium">
                  Seluruh siswa telah mencapai ketuntasan (KKTP {subject.kktp}).
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[420px] overflow-y-auto">
                  {remedialList.map((item) => (
                    <div key={item.id} className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {item.name}
                        </span>
                        <span className="font-mono text-xs font-bold text-red-700 dark:text-red-400 tabular-nums">
                          Nilai {formatScoreDisplay(item.finalScore, rounding)} (Kurang{' '}
                          {item.gap})
                        </span>
                      </div>
                      {item.weakTps.length > 0 ? (
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          <strong>Fokus TP Remedial:</strong> {item.weakTps.join('; ')}
                        </p>
                      ) : (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Perlu pendampingan ulang pada materi pokok mata pelajaran {subject.name}.
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs">
              <div className="px-5 py-4 bg-emerald-50/60 dark:bg-emerald-950/35 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Daftar Siswa Pengayaan / Tuntas (≥ {subject.kktp})
                  </h3>
                </div>
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {pengayaanList.length} Siswa
                </span>
              </div>
              {pengayaanList.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  Belum ada siswa pada daftar pengayaan.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[420px] overflow-y-auto">
                  {pengayaanList.map((item, idx) => (
                    <div
                      key={item.id}
                      className="px-4 py-3 flex items-center justify-between gap-2"
                    >
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        {idx + 1}. {item.name}
                      </span>
                      <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatScoreDisplay(item.finalScore, rounding)} · Predikat{' '}
                        {item.predikat}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* TAB 2: Cross-Subject Remedial Matrix */}
      {activeTab === 'matrix' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Siswa Memiliki Mapel Remedial
              </div>
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                {studentsWithAnyRemedial}{' '}
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                  / {activeClass.students.length} siswa
                </span>
              </div>
            </div>
            <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Total Sel Nilai di Bawah KKTP
              </div>
              <div className="text-2xl font-bold text-red-700 dark:text-red-400 mt-1 tabular-nums">
                {matrix.totalRemedialCells}
              </div>
            </div>
            <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-4 shadow-xs">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Ketuntasan Terendah Saat Ini
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1.5 truncate">
                {hardestSubject
                  ? `${hardestSubject.name} (${matrix.passRateBySubject[hardestSubject.id] ?? 0}% tuntas)`
                  : '–'}
              </div>
            </div>
          </div>

          <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Matriks Ketuntasan &amp; Remedial Lintas Mata Pelajaran
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Sel berwarna merah menandakan nilai akhir siswa masih berada di bawah KKTP mata pelajaran tersebut.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left border-collapse">
                <thead className="bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 font-semibold">
                  <tr>
                    <th className="px-3 py-3 text-center w-10">No</th>
                    <th className="px-4 py-3 min-w-[180px]">Nama Siswa</th>
                    {activeClass.subjects.map((sub) => (
                      <th key={sub.id} className="px-3 py-3 text-center min-w-[92px]">
                        <div className="truncate max-w-[120px] mx-auto" title={sub.name}>
                          {sub.name}
                        </div>
                        <div className="text-[11px] font-normal text-slate-400 dark:text-slate-500">
                          KKTP {sub.kktp}
                        </div>
                      </th>
                    ))}
                    <th className="px-3 py-3 text-center bg-red-50/60 dark:bg-red-950/40 text-red-800 dark:text-red-300 whitespace-nowrap">
                      Jml Remedial
                    </th>
                    <th className="px-3 py-3 text-center bg-blue-50/50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-300 whitespace-nowrap">
                      Rata-rata
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {matrix.studentRows.map((row, idx) => (
                    <tr key={row.student.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="px-3 py-2.5 text-center text-slate-500 dark:text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                        {row.student.name}
                      </td>
                      {activeClass.subjects.map((sub) => {
                        const cell = row.cells[sub.id];
                        return (
                          <td
                            key={sub.id}
                            className={`px-3 py-2.5 text-center font-mono tabular-nums ${
                              cell?.isRemedial
                                ? 'bg-red-50 dark:bg-red-950/45 text-red-700 dark:text-red-400 font-bold'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {formatScoreDisplay(cell?.finalScore ?? null, rounding)}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2.5 text-center font-mono font-bold tabular-nums bg-red-50/30 dark:bg-red-950/20">
                        <span
                          className={
                            row.remedialCount > 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {row.remedialCount}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-bold text-blue-800 dark:text-blue-300 bg-blue-50/20 dark:bg-blue-950/25 tabular-nums">
                        {formatScoreDisplay(row.averageFinal, rounding)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 dark:bg-[#17223B] border-t border-slate-200 dark:border-slate-800 font-semibold text-xs text-slate-700 dark:text-slate-300">
                  <tr>
                    <td colSpan={2} className="px-4 py-3">
                      Ketuntasan Kelas per Mapel (%)
                    </td>
                    {activeClass.subjects.map((sub) => (
                      <td key={sub.id} className="px-3 py-3 text-center font-mono tabular-nums">
                        <div>{matrix.passRateBySubject[sub.id] ?? 0}%</div>
                        <div className="text-[10px] font-normal text-red-600 dark:text-red-400">
                          {matrix.remedialCountBySubject[sub.id] ?? 0} rem
                        </div>
                      </td>
                    ))}
                    <td className="px-3 py-3 text-center font-mono text-red-700 dark:text-red-400 tabular-nums">
                      {matrix.totalRemedialCells}
                    </td>
                    <td className="px-3 py-3 text-center text-slate-400 dark:text-slate-500">–</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: Item & Assessment Column Analysis */}
      {activeTab === 'items' && (
        <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Analisis Butir Penilaian, Tingkat Kesukaran &amp; Daya Pembeda · {subject.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Menilai performa tiap kolom NH, ASTS, dan ASAS menggunakan indeks kesukaran (p = rata-rata/100) serta daya pembeda kelompok atas-bawah 27% (D).
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left border-collapse">
              <thead className="bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 font-semibold">
                <tr>
                  <th className="px-4 py-3">Kolom Penilaian</th>
                  <th className="px-4 py-3 min-w-[200px]">Tujuan Pembelajaran (TP)</th>
                  <th className="px-3 py-3 text-center">Terisi</th>
                  <th className="px-3 py-3 text-center">Min</th>
                  <th className="px-3 py-3 text-center">Maks</th>
                  <th className="px-3 py-3 text-center">Rata-rata</th>
                  <th className="px-3 py-3 text-center">Tuntas (%)</th>
                  <th className="px-3 py-3 text-center">Kesukaran (p)</th>
                  <th className="px-3 py-3 text-center">Daya Pembeda (D)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {itemAnalysisRows.map((item) => (
                  <tr key={item.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900 dark:text-slate-100">{item.key}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.label}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                      {item.tp || <span className="text-slate-400 dark:text-slate-500">Belum diisi TP</span>}
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {item.filledCount}/{activeClass.students.length}
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {item.min !== null ? item.min : '–'}
                    </td>
                    <td className="px-3 py-3 text-center font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {item.max !== null ? item.max : '–'}
                    </td>
                    <td className="px-3 py-3 text-center font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {item.mean !== null ? item.mean.toFixed(1) : '–'}
                    </td>
                    <td className="px-3 py-3 text-center font-mono font-semibold tabular-nums">
                      {item.passRate !== null ? (
                        <span
                          className={
                            item.passRate >= 75 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'
                          }
                        >
                          {item.passRate}%
                        </span>
                      ) : (
                        '–'
                      )}
                    </td>
                    <td className="px-3 py-3 text-center text-xs tabular-nums">
                      <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
                        {item.difficultyIndex !== null ? item.difficultyIndex.toFixed(2) : '–'}
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          item.difficultyCategory === 'Mudah'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : item.difficultyCategory === 'Sukar'
                            ? 'text-red-700 dark:text-red-400'
                            : item.difficultyCategory === 'Sedang'
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {item.difficultyCategory}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-center text-xs tabular-nums">
                      <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
                        {item.discriminationIndex !== null
                          ? item.discriminationIndex.toFixed(2)
                          : '–'}
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          item.discriminationCategory === 'Baik'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : item.discriminationCategory === 'Cukup'
                            ? 'text-blue-700 dark:text-blue-400'
                            : item.discriminationCategory === 'Perlu Revisi'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {item.discriminationCategory}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
