import { useEffect, useMemo, useState } from 'react';
import { RotateCcw, SlidersHorizontal, Zap } from 'lucide-react';
import type {
  AssessmentColumnKey,
  ClassBundle,
  KatrolFinalMethod,
  KatrolQuickMethod,
  SubjectScoreSheet,
} from '../../types/nilai';
import {
  calculateQuickAdjustedColumnValue,
  computeSubjectResultsForClass,
  DEFAULT_KATROL_FINAL,
  DEFAULT_KATROL_QUICK,
  DEFAULT_SCORE_ENTRY,
  formatScoreDisplay,
  roundScore,
} from '../../utils/calculations';

interface KatrolViewProps {
  activeClass: ClassBundle;
  onUpdateScoreSheet: (subjectId: string, sheet: SubjectScoreSheet) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function KatrolView({
  activeClass,
  onUpdateScoreSheet,
  onNotify,
}: KatrolViewProps) {
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    activeClass.subjects[0]?.id ?? ''
  );
  const [mode, setMode] = useState<'final' | 'quick'>('final');

  useEffect(() => {
    if (!activeClass.subjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(activeClass.subjects[0]?.id ?? '');
    }
  }, [activeClass.meta.id, activeClass.subjects, selectedSubjectId]);

  const subject =
    activeClass.subjects.find((s) => s.id === selectedSubjectId) ??
    activeClass.subjects[0] ??
    null;

  const sheet: SubjectScoreSheet | undefined = subject
    ? activeClass.scores[subject.id]
    : undefined;

  const katrolFinal = sheet?.katrolFinal ?? DEFAULT_KATROL_FINAL(subject?.kktp ?? 75);
  const katrolQuick = sheet?.katrolQuick ?? DEFAULT_KATROL_QUICK(subject?.kktp ?? 75);

  const updateSheetKatrol = (patch: Partial<SubjectScoreSheet>) => {
    if (!subject) return;
    const base: SubjectScoreSheet = sheet ?? {
      subjectId: subject.id,
      gradesByStudent: {},
      katrolFinal: DEFAULT_KATROL_FINAL(subject.kktp),
      katrolQuick: DEFAULT_KATROL_QUICK(subject.kktp),
    };
    onUpdateScoreSheet(subject.id, { ...base, ...patch });
  };

  const previewResults = useMemo(() => {
    if (!subject) return {};
    const previewSheet: SubjectScoreSheet = {
      subjectId: subject.id,
      gradesByStudent: sheet?.gradesByStudent ?? {},
      katrolFinal: { ...katrolFinal, enabled: true },
      katrolQuick,
    };
    return computeSubjectResultsForClass(
      activeClass.students,
      subject,
      previewSheet,
      activeClass.meta.gradingConfig
    );
  }, [activeClass.students, activeClass.meta.gradingConfig, subject, sheet, katrolFinal, katrolQuick]);

  const availableColumns: { key: AssessmentColumnKey; label: string }[] = useMemo(() => {
    if (!subject) {
      return [
        { key: 'ASTS', label: 'ASTS (Sumatif Tengah Semester)' },
        { key: 'ASAS', label: 'ASAS (Sumatif Akhir Semester)' },
      ];
    }
    return [
      ...subject.nhColumns
        .filter((c) => c.enabled)
        .map((c) => ({ key: c.key as AssessmentColumnKey, label: `${c.key} (${c.label})` })),
      { key: 'ASTS', label: 'ASTS (Sumatif Tengah Semester)' },
      { key: 'ASAS', label: 'ASAS (Sumatif Akhir Semester)' },
    ];
  }, [subject]);

  const effectiveQuickTargetCol: AssessmentColumnKey = availableColumns.some(
    (c) => c.key === katrolQuick.targetColumn
  )
    ? katrolQuick.targetColumn
    : 'ASTS';

  const quickPreviewResults = useMemo(() => {
    if (!subject) return {};
    const previewSheet: SubjectScoreSheet = {
      subjectId: subject.id,
      gradesByStudent: sheet?.gradesByStudent ?? {},
      katrolFinal,
      katrolQuick: { ...katrolQuick, enabled: true, targetColumn: effectiveQuickTargetCol },
    };
    return computeSubjectResultsForClass(
      activeClass.students,
      subject,
      previewSheet,
      activeClass.meta.gradingConfig
    );
  }, [
    activeClass.students,
    activeClass.meta.gradingConfig,
    subject,
    sheet,
    katrolFinal,
    katrolQuick,
    effectiveQuickTargetCol,
  ]);

  const impactStats = useMemo(() => {
    if (!subject) return { helpedPass: 0, avgRaw: null as number | null, avgNew: null as number | null };
    const sourceMap = mode === 'final' ? previewResults : quickPreviewResults;
    let rawSum = 0;
    let newSum = 0;
    let count = 0;
    let helpedPass = 0;
    for (const stu of activeClass.students) {
      const r = sourceMap[stu.id];
      if (!r || r.rawFinal === null || r.finalScore === null) continue;
      rawSum += r.rawFinal;
      newSum += r.finalScore;
      count++;
      if (r.rawFinal < subject.kktp && r.finalScore >= subject.kktp) {
        helpedPass++;
      }
    }
    return {
      helpedPass,
      avgRaw: count > 0 ? rawSum / count : null,
      avgNew: count > 0 ? newSum / count : null,
    };
  }, [activeClass.students, mode, previewResults, quickPreviewResults, subject]);

  if (!subject || activeClass.students.length === 0) {
    return (
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 shadow-xs py-14 px-6 text-center">
        <SlidersHorizontal className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">
          Belum Ada Data untuk Dikatrol
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Pastikan data siswa, mata pelajaran, dan nilai sudah tersedia terlebih dahulu.
        </p>
      </div>
    );
  }

  const rounding = activeClass.meta.gradingConfig.roundingMode;

  const getRawColumnValue = (studentId: string, colKey: AssessmentColumnKey): number | null => {
    const entry = sheet?.gradesByStudent?.[studentId] ?? DEFAULT_SCORE_ENTRY();
    if (colKey === 'ASTS') return entry.asts;
    if (colKey === 'ASAS') return entry.asas;
    const idx = Number(colKey.replace('NH', '')) - 1;
    return entry.nh[idx] ?? null;
  };

  return (
    <div className="space-y-6">
      {/* Subject Selector + Mode Switch */}
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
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

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-xl self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setMode('final')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              mode === 'final'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Mode Katrol Nilai Akhir
          </button>
          <button
            type="button"
            onClick={() => setMode('quick')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              mode === 'quick'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            Mode Katrol Cepat (1 Penilaian)
          </button>
        </div>
      </div>

      {/* Simulation Impact Strip */}
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-4 sm:p-5 shadow-xs grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
        <div>
          <span className="text-slate-500 dark:text-slate-400">Rata-rata Kelas Awal</span>
          <div className="text-lg font-bold font-mono text-slate-800 dark:text-slate-200 tabular-nums mt-0.5">
            {impactStats.avgRaw !== null ? formatScoreDisplay(impactStats.avgRaw, rounding) : '–'}
          </div>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400">Simulasi Rata-rata Setelah Katrol</span>
          <div className="text-lg font-bold font-mono text-blue-700 dark:text-blue-400 tabular-nums mt-0.5">
            {impactStats.avgNew !== null ? formatScoreDisplay(impactStats.avgNew, rounding) : '–'}
          </div>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400">Siswa Terbantu Mencapai KKTP ({subject.kktp})</span>
          <div className="text-lg font-bold font-mono text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
            +{impactStats.helpedPass} Siswa
          </div>
        </div>
      </div>

      {mode === 'final' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Config Panel */}
          <section className="xl:col-span-5 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-5 self-start">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Katrol Nilai Akhir · {subject.name}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Menjaga peringkat tetap adil tanpa menurunkan nilai asli siswa.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Pilih Metode Katrol
              </span>
              <div className="grid grid-cols-1 gap-2">
                {(
                  [
                    {
                      id: 'to_kktp',
                      title: 'Katrol Cerdas Menuju KKTP',
                      desc: 'Menaikkan nilai di bawah KKTP secara proporsional mendekati batas tuntas.',
                    },
                    {
                      id: 'tiered',
                      title: 'Katrol Bertingkat (Tiered)',
                      desc: 'Tambahan poin berbeda untuk nilai sangat rendah, di bawah KKTP, dan sudah tuntas.',
                    },
                    {
                      id: 'proportional',
                      title: 'Skala Proporsional Kelas (Min–Maks)',
                      desc: 'Memetakan sebaran nilai terendah hingga tertinggi kelas ke rentang target.',
                    },
                    {
                      id: 'manual',
                      title: 'Tambah Poin Seragam',
                      desc: 'Menambahkan poin tetap ke seluruh siswa (maksimal 100).',
                    },
                  ] as { id: KatrolFinalMethod; title: string; desc: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      updateSheetKatrol({
                        katrolFinal: { ...katrolFinal, method: m.id },
                      })
                    }
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      katrolFinal.method === m.id
                        ? 'border-blue-700 dark:border-blue-500 bg-blue-50/70 dark:bg-blue-950/50'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{m.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{m.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Method-specific Parameters */}
            {katrolFinal.method === 'to_kktp' && (
              <div className="space-y-3 p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Target KKTP
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={katrolFinal.kktpTarget}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateSheetKatrol({
                        katrolFinal: {
                          ...katrolFinal,
                          kktpTarget: Number.isFinite(val)
                            ? Math.max(0, Math.min(100, val))
                            : 0,
                        },
                      });
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    <span>Persentase Kenaikan Menuju KKTP (Alpha)</span>
                    <span className="font-mono tabular-nums">
                      {Math.round(katrolFinal.alpha * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={katrolFinal.alpha}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateSheetKatrol({
                        katrolFinal: {
                          ...katrolFinal,
                          alpha: Number.isFinite(val)
                            ? Math.max(0.1, Math.min(1, val))
                            : katrolFinal.alpha,
                        },
                      });
                    }}
                    className="w-full accent-blue-700 dark:accent-blue-500"
                  />
                </div>
              </div>
            )}

            {katrolFinal.method === 'tiered' && (
              <div className="grid grid-cols-3 gap-3 p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    &lt; KKTP - 15
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={40}
                    value={katrolFinal.tierLowBoost}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateSheetKatrol({
                        katrolFinal: {
                          ...katrolFinal,
                          tierLowBoost: Number.isFinite(val)
                            ? Math.max(0, Math.min(40, val))
                            : 0,
                        },
                      });
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm font-mono text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    &lt; KKTP
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={40}
                    value={katrolFinal.tierMidBoost}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateSheetKatrol({
                        katrolFinal: {
                          ...katrolFinal,
                          tierMidBoost: Number.isFinite(val)
                            ? Math.max(0, Math.min(40, val))
                            : 0,
                        },
                      });
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm font-mono text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    ≥ KKTP
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={40}
                    value={katrolFinal.tierHighBoost}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateSheetKatrol({
                        katrolFinal: {
                          ...katrolFinal,
                          tierHighBoost: Number.isFinite(val)
                            ? Math.max(0, Math.min(40, val))
                            : 0,
                        },
                      });
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm font-mono text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            )}

            {katrolFinal.method === 'proportional' && (
              <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Target Nilai Minimum
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={95}
                    value={katrolFinal.propMinTarget}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateSheetKatrol({
                        katrolFinal: {
                          ...katrolFinal,
                          propMinTarget: Number.isFinite(val)
                            ? Math.max(0, Math.min(95, val))
                            : 0,
                        },
                      });
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Target Nilai Maksimum
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={100}
                    value={katrolFinal.propMaxTarget}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateSheetKatrol({
                        katrolFinal: {
                          ...katrolFinal,
                          propMaxTarget: Number.isFinite(val)
                            ? Math.max(50, Math.min(100, val))
                            : 50,
                        },
                      });
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            )}

            {katrolFinal.method === 'manual' && (
              <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Tambahan Poin Seragam
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={katrolFinal.manualBoost}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    updateSheetKatrol({
                      katrolFinal: {
                        ...katrolFinal,
                        manualBoost: Number.isFinite(val)
                          ? Math.max(0, Math.min(50, val))
                          : 0,
                      },
                    });
                  }}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  updateSheetKatrol({
                    katrolFinal: DEFAULT_KATROL_FINAL(subject.kktp),
                  });
                  onNotify('info', 'Pengaturan Katrol Nilai Akhir direset.');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>

              <button
                type="button"
                onClick={() => {
                  updateSheetKatrol({
                    katrolFinal: { ...katrolFinal, enabled: !katrolFinal.enabled },
                  });
                  onNotify(
                    'success',
                    !katrolFinal.enabled
                      ? `Katrol Nilai Akhir diterapkan untuk ${subject.name}.`
                      : `Katrol Nilai Akhir dinonaktifkan untuk ${subject.name}.`
                  );
                }}
                className={`px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 ${
                  katrolFinal.enabled
                    ? 'bg-slate-700 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600'
                    : 'bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500'
                }`}
              >
                {katrolFinal.enabled ? 'Nonaktifkan Katrol' : 'Terapkan ke Nilai Akhir'}
              </button>
            </div>
          </section>

          {/* Preview Table */}
          <section className="xl:col-span-7 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Pratinjau Perbandingan Nilai · {subject.name}
              </h3>
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Status:{' '}
                <strong className={katrolFinal.enabled ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'}>
                  {katrolFinal.enabled ? 'Diterapkan' : 'Pratinjau (Belum Aktif)'}
                </strong>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-white dark:bg-[#111A2E] border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 w-10 text-center">No</th>
                    <th className="px-4 py-3">Nama Siswa</th>
                    <th className="px-4 py-3 text-center">Nilai Asli</th>
                    <th className="px-4 py-3 text-center">Simulasi Katrol</th>
                    <th className="px-4 py-3 text-center">Kenaikan</th>
                    <th className="px-4 py-3 text-center">Status KKTP ({subject.kktp})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {activeClass.students.map((stu, idx) => {
                    const res = previewResults[stu.id];
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                        <td className="px-4 py-2.5 text-center text-slate-500 dark:text-slate-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                          {stu.name}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {formatScoreDisplay(res?.rawFinal ?? null, rounding)}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono font-bold text-blue-700 dark:text-blue-400 tabular-nums">
                          {formatScoreDisplay(res?.finalScore ?? null, rounding)}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono text-xs tabular-nums">
                          {res && res.delta > 0 ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                              +{res.delta}
                            </span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">0</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center text-xs font-semibold">
                          {res?.tuntas === null ? (
                            <span className="text-slate-400 dark:text-slate-500">–</span>
                          ) : res?.tuntas ? (
                            <span className="text-emerald-700 dark:text-emerald-400">Tuntas ({res.predikat})</span>
                          ) : (
                            <span className="text-red-600 dark:text-red-400">Belum Tuntas</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Quick Single-Column Katrol Config */}
          <section className="xl:col-span-5 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-5 self-start">
            <div className="pb-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Katrol Cepat 1 Penilaian · {subject.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Perbaiki nilai satu komponen penilaian saja (mis. ulangan ASTS atau NH tertentu yang terlalu sulit).
              </p>
            </div>

            <div>
              <label
                htmlFor="quick-katrol-col"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Pilih Kolom Penilaian
              </label>
              <select
                id="quick-katrol-col"
                value={effectiveQuickTargetCol}
                onChange={(e) =>
                  updateSheetKatrol({
                    katrolQuick: {
                      ...katrolQuick,
                      targetColumn: e.target.value as AssessmentColumnKey,
                    },
                  })
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {availableColumns.map((col) => (
                  <option key={col.key} value={col.key}>
                    {col.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Metode Katrol Kolom
              </span>
              <div className="grid grid-cols-1 gap-2">
                {(
                  [
                    {
                      id: 'sqrt',
                      title: 'Kurva Akar (√Nilai × 10)',
                      desc: 'Membantu siswa bernilai rendah naik lebih tinggi tanpa melampaui 100.',
                    },
                    {
                      id: 'flat_add',
                      title: 'Tambah Poin Tetap',
                      desc: 'Tambahkan sejumlah poin tetap pada kolom terpilih.',
                    },
                    {
                      id: 'raise_to_kktp',
                      title: 'Angkat Minimal ke KKTP',
                      desc: 'Siswa di bawah target dinaikkan tepat ke batas minimal KKTP.',
                    },
                  ] as { id: KatrolQuickMethod; title: string; desc: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      updateSheetKatrol({
                        katrolQuick: { ...katrolQuick, method: m.id },
                      })
                    }
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      katrolQuick.method === m.id
                        ? 'border-blue-700 dark:border-blue-500 bg-blue-50/70 dark:bg-blue-950/50'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{m.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{m.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {katrolQuick.method === 'flat_add' && (
              <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Tambahan Poin Kolom
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={katrolQuick.flatPoints}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    updateSheetKatrol({
                      katrolQuick: {
                        ...katrolQuick,
                        flatPoints: Number.isFinite(val)
                          ? Math.max(0, Math.min(50, val))
                          : 0,
                      },
                    });
                  }}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            {katrolQuick.method === 'raise_to_kktp' && (
              <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Target Minimal Kolom (KKTP)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={katrolQuick.kktpTarget}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    updateSheetKatrol({
                      katrolQuick: {
                        ...katrolQuick,
                        kktpTarget: Number.isFinite(val)
                          ? Math.max(0, Math.min(100, val))
                          : 0,
                      },
                    });
                  }}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  updateSheetKatrol({
                    katrolQuick: DEFAULT_KATROL_QUICK(subject.kktp),
                  });
                  onNotify('info', 'Pengaturan Katrol Cepat direset.');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  updateSheetKatrol({
                    katrolQuick: {
                      ...katrolQuick,
                      targetColumn: effectiveQuickTargetCol,
                      enabled: !katrolQuick.enabled,
                    },
                  });
                  onNotify(
                    'success',
                    !katrolQuick.enabled
                      ? `Katrol Cepat (${effectiveQuickTargetCol}) diterapkan.`
                      : 'Katrol Cepat dinonaktifkan.'
                  );
                }}
                className={`px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 ${
                  katrolQuick.enabled
                    ? 'bg-slate-700 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600'
                    : 'bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500'
                }`}
              >
                {katrolQuick.enabled ? 'Nonaktifkan Katrol Cepat' : 'Terapkan Katrol Cepat'}
              </button>
            </div>
          </section>

          {/* Quick Preview Table */}
          <section className="xl:col-span-7 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Pratinjau Katrol Kolom {effectiveQuickTargetCol}
              </h3>
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Status:{' '}
                <strong className={katrolQuick.enabled ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'}>
                  {katrolQuick.enabled ? 'Diterapkan' : 'Pratinjau (Belum Aktif)'}
                </strong>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-white dark:bg-[#111A2E] border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 w-10 text-center">No</th>
                    <th className="px-4 py-3">Nama Siswa</th>
                    <th className="px-4 py-3 text-center">
                      {effectiveQuickTargetCol} Asli
                    </th>
                    <th className="px-4 py-3 text-center">
                      {effectiveQuickTargetCol} Katrol
                    </th>
                    <th className="px-4 py-3 text-center">Selisih</th>
                    <th className="px-4 py-3 text-center">Dampak Nilai Akhir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {activeClass.students.map((stu, idx) => {
                    const rawCol = getRawColumnValue(stu.id, effectiveQuickTargetCol);
                    const adjustedCol = calculateQuickAdjustedColumnValue(
                      rawCol,
                      effectiveQuickTargetCol,
                      {
                        ...katrolQuick,
                        targetColumn: effectiveQuickTargetCol,
                        enabled: true,
                      }
                    );
                    const adjustedRounded =
                      adjustedCol !== null ? roundScore(adjustedCol, rounding) : null;
                    const diff =
                      rawCol !== null && adjustedRounded !== null
                        ? roundScore(adjustedRounded - rawCol, rounding)
                        : 0;
                    const res = quickPreviewResults[stu.id];
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                        <td className="px-4 py-2.5 text-center text-slate-500 dark:text-slate-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                          {stu.name}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {formatScoreDisplay(rawCol, rounding)}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono font-bold text-blue-700 dark:text-blue-400 tabular-nums">
                          {formatScoreDisplay(adjustedRounded, rounding)}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono text-xs tabular-nums">
                          {diff > 0 ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">+{diff}</span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">0</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatScoreDisplay(res?.finalScore ?? null, rounding)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
