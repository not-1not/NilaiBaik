import { useMemo } from 'react';
import type {
  ClassBundle,
  RaporTemplateConfig,
  Student,
} from '../../types/nilai';
import { buildRaporPrintModel } from '../../utils/raporTemplates';

interface RaporTemplateRendererProps {
  student: Student;
  bundle: ClassBundle;
  template: RaporTemplateConfig;
  pageBreakBeforeFirstPage?: boolean;
}

function MetadataHeaderGrid({
  left,
  right,
}: {
  left: { label: string; value: string }[];
  right: { label: string; value: string }[];
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-[1.35fr_1fr] gap-x-6 gap-y-1 text-[12px] leading-snug text-slate-900">
      <div className="space-y-0.5">
        {left.map((item, idx) => (
          <div key={`${idx}-${item.label}`} className="grid grid-cols-[105px_12px_1fr] items-start">
            <span className="text-slate-900">{item.label}</span>
            <span className="text-center">:</span>
            <span className="font-normal text-slate-900 break-words">
              {item.value || '-'}
            </span>
          </div>
        ))}
      </div>
      <div className="space-y-0.5">
        {right.map((item, idx) => (
          <div key={`${idx}-${item.label}`} className="grid grid-cols-[100px_12px_1fr] items-start">
            <span className="text-slate-900">{item.label}</span>
            <span className="text-center">:</span>
            <span className="font-normal text-slate-900 break-words">
              {item.value || '-'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RaporTemplateRenderer({
  student,
  bundle,
  template,
  pageBreakBeforeFirstPage = false,
}: RaporTemplateRendererProps) {
  const model = useMemo(
    () => buildRaporPrintModel(student, bundle, template),
    [student, bundle, template]
  );

  const { meta } = bundle;

  const page2Sections = (
    <div className="space-y-4">
      {/* Attendance (left ~34%) & Homeroom Note (right ~66%) */}
      {(template.showAttendance || template.showHomeroomNote) && (
        <div
          className={`grid gap-4 items-stretch print-break-inside-avoid ${
            template.showAttendance && template.showHomeroomNote
              ? 'grid-cols-1 sm:grid-cols-[248px_1fr]'
              : 'grid-cols-1'
          }`}
        >
          {template.showAttendance && (
            <div className="border border-slate-900 flex flex-col">
              <div className="bg-slate-100 print-exact border-b border-slate-900 px-3 py-1.5 text-center text-[12px] font-bold text-slate-900">
                {template.attendanceTitle}
              </div>
              <table className="w-full text-[12px] border-collapse">
                <tbody>
                  <tr className="border-b border-slate-900">
                    <td className="px-2.5 py-1.5 whitespace-nowrap">Sakit</td>
                    <td className="px-1 py-1.5 w-4 text-center">:</td>
                    <td className="px-2.5 py-1.5 tabular-nums whitespace-nowrap">
                      {model.attendance.sakit} hari
                    </td>
                  </tr>
                  <tr className="border-b border-slate-900">
                    <td className="px-2.5 py-1.5 whitespace-nowrap">Izin</td>
                    <td className="px-1 py-1.5 w-4 text-center">:</td>
                    <td className="px-2.5 py-1.5 tabular-nums whitespace-nowrap">
                      {model.attendance.izin} hari
                    </td>
                  </tr>
                  <tr>
                    <td className="px-2.5 py-1.5 whitespace-nowrap">Tanpa Keterangan</td>
                    <td className="px-1 py-1.5 w-4 text-center">:</td>
                    <td className="px-2.5 py-1.5 tabular-nums whitespace-nowrap">
                      {model.attendance.alpa} hari
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {template.showHomeroomNote && (
            <div className="border border-slate-900 flex flex-col">
              <div className="bg-slate-100 print-exact border-b border-slate-900 px-3 py-1.5 text-center text-[12px] font-bold text-slate-900">
                {template.homeroomNoteTitle}
              </div>
              <div className="p-3 text-[12px] leading-relaxed text-slate-900 flex-1">
                {model.homeroomNote}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Keterangan Kenaikan Kelas */}
      {template.showPromotionBanner && (
        <div className="border border-slate-900 px-3 py-2 text-center text-[12px] font-bold text-slate-900 print-break-inside-avoid">
          {template.promotionPrefix.replace(/[:：\s]+$/, '')} :{' '}
          {model.promotionText.replace(/^[:：\s]+/, '')}
        </div>
      )}

      {/* Tanggapan Orang Tua/Wali Murid */}
      {template.showParentResponse && (
        <div className="border border-slate-900 print-break-inside-avoid">
          <div className="bg-slate-100 print-exact border-b border-slate-900 px-3 py-1.5 text-center text-[12px] font-bold text-slate-900">
            {template.parentResponseTitle}
          </div>
          <div className="h-20 p-3 text-[11px] text-slate-400" />
        </div>
      )}

      {/* 3-Column Signatures */}
      <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-6 sm:gap-4 pt-5 text-[12px] text-center text-slate-900 print-break-inside-avoid">
        <div className="flex flex-col items-center justify-between min-h-[118px]">
          <div className="pt-4">
            <p>{template.signatureLeftLabel}</p>
          </div>
          <div className="w-44 pt-12">
            <div className="border-b border-dotted border-slate-900 mb-1" />
            <p className="text-[11px] text-transparent select-none">.</p>
          </div>
        </div>

        <div className="flex flex-col items-center justify-between min-h-[118px]">
          <div className="pt-4">
            <p>{template.signatureCenterLabel}</p>
          </div>
          <div className="w-48 pt-12">
            <div className="border-b border-slate-900 mb-1" />
            <p className="font-semibold text-[11px] leading-tight">
              {meta.schoolIdentity.principalName || '.........................'}
            </p>
            <p className="text-[11px] leading-tight">
              NIP. {meta.schoolIdentity.principalNip || '-'}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-center justify-between min-h-[118px]">
          <div>
            <p>{model.cityDateText}</p>
            <p>{template.signatureRightLabel}</p>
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
    </div>
  );

  return (
    <article
      data-testid={`rapor-card-${student.id}`}
      className={`space-y-6 print:space-y-0 ${
        pageBreakBeforeFirstPage ? 'print-break-before' : ''
      }`}
    >
      {/* PAGE 1 */}
      <section className="bg-white border border-slate-300 shadow-xs rounded-lg p-6 sm:p-10 max-w-[820px] mx-auto flex flex-col justify-between min-h-[1060px] print:min-h-[268mm] print:border-0 print:shadow-none print:rounded-none print:p-0 print:max-w-none">
        <div className="space-y-4">
          {template.showSchoolBanner && (
            <div className="border-b-2 border-slate-900 pb-3 flex items-center justify-center gap-4">
              {template.showSchoolLogo !== false && meta.schoolIdentity.schoolLogoDataUrl && (
                <img
                  src={meta.schoolIdentity.schoolLogoDataUrl}
                  alt="Logo Sekolah"
                  className="w-14 h-14 object-contain shrink-0"
                />
              )}
              <div className="text-center">
                <p className="text-sm font-bold text-slate-900 uppercase">
                  {meta.schoolIdentity.schoolName}
                </p>
                <p className="text-xs text-slate-600">
                  NPSN {meta.schoolIdentity.npsn} · {meta.schoolIdentity.address}
                </p>
              </div>
            </div>
          )}

          <div className="flex items-start gap-4">
            {!template.showSchoolBanner &&
              template.showSchoolLogo !== false &&
              meta.schoolIdentity.schoolLogoDataUrl && (
                <img
                  src={meta.schoolIdentity.schoolLogoDataUrl}
                  alt="Logo Sekolah"
                  className="w-14 h-14 object-contain shrink-0 mt-0.5"
                />
              )}
            <div className="flex-1 min-w-0">
              <MetadataHeaderGrid
                left={model.metadataLeft}
                right={model.metadataRight}
              />
            </div>
          </div>

          <h2 className="text-center text-[15px] font-bold uppercase tracking-wide text-slate-900 pt-2 pb-1">
            {template.documentTitle}
          </h2>

          {/* Main Academic Grades Table */}
          <div className="overflow-x-auto">
            <table className="w-full border border-slate-900 border-collapse text-[12px] text-slate-900">
              <thead>
                <tr className="bg-slate-100 print-exact border-b border-slate-900 font-bold text-center">
                  <th className="border-r border-slate-900 px-2 py-2 w-10">No</th>
                  <th className="border-r border-slate-900 px-2.5 py-2 w-[175px]">
                    Mata Pelajaran
                  </th>
                  <th className="border-r border-slate-900 px-2 py-2 w-[74px]">
                    Nilai Akhir
                  </th>
                  <th className="px-3 py-2">Capaian Kompetensi</th>
                </tr>
              </thead>
              <tbody>
                {template.subjectGroupLabel && (
                  <tr className="border-b border-slate-900">
                    <td
                      colSpan={4}
                      className="px-2.5 py-1.5 font-bold text-slate-900"
                    >
                      {template.subjectGroupLabel}
                    </td>
                  </tr>
                )}

                {model.subjectRows.map((row) => (
                  <tr
                    key={row.subjectId}
                    className="border-b border-slate-900 align-middle print-break-inside-avoid"
                  >
                    <td className="border-r border-slate-900 px-2 py-2 text-center tabular-nums">
                      {row.numberLabel}
                    </td>
                    <td className="border-r border-slate-900 px-2.5 py-2 text-left leading-snug">
                      <div className="font-normal text-slate-900">
                        {row.subjectName}
                      </div>
                      {template.showKktpSubtext && (
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          KKTP {row.kktp} · Predikat {row.predikat}
                        </div>
                      )}
                    </td>
                    <td className="border-r border-slate-900 px-2 py-2 text-center tabular-nums">
                      {row.scoreDisplay}
                    </td>
                    <td className="px-2.5 py-2 text-left leading-snug space-y-1.5">
                      {row.competencyLines.map((line, i) => (
                        <p key={i}>{line}</p>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Kokurikuler Box */}
          {template.showKokurikuler && (
            <div className="border border-slate-900 print-break-inside-avoid">
              <div className="bg-slate-100 print-exact border-b border-slate-900 px-3 py-1.5 text-center text-[12px] font-bold text-slate-900">
                {template.kokurikulerTitle}
              </div>
              <div className="px-3 py-2.5 text-[12px] leading-snug space-y-1 text-slate-900">
                {model.kokurikulerLines.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            </div>
          )}

          {/* Ekstrakurikuler Table */}
          {template.showEkstrakurikuler && (
            <div className="print-break-inside-avoid">
              <table className="w-full border border-slate-900 border-collapse text-[12px] text-slate-900">
                <thead>
                  <tr className="bg-slate-100 print-exact border-b border-slate-900 font-bold text-center">
                    <th className="border-r border-slate-900 px-2 py-1.5 w-10" />
                    <th className="border-r border-slate-900 px-3 py-1.5 w-[210px]">
                      {template.ekstrakurikulerTitle}
                    </th>
                    <th className="px-3 py-1.5">Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  {model.ekstrakurikulerRows.map((ekskul, idx) => (
                    <tr key={`${ekskul.name}-${idx}`} className="border-b border-slate-900">
                      <td className="border-r border-slate-900 px-2 py-2 text-center" />
                      <td className="border-r border-slate-900 px-2.5 py-2">
                        {ekskul.name}
                      </td>
                      <td className="px-2.5 py-2 leading-snug">
                        {ekskul.description}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Optional Student Achievements Box */}
          {template.showAchievements !== false && model.achievements.length > 0 && (
            <div className="border border-slate-900 print-break-inside-avoid">
              <div className="bg-slate-100 print-exact border-b border-slate-900 px-3 py-1.5 text-center text-[12px] font-bold text-slate-900">
                {template.achievementsTitle || 'Prestasi'}
              </div>
              <ul className="px-3 py-2 text-[12px] leading-snug space-y-1 text-slate-900">
                {model.achievements.map((ach, idx) => (
                  <li key={`${ach}-${idx}`}>
                    {idx + 1}. {ach}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!template.twoPageLayout && <div className="pt-2">{page2Sections}</div>}
        </div>

        {/* Page 1 Footer */}
        {template.showPageFooter && (
          <div className="border-t border-slate-900 pt-1.5 mt-6 flex items-center justify-between text-[11px] italic font-mono text-slate-800">
            <span>{model.footerLeftPage1}</span>
            <span>Halaman : 1</span>
          </div>
        )}
      </section>

      {/* PAGE 2 (for 2-page official layout) */}
      {template.twoPageLayout && (
        <section className="bg-white border border-slate-300 shadow-xs rounded-lg p-6 sm:p-10 max-w-[820px] mx-auto flex flex-col justify-between min-h-[1060px] print-break-before print:min-h-[268mm] print:border-0 print:shadow-none print:rounded-none print:p-0 print:max-w-none">
          <div className="space-y-5">
            {template.repeatHeaderOnPage2 && (
              <MetadataHeaderGrid
                left={model.metadataLeft}
                right={model.metadataRight}
              />
            )}
            {page2Sections}
          </div>

          {template.showPageFooter && (
            <div className="border-t border-slate-900 pt-1.5 mt-6 flex items-center justify-between text-[11px] italic font-mono text-slate-800">
              <span>{model.footerLeftPage2}</span>
              <span>Halaman : 2</span>
            </div>
          )}
        </section>
      )}
    </article>
  );
}
