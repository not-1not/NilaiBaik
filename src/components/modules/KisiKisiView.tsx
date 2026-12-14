import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, Copy, Sparkles } from 'lucide-react';
import type { ClassBundle } from '../../types/nilai';

interface KisiKisiViewProps {
  activeClass: ClassBundle;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function KisiKisiView({ activeClass, onNotify }: KisiKisiViewProps) {
  const [kisiSubjectId, setKisiSubjectId] = useState<string>(
    activeClass.subjects[0]?.id ?? ''
  );
  const [examType, setExamType] = useState<'Sumatif Harian' | 'ASTS' | 'ASAS'>('ASAS');
  const [pgCount, setPgCount] = useState(15);
  const [isianCount, setIsianCount] = useState(5);
  const [uraianCount, setUraianCount] = useState(5);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [aiExamDraft, setAiExamDraft] = useState('');
  const [isGeneratingExam, setIsGeneratingExam] = useState(false);

  useEffect(() => {
    setKisiSubjectId((prev) =>
      activeClass.subjects.some((s) => s.id === prev)
        ? prev
        : activeClass.subjects[0]?.id ?? ''
    );
    setAiExamDraft('');
  }, [activeClass.meta.id, activeClass.subjects]);

  const kisiSubject =
    activeClass.subjects.find((s) => s.id === kisiSubjectId) ??
    activeClass.subjects[0] ??
    null;

  const kisiData = useMemo(() => {
    if (!kisiSubject) return { rows: [], prompt: '' };
    const tps = kisiSubject.nhColumns
      .filter((c) => c.enabled && c.tp.trim().length > 0)
      .map((c) => ({ label: c.label, tp: c.tp.trim() }));
    const effectiveTps =
      tps.length > 0
        ? tps
        : [{ label: 'TP Umum', tp: `Kompetensi inti mata pelajaran ${kisiSubject.name}` }];

    const totalQuestions = Math.max(1, pgCount + isianCount + uraianCount);
    const rows: {
      no: number;
      tp: string;
      level: string;
      bentuk: string;
      nomorSoal: string;
    }[] = [];

    let currentNum = 1;
    const distribute = (count: number, bentuk: string, defaultLevel: string) => {
      if (count <= 0) return;
      const perTp = Math.max(1, Math.floor(count / effectiveTps.length));
      let remaining = count;
      effectiveTps.forEach((tpItem, idx) => {
        if (remaining <= 0) return;
        const take =
          idx === effectiveTps.length - 1 ? remaining : Math.min(remaining, perTp);
        const start = currentNum;
        const end = currentNum + take - 1;
        rows.push({
          no: rows.length + 1,
          tp: tpItem.tp,
          level: defaultLevel,
          bentuk,
          nomorSoal: start === end ? `${start}` : `${start}–${end}`,
        });
        currentNum = end + 1;
        remaining -= take;
      });
    };

    distribute(pgCount, 'Pilihan Ganda', 'L1–L2 (Pemahaman & Penerapan)');
    distribute(isianCount, 'Isian Singkat', 'L2 (Penerapan)');
    distribute(uraianCount, 'Uraian', 'L3 (Penalaran / HOTS)');

    const prompt =
      `Bertindaklah sebagai Guru SD ahli Kurikulum Merdeka (${activeClass.meta.phase}).\n` +
      `Susunlah naskah soal ${examType} untuk mata pelajaran ${kisiSubject.name} (${activeClass.meta.name}) dengan total ${totalQuestions} butir soal (${pgCount} Pilihan Ganda, ${isianCount} Isian Singkat, ${uraianCount} Uraian).\n\n` +
      `Tujuan Pembelajaran (TP) yang wajib diujikan:\n` +
      effectiveTps.map((t, i) => `${i + 1}. ${t.tp}`).join('\n') +
      `\n\nKetentuan:\n` +
      `- Gunakan bahasa Indonesia yang santun, jelas, dan sesuai tingkat pemahaman siswa SD (${activeClass.meta.phase}).\n` +
      `- Sertakan stimulus kontekstual kehidupan sehari-hari pada soal uraian.\n` +
      `- Sertakan kunci jawaban lengkap beserta rubrik penskoran di bagian akhir.`;

    return { rows, prompt };
  }, [kisiSubject, pgCount, isianCount, uraianCount, examType, activeClass.meta]);

  const handleGenerateExamWithAi = async () => {
    if (!kisiData.prompt || isGeneratingExam) return;
    setIsGeneratingExam(true);
    try {
      const res = await fetch('/api/gemini/generate-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'kisi_soal',
          prompt: kisiData.prompt,
          fast: false,
        }),
      });
      const rawText = await res.text();
      let data: { text?: string; error?: string } = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText) as { text?: string; error?: string };
        } catch {
          throw new Error(
            res.ok
              ? 'Respons server AI tidak valid.'
              : `Server mengembalikan status ${res.status}. Silakan coba lagi.`
          );
        }
      }
      if (!res.ok || !data.text) {
        throw new Error(data.error || 'Gagal menyusun draf soal dengan AI.');
      }
      setAiExamDraft(data.text);
      onNotify('success', 'Draf naskah soal berhasil disusun oleh Asisten AI.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.'
      );
    } finally {
      setIsGeneratingExam(false);
    }
  };

  if (!kisiSubject) {
    return (
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 py-14 px-6 text-center shadow-xs">
        <BookOpen className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">
          Belum Ada Mata Pelajaran
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Tambahkan mata pelajaran terlebih dahulu pada menu Mata Pelajaran &amp; KKTP untuk menyusun kisi-kisi soal.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <section className="lg:col-span-5 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-4 self-start">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Pembuat Kisi-Kisi &amp; Soal Otomatis
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Petakan Tujuan Pembelajaran (TP) ke sebaran nomor soal dan susun naskah soal siap cetak.
          </p>
        </div>

        <div>
          <label
            htmlFor="kisi-subject"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            Mata Pelajaran
          </label>
          <select
            id="kisi-subject"
            value={kisiSubject?.id ?? ''}
            onChange={(e) => setKisiSubjectId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {activeClass.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="kisi-exam-type"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            Jenis Asesmen
          </label>
          <select
            id="kisi-exam-type"
            value={examType}
            onChange={(e) =>
              setExamType(e.target.value as 'Sumatif Harian' | 'ASTS' | 'ASAS')
            }
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="Sumatif Harian">Sumatif Harian (UH)</option>
            <option value="ASTS">ASTS (Tengah Semester)</option>
            <option value="ASAS">ASAS (Akhir Semester)</option>
          </select>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div>
            <label
              htmlFor="kisi-pg"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Pilihan Ganda
            </label>
            <input
              id="kisi-pg"
              type="number"
              min={0}
              max={50}
              value={pgCount}
              onChange={(e) => {
                const parsed = parseInt(e.target.value || '0', 10);
                setPgCount(Number.isFinite(parsed) ? Math.max(0, Math.min(50, parsed)) : 0);
              }}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label
              htmlFor="kisi-isian"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Isian Singkat
            </label>
            <input
              id="kisi-isian"
              type="number"
              min={0}
              max={30}
              value={isianCount}
              onChange={(e) => {
                const parsed = parseInt(e.target.value || '0', 10);
                setIsianCount(Number.isFinite(parsed) ? Math.max(0, Math.min(30, parsed)) : 0);
              }}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label
              htmlFor="kisi-uraian"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Uraian
            </label>
            <input
              id="kisi-uraian"
              type="number"
              min={0}
              max={20}
              value={uraianCount}
              onChange={(e) => {
                const parsed = parseInt(e.target.value || '0', 10);
                setUraianCount(Number.isFinite(parsed) ? Math.max(0, Math.min(20, parsed)) : 0);
              }}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Buat Naskah Soal Langsung
            </span>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(kisiData.prompt);
                  setCopiedPrompt(true);
                  window.setTimeout(() => setCopiedPrompt(false), 1800);
                  onNotify('success', 'Prompt penyusun soal disalin.');
                } catch {
                  onNotify('error', 'Gagal menyalin ke clipboard browser.');
                }
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
            >
              {copiedPrompt ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Prompt Tersalin
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Salin Prompt
                </>
              )}
            </button>
          </div>
          <button
            type="button"
            disabled={isGeneratingExam || !kisiSubject}
            onClick={handleGenerateExamWithAi}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            {isGeneratingExam ? 'Menyusun Soal AI...' : 'Susun Draf Soal dengan AI'}
          </button>
        </div>
      </section>

      <div className="lg:col-span-7 space-y-6">
        <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Tabel Kisi-Kisi {examType} · {kisiSubject?.name ?? '-'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Otomatis memetakan Tujuan Pembelajaran (TP) aktif ke sebaran nomor soal.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead className="bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                <tr>
                  <th className="px-4 py-3 w-12 text-center">No</th>
                  <th className="px-4 py-3">Tujuan Pembelajaran (TP)</th>
                  <th className="px-4 py-3">Bentuk Soal</th>
                  <th className="px-4 py-3">Level Kognitif</th>
                  <th className="px-4 py-3 text-center">No. Soal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {kisiData.rows.map((row) => (
                  <tr key={row.no}>
                    <td className="px-4 py-2.5 text-center tabular-nums text-slate-500 dark:text-slate-400">
                      {row.no}
                    </td>
                    <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">{row.tp}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-300">
                      {row.bentuk}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">{row.level}</td>
                    <td className="px-4 py-2.5 text-center font-mono font-bold text-blue-800 dark:text-blue-400 tabular-nums">
                      {row.nomorSoal}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {aiExamDraft && (
          <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Hasil Draf Naskah Soal AI
              </h3>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(aiExamDraft);
                    onNotify('success', 'Naskah soal disalin ke clipboard.');
                  } catch {
                    onNotify('error', 'Gagal menyalin ke clipboard browser.');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                Salin Naskah
              </button>
            </div>
            <div className="bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-xs sm:text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap max-h-96 overflow-y-auto leading-relaxed">
              {aiExamDraft}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
