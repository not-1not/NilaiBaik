import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  ClipboardEdit,
  CopyPlus,
  FileQuestion,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Plus,
  Settings,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trash2,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import type { AppModuleId, ClassBundle, Phase, UserRole } from '../../types/nilai';

export const NAV_MODULES: {
  id: AppModuleId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'admin', label: 'Portal Admin', icon: ShieldCheck },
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

const SIDEBAR_COLLAPSED_KEY = 'nilaibaik_sidebar_collapsed';
const SIDEBAR_AI_DISMISSED_KEY = 'nilaibaik_sidebar_ai_dismissed';

interface SidebarProps {
  userRole: UserRole;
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
  userRole,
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
  const isAdmin = userRole === 'admin';
  const [showNewClassModal, setShowNewClassModal] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassPhase, setNewClassPhase] = useState<Phase>('Fase C');

  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [aiCardDismissed, setAiCardDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_AI_DISMISSED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const toggleCollapsed = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  const dismissAiCard = (e: React.MouseEvent) => {
    e.stopPropagation();
    setAiCardDismissed(true);
    try {
      window.localStorage.setItem(SIDEBAR_AI_DISMISSED_KEY, 'true');
    } catch {
      // ignore storage restrictions
    }
  };

  useEffect(() => {
    if (!showNewClassModal && !mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showNewClassModal) {
        setShowNewClassModal(false);
      } else if (mobileOpen) {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showNewClassModal, mobileOpen, onCloseMobile]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newClassName.trim();
    if (!trimmed) return;
    onCreateClass(trimmed, newClassPhase);
    setNewClassName('');
    setShowNewClassModal(false);
  };

  const activeClassObj =
    classes.find((c) => c.meta.id === activeClassId) ?? classes[0] ?? null;
  const moduleById = new Map(NAV_MODULES.map((m) => [m.id, m]));

  const renderSidebarBody = (compact: boolean) => (
    <div className="flex flex-col h-full bg-white dark:bg-[#111A2E] border-r border-slate-200/85 dark:border-slate-800 text-slate-900 dark:text-slate-100 select-none">
      {/* Brand Header */}
      <div
        className={`py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 ${
          compact ? 'px-3 justify-center' : 'px-4 justify-between'
        }`}
      >
        <div className={`flex items-center gap-3 min-w-0 ${compact ? 'justify-center' : ''}`}>
          <div className="w-10 h-10 rounded-xl bg-blue-50/90 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60 p-1 flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src="/nilaibaik-logo.png"
              alt="Logo NILAIBAIK"
              className="w-full h-full object-contain"
            />
          </div>
          {!compact && (
            <div className="min-w-0">
              <div className="text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                NILAIBAIK
              </div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                Kurikulum Merdeka SD
              </div>
            </div>
          )}
        </div>
        {!compact && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-xl text-slate-400 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Tutup menu"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Admin Portal Quick Switcher (Admin Only) */}
      {isAdmin && (
        <div className={`pt-3 pb-1 border-b border-slate-100 dark:border-slate-800 ${compact ? 'px-2.5 flex justify-center' : 'px-3.5 pb-3'}`}>
          <button
            type="button"
            onClick={() => {
              onSelectModule('admin');
              onCloseMobile();
            }}
            aria-current={activeModule === 'admin' ? 'page' : undefined}
            title={compact ? 'Portal Admin Sekolah' : undefined}
            aria-label={compact ? 'Portal Admin Sekolah' : undefined}
            className={`w-full flex items-center rounded-xl text-[13px] font-bold transition-colors ${
              compact ? 'justify-center px-0 py-2.5' : 'gap-2.5 px-3 py-2.5 text-left'
            } ${
              activeModule === 'admin'
                ? 'bg-[#0F172A] dark:bg-blue-600 text-white shadow-sm'
                : 'bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/50'
            }`}
          >
            <ShieldCheck
              className={`w-4 h-4 shrink-0 ${
                activeModule === 'admin' ? 'text-white' : 'text-emerald-700 dark:text-emerald-400'
              }`}
            />
            {!compact && <span className="truncate">Portal Admin</span>}
          </button>
        </div>
      )}

      {/* Multi-Class Switcher */}
      {compact ? (
        <div className="px-2.5 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={toggleCollapsed}
            title={`Rombel Aktif: ${activeClassObj?.meta.name ?? '-'} (${activeClassObj?.meta.phase ?? ''}) — Klik untuk perluas sidebar`}
            className="w-11 h-11 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/85 dark:border-slate-700 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:border-blue-200 dark:hover:border-blue-700 flex items-center justify-center transition-colors"
            aria-label="Perluas sidebar untuk mengganti rombel"
          >
            <GraduationCap className="w-5 h-5" />
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowNewClassModal(true)}
              title="Tambah Kelas Baru"
              aria-label="Tambah Kelas Baru"
              className="w-11 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50/70 dark:hover:bg-blue-950/40 flex items-center justify-center transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}
        </div>
      ) : (
        <div className="px-3.5 py-3 border-b border-slate-100 dark:border-slate-800">
          <div className="rounded-2xl bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="sidebar-class-select"
                className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider"
              >
                {isAdmin ? 'Rombel Aktif' : 'Kelas Diampu'}
              </label>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowNewClassModal(true)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Kelas Baru
                </button>
              )}
            </div>

            <select
              id="sidebar-class-select"
              value={activeClassId}
              disabled={classes.length === 0}
              onChange={(e) => {
                onSelectClass(e.target.value);
                if (activeModule === 'admin') {
                  onSelectModule('dashboard');
                }
              }}
              className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {classes.length === 0 ? (
                <option value="">
                  {isAdmin ? 'Belum ada rombel' : 'Belum ada kelas ditugaskan'}
                </option>
              ) : (
                classes.map((c) => (
                  <option key={c.meta.id} value={c.meta.id}>
                    {c.meta.name} · {c.meta.phase}
                  </option>
                ))
              )}
            </select>

            {isAdmin && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={classes.length === 0}
                  onClick={() => {
                    onRequestCloneClass();
                    onCloseMobile();
                  }}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl border border-blue-200/80 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/50 text-[11px] font-semibold text-blue-800 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-950/80 disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap"
                  title="Salin rombel ke semester berikutnya atau naik kelas otomatis"
                >
                  <CopyPlus className="w-3.5 h-3.5 shrink-0" />
                  Naik Kelas
                </button>
                <button
                  type="button"
                  disabled={classes.length === 0}
                  onClick={onRequestClearClass}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-800/70 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  Kosongkan
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Grouped Navigation Modules */}
      <nav
        aria-label="Navigasi modul"
        className={`flex-1 overflow-y-auto py-3 space-y-3 ${compact ? 'px-2.5' : 'px-3'}`}
      >
        {NAV_GROUPS.map((group, groupIdx) => (
          <div
            key={group.id}
            className={groupIdx > 0 ? 'pt-2.5 border-t border-slate-100 dark:border-slate-800' : ''}
          >
            {!compact && (
              <div className="px-3 pb-1.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500 tracking-wide">
                {group.label}
              </div>
            )}
            <div className="space-y-1">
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
                    title={compact ? mod.label : undefined}
                    aria-label={compact ? mod.label : undefined}
                    className={`relative w-full flex items-center rounded-xl text-[13px] font-medium transition-colors ${
                      compact
                        ? 'justify-center px-0 py-2.5'
                        : 'gap-2.5 px-3 py-2 text-left'
                    } ${
                      isActive
                        ? 'bg-[#0F172A] dark:bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-white' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    />
                    {!compact && <span className="truncate flex-1">{mod.label}</span>}
                    {!compact && mod.id === 'timer' && activeTimerBadge && (
                      <span
                        className={`font-mono text-[11px] font-bold tabular-nums shrink-0 ${
                          isActive ? 'text-blue-200' : 'text-blue-700 dark:text-blue-400'
                        }`}
                      >
                        {activeTimerBadge}
                      </span>
                    )}
                    {compact && mod.id === 'timer' && activeTimerBadge && (
                      <span
                        className="absolute top-1.5 right-2 w-2 h-2 rounded-full bg-blue-600 ring-2 ring-white dark:ring-[#111A2E]"
                        aria-label={`Timer berjalan: ${activeTimerBadge}`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom Dismissible AI Assistant Bento Promo Card */}
      {!compact && !aiCardDismissed && classes.length > 0 && (
        <div className="px-3 pb-3 pt-1 shrink-0">
          <div
            role="button"
            tabIndex={0}
            onClick={() => {
              onSelectModule('assistant');
              onCloseMobile();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectModule('assistant');
                onCloseMobile();
              }
            }}
            className="group relative rounded-2xl bg-blue-50/90 dark:bg-blue-950/50 border border-blue-200/70 dark:border-blue-800/60 p-4 overflow-hidden cursor-pointer hover:bg-blue-100/70 dark:hover:bg-blue-950/75 transition-colors"
          >
            {/* Subtle decorative dot matrix motif matching reference sidebar card */}
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-2 -left-2 w-24 h-24 text-blue-500/20 dark:text-blue-400/20"
              viewBox="0 0 80 80"
              fill="none"
            >
              {Array.from({ length: 5 }).map((_, row) =>
                Array.from({ length: 5 }).map((__, col) => (
                  <circle
                    key={`${row}-${col}`}
                    cx={10 + col * 14}
                    cy={14 + row * 14}
                    r={row + col < 6 ? 3.2 : 2}
                    fill="currentColor"
                  />
                ))
              )}
            </svg>

            <button
              type="button"
              onClick={dismissAiCard}
              aria-label="Sembunyikan kartu Asisten AI"
              title="Sembunyikan kartu ini"
              className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-white/90 dark:bg-slate-900/90 border border-blue-200/80 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 flex items-center justify-center transition-colors z-10"
            >
              <X className="w-3.5 h-3.5" />
            </button>

            <div className="relative z-10 pr-6 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Sparkles className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <span>Asisten AI Guru</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                Susun pesan wali murid, analisis remedial kelas, dan draf rapor lebih cepat.
              </p>
              <div className="pt-1 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 group-hover:text-blue-800 dark:group-hover:text-blue-300">
                <span>Buka Asisten AI</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 h-screen sticky top-0 z-20 no-print transition-[width] duration-200 ease-out relative ${
          isCollapsed ? 'w-[80px]' : 'w-[268px]'
        }`}
      >
        {renderSidebarBody(isCollapsed)}

        {/* Seam Collapse / Expand Circular Button */}
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={isCollapsed ? 'Perluas navigasi samping' : 'Ciutkan navigasi samping'}
          aria-expanded={!isCollapsed}
          title={isCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          className="hidden lg:flex items-center justify-center w-7 h-7 rounded-full bg-white dark:bg-[#111A2E] border border-slate-200 dark:border-slate-700 shadow-sm text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors absolute -right-3.5 top-6 z-30"
        >
          {isCollapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronLeft className="w-4 h-4" />
          )}
        </button>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">
            {renderSidebarBody(false)}
          </aside>
        </div>
      )}

      {/* Create New Class Modal (Admin Only) */}
      {isAdmin && showNewClassModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-class-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowNewClassModal(false);
          }}
        >
          <div className="w-full max-w-md bg-white dark:bg-[#111A2E] text-slate-900 dark:text-slate-100 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <h2 id="new-class-title" className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                Tambah Kelas / Rombel Baru
              </h2>
              <button
                type="button"
                onClick={() => setShowNewClassModal(false)}
                aria-label="Tutup dialog kelas baru"
                className="p-2 rounded-xl text-slate-400 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-6 space-y-4">
              <div>
                <label
                  htmlFor="new-class-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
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
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="new-class-phase"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Fase Kurikulum Merdeka
                </label>
                <select
                  id="new-class-phase"
                  value={newClassPhase}
                  onChange={(e) => setNewClassPhase(e.target.value as Phase)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="Fase A">Fase A (Kelas I – II)</option>
                  <option value="Fase B">Fase B (Kelas III – IV)</option>
                  <option value="Fase C">Fase C (Kelas V – VI)</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowNewClassModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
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
