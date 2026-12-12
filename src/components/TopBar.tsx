import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  LayoutDashboard,
  FolderOpen,
  Film,
  Sparkles,
  SearchCheck,
  SplitSquareHorizontal,
  History,
  Settings,
  Menu,
  X,
  Moon,
  Sun,
  MonitorSmartphone,
} from 'lucide-react';
import type { AppTab, ThemePreference } from '../types/video';
import { useThemePreference } from '../utils/theme';
import { spawnButtonRipple } from './MotionPrimitives';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onPickVideoClick: () => void;
  historyCount: number;
  drawerOpen: boolean;
  onSetDrawerOpen: (open: boolean) => void;
}

const DESKTOP_NAV: Array<{
  id: AppTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'compressor', label: 'Kompresor', icon: Film },
  { id: 'enhancer', label: 'Enhancer', icon: Sparkles },
  { id: 'tiktok', label: 'TikTok', icon: SearchCheck },
  { id: 'preview', label: 'Preview', icon: SplitSquareHorizontal },
  { id: 'history', label: 'Riwayat', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const MOBILE_BOTTOM_NAV: Array<{
  id: AppTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Beranda', icon: LayoutDashboard },
  { id: 'compressor', label: 'Kompres', icon: Film },
  { id: 'enhancer', label: 'Enhancer', icon: Sparkles },
  { id: 'tiktok', label: 'TikTok', icon: SearchCheck },
  { id: 'history', label: 'Riwayat', icon: History },
];

const THEME_OPTIONS: Array<{
  id: ThemePreference;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: MonitorSmartphone },
];

export function TopBar({
  activeTab,
  onSelectTab,
  onPickVideoClick,
  historyCount,
  drawerOpen,
  onSetDrawerOpen,
}: TopBarProps) {
  const { preference, setPreference, reduceMotion } = useThemePreference();

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSetDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, onSetDrawerOpen]);

  const handleNavigate = (tab: AppTab) => {
    onSelectTab(tab);
    onSetDrawerOpen(false);
  };

  return (
    <>
      {/* Desktop & Mobile Top Header (Strict 3-Zone Contract) */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 backdrop-blur-xl bg-white/85 dark:bg-[#090E1A]/85 border-b border-slate-200/80 dark:border-slate-800/80 transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-full flex items-center justify-between gap-4 lg:gap-8">
          {/* Zone 1: Menu Trigger (mobile) + Single-line Brand Wordmark */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                spawnButtonRipple(e);
                onSetDrawerOpen(true);
              }}
              aria-label="Buka menu navigasi"
              className="md:hidden pv-btn min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => handleNavigate('dashboard')}
              className="font-display text-lg sm:text-xl font-black tracking-tight whitespace-nowrap shrink-0 cursor-pointer bg-gradient-to-r from-[#2563EB] via-[#06B6D4] to-[#7C3AED] bg-clip-text text-transparent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2563EB]"
            >
              PATCH VIDEO
            </button>
          </div>

          {/* Zone 2: Desktop Single-line Navigation Links */}
          <nav
            className="hidden md:flex items-center gap-1 lg:gap-2 overflow-x-auto no-scrollbar"
            aria-label="Navigasi utama"
          >
            {DESKTOP_NAV.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`relative px-2.5 lg:px-3 py-2 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors rounded-lg ${
                    isActive
                      ? 'text-[#2563EB] dark:text-[#22D3EE]'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>
                    {item.label}
                    {item.id === 'history' && historyCount > 0 ? ` (${historyCount})` : ''}
                  </span>
                  {isActive && (
                    <motion.span
                      layoutId={reduceMotion ? undefined : 'desktop-nav-underline'}
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute left-2.5 right-2.5 bottom-0.5 h-0.5 rounded-full bg-gradient-to-r from-[#2563EB] to-[#06B6D4]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={(e) => {
                spawnButtonRipple(e);
                onPickVideoClick();
              }}
              className="pv-btn pv-btn-primary px-3.5 sm:px-4 py-2 min-h-[40px] sm:min-h-[42px] text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4 shrink-0" />
              <span>Pilih Galeri</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile & Tablet Slide-in / Slide-out Sidebar Drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu navigasi">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.2 }}
              onClick={() => onSetDrawerOpen(false)}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            />

            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: reduceMotion ? 0 : 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="fixed top-0 bottom-0 left-0 w-72 max-w-[84vw] bg-white dark:bg-[#0F172A] border-r border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col justify-between p-4 overflow-y-auto"
            >
              <div>
                <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <span className="font-display text-lg font-black bg-gradient-to-r from-[#2563EB] via-[#06B6D4] to-[#7C3AED] bg-clip-text text-transparent">
                    PATCH VIDEO
                  </span>
                  <button
                    type="button"
                    onClick={() => onSetDrawerOpen(false)}
                    aria-label="Tutup menu"
                    className="pv-btn min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <nav className="mt-4 space-y-1.5" aria-label="Menu samping">
                  {DESKTOP_NAV.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={(e) => {
                          spawnButtonRipple(e);
                          handleNavigate(item.id);
                        }}
                        className={`pv-btn w-full min-h-[46px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-sm font-semibold cursor-pointer ${
                          isActive
                            ? 'bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] dark:text-[#22D3EE] border border-blue-200/80 dark:border-blue-500/30'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{item.label}</span>
                        </span>
                        {item.id === 'history' && historyCount > 0 && (
                          <span className="font-mono text-xs font-bold text-slate-500 dark:text-slate-400">
                            {historyCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    Tema Tampilan
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    {THEME_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const active = preference === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={(e) => {
                            spawnButtonRipple(e);
                            setPreference(opt.id);
                          }}
                          className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                            active
                              ? 'bg-white dark:bg-slate-800 text-[#2563EB] dark:text-[#22D3EE] shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    spawnButtonRipple(e);
                    onSetDrawerOpen(false);
                    onPickVideoClick();
                  }}
                  className="pv-btn pv-btn-primary w-full min-h-[46px] px-4 py-2.5 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4 shrink-0" />
                  <span>Pilih Video Galeri</span>
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile Fixed Bottom Thumb-Zone Navigation (5 Tabs, Compact <= 60px) */}
      <nav
        aria-label="Navigasi seluler"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 backdrop-blur-xl bg-white/90 dark:bg-[#0B1120]/92 border-t border-slate-200/80 dark:border-slate-800/80 transition-colors duration-200"
      >
        <div className="grid grid-cols-5 h-[58px] px-1">
          {MOBILE_BOTTOM_NAV.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={(e) => {
                  spawnButtonRipple(e);
                  handleNavigate(item.id);
                }}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl mx-0.5 my-1 cursor-pointer transition-colors ${
                  isActive
                    ? 'text-[#2563EB] dark:text-[#22D3EE]'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId={reduceMotion ? undefined : 'mobile-bottom-pill'}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-xl bg-blue-500/10 dark:bg-cyan-400/12"
                  />
                )}
                <Icon className="relative z-10 w-[19px] h-[19px] shrink-0" />
                <span className="relative z-10 text-[10px] font-semibold leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
