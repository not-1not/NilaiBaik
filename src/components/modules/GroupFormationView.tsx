import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Maximize2,
  Minimize2,
  Shuffle,
  Users,
  X,
} from 'lucide-react';
import type { ClassBundle } from '../../types/nilai';
import { formatScoreDisplay } from '../../utils/calculations';
import {
  tryEnterNativeFullscreen,
  tryExitNativeFullscreen,
} from '../../utils/fullscreen';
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

const GROUP_ACCENT_HEADERS = [
  'bg-blue-700 text-white',
  'bg-emerald-700 text-white',
  'bg-amber-600 text-white',
  'bg-indigo-700 text-white',
  'bg-teal-700 text-white',
  'bg-rose-700 text-white',
  'bg-sky-700 text-white',
  'bg-slate-800 text-white',
];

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
  const [overlayMode, setOverlayMode] = useState<'closed' | 'popup' | 'fullscreen'>(
    'closed'
  );
  const enteredNativeFsRef = useRef(false);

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

  const closeOverlay = () => {
    setOverlayMode('closed');
    if (enteredNativeFsRef.current) {
      enteredNativeFsRef.current = false;
      tryExitNativeFullscreen();
    }
  };

  const openFullscreen = async () => {
    setOverlayMode('fullscreen');
    const entered = await tryEnterNativeFullscreen();
    enteredNativeFsRef.current = entered;
  };

  const switchToPopup = () => {
    setOverlayMode('popup');
    if (enteredNativeFsRef.current) {
      enteredNativeFsRef.current = false;
      tryExitNativeFullscreen();
    }
  };

  useEffect(() => {
    if (overlayMode === 'closed') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeOverlay();
      }
    };
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && enteredNativeFsRef.current) {
        enteredNativeFsRef.current = false;
        setOverlayMode('closed');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [overlayMode]);

  const handleGenerateClick = (openPopup = true) => {
    setRollVersion((v) => v + 1);
    if (openPopup && activeClass.students.length > 0 && overlayMode === 'closed') {
      setOverlayMode('popup');
    }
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

  const isFullscreen = overlayMode === 'fullscreen';
  const projectionGridCols =
    formation.groups.length <= 2
      ? 'grid-cols-1 md:grid-cols-2'
      : formation.groups.length === 3
      ? 'grid-cols-1 md:grid-cols-3'
      : formation.groups.length === 4
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
      : formation.groups.length <= 6
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';

  const memberNameSizeClass =
    formation.groups.length <= 2
      ? 'text-xl sm:text-2xl'
      : formation.groups.length <= 4
      ? 'text-lg sm:text-xl'
      : 'text-base sm:text-lg';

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
              onClick={() => void openFullscreen()}
              disabled={formation.groups.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              title="Tampilkan pembagian kelompok dalam mode layar penuh untuk proyektor kelas"
            >
              <Maximize2 className="w-4 h-4 text-blue-700" />
              Layar Penuh
            </button>
            <button
              type="button"
              onClick={() => handleGenerateClick(true)}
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

      {/* Near-Fullscreen Pop-up / Classroom Fullscreen Display */}
      {overlayMode !== 'closed' && formation.groups.length > 0 && (
        <div
          className={
            isFullscreen
              ? 'fixed inset-0 z-50 bg-[#0F172A] text-white flex flex-col overflow-hidden'
              : 'fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm p-2 sm:p-5 flex items-center justify-center'
          }
          role="dialog"
          aria-modal="true"
          aria-label="Tampilan besar pembagian kelompok kelas"
          onClick={(e) => {
            if (!isFullscreen && e.target === e.currentTarget) {
              closeOverlay();
            }
          }}
        >
          <div
            className={
              isFullscreen
                ? 'w-full h-full flex flex-col overflow-hidden'
                : 'w-full h-full max-w-[1600px] bg-slate-50 text-slate-900 rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden'
            }
          >
            {/* Projection Header */}
            <div
              className={`px-5 sm:px-8 py-4 border-b flex flex-wrap items-center justify-between gap-3 shrink-0 ${
                isFullscreen
                  ? 'bg-slate-900 border-slate-800 text-white'
                  : 'bg-[#0F172A] border-slate-800 text-white'
              }`}
            >
              <div className="min-w-0">
                <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight truncate">
                  Pembagian Kelompok · {activeClass.meta.name}
                </h2>
                <div className="text-xs sm:text-sm text-slate-300 mt-0.5 tabular-nums truncate">
                  {formation.groups.length} Kelompok · {activeClass.students.length} Siswa · Acuan{' '}
                  {formation.subjectName}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleGenerateClick(false)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <Shuffle className="w-4 h-4" />
                  Acak Ulang
                </button>
                <button
                  type="button"
                  onClick={handleCopyGroups}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" /> Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" /> Salin
                    </>
                  )}
                </button>
                {isFullscreen ? (
                  <button
                    type="button"
                    onClick={switchToPopup}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                  >
                    <Minimize2 className="w-4 h-4" />
                    Keluar Layar Penuh
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void openFullscreen()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                  >
                    <Maximize2 className="w-4 h-4" />
                    Layar Penuh
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeOverlay}
                  aria-label="Tutup tampilan kelompok"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:bg-red-950/60 hover:border-red-700 text-slate-200 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <X className="w-4 h-4" />
                  Tutup
                </button>
              </div>
            </div>

            {/* Large Readable Groups Grid */}
            <div
              className={`flex-1 overflow-y-auto p-4 sm:p-7 ${
                isFullscreen ? 'bg-[#0F172A]' : 'bg-slate-100'
              }`}
            >
              <div className={`grid ${projectionGridCols} gap-4 sm:gap-6`}>
                {formation.groups.map((grp, idx) => {
                  const headerColor =
                    GROUP_ACCENT_HEADERS[idx % GROUP_ACCENT_HEADERS.length];
                  return (
                    <section
                      key={grp.index}
                      className={`rounded-2xl border overflow-hidden flex flex-col shadow-md ${
                        isFullscreen
                          ? 'bg-slate-900 border-slate-700 text-white'
                          : 'bg-white border-slate-200 text-slate-900'
                      }`}
                    >
                      <div
                        className={`px-5 py-3.5 flex items-center justify-between gap-3 ${headerColor}`}
                      >
                        <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                          {grp.name}
                        </h3>
                        <span className="text-xs sm:text-sm font-bold opacity-95 tabular-nums whitespace-nowrap">
                          {grp.members.length} Siswa · {grp.maleCount}L / {grp.femaleCount}P
                        </span>
                      </div>

                      <ul
                        className={`divide-y flex-1 ${
                          isFullscreen ? 'divide-slate-800' : 'divide-slate-100'
                        }`}
                      >
                        {grp.members.map((member, mIdx) => (
                          <li
                            key={member.student.id}
                            className="px-5 py-3 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-baseline gap-3 min-w-0">
                              <span
                                className={`font-mono text-sm sm:text-base font-bold tabular-nums shrink-0 ${
                                  isFullscreen ? 'text-slate-400' : 'text-slate-400'
                                }`}
                              >
                                {mIdx + 1}.
                              </span>
                              <span
                                className={`${memberNameSizeClass} font-bold leading-snug break-words ${
                                  isFullscreen ? 'text-white' : 'text-slate-900'
                                }`}
                              >
                                {member.student.name}
                              </span>
                            </div>
                            <span
                              className={`text-sm sm:text-base font-bold tabular-nums shrink-0 ${
                                member.student.gender === 'L'
                                  ? isFullscreen
                                    ? 'text-blue-300'
                                    : 'text-blue-700'
                                  : isFullscreen
                                  ? 'text-rose-300'
                                  : 'text-rose-700'
                              }`}
                            >
                              {member.student.gender}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
