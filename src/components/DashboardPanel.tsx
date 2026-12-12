import React from 'react';
import {
  Film,
  Sparkles,
  SearchCheck,
  History,
  SplitSquareHorizontal,
  ArrowRight,
  FolderOpen,
  HardDrive,
  Cpu,
  Clapperboard,
  Settings,
} from 'lucide-react';
import type { AppTab, HistoryRecord, VideoSource } from '../types/video';
import type { FfmpegEngineInfo } from '../utils/videoCompressor';
import { formatBytes, formatDateTime, formatDuration } from '../utils/formatters';
import { AnimatedCard, AnimatedMetricValue, spawnButtonRipple } from './MotionPrimitives';

interface DashboardPanelProps {
  source: VideoSource | null;
  historyRecords: HistoryRecord[];
  engineInfo: FfmpegEngineInfo | null;
  onSelectTab: (tab: AppTab) => void;
  onPickVideoClick: () => void;
  onGenerateSample: () => void;
  isGeneratingSample: boolean;
  onPreviewRecord: (record: HistoryRecord) => void;
}

export function DashboardPanel({
  source,
  historyRecords,
  engineInfo,
  onSelectTab,
  onPickVideoClick,
  onGenerateSample,
  isGeneratingSample,
  onPreviewRecord,
}: DashboardPanelProps) {
  const totalSavedBytes = historyRecords.reduce((acc, rec) => {
    const diff = rec.originalSize - rec.compressedSize;
    return acc + (diff > 0 ? diff : 0);
  }, 0);

  const featureCards: Array<{
    tab: AppTab;
    title: string;
    subtitle: string;
    meta: string;
    icon: React.ComponentType<{ className?: string }>;
    gradient: string;
    ringHover: string;
    iconColor: string;
  }> = [
    {
      tab: 'compressor',
      title: 'Kompresor Video',
      subtitle: 'Kompres MP4 480p–4K dengan H.264/H.265, custom bitrate 500 Kbps–50 Mbps, dan audio AAC.',
      meta: 'Electric Blue · FFmpeg MP4',
      icon: Film,
      gradient: 'from-blue-600/15 via-blue-500/5 to-transparent dark:from-blue-500/20 dark:via-blue-950/30',
      ringHover: 'hover:border-blue-400/50 dark:hover:border-blue-400/40',
      iconColor: 'bg-blue-600 text-white shadow-blue-500/30',
    },
    {
      tab: 'enhancer',
      title: 'Video Enhancer',
      subtitle: '5 preset FFmpeg (Smooth 30 FPS, Full HD 60 FPS, High, Ultra 40 Mbps, Cinematic 24 FPS).',
      meta: 'Violet & Blue · 5 Preset Lokal',
      icon: Sparkles,
      gradient: 'from-violet-600/15 via-blue-500/5 to-transparent dark:from-violet-500/20 dark:via-indigo-950/30',
      ringHover: 'hover:border-violet-400/50 dark:hover:border-violet-400/40',
      iconColor: 'bg-gradient-to-br from-violet-600 to-blue-600 text-white shadow-violet-500/30',
    },
    {
      tab: 'tiktok',
      title: 'TikTok Checker & FPS',
      subtitle: 'Analitik interaksi, info kreator, preview, tombol RECHECK, dan deteksi FFprobe CFR/VFR.',
      meta: 'Cyan & Magenta · Metadata & FFprobe',
      icon: SearchCheck,
      gradient: 'from-cyan-500/15 via-fuchsia-500/5 to-transparent dark:from-cyan-500/20 dark:via-fuchsia-950/25',
      ringHover: 'hover:border-cyan-400/50 dark:hover:border-cyan-400/40',
      iconColor: 'bg-gradient-to-br from-cyan-500 via-blue-600 to-fuchsia-600 text-white shadow-cyan-500/30',
    },
    {
      tab: 'history',
      title: 'Riwayat & Preview',
      subtitle: 'Bandingkan sebelum-sesudah secara sinkron dan unduh ulang file MP4 tersimpan.',
      meta: 'Teal & Blue · IndexedDB Lokal',
      icon: History,
      gradient: 'from-teal-500/15 via-blue-500/5 to-transparent dark:from-teal-500/20 dark:via-slate-900/40',
      ringHover: 'hover:border-teal-400/50 dark:hover:border-teal-400/40',
      iconColor: 'bg-gradient-to-br from-teal-500 to-blue-600 text-white shadow-teal-500/30',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Hero Workspace Card — Blue & Cyan Identity */}
      <AnimatedCard>
        <section className="pv-card relative overflow-hidden p-5 sm:p-8 bg-gradient-to-br from-white via-blue-50/50 to-cyan-50/70 dark:from-[#111827] dark:via-[#0F1B33] dark:to-[#0C192C]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-8">
              <p className="text-xs font-semibold text-[#2563EB] dark:text-[#22D3EE] mb-2">
                Studio Pemrosesan Video &amp; Analitik TikTok
              </p>
              <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-black tracking-tight text-[#0F172A] dark:text-white leading-[1.1] text-balance">
                PATCH VIDEO Studio
              </h1>
              <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
                Kompres ukuran video MP4 dengan presisi bitrate FFmpeg, tingkatkan kelancaran frame dengan 5 preset Video Enhancer, serta analisis metadata dan FPS TikTok secara langsung.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={(e) => {
                    spawnButtonRipple(e);
                    onPickVideoClick();
                  }}
                  className="pv-btn pv-btn-primary px-5 py-3 min-h-[46px] text-sm font-bold flex items-center gap-2 cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4 shrink-0" />
                  <span>{source ? 'Ganti Video Galeri' : 'Pilih Video dari Galeri'}</span>
                </button>

                <button
                  type="button"
                  disabled={isGeneratingSample}
                  onClick={(e) => {
                    spawnButtonRipple(e);
                    onGenerateSample();
                  }}
                  className="pv-btn px-4 py-3 min-h-[46px] text-sm font-semibold bg-white/90 dark:bg-slate-800/90 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-cyan-400 flex items-center gap-2 cursor-pointer"
                >
                  <Clapperboard className="w-4 h-4 text-[#2563EB] dark:text-[#22D3EE] shrink-0" />
                  <span>{isGeneratingSample ? 'Membuat Sampel...' : 'Buat Video Sampel'}</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    spawnButtonRipple(e);
                    onSelectTab('settings');
                  }}
                  className="pv-btn px-4 py-3 min-h-[46px] text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                >
                  <Settings className="w-4 h-4 shrink-0" />
                  <span>Tema &amp; Settings</span>
                </button>
              </div>
            </div>

            {/* Active Source Summary Panel */}
            <div className="lg:col-span-4 pv-surface p-4 sm:p-5 bg-white/85 dark:bg-[#090E1A]/75">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                Video Aktif Saat Ini
              </div>
              {source ? (
                <div className="space-y-2.5">
                  <div className="font-display text-sm font-bold text-[#0F172A] dark:text-white truncate">
                    {source.name}
                  </div>
                  <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                    <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800/80">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Resolusi</div>
                      <div className="font-bold text-[#0F172A] dark:text-white">
                        {source.width}×{source.height}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800/80">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Ukuran</div>
                      <div className="font-bold text-[#0F172A] dark:text-white">
                        {formatBytes(source.size)}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        spawnButtonRipple(e);
                        onSelectTab('compressor');
                      }}
                      className="pv-btn flex-1 py-2 px-3 min-h-[40px] text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 cursor-pointer"
                    >
                      Kompres
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        spawnButtonRipple(e);
                        onSelectTab('enhancer');
                      }}
                      className="pv-btn flex-1 py-2 px-3 min-h-[40px] text-xs font-bold bg-violet-600 text-white hover:bg-violet-700 cursor-pointer"
                    >
                      Enhance
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Belum ada video dipilih. Ketuk tombol Pilih Video dari Galeri atau langsung buka TikTok Checker.
                </p>
              )}
            </div>
          </div>
        </section>
      </AnimatedCard>

      {/* Colored Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <AnimatedCard delay={0.03} className="pv-card p-4 bg-gradient-to-br from-blue-50/80 to-white dark:from-blue-950/35 dark:to-[#111827]">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-blue-700 dark:text-blue-300">
            <span>Video Diproses</span>
            <Film className="w-4 h-4 shrink-0" />
          </div>
          <div className="mt-2 font-mono text-2xl font-black text-[#0F172A] dark:text-white">
            <AnimatedMetricValue value={historyRecords.length} unavailableLabel="0" />
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tersimpan di IndexedDB lokal
          </div>
        </AnimatedCard>

        <AnimatedCard delay={0.06} className="pv-card p-4 bg-gradient-to-br from-cyan-50/80 to-white dark:from-cyan-950/30 dark:to-[#111827]">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-cyan-700 dark:text-cyan-300">
            <span>Ruang Dihemat</span>
            <HardDrive className="w-4 h-4 shrink-0" />
          </div>
          <div className="mt-2 font-mono text-2xl font-black text-[#0F172A] dark:text-white">
            {formatBytes(totalSavedBytes)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Akumulasi pengurangan ukuran MP4
          </div>
        </AnimatedCard>

        <AnimatedCard delay={0.09} className="pv-card p-4 bg-gradient-to-br from-violet-50/80 to-white dark:from-violet-950/30 dark:to-[#111827]">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-violet-700 dark:text-violet-300">
            <span>Mesin FFmpeg</span>
            <Cpu className="w-4 h-4 shrink-0" />
          </div>
          <div className="mt-2 font-mono text-base font-bold text-[#0F172A] dark:text-white truncate">
            {engineInfo?.available ? engineInfo.engineVersion.replace(/^ffmpeg version\s+/i, 'FFmpeg ') : 'FFmpeg Native'}
          </div>
          <div className="mt-1 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
            {engineInfo?.available ? 'Siap · H.264 & H.265' : 'Memeriksa engine...'}
          </div>
        </AnimatedCard>

        <AnimatedCard delay={0.12} className="pv-card p-4 bg-gradient-to-br from-fuchsia-50/70 to-white dark:from-fuchsia-950/25 dark:to-[#111827]">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-fuchsia-700 dark:text-fuchsia-300">
            <span>Preview &amp; Inspeksi</span>
            <SplitSquareHorizontal className="w-4 h-4 shrink-0" />
          </div>
          <div className="mt-2 font-display text-base font-bold text-[#0F172A] dark:text-white">
            Sebelum &amp; Sesudah
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('preview')}
            className="mt-1.5 text-xs font-semibold text-[#2563EB] dark:text-[#22D3EE] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Buka Mode Pembanding</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </AnimatedCard>
      </div>

      {/* Feature Identity Launcher Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {featureCards.map((card, i) => {
          const Icon = card.icon;
          return (
            <AnimatedCard key={card.tab} delay={0.04 * (i + 1)}>
              <button
                type="button"
                onClick={(e) => {
                  spawnButtonRipple(e);
                  onSelectTab(card.tab);
                }}
                className={`pv-card pv-btn w-full p-5 text-left bg-gradient-to-br ${card.gradient} ${card.ringHover} flex items-start gap-4 cursor-pointer active:scale-[0.99]`}
              >
                <div className={`w-12 h-12 rounded-2xl ${card.iconColor} shadow-lg flex items-center justify-center shrink-0`}>
                  <Icon className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
                      {card.title}
                    </h2>
                    <ArrowRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                  </div>
                  <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {card.subtitle}
                  </p>
                  <div className="mt-2.5 text-xs font-mono text-slate-500 dark:text-slate-400">
                    {card.meta}
                  </div>
                </div>
              </button>
            </AnimatedCard>
          );
        })}
      </section>

      {/* Recent Processing Activity */}
      <AnimatedCard delay={0.16}>
        <section className="pv-card p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
                Aktivitas Pemrosesan Terbaru
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ketuk item untuk membandingkan video sebelum dan sesudah
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('history')}
              className="text-xs font-semibold text-[#2563EB] dark:text-[#22D3EE] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Lihat Semua ({historyRecords.length})
            </button>
          </div>

          {historyRecords.length === 0 ? (
            <div className="pv-surface p-6 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Belum ada video yang diproses. Hasil kompresor MP4 dan Video Enhancer Anda akan tersimpan otomatis di sini.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {historyRecords.slice(0, 3).map((rec) => (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => onPreviewRecord(rec)}
                  className="pv-surface pv-btn p-3.5 text-left hover:border-teal-400/60 dark:hover:border-cyan-400/40 cursor-pointer"
                >
                  <div className="font-display text-sm font-bold text-[#0F172A] dark:text-white truncate">
                    {rec.compressedName}
                  </div>
                  <div className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {rec.jobType === 'enhance'
                      ? `${rec.enhancePresetLabel || 'Enhancer'} · ${rec.fps || 30} FPS`
                      : `${rec.resolution} · ${rec.codec ? rec.codec.toUpperCase() : 'MP4'}`}
                    {' · '}
                    {formatBytes(rec.compressedSize)}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-400 dark:text-slate-500">
                    {formatDuration(rec.duration)} · {formatDateTime(rec.createdAt)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </AnimatedCard>
    </div>
  );
}
