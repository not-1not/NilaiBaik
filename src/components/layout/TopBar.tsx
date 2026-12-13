import type { User } from 'firebase/auth';
import { Cloud, LogOut, Menu, RefreshCw } from 'lucide-react';
import type { AppModuleId, ClassBundle } from '../../types/nilai';
import { GoogleSignInButton } from '../common/GoogleSignInButton';
import { NAV_MODULES } from './Sidebar';

interface TopBarProps {
  activeModule: AppModuleId;
  activeClass: ClassBundle;
  user: User | null;
  isSyncing: boolean;
  isLoggingIn: boolean;
  onOpenMobileMenu: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onManualSync: () => void;
}

export function TopBar({
  activeModule,
  activeClass,
  user,
  isSyncing,
  isLoggingIn,
  onOpenMobileMenu,
  onSignIn,
  onSignOut,
  onManualSync,
}: TopBarProps) {
  const currentTitle =
    NAV_MODULES.find((m) => m.id === activeModule)?.label ?? 'Dashboard';

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-4 no-print">
      {/* Zone 1: Mobile Menu + Active Module & Class Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
          aria-label="Buka navigasi"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-sm sm:text-lg font-bold text-slate-900 truncate">
            {currentTitle}
          </h1>
          <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
            <span className="truncate">{activeClass.meta.name}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{activeClass.meta.phase}</span>
            <span aria-hidden="true" className="hidden sm:inline">
              ·
            </span>
            <span className="hidden sm:inline whitespace-nowrap">
              Semester{' '}
              {activeClass.meta.schoolIdentity.semester === '1'
                ? '1 (Ganjil)'
                : '2 (Genap)'}{' '}
              {activeClass.meta.schoolIdentity.academicYear}
            </span>
          </div>
        </div>
      </div>

      {/* Zone 2: Google Auth & Cloud Sync Action */}
      <div className="flex items-center gap-2.5 shrink-0">
        {user ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onManualSync}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              title="Sinkronkan data kelas ke Cloud SQL & Firestore"
            >
              {isSyncing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-700" />
              ) : (
                <Cloud className="w-3.5 h-3.5 text-blue-700" />
              )}
              <span className="hidden sm:inline">
                {isSyncing ? 'Menyinkronkan...' : 'Sinkron Cloud'}
              </span>
            </button>

            <div className="hidden md:flex items-center gap-2 pl-2 border-l border-slate-200 text-xs text-slate-700">
              <span className="font-semibold max-w-[160px] truncate" title={user.email || undefined}>
                {user.email || user.displayName}
              </span>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              aria-label="Keluar dari akun Google"
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:text-red-700 hover:bg-red-50 hover:border-red-200 transition-colors whitespace-nowrap shrink-0"
              title="Keluar dari akun Google"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        ) : (
          <GoogleSignInButton
            onClick={onSignIn}
            disabled={isLoggingIn}
            label={isLoggingIn ? 'Menghubungkan...' : 'Sign in with Google'}
          />
        )}
      </div>
    </header>
  );
}
