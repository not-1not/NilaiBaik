import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { ClassBundle, Student } from '../../types/nilai';
import {
  calculateQuickAdjustedColumnValue,
  computeSubjectResultsForClass,
  formatScoreDisplay,
  getStudentTotalAttendance,
  roundScore,
} from '../../utils/calculations';
import { extractCityDateFallback } from '../../utils/raporTemplates';

interface AstsSlipRendererProps {
  student: Student;
  bundle: ClassBundle;
  pageBreakBefore?: boolean;
  onNotify?: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function AstsSlipRenderer({
  student,
  bundle,
  pageBreakBefore = false,
  onNotify,
}: AstsSlipRendererProps) {
  const [copiedWa, setCopiedWa] = useState(false);
  const { meta, subjects, scores, students } = bundle;
  const rounding = meta.gradingConfig.roundingMode;
  const attendance = getStudentTotalAttendance(student);
  const cityDate = extractCityDateFallback(bundle);

  const rows = useMemo(() => {
    return subjects.map((subj, idx) => {
      const sheet = scores[subj.id];
      const entry = sheet?.gradesByStudent?.[student.id];
      const computed = computeSubjectResultsForClass(
        students,
        subj,
        sheet,
        meta.gradingConfig
      )[student.id];

      const rawAsts = entry?.asts ?? null;
      const effAstsRaw = sheet?.katrolQuick
        ? calculateQuickAdjustedColumnValue(rawAsts, 'ASTS', sheet.katrolQuick)
        : rawAsts;
      const effAsts =
        effAstsRaw !== null ? roundScore(effAstsRaw, rounding) : null;

      const nhDisplay = sheet?.katrolQuick?.enabled
        ? computed?.effectiveNhAvg ?? null
        : computed?.rawNhAvg ?? null;

      const referenceScore = effAsts ?? nhDisplay;
      const tuntas =
        referenceScore !== null ? referenceScore >= subj.kktp : null;

      return {
        no: idx + 1,
        subject: subj,
        nhDisplay,
        astsDisplay: effAsts,
        tuntas,
      };
    });
  }, [subjects, scores, students, student.id, meta.gradingConfig, rounding]);

  const handleCopyWhatsappSummary = async () => {
    const lines = [
      `*SLIP RINGKASAN NILAI TENGAH SEMESTER (ASTS)*`,
      `Sekolah: ${meta.schoolIdentity.schoolName}`,
      `Nama Siswa: *${student.name}* (${meta.name} / Sem ${meta.schoolIdentity.semester})`,
      `NIS / NISN: ${student.nis || '-'} / ${student.nisn || '-'}`,
      ``,
      `*Capaian per Mata Pelajaran:*`,
      ...rows.map((r) => {
        const nhText = formatScoreDisplay(r.nhDisplay, rounding);
        const astsText = formatScoreDisplay(r.astsDisplay, rounding);
        const statusText =
          r.tuntas === null
            ? 'Belum Dinilai'
            : r.tuntas
            ? 'Tuntas'
            : 'Perlu Pendampingan';
        return `${r.no}. ${r.subject.name} (KKTP ${r.subject.kktp}): Rata NH ${nhText} | ASTS ${astsText} (${statusText})`;
      }),
      ``,
      `Kehadiran s.d. Tengah Semester: Sakit ${attendance.sakit} hr, Izin ${attendance.izin} hr, Tanpa Keterangan ${attendance.alpa} hr.`,
      student.homeroomNote.trim()
        ? `Catatan Wali Kelas: "${student.homeroomNote.trim()}"`
        : `Catatan Wali Kelas: Mohon terus dampingi ananda menjaga kedisiplinan belajar di rumah.`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 1800);
      onNotify?.('success', `Ringkasan ASTS ${student.name} disalin untuk WhatsApp.`);
    } catch {
      onNotify?.('error', 'Gagal menyalin ringkasan ASTS.');
    }
  };

  return (
    <article
      data-testid={`asts-slip-${student.id}`}
      className={`bg-white border border-slate-300 shadow-xs rounded-lg p-6 sm:p-9 max-w-[820px] mx-auto space-y-5 print:border-0 print:shadow-none print:rounded-none print:p-0 print:max-w-none ${
        pageBreakBefore ? 'print-break-before' : ''
      }`}
    >
      {/* Quick Copy Bar (Hidden on print) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 no-print">
        <span className="text-xs font-semibold text-slate-600">
          Pratinjau Slip Tengah Semester · {student.name}
        </span>
        <button
          type="button"
          onClick={handleCopyWhatsappSummary}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 whitespace-nowrap shrink-0"
        >
          {copiedWa ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-700" />
              Ringkasan Tersalin
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              Salin Ringkasan WhatsApp
            </>
          )}
        </button>
      </div>

      {/* School Header with Optional Logo */}
      <div className="flex items-center justify-center gap-4 border-b-2 border-slate-900 pb-3">
        {meta.schoolIdentity.schoolLogoDataUrl && (
          <img
            src={meta.schoolIdentity.schoolLogoDataUrl}
            alt="Logo Sekolah"
            className="w-14 h-14 object-contain shrink-0"
          />
        )}
        <div className="text-center">
          <p className="text-sm font-bold uppercase text-slate-900">
            {meta.schoolIdentity.schoolName}
          </p>
          <p className="text-[11px] text-slate-700">
            NPSN: {meta.schoolIdentity.npsn || '-'} · {meta.schoolIdentity.address || '-'}
          </p>
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-900 mt-1">
            SLIP RINGKASAN HASIL BELAJAR TENGAH SEMESTER (ASTS)
          </h2>
        </div>
      </div>

      {/* Student Metadata */}
      <div className="grid grid-cols-1 sm:grid-cols-[1.35fr_1fr] gap-x-6 gap-y-1 text-[12px] text-slate-900">
        <div className="space-y-0.5">
          <div className="grid grid-cols-[105px_12px_1fr]">
            <span>Nama Murid</span>
            <span className="text-center">:</span>
            <span className="font-semibold">{student.name}</span>
          </div>
          <div className="grid grid-cols-[105px_12px_1fr]">
            <span>NIS / NISN</span>
            <span className="text-center">:</span>
            <span>
              {student.nis || '-'} / {student.nisn || '-'}
            </span>
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="grid grid-cols-[100px_12px_1fr]">
            <span>Kelas / Fase</span>
            <span className="text-center">:</span>
            <span>
              {meta.name} ({meta.phase})
            </span>
          </div>
          <div className="grid grid-cols-[100px_12px_1fr]">
            <span>Semester / TA</span>
            <span className="text-center">:</span>
            <span>
              {meta.schoolIdentity.semester === '1' ? '1 (Ganjil)' : '2 (Genap)'} ·{' '}
              {meta.schoolIdentity.academicYear}
            </span>
          </div>
        </div>
      </div>

      {/* ASTS Score Table */}
      <div className="overflow-x-auto">
        <table className="w-full border border-slate-900 border-collapse text-[12px] text-slate-900">
          <thead>
            <tr className="bg-slate-100 print-exact border-b border-slate-900 font-bold text-center">
              <th className="border-r border-slate-900 px-2 py-2 w-10">No</th>
              <th className="border-r border-slate-900 px-3 py-2 text-left">
                Mata Pelajaran
              </th>
              <th className="border-r border-slate-900 px-2 py-2 w-16">KKTP</th>
              <th className="border-r border-slate-900 px-2 py-2 w-24">Rata NH</th>
              <th className="border-r border-slate-900 px-2 py-2 w-24">Nilai ASTS</th>
              <th className="px-3 py-2 w-40">Keterangan Capaian</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.subject.id} className="border-b border-slate-900">
                <td className="border-r border-slate-900 px-2 py-1.5 text-center tabular-nums">
                  {r.no}
                </td>
                <td className="border-r border-slate-900 px-3 py-1.5 font-medium">
                  {r.subject.name}
                </td>
                <td className="border-r border-slate-900 px-2 py-1.5 text-center tabular-nums">
                  {r.subject.kktp}
                </td>
                <td className="border-r border-slate-900 px-2 py-1.5 text-center font-mono tabular-nums">
                  {formatScoreDisplay(r.nhDisplay, rounding)}
                </td>
                <td className="border-r border-slate-900 px-2 py-1.5 text-center font-mono font-bold tabular-nums">
                  {formatScoreDisplay(r.astsDisplay, rounding)}
                </td>
                <td className="px-3 py-1.5 text-center text-[11px] font-semibold">
                  {r.tuntas === null ? (
                    <span className="text-slate-400">Belum Dinilai</span>
                  ) : r.tuntas ? (
                    <span className="text-emerald-800">Tuntas KKTP</span>
                  ) : (
                    <span className="text-red-700">Perlu Pendampingan</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Attendance + Note */}
      <div className="grid grid-cols-1 sm:grid-cols-[230px_1fr] gap-4 items-stretch print-break-inside-avoid">
        <div className="border border-slate-900">
          <div className="bg-slate-100 print-exact border-b border-slate-900 px-3 py-1 text-center text-[12px] font-bold">
            Ketidakhadiran
          </div>
          <table className="w-full text-[12px] border-collapse">
            <tbody>
              <tr className="border-b border-slate-900">
                <td className="px-2.5 py-1">Sakit</td>
                <td className="px-1 py-1 text-center">:</td>
                <td className="px-2.5 py-1 tabular-nums">{attendance.sakit} hari</td>
              </tr>
              <tr className="border-b border-slate-900">
                <td className="px-2.5 py-1">Izin</td>
                <td className="px-1 py-1 text-center">:</td>
                <td className="px-2.5 py-1 tabular-nums">{attendance.izin} hari</td>
              </tr>
              <tr>
                <td className="px-2.5 py-1">Tanpa Keterangan</td>
                <td className="px-1 py-1 text-center">:</td>
                <td className="px-2.5 py-1 tabular-nums">{attendance.alpa} hari</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="border border-slate-900 flex flex-col">
          <div className="bg-slate-100 print-exact border-b border-slate-900 px-3 py-1 text-center text-[12px] font-bold">
            Catatan &amp; Rekomendasi Tengah Semester
          </div>
          <div className="p-2.5 text-[12px] leading-relaxed flex-1">
            {student.homeroomNote.trim() ||
              `Ananda ${student.name} mengikuti asesmen tengah semester dengan baik. Mohon dukungan orang tua untuk pendampingan belajar rutin di rumah menjelang akhir semester.`}
          </div>
        </div>
      </div>

      {/* Signatures */}
      <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-8 pt-4 text-[12px] text-center text-slate-900 print-break-inside-avoid">
        <div className="flex flex-col items-center justify-between min-h-[104px]">
          <p className="pt-4">Orang Tua / Wali Murid</p>
          <div className="w-44 pt-12">
            <div className="border-b border-dotted border-slate-900 mb-1" />
            <p className="text-[11px] text-transparent select-none">.</p>
          </div>
        </div>
        <div className="flex flex-col items-center justify-between min-h-[104px]">
          <div>
            <p>{cityDate}</p>
            <p>Wali Kelas {meta.name}</p>
          </div>
          <div className="w-48 pt-12">
            <div className="border-b border-slate-900 mb-1" />
            <p className="font-semibold text-[11px] leading-tight">
              {meta.classIdentity.teacherName || '.........................'}
            </p>
            <p className="text-[11px] leading-tight">
              NIP. {meta.classIdentity.teacherNip || '-'}
            </p>
          </div>
        </div>
      </div>
    </article>
  );
}
