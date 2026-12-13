import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarCheck2,
  ClipboardEdit,
  CopyPlus,
  FileQuestion,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  Plus,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trash2,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import type { AppModuleId, ClassBundle, Phase } from '../../types/nilai';

export const NAV_MODULES: {
  id: AppModuleId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'students', label: 'Data Siswa', icon: Users },
  { id: 'subjects', label: 'Mata Pelajaran', icon: BookOpen },
  { id: 'grades', label: 'Pengolahan Nilai', icon: ClipboardEdit },
  { id: 'katrol', label: 'Katrol Nilai Cerdas', icon: SlidersHorizontal },
  { id: 'erapor', label: 'Deskripsi e-Rapor', icon: FileText },
  { id: 'analysis', label: 'Analisis & Remedial', icon: BarChart3 },
  { id: 'attendance', label: 'Absensi & Karakter', icon: CalendarCheck2 },
  { id: 'groups', label: 'Pembagian Kelompok', icon: UsersRound },
  { id: 'turns', label: 'Pengundi Giliran', icon: Shuffle },
  { id: 'kisikisi', label: 'Kisi-Kisi & Soal', icon: FileQuestion },
  { id: 'timer', label: 'Timer & Stopwatch', icon: Timer },
  { id: 'assistant', label: 'Asisten AI & Pesan', icon: Sparkles },
  { id: 'reports', label: 'Rekap & Rapor Siswa', icon: FileSpreadsheet },
  { id: 'settings', label: 'Pengaturan & Database', icon: Settings },
];

export const NAV_GROUPS: {
  id: string;
  label: string;
  moduleIds: AppModuleId[];
}[] = [
  {
    id: 'overview',
    label: 'Ringkasan',
    moduleIds: ['dashboard'],
  },
  {
    id: 'master',
    label: 'Data Kelas',
    moduleIds: ['students', 'subjects', 'attendance'],
  },
  {
    id: 'grading',
    label: 'Penilaian & Rapor',
    moduleIds: ['grades', 'katrol', 'erapor', 'analysis', 'reports'],
  },
  {
    id: 'classroom',
    label: 'Alat Mengajar',
    moduleIds: ['groups', 'turns', 'timer', 'kisikisi', 'assistant'],
  },
  {
    id: 'system',
    label: 'Sistem',
    moduleIds: ['settings'],
  },
];

interface SidebarProps {
  activeModule: AppModuleId;
  onSelectModule: (id: AppModuleId) => void;
  classes: ClassBundle[];
  activeClassId: string;
  onSelectClass: (classId: string) => void;
  onCreateClass: (name: string, phase: Phase) => void;
  onRequestCloneClass: () => void;
  onRequestClearClass: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  activeTimerBadge?: string | null;
}

export function Sidebar({
  activeModule,
  onSelectModule,
  classes,
  activeClassId,
  onSelectClass,
  onCreateClass,
  onRequestCloneClass,
  onRequestClearClass,
  mobileOpen,
  onCloseMobile,
  activeTimerBadge,
}: SidebarProps) {
  const [showNewClassModal, setShowNewClassModal] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassPhase, setNewClassPhase] = useState<Phase>('Fase C');

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newClassName.trim();
    if (!trimmed) return;
    onCreateClass(trimmed, newClassPhase);
    setNewClassName('');
    setShowNewClassModal(false);
  };

  const moduleById = new Map(NAV_MODULES.map((m) => [m.id, m]));

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0F172A] text-slate-100 select-none">
      {/* Brand Header */}
      <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-white to-blue-50 p-1 flex items-center justify-center shrink-0 shadow-sm ring-1 ring-blue-300/40 overflow-hidden">
            <img
              src="/nilaibaik-logo.png"
              alt="Logo NILAIBAIK"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="text-base font-extrabold tracking-tight text-white truncate">
              NILAIBAIK
            </div>
            <div className="text-xs text-slate-400 truncate">
              Kurikulum Merdeka SD
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          aria-label="Tutup menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Multi-Class Switcher */}
      <div className="px-4 py-3.5 border-b border-slate-800/80 space-y-2.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="sidebar-class-select"
            className="text-xs font-medium text-slate-400"
          >
            Rombel Aktif
          </label>
          <button
            type="button"
            onClick={() => setShowNewClassModal(true)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-400 hover:text-blue-300 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Kelas Baru
          </button>
        </div>

        <select
          id="sidebar-class-select"
          value={activeClassId}
          onChange={(e) => onSelectClass(e.target.value)}
          className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          {classes.map((c) => (
            <option key={c.meta.id} value={c.meta.id}>
              {c.meta.name} · {c.meta.phase}
            </option>
          ))}
        </select>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              onRequestCloneClass();
              onCloseMobile();
            }}
            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900/70 text-[11px] font-semibold text-blue-300 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap"
            title="Salin rombel ke semester berikutnya atau naik kelas otomatis"
          >
            <CopyPlus className="w-3.5 h-3.5 shrink-0" />
            Naik Kelas
          </button>
          <button
            type="button"
            onClick={onRequestClearClass}
            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-800 text-[11px] font-medium text-slate-400 hover:text-red-300 hover:border-red-900/60 hover:bg-red-950/30 transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            Kosongkan
          </button>
        </div>
      </div>

      {/* Grouped Navigation Modules */}
      <nav aria-label="Navigasi modul" className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
        {NAV_GROUPS.map((group, groupIdx) => (
          <div
            key={group.id}
            className={groupIdx > 0 ? 'pt-2.5 border-t border-slate-800/80' : ''}
          >
            <div className="px-3 pb-1.5 text-[11px] font-semibold text-slate-400 tracking-wide">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.moduleIds.map((modId) => {
                const mod = moduleById.get(modId);
                if (!mod) return null;
                const Icon = mod.icon;
                const isActive = activeModule === mod.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => {
                      onSelectModule(mod.id);
                      onCloseMobile();
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors text-left ${
                      isActive
                        ? 'bg-blue-700 text-white shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-white' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate flex-1">{mod.label}</span>
                    {mod.id === 'timer' && activeTimerBadge && (
                      <span className="font-mono text-[11px] font-bold text-blue-200 tabular-nums shrink-0">
                        {activeTimerBadge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[268px] shrink-0 h-screen sticky top-0 no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Create New Class Modal */}
      {showNewClassModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-class-title"
        >
          <div className="w-full max-w-md bg-white text-slate-900 rounded-xl border border-slate-200 shadow-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 id="new-class-title" className="text-lg font-bold text-slate-900">
                Tambah Kelas / Rombel Baru
              </h2>
              <button
                type="button"
                onClick={() => setShowNewClassModal(false)}
                aria-label="Tutup dialog kelas baru"
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="new-class-name"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Nama Kelas / Rombel
                </label>
                <input
                  id="new-class-name"
                  type="text"
                  required
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  placeholder="Contoh: Kelas IV-A atau Kelas V-B"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="new-class-phase"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Fase Kurikulum Merdeka
                </label>
                <select
                  id="new-class-phase"
                  value={newClassPhase}
                  onChange={(e) => setNewClassPhase(e.target.value as Phase)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="Fase A">Fase A (Kelas I – II)</option>
                  <option value="Fase B">Fase B (Kelas III – IV)</option>
                  <option value="Fase C">Fase C (Kelas V – VI)</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewClassModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
                >
                  Buat Kelas
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
