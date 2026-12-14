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
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    const justOpened = !wasOpenRef.current;
    wasOpenRef.current = true;
    const draftStillExists = templates.some((t) => t.id === draft.id);
    if (justOpened || !draftStillExists) {
      const found =
        templates.find((t) => t.id === activeTemplateId) ??
        BUILTIN_RAPOR_TEMPLATES[0];
      setDraft(found);
      if (justOpened) {
        setOcrError(null);
      }
    }
  }, [open, activeTemplateId, templates, draft.id]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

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
      const rawText = await response.text();
      let payload: { template?: RaporTemplateConfig; error?: string } = {};
      if (rawText) {
        try {
          payload = JSON.parse(rawText) as {
            template?: RaporTemplateConfig;
            error?: string;
          };
        } catch {
          throw new Error(
            response.status === 413
              ? 'Ukuran file melebihi batas maksimal server (15 MB).'
              : `Respons server OCR tidak valid (status ${response.status}).`
          );
        }
      }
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
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      const buf = await res.arrayBuffer();
      const head = new Uint8Array(buf.slice(0, 4));
      const isPdfMagic =
        head[0] === 0x25 &&
        head[1] === 0x50 &&
        head[2] === 0x44 &&
        head[3] === 0x46;
      if (!isPdfMagic && !contentType.includes('application/pdf')) {
        throw new Error(
          'Berkas contoh PDF tidak valid atau tidak tersedia di aset server.'
        );
      }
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
      onNotify('error', msg);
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
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rapor-template-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="bg-white dark:bg-[#111A2E] text-slate-900 dark:text-slate-100 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="rapor-template-modal-title"
              className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
            >
              <Layers className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0" />
              <span className="truncate">Pengelola Template Rapor &amp; Import OCR PDF</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Pilih template resmi 2 halaman, sesuaikan isi bagian rapor, atau import desain baru dari PDF/gambar menggunakan OCR AI.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengelola template"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#17223B]">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setTab('studio')}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === 'studio'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Daftar &amp; Kustomisasi Template ({templates.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('ocr')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === 'ocr'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <ScanText className="w-4 h-4" />
              Import Desain via OCR PDF
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {tab === 'studio' ? (
            <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6">
              {/* Template List Sidebar */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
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
                          ? 'border-blue-600 dark:border-blue-500 bg-blue-50/50 dark:bg-blue-950/50'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#17223B] hover:border-slate-300 dark:hover:border-slate-700'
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
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
                            {tpl.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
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
                            className="p-1 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {isActive && (
                        <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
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
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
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
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="tpl-doc-title"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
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
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="tpl-subject-group"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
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
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="tpl-city-date"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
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
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="tpl-kokurikuler-act"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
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
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="tpl-promotion-text"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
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
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  {/* Layout & Section Toggles */}
                  <div className="bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800 rounded-xl p-3.5">
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
                      Struktur &amp; Bagian yang Ditampilkan
                    </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-slate-700 dark:text-slate-300">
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
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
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
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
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
                          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                            className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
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
                    className="px-4 py-2 rounded-xl bg-[#0F172A] dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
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
              <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-6 text-center bg-[#F8FAFC] dark:bg-[#17223B] space-y-3">
                <div className="w-12 h-12 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center mx-auto">
                  {ocrLoading ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : (
                    <FileUp className="w-6 h-6" />
                  )}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Unggah Contoh Rapor PDF atau Gambar (PNG/JPG)
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-xl mx-auto">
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
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <FileUp className="w-4 h-4" />
                    {ocrLoading ? 'Memproses OCR PDF...' : 'Pilih File PDF / Gambar'}
                  </button>
                  <button
                    type="button"
                    disabled={ocrLoading}
                    onClick={handleAnalyzeAttachedSamplePdf}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    Ekstrak dari PDF Contoh Terlampir
                  </button>
                </div>
              </div>

              {ocrError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs sm:text-sm text-red-800 dark:text-red-300"
                >
                  {ocrError}
                </div>
              )}

              {ocrResult && (
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/30 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileText className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {ocrResult.name}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          Sumber: {ocrResult.sourceFileName} ·{' '}
                          {ocrResult.twoPageLayout ? '2 Halaman A4' : '1 Halaman'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleApplyOcrResult}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 dark:bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-800 dark:hover:bg-emerald-500 whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Simpan & Terapkan Template OCR
                    </button>
                  </div>

                  {ocrResult.ocrNotes && (
                    <p className="text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-emerald-200/70 dark:border-emerald-800/50 rounded-xl p-3 leading-relaxed">
                      {ocrResult.ocrNotes}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                      <div className="font-bold text-slate-800 dark:text-slate-100">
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
                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                      <div className="font-bold text-slate-800 dark:text-slate-100">
                        Mapel Terbaca ({ocrResult.detectedSubjectsSummary?.length ?? 0})
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 leading-relaxed">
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
