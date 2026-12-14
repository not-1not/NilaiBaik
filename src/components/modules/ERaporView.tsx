import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, FileText, Loader2, RotateCcw, Search, Sparkles, X } from 'lucide-react';
import type { ClassBundle, SubjectScoreSheet } from '../../types/nilai';
import {
  computeSubjectResultsForClass,
  DEFAULT_KATROL_FINAL,
  DEFAULT_KATROL_QUICK,
  formatScoreDisplay,
  generateERaporDescription,
} from '../../utils/calculations';

interface ERaporViewProps {
  activeClass: ClassBundle;
  onUpdateScoreSheet: (subjectId: string, sheet: SubjectScoreSheet) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ERaporView({
  activeClass,
  onUpdateScoreSheet,
  onNotify,
}: ERaporViewProps) {
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    activeClass.subjects[0]?.id ?? ''
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [polishingId, setPolishingId] = useState<string | null>(null);
  const [isBatchGenerating, setIsBatchGenerating] = useState(false);
  const [batchPreview, setBatchPreview] = useState<
    { studentId: string; studentName: string; text: string; selected: boolean }[] | null
  >(null);

  useEffect(() => {
    setSelectedSubjectId((prev) =>
      activeClass.subjects.some((s) => s.id === prev)
        ? prev
        : activeClass.subjects[0]?.id ?? ''
    );
  }, [activeClass.meta.id, activeClass.subjects]);

  useEffect(() => {
    if (!batchPreview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBatchPreview(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [batchPreview]);

  const subject =
    activeClass.subjects.find((s) => s.id === selectedSubjectId) ??
    activeClass.subjects[0] ??
    null;

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeClass.students;
    return activeClass.students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q)
    );
  }, [activeClass.students, searchQuery]);

  if (!subject || activeClass.students.length === 0) {
    return (
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 shadow-xs py-14 px-6 text-center">
        <FileText className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">
          Belum Ada Deskripsi e-Rapor
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Tambahkan siswa, mata pelajaran, Tujuan Pembelajaran (TP), dan nilai NH terlebih dahulu.
        </p>
      </div>
    );
  }

  const sheet = activeClass.scores[subject.id];
  const savedDescriptions = sheet?.eraporDescriptions ?? {};
  const computed = computeSubjectResultsForClass(
    activeClass.students,
    subject,
    sheet,
    activeClass.meta.gradingConfig
  );
  const rounding = activeClass.meta.gradingConfig.roundingMode;

  const ensureSheet = (): SubjectScoreSheet =>
    sheet ?? {
      subjectId: subject.id,
      gradesByStudent: {},
      katrolFinal: DEFAULT_KATROL_FINAL(subject.kktp),
      katrolQuick: DEFAULT_KATROL_QUICK(subject.kktp),
    };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1800);
      onNotify('success', 'Deskripsi capaian disalin ke clipboard.');
    } catch {
      onNotify('error', 'Gagal menyalin ke clipboard.');
    }
  };

  const copyAllDescriptions = async () => {
    const lines = activeClass.students.map((stu, idx) => {
      const desc = generateERaporDescription(
        stu.name,
        subject,
        sheet?.gradesByStudent?.[stu.id],
        sheet?.katrolQuick
      );
      const finalText = savedDescriptions[stu.id]?.trim() || desc.text;
      return `${idx + 1}. ${stu.name}\n${finalText}`;
    });
    await copyText('ALL', lines.join('\n\n'));
  };

  const handleResetAiDescription = (stuId: string, studentName: string) => {
    const currentSheet = ensureSheet();
    if (!currentSheet.eraporDescriptions?.[stuId]) return;
    const nextDescriptions = { ...currentSheet.eraporDescriptions };
    delete nextDescriptions[stuId];
    onUpdateScoreSheet(subject.id, {
      ...currentSheet,
      eraporDescriptions: nextDescriptions,
    });
    onNotify('info', `Deskripsi ${studentName} dikembalikan ke format otomatis.`);
  };

  const handlePolishWithAI = async (
    stuId: string,
    studentName: string,
    baseText: string,
    highestTp: string | null,
    lowestTp: string | null,
    finalScore: number | null
  ) => {
    const key = `${subject.id}:${stuId}`;
    setPolishingId(key);
    try {
      const prompt = [
        `Susun ulang 1 paragraf ringkas (maksimal 2-3 kalimat) deskripsi capaian kompetensi e-Rapor Kurikulum Merdeka untuk:`,
        `- Nama Siswa: ${studentName}`,
        `- Mata Pelajaran: ${subject.name} (${activeClass.meta.phase})`,
        `- Nilai Akhir: ${finalScore ?? '-'} (KKTP ${subject.kktp})`,
        highestTp ? `- TP Tertinggi: ${highestTp}` : '',
        lowestTp ? `- TP Perlu Penguatan: ${lowestTp}` : '',
        `- Draf Awal: ${baseText}`,
        `Ketentuan: Jangan sertakan label/judul, langsung tulis kalimat deskripsi siap tempel ke e-Rapor.`,
      ]
        .filter(Boolean)
        .join('\n');

      const res = await fetch('/api/gemini/generate-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'erapor_polish',
          prompt,
          fast: true,
        }),
      });
      const rawText = await res.text();
      let data: { text?: string; error?: string } = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText) as { text?: string; error?: string };
        } catch {
          throw new Error(
            `Server AI mengembalikan respons tidak valid (status ${res.status}).`
          );
        }
      }
      if (!res.ok || !data.text) {
        throw new Error(data.error || 'Gagal memoles deskripsi dengan AI.');
      }
      const currentSheet = ensureSheet();
      onUpdateScoreSheet(subject.id, {
        ...currentSheet,
        eraporDescriptions: {
          ...(currentSheet.eraporDescriptions ?? {}),
          [stuId]: data.text.trim(),
        },
      });
      onNotify('success', `Deskripsi ${studentName} berhasil dipoles & disimpan.`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.'
      );
    } finally {
      setPolishingId(null);
    }
  };

  const handleBatchGenerateAI = async () => {
    if (isBatchGenerating || !subject) return;
    setIsBatchGenerating(true);
    try {
      const items = activeClass.students.map((stu) => {
        const entry = sheet?.gradesByStudent?.[stu.id];
        const res = computed[stu.id];
        const desc = generateERaporDescription(
          stu.name,
          subject,
          entry,
          sheet?.katrolQuick
        );
        return {
          studentId: stu.id,
          studentName: stu.name,
          context: [
            `Nilai Akhir: ${res?.finalScore ?? '-'} (KKTP ${subject.kktp}, Predikat ${res?.predikat ?? '-'})`,
            desc.highestTp ? `TP Tertinggi: ${desc.highestTp}` : '',
            desc.lowestTp ? `TP Perlu Penguatan: ${desc.lowestTp}` : '',
            `Draf Awal: ${desc.text}`,
          ]
            .filter(Boolean)
            .join(' | '),
        };
      });

      const res = await fetch('/api/gemini/batch-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'erapor_batch',
          subjectName: subject.name,
          className: activeClass.meta.name,
          phase: activeClass.meta.phase,
          items,
        }),
      });
      const rawText = await res.text();
      let data: {
        items?: { studentId: string; text: string }[];
        error?: string;
      } = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText) as {
            items?: { studentId: string; text: string }[];
            error?: string;
          };
        } catch {
          throw new Error(
            `Server AI batch mengembalikan respons tidak valid (status ${res.status}).`
          );
        }
      }
      if (!res.ok || !Array.isArray(data.items) || data.items.length === 0) {
        throw new Error(data.error || 'Gagal menyusun deskripsi AI batch.');
      }

      const nameById = new Map(activeClass.students.map((s) => [s.id, s.name]));
      setBatchPreview(
        data.items.map((item) => ({
          studentId: item.studentId,
          studentName: nameById.get(item.studentId) || item.studentId,
          text: item.text,
          selected: true,
        }))
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal menjalankan AI Batch 1 Kelas.'
      );
    } finally {
      setIsBatchGenerating(false);
    }
  };

  const handleApplyBatchPreview = () => {
    if (!batchPreview || !subject) return;
    let applied = 0;
    const currentSheet = ensureSheet();
    const nextDescriptions = { ...(currentSheet.eraporDescriptions ?? {}) };
    for (const row of batchPreview) {
      if (row.selected && row.text.trim()) {
        nextDescriptions[row.studentId] = row.text.trim();
        applied++;
      }
    }
    if (applied > 0) {
      onUpdateScoreSheet(subject.id, {
        ...currentSheet,
        eraporDescriptions: nextDescriptions,
      });
    }
    setBatchPreview(null);
    onNotify(
      'success',
      `Deskripsi AI disimpan untuk ${applied} siswa pada ${subject.name}.`
    );
  };

  return (
    <div className="space-y-5">
      {/* Subject Selector + Search + Bulk Actions */}
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-4 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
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

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari siswa..."
              aria-label="Cari siswa e-Rapor"
              className="pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 w-44 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <button
            type="button"
            disabled={isBatchGenerating}
            onClick={handleBatchGenerateAI}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 text-xs sm:text-sm font-semibold hover:bg-blue-100 dark:hover:bg-blue-950/80 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {isBatchGenerating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            {isBatchGenerating ? 'Memproses AI Batch...' : 'AI Batch 1 Kelas'}
          </button>

          <button
            type="button"
            onClick={copyAllDescriptions}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F172A] dark:bg-slate-700 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 dark:hover:bg-slate-600 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedId === 'ALL' ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
            Salin Semua Deskripsi
          </button>
        </div>
      </div>

      {/* Descriptions List */}
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Deskripsi Capaian Kompetensi · {subject.name}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dirangkai otomatis dari nilai NH tertinggi dan terendah terhadap Tujuan Pembelajaran (TP), dan dapat dipoles dengan AI.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
            KKTP {subject.kktp}
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {filteredStudents.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Tidak ada siswa yang cocok dengan pencarian &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            filteredStudents.map((stu, idx) => {
              const entry = sheet?.gradesByStudent?.[stu.id];
              const res = computed[stu.id];
              const desc = generateERaporDescription(
                stu.name,
                subject,
                entry,
                sheet?.katrolQuick
              );
              const customKey = `${subject.id}:${stu.id}`;
              const savedAiDesc = savedDescriptions[stu.id]?.trim() || '';
              const displayText = savedAiDesc || desc.text;
              const isPolishing = polishingId === customKey;

              return (
                <div
                  key={stu.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-slate-50/60 dark:hover:bg-slate-800/40"
                >
                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-slate-400 dark:text-slate-500 font-mono tabular-nums">
                        {idx + 1}.
                      </span>
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {stu.name}
                      </span>
                      <span className="text-slate-400 dark:text-slate-500">·</span>
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                        Nilai Akhir: {formatScoreDisplay(res?.finalScore ?? null, rounding)}
                      </span>
                      <span className="text-slate-400 dark:text-slate-500">·</span>
                      <span
                        className={`font-semibold ${
                          res?.predikat === 'D'
                            ? 'text-red-700 dark:text-red-400'
                            : res?.predikat === 'A'
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        Predikat {res?.predikat ?? '-'}
                      </span>
                      {savedAiDesc && (
                        <>
                          <span className="text-slate-400 dark:text-slate-500">·</span>
                          <span className="text-blue-700 dark:text-blue-400 font-semibold">
                            Dipoles AI
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-700 rounded-xl px-3.5 py-2.5">
                      {displayText}
                    </p>

                    {desc.hasData && (
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        {desc.highestTp && (
                          <span>
                            <strong className="text-emerald-700 dark:text-emerald-400">Tertinggi:</strong>{' '}
                            {desc.highestTp}
                          </span>
                        )}
                        {desc.lowestTp && (
                          <span>
                            <strong className="text-amber-700 dark:text-amber-300">Perlu Penguatan:</strong>{' '}
                            {desc.lowestTp}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={!desc.hasData || isPolishing}
                      onClick={() =>
                        handlePolishWithAI(
                          stu.id,
                          stu.name,
                          desc.text,
                          desc.highestTp,
                          desc.lowestTp,
                          res?.finalScore ?? null
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-950/80 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {isPolishing ? 'Memoles...' : 'Poles AI'}
                    </button>

                    {savedAiDesc && (
                      <button
                        type="button"
                        onClick={() => handleResetAiDescription(stu.id, stu.name)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 transition-colors"
                        title="Kembalikan ke deskripsi otomatis"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => copyText(stu.id, displayText)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 transition-colors"
                    >
                      {copiedId === stu.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          Tersalin
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Salin
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Batch AI Preview & Apply Modal */}
      {batchPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="erapor-batch-modal-title"
          onClick={() => setBatchPreview(null)}
        >
          <div
            className="w-full max-w-3xl bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3
                  id="erapor-batch-modal-title"
                  className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
                >
                  <Sparkles className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                  Pratinjau AI Batch e-Rapor · {subject.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Periksa atau sunting hasil deskripsi sebelum diterapkan ke daftar siswa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBatchPreview(null)}
                aria-label="Tutup pratinjau AI batch"
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-3">
              {batchPreview.map((row, idx) => (
                <div
                  key={row.studentId}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-2 bg-[#F8FAFC] dark:bg-[#17223B]"
                >
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={row.selected}
                      onChange={(e) =>
                        setBatchPreview((prev) =>
                          prev
                            ? prev.map((r, i) =>
                                i === idx ? { ...r, selected: e.target.checked } : r
                              )
                            : prev
                        )
                      }
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-700"
                    />
                    <span>
                      {idx + 1}. {row.studentName}
                    </span>
                  </label>
                  <textarea
                    rows={2}
                    value={row.text}
                    onChange={(e) =>
                      setBatchPreview((prev) =>
                        prev
                          ? prev.map((r, i) =>
                              i === idx ? { ...r, text: e.target.value } : r
                            )
                          : prev
                      )
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              ))}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#17223B] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setBatchPreview(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleApplyBatchPreview}
                className="px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
              >
                Terapkan ({batchPreview.filter((r) => r.selected).length} Siswa)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
