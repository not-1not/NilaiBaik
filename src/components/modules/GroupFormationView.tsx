import { useEffect, useState } from 'react';
import { Check, Copy, Shuffle, Users } from 'lucide-react';
import type { ClassBundle } from '../../types/nilai';
import { formatScoreDisplay } from '../../utils/calculations';
import {
  formStudyGroups,
  formatGroupsForClipboard,
  type GroupFormationMode,
  type GroupFormationResult,
} from '../../utils/groupFormation';

interface GroupFormationViewProps {
  activeClass: ClassBundle;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function GroupFormationView({ activeClass, onNotify }: GroupFormationViewProps) {
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    activeClass.subjects[0]?.id ?? ''
  );
  const [groupCount, setGroupCount] = useState<number>(4);
  const [groupMode, setGroupMode] = useState<GroupFormationMode>(
    'balanced_subject_gender'
  );
  const [rollVersion, setRollVersion] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSelectedSubjectId((prev) =>
      activeClass.subjects.some((s) => s.id === prev)
        ? prev
        : activeClass.subjects[0]?.id ?? ''
    );
  }, [activeClass.meta.id, activeClass.subjects]);

  const selectedSubject =
    activeClass.subjects.find((s) => s.id === selectedSubjectId) ??
    activeClass.subjects[0] ??
    null;

  const [formation, setFormation] = useState<GroupFormationResult>(() =>
    formStudyGroups({
      students: activeClass.students,
      groupCount: 4,
      subject: activeClass.subjects[0] ?? null,
      scoreSheet: activeClass.subjects[0]
        ? activeClass.scores[activeClass.subjects[0].id]
        : undefined,
      gradingConfig: activeClass.meta.gradingConfig,
      mode: 'balanced_subject_gender',
    })
  );

  // Recompute whenever subject, class, count, mode, or roll trigger changes
  useEffect(() => {
    const next = formStudyGroups({
      students: activeClass.students,
      groupCount,
      subject: selectedSubject,
      scoreSheet: selectedSubject ? activeClass.scores[selectedSubject.id] : undefined,
      gradingConfig: activeClass.meta.gradingConfig,
      mode: groupMode,
    });
    setFormation(next);
  }, [
    activeClass.students,
    activeClass.scores,
    activeClass.meta.gradingConfig,
    selectedSubject,
    groupCount,
    groupMode,
    rollVersion,
  ]);

  const handleGenerateClick = () => {
    setRollVersion((v) => v + 1);
    onNotify(
      'success',
      `Kelompok belajar (${formation.groups.length} kelompok · ${
        selectedSubject?.name ?? 'Semua Mapel'
      }) berhasil dibentuk.`
    );
  };

  const handleCopyGroups = async () => {
    if (formation.groups.length === 0) return;
    const text = formatGroupsForClipboard(formation, activeClass.meta.name);
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
    onNotify('success', 'Daftar pembagian kelompok berhasil disalin.');
  };

  const rounding = activeClass.meta.gradingConfig.roundingMode;
  const totalMale = activeClass.students.filter((s) => s.gender === 'L').length;
  const totalFemale = activeClass.students.filter((s) => s.gender === 'P').length;

  return (
    <div className="space-y-6">
      {/* Control Card */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-base font-bold text-slate-900">
              Pembentukan Kelompok Belajar Seimbang
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Menyeimbangkan sebaran siswa Laki-laki (L) &amp; Perempuan (P) serta meratakan nilai rerata kelompok berdasarkan mata pelajaran yang sedang diajarkan.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyGroups}
              disabled={formation.groups.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  Tersalin
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Salin Kelompok
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleGenerateClick}
              disabled={activeClass.students.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Shuffle className="w-4 h-4" />
              Bentuk Kelompok
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
          <div>
            <label
              htmlFor="group-subject-select"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Mata Pelajaran Acuan Nilai
            </label>
            <select
              id="group-subject-select"
              value={selectedSubject?.id ?? ''}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900"
            >
              {activeClass.subjects.length === 0 ? (
                <option value="">Belum ada mata pelajaran</option>
              ) : (
                activeClass.subjects.map((subj) => (
                  <option key={subj.id} value={subj.id}>
                    {subj.name} (KKTP {subj.kktp})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label
              htmlFor="group-count-input"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Jumlah Kelompok
            </label>
            <input
              id="group-count-input"
              type="number"
              min={2}
              max={Math.max(2, activeClass.students.length)}
              value={groupCount}
              onChange={(e) => {
                const parsed = parseInt(e.target.value || '2', 10);
                setGroupCount(
                  Math.max(2, Math.min(Math.max(2, activeClass.students.length), parsed || 2))
                );
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="group-mode-select"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Metode Pembagian
            </label>
            <select
              id="group-mode-select"
              value={groupMode}
              onChange={(e) => setGroupMode(e.target.value as GroupFormationMode)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900"
            >
              <option value="balanced_subject_gender">
                Seimbang Gender (L/P) &amp; Nilai Mapel
              </option>
              <option value="random">Acak Penuh</option>
            </select>
          </div>
        </div>

        {/* Balance Metrics Strip */}
        {activeClass.students.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
              <div className="text-slate-500">Dasar Nilai Mapel</div>
              <div className="font-bold text-slate-900 mt-0.5 truncate">
                {formation.subjectName}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 tabular-nums">
              <div className="text-slate-500">Komposisi Kelas</div>
              <div className="font-bold text-slate-900 mt-0.5">
                {activeClass.students.length} Siswa ({totalMale} L · {totalFemale} P)
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 tabular-nums">
              <div className="text-slate-500">Rerata Nilai Mapel &amp; Selisih</div>
              <div className="font-bold text-blue-800 mt-0.5">
                {formation.overallAverage !== null
                  ? `Rerata ${formation.overallAverage.toFixed(1)} · Selisih ${formation.averageSpread.toFixed(1)}`
                  : 'Belum ada nilai terisi'}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 tabular-nums">
              <div className="text-slate-500">Keseimbangan Gender L/P</div>
              <div className="font-bold text-emerald-700 mt-0.5">
                Selisih maks {formation.maxMaleDiff} L · {formation.maxFemaleDiff} P
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Groups Grid */}
      {activeClass.students.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 py-14 px-6 text-center">
          <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">
            Belum Ada Data Siswa
          </h3>
          <p className="text-sm text-slate-500 mt-1">
            Tambahkan siswa pada menu Data Siswa untuk mulai membentuk kelompok belajar.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {formation.groups.map((grp) => (
            <section
              key={grp.index}
              className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden flex flex-col"
            >
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{grp.name}</h3>
                  <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                    {grp.members.length} siswa · {grp.maleCount} L · {grp.femaleCount} P
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-[11px] text-slate-500">Rerata Nilai</div>
                  <div className="font-mono text-sm font-bold text-blue-800">
                    {grp.averageScore !== null
                      ? formatScoreDisplay(grp.averageScore, rounding)
                      : '–'}
                  </div>
                </div>
              </div>

              <ul className="divide-y divide-slate-100 flex-1">
                {grp.members.map((member, mIdx) => (
                  <li
                    key={member.student.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-2 text-sm"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-mono text-slate-400 w-5 tabular-nums shrink-0">
                        {mIdx + 1}.
                      </span>
                      <span className="font-medium text-slate-800 truncate">
                        {member.student.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 text-xs tabular-nums shrink-0">
                      <span
                        className={`font-semibold ${
                          member.student.gender === 'L'
                            ? 'text-blue-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {member.student.gender}
                      </span>
                      <span className="font-mono font-bold text-slate-900 w-9 text-right">
                        {member.score !== null
                          ? formatScoreDisplay(member.score, rounding)
                          : '–'}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
