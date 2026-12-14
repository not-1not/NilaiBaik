import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CalendarCheck2,
  Check,
  Copy,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AttendanceMonth,
  ClassBundle,
  RaporEkskulItem,
  Student,
} from '../../types/nilai';
import {
  computeSubjectResultsForClass,
  generateHomeroomNote,
  getStudentTotalAttendance,
  IMPROVEMENT_AREA_TAGS,
  MONTHS_BY_SEMESTER,
  P5_DIMENSIONS_LIST,
  POSITIVE_ATTITUDE_TAGS,
} from '../../utils/calculations';

interface AttendanceViewProps {
  activeClass: ClassBundle;
  onUpdateStudents: (students: Student[]) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function AttendanceView({
  activeClass,
  onUpdateStudents,
  onNotify,
}: AttendanceViewProps) {
  const semesterMonths = MONTHS_BY_SEMESTER[activeClass.meta.schoolIdentity.semester];
  const [tab, setTab] = useState<'attendance' | 'character'>('attendance');
  const [selectedMonth, setSelectedMonth] = useState<string>(semesterMonths[0]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    activeClass.students[0]?.id ?? ''
  );
  const [copiedNote, setCopiedNote] = useState(false);
  const [isPolishingAi, setIsPolishingAi] = useState(false);
  const [isBatchGenerating, setIsBatchGenerating] = useState(false);
  const [batchNotesPreview, setBatchNotesPreview] = useState<
    { studentId: string; studentName: string; text: string; selected: boolean }[] | null
  >(null);
  const [newAchievement, setNewAchievement] = useState('');

  useEffect(() => {
    setSelectedMonth((prev) =>
      semesterMonths.includes(prev) ? prev : semesterMonths[0]
    );
  }, [semesterMonths]);

  useEffect(() => {
    setSelectedStudentId((prev) =>
      activeClass.students.some((s) => s.id === prev)
        ? prev
        : activeClass.students[0]?.id ?? ''
    );
  }, [activeClass.meta.id, activeClass.students]);

  useEffect(() => {
    if (!batchNotesPreview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBatchNotesPreview(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [batchNotesPreview]);

  const studentAverages = useMemo(() => {
    const map: Record<string, number | null> = {};
    if (activeClass.subjects.length === 0) return map;
    const resultsPerSubj = activeClass.subjects.map((subj) =>
      computeSubjectResultsForClass(
        activeClass.students,
        subj,
        activeClass.scores[subj.id],
        activeClass.meta.gradingConfig
      )
    );
    for (const stu of activeClass.students) {
      let sum = 0;
      let cnt = 0;
      for (const rMap of resultsPerSubj) {
        const score = rMap[stu.id]?.finalScore;
        if (score !== null && score !== undefined) {
          sum += score;
          cnt++;
        }
      }
      map[stu.id] = cnt > 0 ? sum / cnt : null;
    }
    return map;
  }, [activeClass]);

  if (activeClass.students.length === 0) {
    return (
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 py-14 px-6 text-center shadow-xs">
        <CalendarCheck2 className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">
          Belum Ada Data Siswa
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Tambahkan siswa terlebih dahulu untuk mencatat ketidakhadiran dan karakter P5.
        </p>
      </div>
    );
  }

  const updateAttendance = (
    studentId: string,
    field: keyof AttendanceMonth,
    val: number
  ) => {
    const cleanVal = Math.max(0, Math.min(31, Number.isNaN(val) ? 0 : val));
    const next = activeClass.students.map((stu) => {
      if (stu.id !== studentId) return stu;
      const curMonth = stu.attendanceByMonth[selectedMonth] ?? {
        sakit: 0,
        izin: 0,
        alpa: 0,
      };
      return {
        ...stu,
        attendanceByMonth: {
          ...stu.attendanceByMonth,
          [selectedMonth]: {
            ...curMonth,
            [field]: cleanVal,
          },
        },
      };
    });
    onUpdateStudents(next);
  };

  const selectedStudent =
    activeClass.students.find((s) => s.id === selectedStudentId) ??
    activeClass.students[0];

  const toggleStudentListTag = (
    studentId: string,
    key: 'p5Dimensions' | 'positiveTags' | 'improvementTags',
    value: string
  ) => {
    const next = activeClass.students.map((stu) => {
      if (stu.id !== studentId) return stu;
      const list = stu[key] ?? [];
      const exists = list.includes(value);
      return {
        ...stu,
        [key]: exists ? list.filter((item) => item !== value) : [...list, value],
      };
    });
    onUpdateStudents(next);
  };

  const updateHomeroomNote = (studentId: string, note: string) => {
    const next = activeClass.students.map((stu) =>
      stu.id === studentId ? { ...stu, homeroomNote: note } : stu
    );
    onUpdateStudents(next);
  };

  const handleGenerateOneNote = (stu: Student) => {
    const avg = studentAverages[stu.id] ?? null;
    const note = generateHomeroomNote(stu, avg);
    updateHomeroomNote(stu.id, note);
    onNotify('success', `Catatan wali kelas untuk ${stu.name} berhasil dibuat.`);
  };

  const handlePolishNoteWithAi = async (stu: Student) => {
    setIsPolishingAi(true);
    try {
      const totals = getStudentTotalAttendance(stu);
      const avg = studentAverages[stu.id] ?? null;
      const draft = stu.homeroomNote.trim() || generateHomeroomNote(stu, avg);

      const prompt = [
        `Susun 1 paragraf catatan wali kelas yang hangat, memotivasi, dan profesional untuk rapor SD (${activeClass.meta.phase}):`,
        `- Nama Siswa: ${stu.name}`,
        `- Rata-rata Nilai: ${avg !== null ? avg.toFixed(1) : 'belum lengkap'}`,
        `- Kehadiran: Sakit ${totals.sakit}, Izin ${totals.izin}, Tanpa Keterangan ${totals.alpa}`,
        `- Dimensi P5 Menonjol: ${stu.p5Dimensions.join(', ') || '-'}`,
        `- Sikap Positif: ${stu.positiveTags.join(', ') || '-'}`,
        `- Perlu Ditingkatkan: ${stu.improvementTags.join(', ') || '-'}`,
        `- Draf Awal: ${draft}`,
        `Langsung tuliskan teks catatannya saja tanpa pembuka atau judul.`,
      ].join('\n');

      const res = await fetch('/api/gemini/generate-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'homeroom_note',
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
            res.ok
              ? 'Respons server AI tidak valid.'
              : `Server mengembalikan status ${res.status}. Silakan coba lagi.`
          );
        }
      }
      if (!res.ok || !data.text) {
        throw new Error(data.error || 'Gagal memoles catatan wali kelas.');
      }
      updateHomeroomNote(stu.id, data.text);
      onNotify('success', `Catatan wali kelas untuk ${stu.name} dipoles oleh AI.`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.'
      );
    } finally {
      setIsPolishingAi(false);
    }
  };

  const handleGenerateAllNotes = () => {
    const next = activeClass.students.map((stu) => ({
      ...stu,
      homeroomNote: generateHomeroomNote(stu, studentAverages[stu.id] ?? null),
    }));
    onUpdateStudents(next);
    onNotify('success', `Catatan wali kelas untuk ${next.length} siswa telah diperbarui.`);
  };

  const handleBatchHomeroomAI = async () => {
    if (isBatchGenerating) return;
    setIsBatchGenerating(true);
    try {
      const items = activeClass.students.map((stu) => {
        const totals = getStudentTotalAttendance(stu);
        const avg = studentAverages[stu.id] ?? null;
        return {
          studentId: stu.id,
          studentName: stu.name,
          context: [
            `Rata-rata: ${avg !== null ? avg.toFixed(1) : '-'}`,
            `Absensi: S=${totals.sakit}, I=${totals.izin}, A=${totals.alpa}`,
            `P5: ${stu.p5Dimensions.join(', ') || '-'}`,
            `Sikap Positif: ${stu.positiveTags.join(', ') || '-'}`,
            `Perlu Peningkatan: ${stu.improvementTags.join(', ') || '-'}`,
            `Ekskul: ${(stu.ekskulRecords || []).map((e) => e.name).join(', ') || '-'}`,
            `Prestasi: ${(stu.achievements || []).join(', ') || '-'}`,
          ].join(' | '),
        };
      });

      const res = await fetch('/api/gemini/batch-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'homeroom_batch',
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
            res.ok
              ? 'Respons server AI tidak valid.'
              : `Server mengembalikan status ${res.status}. Silakan coba lagi.`
          );
        }
      }
      if (!res.ok || !Array.isArray(data.items) || data.items.length === 0) {
        throw new Error(data.error || 'Gagal menyusun catatan AI batch.');
      }

      const nameById = new Map(activeClass.students.map((s) => [s.id, s.name]));
      setBatchNotesPreview(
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
        err instanceof Error ? err.message : 'Gagal menjalankan AI Batch Catatan Wali.'
      );
    } finally {
      setIsBatchGenerating(false);
    }
  };

  const handleApplyBatchNotes = () => {
    if (!batchNotesPreview) return;
    const textMap = new Map<string, string>();
    for (const row of batchNotesPreview) {
      if (row.selected && row.text.trim()) {
        textMap.set(row.studentId, row.text.trim());
      }
    }
    const next = activeClass.students.map((stu) => {
      const updated = textMap.get(stu.id);
      return updated ? { ...stu, homeroomNote: updated } : stu;
    });
    onUpdateStudents(next);
    setBatchNotesPreview(null);
    onNotify('success', `Catatan wali kelas AI diterapkan ke ${textMap.size} siswa.`);
  };

  const updateStudentEkskul = (
    studentId: string,
    nextRecords: RaporEkskulItem[]
  ) => {
    onUpdateStudents(
      activeClass.students.map((stu) =>
        stu.id === studentId ? { ...stu, ekskulRecords: nextRecords } : stu
      )
    );
  };

  const updateStudentAchievements = (
    studentId: string,
    nextAchievements: string[]
  ) => {
    onUpdateStudents(
      activeClass.students.map((stu) =>
        stu.id === studentId ? { ...stu, achievements: nextAchievements } : stu
      )
    );
  };

  return (
    <div className="space-y-6">
      {/* Sub-Tabs */}
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setTab('attendance')}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === 'attendance'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Ketidakhadiran Per Bulan
          </button>
          <button
            type="button"
            onClick={() => setTab('character')}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === 'character'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Karakter P5, Ekskul, Prestasi &amp; Catatan
          </button>
        </div>

        {tab === 'attendance' ? (
          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="attendance-month-select" className="text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
              Bulan:
            </label>
            <select
              id="attendance-month-select"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {semesterMonths.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isBatchGenerating}
              onClick={handleBatchHomeroomAI}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-300 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 text-xs sm:text-sm font-semibold hover:bg-blue-100 dark:hover:bg-blue-950/80 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {isBatchGenerating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Wand2 className="w-4 h-4" />
              )}
              {isBatchGenerating ? 'Memproses AI...' : 'AI Batch 1 Kelas'}
            </button>
            <button
              type="button"
              onClick={handleGenerateAllNotes}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F172A] dark:bg-slate-700 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 dark:hover:bg-slate-600 transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4 text-blue-300" />
              Rangkai Semua (Template)
            </button>
          </div>
        )}
      </div>

      {tab === 'attendance' ? (
        <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Rekap Ketidakhadiran · Bulan {selectedMonth}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Total semester dihitung otomatis dari seluruh bulan pada Semester{' '}
                {activeClass.meta.schoolIdentity.semester}.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 w-12 text-center">No</th>
                  <th className="px-4 py-3">Nama Siswa</th>
                  <th className="px-3 py-3 text-center w-24">Sakit ({selectedMonth})</th>
                  <th className="px-3 py-3 text-center w-24">Izin ({selectedMonth})</th>
                  <th className="px-3 py-3 text-center w-24">Alpa ({selectedMonth})</th>
                  <th className="px-4 py-3 text-center bg-blue-50/50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300">
                    Total Semester (S / I / A)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {activeClass.students.map((stu, idx) => {
                  const rec = stu.attendanceByMonth[selectedMonth] ?? {
                    sakit: 0,
                    izin: 0,
                    alpa: 0,
                  };
                  const totals = getStudentTotalAttendance(stu);
                  return (
                    <tr key={stu.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-2.5 text-center text-slate-500 dark:text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                        {stu.name}
                      </td>
                      {(['sakit', 'izin', 'alpa'] as const).map((field) => (
                        <td key={field} className="px-3 py-2 text-center">
                          <input
                            type="number"
                            min={0}
                            max={31}
                            aria-label={`${field} ${stu.name} bulan ${selectedMonth}`}
                            value={rec[field]}
                            onChange={(e) =>
                              updateAttendance(
                                stu.id,
                                field,
                                parseInt(e.target.value || '0', 10)
                              )
                            }
                            className="w-16 text-center font-mono text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 py-1 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </td>
                      ))}
                      <td className="px-4 py-2.5 text-center font-mono text-xs font-bold text-slate-800 dark:text-blue-200 bg-blue-50/30 dark:bg-blue-950/25 tabular-nums">
                        {totals.sakit} S · {totals.izin} I · {totals.alpa} A
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Student Selector List */}
          <div className="lg:col-span-4 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs self-start">
            <div className="px-4 py-3 bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Pilih Siswa ({activeClass.students.length})
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[540px] overflow-y-auto">
              {activeClass.students.map((stu, idx) => {
                const isSelected = selectedStudent.id === stu.id;
                const totals = getStudentTotalAttendance(stu);
                return (
                  <button
                    key={stu.id}
                    type="button"
                    onClick={() => setSelectedStudentId(stu.id)}
                    className={`w-full px-4 py-3 text-left transition-colors ${
                      isSelected ? 'bg-blue-50/80 dark:bg-blue-950/50' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {idx + 1}. {stu.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      P5: {stu.p5Dimensions.length} · Absen: {totals.sakit}S/{totals.izin}I/
                      {totals.alpa}A
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Character & Homeroom Note Builder */}
          <div className="lg:col-span-8 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {selectedStudent.name}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Rata-rata Akademik:{' '}
                  {studentAverages[selectedStudent.id] !== null &&
                  studentAverages[selectedStudent.id] !== undefined
                    ? studentAverages[selectedStudent.id]!.toFixed(1)
                    : 'Belum ada nilai'}{' '}
                  · Kehadiran:{' '}
                  {(() => {
                    const t = getStudentTotalAttendance(selectedStudent);
                    return `${t.sakit} Sakit, ${t.izin} Izin, ${t.alpa} Alpa`;
                  })()}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleGenerateOneNote(selectedStudent)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                  Rangkai Template
                </button>
                <button
                  type="button"
                  disabled={isPolishingAi}
                  onClick={() => handlePolishNoteWithAi(selectedStudent)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  {isPolishingAi ? 'Memoles AI...' : 'Poles Catatan AI'}
                </button>
              </div>
            </div>

            {/* P5 Dimensions */}
            <div>
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
                Dimensi Profil Pelajar Pancasila (P5) yang Menonjol
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {P5_DIMENSIONS_LIST.map((dim) => {
                  const checked = selectedStudent.p5Dimensions.includes(dim);
                  return (
                    <button
                      key={dim}
                      type="button"
                      onClick={() =>
                        toggleStudentListTag(selectedStudent.id, 'p5Dimensions', dim)
                      }
                      className={`px-3 py-2 rounded-xl border text-xs font-medium text-left transition-colors ${
                        checked
                          ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-700 dark:border-blue-500 text-blue-900 dark:text-blue-200 font-semibold'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {dim}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Positive Attitude Tags */}
            <div>
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
                Tag Sikap Positif
              </h3>
              <div className="flex flex-wrap gap-2">
                {POSITIVE_ATTITUDE_TAGS.map((tag) => {
                  const active = selectedStudent.positiveTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        toggleStudentListTag(selectedStudent.id, 'positiveTags', tag)
                      }
                      className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-emerald-700 dark:bg-emerald-600 border-emerald-700 dark:border-emerald-600 text-white'
                          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Improvement Area Tags */}
            <div>
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
                Area Peningkatan / Pendampingan
              </h3>
              <div className="flex flex-wrap gap-2">
                {IMPROVEMENT_AREA_TAGS.map((tag) => {
                  const active = selectedStudent.improvementTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        toggleStudentListTag(selectedStudent.id, 'improvementTags', tag)
                      }
                      className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-amber-600 border-amber-600 text-white'
                          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Individual Student Ekstrakurikuler Editor */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                    Ekstrakurikuler Khusus Siswa (Menggantikan Default Template Rapor)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Jika kosong, cetak rapor otomatis memakai daftar ekskul bawaan template.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateStudentEkskul(selectedStudent.id, [
                      ...(selectedStudent.ekskulRecords || []),
                      {
                        name: 'Pramuka',
                        description: `Ananda {nama} mengikuti kegiatan ekstrakurikuler dengan aktif dan disiplin.`,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Ekskul
                </button>
              </div>

              {(selectedStudent.ekskulRecords || []).length > 0 && (
                <div className="space-y-2">
                  {(selectedStudent.ekskulRecords || []).map((item, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-[170px_1fr_auto] gap-2 items-start"
                    >
                      <input
                        type="text"
                        value={item.name}
                        aria-label={`Nama Ekskul Siswa ${idx + 1}`}
                        placeholder="Nama Ekskul (mis. Pramuka)"
                        onChange={(e) => {
                          const next = [...(selectedStudent.ekskulRecords || [])];
                          next[idx] = { ...next[idx], name: e.target.value };
                          updateStudentEkskul(selectedStudent.id, next);
                        }}
                        className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <input
                        type="text"
                        value={item.description}
                        aria-label={`Keterangan Ekskul Siswa ${idx + 1}`}
                        placeholder="Keterangan capaian..."
                        onChange={(e) => {
                          const next = [...(selectedStudent.ekskulRecords || [])];
                          next[idx] = { ...next[idx], description: e.target.value };
                          updateStudentEkskul(selectedStudent.id, next);
                        }}
                        className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateStudentEkskul(
                            selectedStudent.id,
                            (selectedStudent.ekskulRecords || []).filter(
                              (_, i) => i !== idx
                            )
                          )
                        }
                        aria-label={`Hapus Ekskul ${idx + 1}`}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Individual Student Prestasi Editor */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                Catatan Prestasi Siswa (Opsional, Muncul di Rapor)
              </h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newAchievement}
                  onChange={(e) => setNewAchievement(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const val = newAchievement.trim();
                      if (!val) return;
                      updateStudentAchievements(selectedStudent.id, [
                        ...(selectedStudent.achievements || []),
                        val,
                      ]);
                      setNewAchievement('');
                    }
                  }}
                  placeholder="Contoh: Juara 1 Lomba Cerdas Cermat Tingkat Kecamatan"
                  aria-label="Tambah prestasi siswa"
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 px-3 py-1.5 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => {
                    const val = newAchievement.trim();
                    if (!val) return;
                    updateStudentAchievements(selectedStudent.id, [
                      ...(selectedStudent.achievements || []),
                      val,
                    ]);
                    setNewAchievement('');
                  }}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#0F172A] dark:bg-slate-700 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-600 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah
                </button>
              </div>
              {(selectedStudent.achievements || []).length > 0 && (
                <div className="space-y-1.5">
                  {(selectedStudent.achievements || []).map((ach, idx) => (
                    <div
                      key={`${ach}-${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50/50 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/50 text-xs text-slate-800 dark:text-amber-100"
                    >
                      <span>
                        {idx + 1}. {ach}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateStudentAchievements(
                            selectedStudent.id,
                            (selectedStudent.achievements || []).filter(
                              (_, i) => i !== idx
                            )
                          )
                        }
                        aria-label={`Hapus prestasi ${idx + 1}`}
                        className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 p-0.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Homeroom Note Editor */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between mb-2">
                <label htmlFor="homeroom-note-textarea" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Catatan Wali Kelas (Tampil di Rapor Resmi &amp; Bayangan)
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    const text =
                      selectedStudent.homeroomNote ||
                      generateHomeroomNote(
                        selectedStudent,
                        studentAverages[selectedStudent.id] ?? null
                      );
                    try {
                      await navigator.clipboard.writeText(text);
                      setCopiedNote(true);
                      setTimeout(() => setCopiedNote(false), 1800);
                      onNotify('success', 'Catatan wali kelas disalin.');
                    } catch {
                      onNotify('error', 'Gagal menyalin ke clipboard browser.');
                    }
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap shrink-0"
                >
                  {copiedNote ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Salin Catatan
                    </>
                  )}
                </button>
              </div>
              <textarea
                id="homeroom-note-textarea"
                rows={4}
                value={selectedStudent.homeroomNote}
                onChange={(e) =>
                  updateHomeroomNote(selectedStudent.id, e.target.value)
                }
                placeholder="Klik 'Rangkai Template' atau 'Poles Catatan AI' atau ketik catatan wali kelas di sini..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm text-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        </div>
      )}

      {/* Batch Homeroom Notes AI Modal */}
      {batchNotesPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="homeroom-batch-modal-title"
          onClick={() => setBatchNotesPreview(null)}
        >
          <div
            className="w-full max-w-3xl bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3
                  id="homeroom-batch-modal-title"
                  className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
                >
                  <Sparkles className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                  Pratinjau AI Batch Catatan Wali Kelas · {activeClass.meta.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Tinjau atau ubah catatan hasil AI sebelum diterapkan ke profil masing-masing siswa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBatchNotesPreview(null)}
                aria-label="Tutup pratinjau batch catatan"
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-3">
              {batchNotesPreview.map((row, idx) => (
                <div
                  key={row.studentId}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 bg-[#F8FAFC] dark:bg-[#17223B]"
                >
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={row.selected}
                      onChange={(e) =>
                        setBatchNotesPreview((prev) =>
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
                      setBatchNotesPreview((prev) =>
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
                onClick={() => setBatchNotesPreview(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleApplyBatchNotes}
                className="px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
              >
                Terapkan ({batchNotesPreview.filter((r) => r.selected).length} Siswa)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
