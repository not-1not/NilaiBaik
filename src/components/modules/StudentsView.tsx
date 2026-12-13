import React, { useEffect, useState } from 'react';
import {
  ClipboardPaste,
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { exportStudentsExcel } from '../../services/excelExport';
import type { ClassBundle, Gender, Student } from '../../types/nilai';
import type { ParsedStudentImportRow } from '../../utils/excelImport';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { ExcelImportModal } from './ExcelImportModal';

interface StudentsViewProps {
  activeClass: ClassBundle;
  onUpdateStudents: (students: Student[]) => void;
  onDeleteStudentScores?: (studentId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function StudentsView({
  activeClass,
  onUpdateStudents,
  onDeleteStudentScores,
  onNotify,
}: StudentsViewProps) {
  const [search, setSearch] = useState('');
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [showFormModal, setShowFormModal] = useState(false);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [showExcelModal, setShowExcelModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);

  const [nis, setNis] = useState('');
  const [nisn, setNisn] = useState('');
  const [name, setName] = useState('');
  const [gender, setGender] = useState<Gender>('L');
  const [pasteRaw, setPasteRaw] = useState('');

  useEffect(() => {
    if (!showFormModal && !showPasteModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showFormModal) setShowFormModal(false);
        else if (showPasteModal) setShowPasteModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showFormModal, showPasteModal]);

  const filteredStudents = activeClass.students.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.nis.toLowerCase().includes(q) ||
      s.nisn.toLowerCase().includes(q)
    );
  });

  const openAddModal = () => {
    setEditingStudent(null);
    setNis('');
    setNisn('');
    setName('');
    setGender('L');
    setShowFormModal(true);
  };

  const openEditModal = (stu: Student) => {
    setEditingStudent(stu);
    setNis(stu.nis);
    setNisn(stu.nisn);
    setName(stu.name);
    setGender(stu.gender);
    setShowFormModal(true);
  };

  const handleSaveStudent = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;

    if (editingStudent) {
      const updated = activeClass.students.map((s) =>
        s.id === editingStudent.id
          ? { ...s, nis: nis.trim(), nisn: nisn.trim(), name: cleanName, gender }
          : s
      );
      onUpdateStudents(updated);
      onNotify('success', `Data siswa "${cleanName}" diperbarui.`);
    } else {
      const newStudent: Student = {
        id: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        orderIndex: activeClass.students.length,
        nis: nis.trim(),
        nisn: nisn.trim(),
        name: cleanName,
        gender,
        attendanceByMonth: {},
        p5Dimensions: [],
        positiveTags: [],
        improvementTags: [],
        homeroomNote: '',
      };
      onUpdateStudents([...activeClass.students, newStudent]);
      onNotify('success', `Siswa "${cleanName}" ditambahkan ke kelas.`);
    }
    setShowFormModal(false);
  };

  const parsedPreview = pasteRaw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, idx) => {
      const cols = line.includes('\t')
        ? line.split('\t').map((c) => c.trim())
        : line.split(/[,;]/).map((c) => c.trim());

      if (cols.length >= 3) {
        const gRaw = (cols[3] || '').toUpperCase();
        const parsedGender: Gender = gRaw.startsWith('P') ? 'P' : 'L';
        return {
          key: idx,
          nis: cols[0] || '',
          nisn: cols[1] || '',
          name: cols[2] || `Siswa ${idx + 1}`,
          gender: parsedGender,
        };
      }
      if (cols.length === 2) {
        const maybeGender = cols[1].toUpperCase();
        if (maybeGender === 'L' || maybeGender === 'P') {
          return { key: idx, nis: '', nisn: '', name: cols[0], gender: maybeGender as Gender };
        }
        return { key: idx, nis: cols[0], nisn: '', name: cols[1], gender: 'L' as Gender };
      }
      return { key: idx, nis: '', nisn: '', name: cols[0], gender: 'L' as Gender };
    });

  const handleImportBulk = () => {
    if (parsedPreview.length === 0) return;
    const baseIndex = activeClass.students.length;
    const newStudents: Student[] = parsedPreview.map((item, i) => ({
      id: `stu_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
      orderIndex: baseIndex + i,
      nis: item.nis,
      nisn: item.nisn,
      name: item.name,
      gender: item.gender,
      attendanceByMonth: {},
      p5Dimensions: [],
      positiveTags: [],
      improvementTags: [],
      homeroomNote: '',
    }));
    onUpdateStudents([...activeClass.students, ...newStudents]);
    setPasteRaw('');
    setShowPasteModal(false);
    onNotify('success', `${newStudents.length} siswa berhasil diimpor.`);
  };

  const handleApplyExcelStudents = (
    rows: ParsedStudentImportRow[],
    strategy: 'merge' | 'append'
  ) => {
    if (rows.length === 0) return;
    let nextList = [...activeClass.students];
    let updatedCount = 0;
    let createdCount = 0;

    for (const row of rows) {
      if (strategy === 'merge' && row.matchedStudentId) {
        nextList = nextList.map((stu) =>
          stu.id === row.matchedStudentId
            ? {
                ...stu,
                nis: row.nis || stu.nis,
                nisn: row.nisn || stu.nisn,
                name: row.name || stu.name,
                gender: row.gender,
              }
            : stu
        );
        updatedCount++;
      } else {
        const newStudent: Student = {
          id: `stu_${Date.now()}_${createdCount}_${Math.random().toString(36).slice(2, 5)}`,
          orderIndex: nextList.length,
          nis: row.nis,
          nisn: row.nisn,
          name: row.name,
          gender: row.gender,
          attendanceByMonth: {},
          p5Dimensions: [],
          positiveTags: [],
          improvementTags: [],
          homeroomNote: '',
        };
        nextList.push(newStudent);
        createdCount++;
      }
    }

    onUpdateStudents(nextList.map((s, idx) => ({ ...s, orderIndex: idx })));
    onNotify(
      'success',
      `Impor Excel selesai: ${createdCount} siswa baru ditambahkan, ${updatedCount} siswa diperbarui.`
    );
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    const targetName = deleteTarget.name;
    const next = activeClass.students
      .filter((s) => s.id !== targetId)
      .map((s, idx) => ({ ...s, orderIndex: idx }));
    onUpdateStudents(next);
    if (onDeleteStudentScores) {
      onDeleteStudentScores(targetId);
    }
    setDeleteTarget(null);
    onNotify('info', `Siswa "${targetName}" beserta datanya dihapus dari kelas.`);
  };

  return (
    <div className="space-y-5">
      {/* Action Bar */}
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Cari nama, NIS, atau NISN siswa"
            placeholder="Cari nama, NIS, atau NISN..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowExcelModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            Impor Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => setShowPasteModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <ClipboardPaste className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            Tempel Excel
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await exportStudentsExcel(activeClass);
                onNotify('success', 'Data siswa berhasil diekspor ke Excel (.xlsx).');
              } catch {
                onNotify('error', 'Gagal mengekspor data siswa ke Excel (.xlsx).');
              }
            }}
            disabled={activeClass.students.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-slate-600 dark:text-slate-300" />
            Ekspor Excel
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Tambah Siswa
          </button>
        </div>
      </div>

      {/* Students Table */}
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs">
        {activeClass.students.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <UserPlus className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <div>
              <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">
                Belum Ada Siswa di {activeClass.meta.name}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                Tambahkan siswa satu per satu, unggah file Excel Dapodik (.xlsx), atau tempel langsung daftar nama.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowExcelModal(true)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Impor File Excel
              </button>
              <button
                type="button"
                onClick={() => setShowPasteModal(true)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Tempel dari Excel
              </button>
              <button
                type="button"
                onClick={openAddModal}
                className="px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
              >
                Tambah Siswa Pertama
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 w-12 text-center">No</th>
                  <th className="px-4 py-3 w-28">NIS</th>
                  <th className="px-4 py-3 w-36">NISN</th>
                  <th className="px-4 py-3">Nama Siswa</th>
                  <th className="px-4 py-3 w-20 text-center">L/P</th>
                  <th className="px-4 py-3 w-28 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredStudents.map((stu, idx) => (
                  <tr key={stu.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
                    <td className="px-4 py-3 text-center text-slate-500 dark:text-slate-400 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                      {stu.nis || '–'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                      {stu.nisn || '–'}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                      {stu.name}
                    </td>
                    <td className="px-4 py-3 text-center font-medium text-slate-700 dark:text-slate-300">
                      {stu.gender}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(stu)}
                          aria-label={`Edit ${stu.name}`}
                          className="p-1.5 rounded-xl text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors"
                          title="Edit siswa"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(stu)}
                          aria-label={`Hapus ${stu.name}`}
                          className="p-1.5 rounded-xl text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
                          title="Hapus siswa"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredStudents.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                      Tidak ada siswa yang cocok dengan pencarian &ldquo;{search}&rdquo;.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Student Modal */}
      {showFormModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowFormModal(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                {editingStudent ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                aria-label="Tutup form siswa"
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveStudent} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="stu-nis"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    NIS
                  </label>
                  <input
                    id="stu-nis"
                    type="text"
                    value={nis}
                    onChange={(e) => setNis(e.target.value)}
                    placeholder="240501"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="stu-nisn"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    NISN
                  </label>
                  <input
                    id="stu-nisn"
                    type="text"
                    value={nisn}
                    onChange={(e) => setNisn(e.target.value)}
                    placeholder="0154829101"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="stu-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Nama Lengkap Siswa
                </label>
                <input
                  id="stu-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama lengkap sesuai Dapodik"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Jenis Kelamin
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setGender('L')}
                    className={`py-2 rounded-xl border text-sm font-semibold transition-colors whitespace-nowrap ${
                      gender === 'L'
                        ? 'bg-blue-700 dark:bg-blue-600 border-blue-700 dark:border-blue-600 text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    Laki-laki (L)
                  </button>
                  <button
                    type="button"
                    onClick={() => setGender('P')}
                    className={`py-2 rounded-xl border text-sm font-semibold transition-colors whitespace-nowrap ${
                      gender === 'P'
                        ? 'bg-blue-700 dark:bg-blue-600 border-blue-700 dark:border-blue-600 text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    Perempuan (P)
                  </button>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Paste Modal */}
      {showPasteModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowPasteModal(false)}
        >
          <div
            className="w-full max-w-2xl bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                Tempel Massal Data Siswa dari Excel
              </h2>
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                aria-label="Tutup dialog impor siswa"
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 flex-1 flex flex-col min-h-0 overflow-hidden">
              <p className="text-xs text-slate-600 dark:text-slate-300 mb-3 leading-relaxed">
                Salin baris dari Excel lalu tempel di bawah ini. Format kolom yang didukung:{' '}
                <span className="font-mono text-slate-800 dark:text-slate-100">NIS [Tab] NISN [Tab] Nama [Tab] L/P</span>{' '}
                atau cukup daftar nama siswa per baris.
              </p>
              <textarea
                rows={6}
                value={pasteRaw}
                onChange={(e) => setPasteRaw(e.target.value)}
                placeholder={`Contoh:\n240509\t0154829109\tIndah Permata Sari\tP\n240510\t0154829110\tRizky Pratama\tL`}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-xs font-mono text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {parsedPreview.length > 0 && (
                <div className="mt-4 flex-1 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold sticky top-0">
                      <tr>
                        <th className="px-3 py-2">No</th>
                        <th className="px-3 py-2">NIS</th>
                        <th className="px-3 py-2">NISN</th>
                        <th className="px-3 py-2">Nama</th>
                        <th className="px-3 py-2">L/P</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-800 dark:text-slate-200">
                      {parsedPreview.map((r, i) => (
                        <tr key={r.key}>
                          <td className="px-3 py-1.5 tabular-nums">{i + 1}</td>
                          <td className="px-3 py-1.5 font-mono">{r.nis || '–'}</td>
                          <td className="px-3 py-1.5 font-mono">{r.nisn || '–'}</td>
                          <td className="px-3 py-1.5 font-medium">{r.name}</td>
                          <td className="px-3 py-1.5">{r.gender}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="px-6 py-4 bg-[#F8FAFC] dark:bg-[#17223B] border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {parsedPreview.length} siswa terdeteksi
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowPasteModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleImportBulk}
                  disabled={parsedPreview.length === 0}
                  className="px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  Impor {parsedPreview.length} Siswa
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ExcelImportModal
        open={showExcelModal}
        mode="students"
        students={activeClass.students}
        onApplyStudents={handleApplyExcelStudents}
        onClose={() => setShowExcelModal(false)}
        onNotify={onNotify}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Data Siswa?"
        description={`Apakah Anda yakin ingin menghapus "${deleteTarget?.name}" dari kelas ${activeClass.meta.name}? Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Ya, Hapus Siswa"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
