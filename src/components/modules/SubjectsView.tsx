import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Edit3,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { ClassBundle, NhColumnConfig, Subject } from '../../types/nilai';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface SubjectsViewProps {
  activeClass: ClassBundle;
  onUpdateSubjects: (subjects: Subject[]) => void;
  onDeleteSubjectScores: (subjectId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function SubjectsView({
  activeClass,
  onUpdateSubjects,
  onDeleteSubjectScores,
  onNotify,
}: SubjectsViewProps) {
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    activeClass.subjects[0]?.id ?? ''
  );
  const [showModal, setShowModal] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [subjName, setSubjName] = useState('');
  const [subjKktp, setSubjKktp] = useState(75);
  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null);

  useEffect(() => {
    if (!activeClass.subjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(activeClass.subjects[0]?.id ?? '');
    }
  }, [activeClass.meta.id, activeClass.subjects, selectedSubjectId]);

  const selectedSubject =
    activeClass.subjects.find((s) => s.id === selectedSubjectId) ??
    activeClass.subjects[0] ??
    null;

  const openAddModal = () => {
    setEditingSubject(null);
    setSubjName('');
    setSubjKktp(75);
    setShowModal(true);
  };

  const openEditModal = (subj: Subject) => {
    setEditingSubject(subj);
    setSubjName(subj.name);
    setSubjKktp(subj.kktp);
    setShowModal(true);
  };

  const handleSaveSubject = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = subjName.trim();
    if (!cleanName) return;
    const clampedKktp = Math.max(0, Math.min(100, Number(subjKktp) || 75));

    if (editingSubject) {
      const next = activeClass.subjects.map((s) =>
        s.id === editingSubject.id
          ? { ...s, name: cleanName, kktp: clampedKktp }
          : s
      );
      onUpdateSubjects(next);
      onNotify('success', `Mata pelajaran "${cleanName}" diperbarui.`);
    } else {
      const newId = `sub_${Date.now()}`;
      const nhColumns: NhColumnConfig[] = Array.from({ length: 8 }, (_, idx) => ({
        key: `NH${idx + 1}`,
        label: idx < 4 ? `NH ${idx + 1}` : `Tugas ${idx + 1}`,
        enabled: idx < 4,
        tp: '',
      }));
      const newSubj: Subject = {
        id: newId,
        orderIndex: activeClass.subjects.length,
        name: cleanName,
        kktp: clampedKktp,
        nhColumns,
      };
      onUpdateSubjects([...activeClass.subjects, newSubj]);
      setSelectedSubjectId(newId);
      onNotify('success', `Mata pelajaran "${cleanName}" ditambahkan.`);
    }
    setShowModal(false);
  };

  const moveSubject = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= activeClass.subjects.length) return;
    const arr = [...activeClass.subjects];
    const [moved] = arr.splice(index, 1);
    arr.splice(targetIdx, 0, moved);
    const reindexed = arr.map((s, idx) => ({ ...s, orderIndex: idx }));
    onUpdateSubjects(reindexed);
  };

  const updateNhColumn = (
    subj: Subject,
    colIdx: number,
    patch: Partial<NhColumnConfig>
  ) => {
    const nextCols = subj.nhColumns.map((col, idx) =>
      idx === colIdx ? { ...col, ...patch } : col
    );
    const nextSubjs = activeClass.subjects.map((s) =>
      s.id === subj.id ? { ...s, nhColumns: nextCols } : s
    );
    onUpdateSubjects(nextSubjs);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    const targetName = deleteTarget.name;
    const remaining = activeClass.subjects
      .filter((s) => s.id !== targetId)
      .map((s, idx) => ({ ...s, orderIndex: idx }));
    onUpdateSubjects(remaining);
    onDeleteSubjectScores(targetId);
    if (selectedSubjectId === targetId) {
      setSelectedSubjectId(remaining[0]?.id ?? '');
    }
    setDeleteTarget(null);
    onNotify('info', `Mata pelajaran "${targetName}" dihapus.`);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Daftar Mata Pelajaran · {activeClass.meta.name}
          </h2>
          <p className="text-xs text-slate-500">
            Atur KKTP, urutan mata pelajaran di leger, serta kolom Nilai Harian (NH1–NH8) & Tujuan Pembelajaran (TP).
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Tambah Mapel
        </button>
      </div>

      {activeClass.subjects.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 py-14 px-6 text-center space-y-3">
          <BookOpen className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">
            Belum Ada Mata Pelajaran
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Tambahkan mata pelajaran seperti Matematika, Bahasa Indonesia, atau IPAS beserta nilai KKTP-nya.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
          >
            Tambah Mapel Pertama
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Subjects List */}
          <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs self-start">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              Urutan Mata Pelajaran ({activeClass.subjects.length})
            </div>
            <div className="divide-y divide-slate-100">
              {activeClass.subjects.map((subj, idx) => {
                const isSelected = selectedSubject?.id === subj.id;
                const activeNhCount = subj.nhColumns.filter((c) => c.enabled).length;
                return (
                  <div
                    key={subj.id}
                    className={`px-4 py-3 flex items-center justify-between gap-2 transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedSubjectId(subj.id)}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {idx + 1}. {subj.name}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        KKTP {subj.kktp} · {activeNhCount} Kolom NH aktif
                      </div>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveSubject(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Naikkan urutan ${subj.name}`}
                        className="p-1.5 rounded text-slate-400 hover:text-slate-700 disabled:opacity-30"
                        title="Naikkan urutan"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSubject(idx, 1)}
                        disabled={idx === activeClass.subjects.length - 1}
                        aria-label={`Turunkan urutan ${subj.name}`}
                        className="p-1.5 rounded text-slate-400 hover:text-slate-700 disabled:opacity-30"
                        title="Turunkan urutan"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(subj)}
                        aria-label={`Edit ${subj.name}`}
                        className="p-1.5 rounded text-slate-400 hover:text-blue-700"
                        title="Edit nama & KKTP"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(subj)}
                        aria-label={`Hapus ${subj.name}`}
                        className="p-1.5 rounded text-slate-400 hover:text-red-600"
                        title="Hapus mapel"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* NH1-NH8 & TP Configuration Panel */}
          {selectedSubject && (
            <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <div className="pb-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Pengaturan Kolom NH1–NH8 · {selectedSubject.name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Aktifkan kolom penilaian, ubah label (Tugas/Kuis), dan isi Tujuan Pembelajaran (TP) untuk merangkai deskripsi e-Rapor otomatis.
                  </p>
                </div>
                <span className="text-xs font-bold text-blue-700 tabular-nums">
                  KKTP: {selectedSubject.kktp}
                </span>
              </div>

              <div className="mt-4 space-y-3">
                {selectedSubject.nhColumns.map((col, idx) => (
                  <div
                    key={col.key}
                    className={`p-3.5 rounded-lg border transition-colors ${
                      col.enabled
                        ? 'border-slate-200 bg-white'
                        : 'border-slate-100 bg-slate-50/70 opacity-75'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-3 mb-2">
                      <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={col.enabled}
                          onChange={(e) =>
                            updateNhColumn(selectedSubject, idx, {
                              enabled: e.target.checked,
                            })
                          }
                          className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                        />
                        <span className="text-xs font-mono font-bold text-slate-700">
                          {col.key}
                        </span>
                      </label>
                      <input
                        type="text"
                        value={col.label}
                        disabled={!col.enabled}
                        aria-label={`Label kolom ${col.key}`}
                        onChange={(e) =>
                          updateNhColumn(selectedSubject, idx, {
                            label: e.target.value,
                          })
                        }
                        placeholder="Label (mis. Tugas 1 / Kuis 1)"
                        className="flex-1 min-w-[140px] rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100"
                      />
                    </div>
                    <input
                      type="text"
                      value={col.tp}
                      disabled={!col.enabled}
                      aria-label={`Tujuan Pembelajaran ${col.key}`}
                      onChange={(e) =>
                        updateNhColumn(selectedSubject, idx, {
                          tp: e.target.value,
                        })
                      }
                      placeholder="Isi Tujuan Pembelajaran (TP) untuk kolom ini..."
                      className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add/Edit Subject Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">
                {editingSubject ? 'Edit Mata Pelajaran' : 'Tambah Mata Pelajaran'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Tutup dialog mata pelajaran"
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSubject} className="space-y-4">
              <div>
                <label
                  htmlFor="subj-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Nama Mata Pelajaran
                </label>
                <input
                  id="subj-name"
                  type="text"
                  required
                  value={subjName}
                  onChange={(e) => setSubjName(e.target.value)}
                  placeholder="Contoh: Matematika, IPAS, Bahasa Indonesia"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label
                  htmlFor="subj-kktp"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  KKTP (Kriteria Ketercapaian Tujuan Pembelajaran)
                </label>
                <input
                  id="subj-kktp"
                  type="number"
                  min={0}
                  max={100}
                  required
                  value={subjKktp}
                  onChange={(e) => setSubjKktp(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Mata Pelajaran?"
        description={`Apakah Anda yakin ingin menghapus mata pelajaran "${deleteTarget?.name}" beserta seluruh nilai yang tersimpan di dalamnya?`}
        confirmLabel="Ya, Hapus Mapel"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
