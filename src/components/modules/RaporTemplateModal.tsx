import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  FileUp,
  Layers,
  Loader2,
  Plus,
  ScanText,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { RaporTemplateConfig } from '../../types/nilai';
import {
  BUILTIN_RAPOR_TEMPLATES,
  normalizeRaporTemplate,
} from '../../utils/raporTemplates';

interface RaporTemplateModalProps {
  open: boolean;
  templates: RaporTemplateConfig[];
  activeTemplateId: string;
  onSelectTemplate: (id: string) => void;
  onSaveTemplate: (template: RaporTemplateConfig) => void;
  onDeleteTemplate: (id: string) => void;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function RaporTemplateModal({
  open,
  templates,
  activeTemplateId,
  onSelectTemplate,
  onSaveTemplate,
  onDeleteTemplate,
  onClose,
  onNotify,
}: RaporTemplateModalProps) {
  const [tab, setTab] = useState<'studio' | 'ocr'>('studio');
  const [draft, setDraft] = useState<RaporTemplateConfig>(() => {
    return (
      templates.find((t) => t.id === activeTemplateId) ??
      BUILTIN_RAPOR_TEMPLATES[0]
    );
  });
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrResult, setOcrResult] = useState<RaporTemplateConfig | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const found =
      templates.find((t) => t.id === activeTemplateId) ??
      BUILTIN_RAPOR_TEMPLATES[0];
    setDraft(found);
    setOcrError(null);
  }, [open, activeTemplateId, templates]);

  if (!open) return null;

  const runOcrExtraction = async (
    fileBase64: string,
    mimeType: string,
    fileName: string
  ) => {
    setOcrLoading(true);
    setOcrError(null);
    setOcrResult(null);
    try {
      const response = await fetch('/api/gemini/ocr-rapor-template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileBase64,
          mimeType,
          fileName,
        }),
      });
      const payload = (await response.json()) as {
        template?: RaporTemplateConfig;
        error?: string;
      };
      if (!response.ok || !payload.template) {
        throw new Error(
          payload.error || 'Gagal mengekstrak desain rapor dari file.'
        );
      }
      const normalized = normalizeRaporTemplate(
        payload.template as unknown as Record<string, unknown>,
        `Template OCR · ${fileName}`
      );
      setOcrResult(normalized);
      onNotify(
        'success',
        `OCR selesai: desain "${normalized.name}" berhasil diekstrak.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal memproses OCR PDF/Gambar.';
      setOcrError(msg);
      onNotify('error', msg);
    } finally {
      setOcrLoading(false);
    }
  };

  const handleFilePicked = async (file: File | undefined) => {
    if (!file) return;
    const validTypes = new Set([
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/webp',
    ]);
    const mime =
      file.type ||
      (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '');
    if (!validTypes.has(mime)) {
      setOcrError(
        'Format file harus PDF (.pdf) atau gambar (.png, .jpg, .webp).'
      );
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setOcrError('Ukuran file maksimal 10 MB.');
      return;
    }
    const buf = await file.arrayBuffer();
    const base64 = arrayBufferToBase64(buf);
    await runOcrExtraction(base64, mime, file.name);
  };

  const handleAnalyzeAttachedSamplePdf = async () => {
    setOcrLoading(true);
    setOcrError(null);
    try {
      const res = await fetch('/assets/aistudio/Rapor_Kelas_1_28048e13.pdf');
      if (!res.ok) {
        throw new Error('File contoh PDF rapor tidak ditemukan di server.');
      }
      const buf = await res.arrayBuffer();
      const base64 = arrayBufferToBase64(buf);
      await runOcrExtraction(
        base64,
        'application/pdf',
        'Rapor_Kelas_1_Contoh.pdf'
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal membaca PDF contoh.';
      setOcrError(msg);
      setOcrLoading(false);
    }
  };

  const handleSaveDraft = () => {
    const isEditingBuiltin = draft.source === 'builtin';
    const nextTemplate = normalizeRaporTemplate({
      ...(draft as unknown as Record<string, unknown>),
      id: isEditingBuiltin ? `custom_${Date.now()}` : draft.id,
      name: isEditingBuiltin ? `${draft.name} (Salinan)` : draft.name,
      source: isEditingBuiltin ? 'custom' : draft.source,
      updatedAt: new Date().toISOString(),
    });
    onSaveTemplate(nextTemplate);
    onSelectTemplate(nextTemplate.id);
    onNotify('success', `Template "${nextTemplate.name}" disimpan & diterapkan.`);
    onClose();
  };

  const handleApplyOcrResult = () => {
    if (!ocrResult) return;
    onSaveTemplate(ocrResult);
    onSelectTemplate(ocrResult.id);
    onNotify(
      'success',
      `Template OCR "${ocrResult.name}" disimpan & langsung aktif untuk cetak rapor.`
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rapor-template-modal-title"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3
              id="rapor-template-modal-title"
              className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2"
            >
              <Layers className="w-5 h-5 text-blue-700" />
              Pengelola Template Rapor & Import OCR PDF
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Pilih template resmi 2 halaman, sesuaikan isi bagian rapor, atau import desain baru dari PDF/gambar menggunakan OCR AI.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengelola template"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-6 pt-3 border-b border-slate-200 bg-slate-50/60 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('studio')}
            className={`px-4 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
              tab === 'studio'
                ? 'border-blue-700 text-blue-800 bg-white rounded-t-lg'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Daftar & Kustomisasi Template ({templates.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('ocr')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
              tab === 'ocr'
                ? 'border-blue-700 text-blue-800 bg-white rounded-t-lg'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <ScanText className="w-4 h-4" />
            Import Desain via OCR PDF
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {tab === 'studio' ? (
            <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6">
              {/* Template List Sidebar */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Template Tersimpan
                </div>
                {templates.map((tpl) => {
                  const isActive = tpl.id === activeTemplateId;
                  const isDraft = tpl.id === draft.id;
                  return (
                    <div
                      key={tpl.id}
                      className={`rounded-xl border p-3 transition-colors ${
                        isDraft
                          ? 'border-blue-600 bg-blue-50/50'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setDraft(tpl);
                            onSelectTemplate(tpl.id);
                          }}
                          className="text-left flex-1"
                        >
                          <div className="text-xs font-bold text-slate-900 leading-snug">
                            {tpl.name}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {tpl.twoPageLayout ? '2 Halaman A4' : '1 Halaman'} ·{' '}
                            {tpl.source === 'builtin'
                              ? 'Bawaan Resmi'
                              : tpl.source === 'ocr'
                              ? 'Hasil OCR PDF'
                              : 'Custom'}
                          </div>
                        </button>
                        {tpl.source !== 'builtin' && (
                          <button
                            type="button"
                            onClick={() => onDeleteTemplate(tpl.id)}
                            aria-label={`Hapus template ${tpl.name}`}
                            className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {isActive && (
                        <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Sedang Dipakai
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Template Editor Form */}
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="tpl-name"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Nama Template
                    </label>
                    <input
                      id="tpl-name"
                      type="text"
                      value={draft.name}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, name: e.target.value }))
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tpl-doc-title"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Judul Utama Rapor
                    </label>
                    <input
                      id="tpl-doc-title"
                      type="text"
                      value={draft.documentTitle}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          documentTitle: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tpl-subject-group"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Subheader Kelompok Mapel
                    </label>
                    <input
                      id="tpl-subject-group"
                      type="text"
                      value={draft.subjectGroupLabel}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          subjectGroupLabel: e.target.value,
                        }))
                      }
                      placeholder="Contoh: Mata Pelajaran Wajib"
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tpl-city-date"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Kota & Tanggal Tanda Tangan
                    </label>
                    <input
                      id="tpl-city-date"
                      type="text"
                      value={draft.cityDateText}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          cityDateText: e.target.value,
                        }))
                      }
                      placeholder="Contoh: Wonogiri, 20 Juni 2026 (kosongkan = otomatis)"
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="tpl-kokurikuler-act"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Nama Kegiatan Kokurikuler (P5)
                    </label>
                    <input
                      id="tpl-kokurikuler-act"
                      type="text"
                      value={draft.kokurikulerActivityName}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          kokurikulerActivityName: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tpl-promotion-text"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Teks Keterangan Kenaikan Kelas (Opsional)
                    </label>
                    <input
                      id="tpl-promotion-text"
                      type="text"
                      value={draft.promotionTextOverride}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          promotionTextOverride: e.target.value,
                        }))
                      }
                      placeholder="Otomatis sesuai kelas & semester (mis: Naik ke kelas II)"
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>

                {/* Layout & Section Toggles */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                  <div className="text-xs font-bold text-slate-700 mb-2">
                    Struktur &amp; Bagian yang Ditampilkan
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-slate-700">
                    {(
                      [
                        ['twoPageLayout', 'Layout 2 Halaman A4'],
                        ['repeatHeaderOnPage2', 'Ulangi Identitas di Hal. 2'],
                        ['showSchoolLogo', 'Logo Sekolah'],
                        ['showPageFooter', 'Footer Halaman : 1 / 2'],
                        ['showKokurikuler', 'Bagian Kokurikuler'],
                        ['showEkstrakurikuler', 'Tabel Ekstrakurikuler'],
                        ['showAchievements', 'Kotak Prestasi Siswa'],
                        ['showAttendance', 'Kotak Ketidakhadiran'],
                        ['showHomeroomNote', 'Catatan Wali Kelas'],
                        ['showPromotionBanner', 'Bar Kenaikan Kelas'],
                        ['showParentResponse', 'Tanggapan Orang Tua'],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="inline-flex items-center gap-2 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={
                            key === 'showSchoolLogo' || key === 'showAchievements'
                              ? draft[key] !== false
                              : Boolean(draft[key])
                          }
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              [key]: e.target.checked,
                            }))
                          }
                          className="w-4 h-4 rounded border-slate-300 text-blue-700"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Ekstrakurikuler Items */}
                {draft.showEkstrakurikuler && (
                  <div className="border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700">
                        Item Ekstrakurikuler (gunakan {'{nama}'} untuk nama siswa)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            ekstrakurikulerItems: [
                              ...prev.ekstrakurikulerItems,
                              {
                                name: 'Ekstrakurikuler Baru',
                                description:
                                  'Ananda {nama} menunjukkan perkembangan dan keaktifan yang baik.',
                              },
                            ],
                          }))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Tambah Ekskul
                      </button>
                    </div>
                    {draft.ekstrakurikulerItems.map((item, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 sm:grid-cols-[170px_1fr_auto] gap-2 items-start"
                      >
                        <input
                          type="text"
                          value={item.name}
                          aria-label={`Nama Ekskul ${idx + 1}`}
                          onChange={(e) =>
                            setDraft((prev) => {
                              const next = [...prev.ekstrakurikulerItems];
                              next[idx] = { ...next[idx], name: e.target.value };
                              return { ...prev, ekstrakurikulerItems: next };
                            })
                          }
                          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                        />
                        <input
                          type="text"
                          value={item.description}
                          aria-label={`Keterangan Ekskul ${idx + 1}`}
                          onChange={(e) =>
                            setDraft((prev) => {
                              const next = [...prev.ekstrakurikulerItems];
                              next[idx] = {
                                ...next[idx],
                                description: e.target.value,
                              };
                              return { ...prev, ekstrakurikulerItems: next };
                            })
                          }
                          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                        />
                        {draft.ekstrakurikulerItems.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                ekstrakurikulerItems:
                                  prev.ekstrakurikulerItems.filter(
                                    (_, i) => i !== idx
                                  ),
                              }))
                            }
                            aria-label={`Hapus Ekskul ${idx + 1}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    className="px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs sm:text-sm font-semibold hover:bg-slate-800"
                  >
                    {draft.source === 'builtin'
                      ? 'Simpan Sebagai Salinan & Terapkan'
                      : 'Simpan Perubahan Template'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Upload / Sample OCR Box */}
              <div className="border-2 border-dashed border-slate-300 rounded-2xl p-6 text-center bg-slate-50/70 space-y-3">
                <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center mx-auto">
                  {ocrLoading ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : (
                    <FileUp className="w-6 h-6" />
                  )}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Unggah Contoh Rapor PDF atau Gambar (PNG/JPG)
                  </h4>
                  <p className="text-xs text-slate-600 mt-1 max-w-xl mx-auto">
                    Fitur OCR PDF membaca struktur tata letak rapor sekolah Anda (judul, kolom identitas, subheader mapel, kokurikuler, ekskul, halaman 2, hingga format tanda tangan) lalu mengubahnya otomatis menjadi template siap cetak.
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void handleFilePicked(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={ocrLoading}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 disabled:opacity-50"
                  >
                    <FileUp className="w-4 h-4" />
                    {ocrLoading ? 'Memproses OCR PDF...' : 'Pilih File PDF / Gambar'}
                  </button>
                  <button
                    type="button"
                    disabled={ocrLoading}
                    onClick={handleAnalyzeAttachedSamplePdf}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Sparkles className="w-4 h-4 text-amber-600" />
                    Ekstrak dari PDF Contoh Terlampir
                  </button>
                </div>
              </div>

              {ocrError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-800"
                >
                  {ocrError}
                </div>
              )}

              {ocrResult && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileText className="w-5 h-5 text-emerald-700" />
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {ocrResult.name}
                        </div>
                        <div className="text-xs text-slate-600">
                          Sumber: {ocrResult.sourceFileName} ·{' '}
                          {ocrResult.twoPageLayout ? '2 Halaman A4' : '1 Halaman'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleApplyOcrResult}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Simpan & Terapkan Template OCR
                    </button>
                  </div>

                  {ocrResult.ocrNotes && (
                    <p className="text-xs text-slate-700 bg-white border border-emerald-200/70 rounded-lg p-3 leading-relaxed">
                      {ocrResult.ocrNotes}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-1">
                      <div className="font-bold text-slate-800">
                        Struktur Terdeteksi
                      </div>
                      <div>Judul: {ocrResult.documentTitle}</div>
                      <div>
                        Subheader Mapel: {ocrResult.subjectGroupLabel || '–'}
                      </div>
                      <div>
                        Kokurikuler:{' '}
                        {ocrResult.showKokurikuler ? 'Ya' : 'Tidak'} ·
                        Ekstrakurikuler:{' '}
                        {ocrResult.showEkstrakurikuler ? 'Ya' : 'Tidak'}
                      </div>
                      <div>
                        Kota/Tanggal: {ocrResult.cityDateText || 'Otomatis'}
                      </div>
                    </div>
                    <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-1">
                      <div className="font-bold text-slate-800">
                        Mapel Terbaca ({ocrResult.detectedSubjectsSummary?.length ?? 0})
                      </div>
                      <div className="text-slate-600 leading-relaxed">
                        {ocrResult.detectedSubjectsSummary?.length
                          ? ocrResult.detectedSubjectsSummary.join(', ')
                          : 'Tidak ada daftar mapel spesifik'}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
