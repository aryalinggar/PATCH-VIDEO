import React, { useState } from 'react';
import {
  Sun,
  Moon,
  MonitorSmartphone,
  Sparkles,
  Trash2,
  HardDrive,
  CheckCircle2,
  SlidersHorizontal,
} from 'lucide-react';
import type { HistoryRecord, ThemePreference } from '../types/video';
import type { FfmpegEngineInfo } from '../utils/videoCompressor';
import { useThemePreference } from '../utils/theme';
import { formatBytes } from '../utils/formatters';
import { AndroidFfmpegLicenseCard } from './AndroidFfmpegLicenseCard';
import { AnimatedCard, spawnButtonRipple } from './MotionPrimitives';

interface SettingsPanelProps {
  engineInfo: FfmpegEngineInfo | null;
  historyRecords: HistoryRecord[];
  onClearAllHistory: () => Promise<void>;
}

const THEME_MODES: Array<{
  id: ThemePreference;
  title: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'light',
    title: 'Light Mode',
    desc: 'Latar terang bersih dengan teks dark navy kontras tinggi',
    icon: Sun,
  },
  {
    id: 'dark',
    title: 'Dark Mode',
    desc: 'Latar dark navy & charcoal nyaman di layar Android',
    icon: Moon,
  },
  {
    id: 'system',
    title: 'System',
    desc: 'Mengikuti pengaturan tema perangkat secara otomatis',
    icon: MonitorSmartphone,
  },
];

export function SettingsPanel({
  engineInfo,
  historyRecords,
  onClearAllHistory,
}: SettingsPanelProps) {
  const {
    preference,
    resolvedTheme,
    setPreference,
    reduceMotion,
    osReduceMotion,
    setReduceMotion,
  } = useThemePreference();

  const [confirmClear, setConfirmClear] = useState(false);
  const [clearedNotice, setClearedNotice] = useState(false);

  const totalHistoryBytes = historyRecords.reduce((acc, r) => acc + (r.compressedSize || 0), 0);

  return (
    <div className="space-y-6">
      {/* Header & Theme Switcher — Neutral Modern Identity */}
      <AnimatedCard>
        <section className="pv-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Preferensi Tampilan &amp; Perangkat
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F172A] dark:text-white mt-0.5">
                Settings Aplikasi
              </h2>
            </div>
            <div className="flex items-center gap-2 text-xs font-mono text-slate-600 dark:text-slate-300">
              <SlidersHorizontal className="w-4 h-4 text-[#2563EB] dark:text-[#22D3EE]" />
              <span>Aktif: {resolvedTheme === 'dark' ? 'Dark Navy' : 'Light Clean'}</span>
            </div>
          </div>

          {/* 3-Way Modern Theme Switcher */}
          <div className="mb-6">
            <div className="text-sm font-bold text-[#0F172A] dark:text-white mb-1">
              Tema Global (Tersimpan Lokal)
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
              Pilihan tema disimpan otomatis di perangkat Anda dan langsung diterapkan ke semua halaman tanpa flicker.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Pilih tema tampilan">
              {THEME_MODES.map((mode) => {
                const Icon = mode.icon;
                const active = preference === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={(e) => {
                      spawnButtonRipple(e);
                      setPreference(mode.id);
                    }}
                    className={`pv-btn p-4 text-left border cursor-pointer flex items-start gap-3 ${
                      active
                        ? 'bg-blue-50/90 dark:bg-blue-950/50 border-[#2563EB] dark:border-[#22D3EE] shadow-md shadow-blue-500/10'
                        : 'bg-slate-50/80 dark:bg-slate-900/70 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-gradient-to-br from-[#2563EB] to-[#06B6D4] text-white'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
                          {mode.title}
                        </span>
                        {active && (
                          <CheckCircle2 className="w-4 h-4 text-[#2563EB] dark:text-[#22D3EE] shrink-0" />
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {mode.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Performance & Reduced Motion Toggle */}
          <div className="pv-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <div className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
                  Kurangi Animasi (Reduce Motion)
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {osReduceMotion
                    ? 'Sistem perangkat Anda saat ini mengaktifkan Reduce Motion secara otomatis.'
                    : 'Nonaktifkan transisi halaman dan mikro-animasi untuk performa hemat baterai di Android.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={reduceMotion}
              disabled={osReduceMotion}
              onClick={(e) => {
                spawnButtonRipple(e);
                setReduceMotion(!reduceMotion);
              }}
              className={`pv-btn min-h-[44px] px-4 py-2 text-xs font-bold shrink-0 cursor-pointer border ${
                reduceMotion
                  ? 'bg-emerald-600 text-white border-emerald-500'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
              }`}
            >
              {osReduceMotion
                ? 'Aktif (Sistem)'
                : reduceMotion
                ? 'Aktif · Hemat Gerak'
                : 'Animasi Penuh'}
            </button>
          </div>
        </section>
      </AnimatedCard>

      {/* Local Storage / IndexedDB Summary */}
      <AnimatedCard delay={0.05}>
        <section className="pv-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-300 flex items-center justify-center shrink-0">
                <HardDrive className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[#0F172A] dark:text-white">
                  Penyimpanan Riwayat Lokal (IndexedDB)
                </h3>
                <p className="font-mono text-xs text-slate-600 dark:text-slate-400 mt-1">
                  {historyRecords.length} video tersimpan · Total {formatBytes(totalHistoryBytes)}
                </p>
              </div>
            </div>

            {historyRecords.length > 0 && (
              <div className="flex items-center gap-2">
                {!confirmClear ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="pv-btn min-h-[42px] px-3.5 py-2 text-xs font-bold bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Cache Riwayat</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        await onClearAllHistory();
                        setConfirmClear(false);
                        setClearedNotice(true);
                      }}
                      className="pv-btn min-h-[42px] px-3.5 py-2 text-xs font-bold bg-rose-600 text-white cursor-pointer"
                    >
                      Konfirmasi Hapus
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="pv-btn min-h-[42px] px-3.5 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Batal
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {clearedNotice && (
            <div className="mt-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              Riwayat video lokal berhasil dibersihkan.
            </div>
          )}
        </section>
      </AnimatedCard>

      {/* FFmpeg Engine & Android License Audit */}
      <AnimatedCard delay={0.09}>
        <AndroidFfmpegLicenseCard engineInfo={engineInfo} />
      </AnimatedCard>
    </div>
  );
}
