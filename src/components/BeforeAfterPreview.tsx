import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Download,
  SplitSquareHorizontal,
  Columns2,
  ArrowLeftRight,
  Film,
} from 'lucide-react';
import { calcReductionPercent, formatBytes, formatDuration } from '../utils/formatters';
import { spawnButtonRipple } from './MotionPrimitives';

export interface PreviewPair {
  title: string;
  beforeUrl?: string;
  beforeSize?: number;
  beforeWidth?: number;
  beforeHeight?: number;
  afterUrl: string;
  afterName: string;
  afterSize: number;
  afterWidth: number;
  afterHeight: number;
  duration: number;
}

interface BeforeAfterPreviewProps {
  pair: PreviewPair | null;
  onGoToCompressor: () => void;
  onDownload: (url: string, fileName: string) => void;
}

type CompareMode = 'split' | 'side' | 'toggle';

export function BeforeAfterPreview({
  pair,
  onGoToCompressor,
  onDownload,
}: BeforeAfterPreviewProps) {
  const [mode, setMode] = useState<CompareMode>('split');
  const [splitPercent, setSplitPercent] = useState(50);
  const [activeToggle, setActiveToggle] = useState<'before' | 'after'>('after');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const beforeRef = useRef<HTMLVideoElement | null>(null);
  const afterRef = useRef<HTMLVideoElement | null>(null);

  const hasBefore = Boolean(pair?.beforeUrl);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(pair?.duration ?? 0);
    setSplitPercent(50);
    if (!hasBefore) {
      setMode('toggle');
      setActiveToggle('after');
    }
  }, [pair?.afterUrl, pair?.beforeUrl, pair?.duration, hasBefore]);

  useEffect(() => {
    if (beforeRef.current) beforeRef.current.muted = isMuted;
    if (afterRef.current) afterRef.current.muted = isMuted;
  }, [isMuted, mode]);

  const handleTogglePlay = async () => {
    const a = afterRef.current;
    const b = beforeRef.current;
    if (!a) return;

    if (isPlaying) {
      a.pause();
      b?.pause();
      setIsPlaying(false);
    } else {
      if (b && hasBefore) {
        b.currentTime = a.currentTime;
      }
      await Promise.all([a.play().catch(() => {}), b ? b.play().catch(() => {}) : Promise.resolve()]);
      setIsPlaying(true);
    }
  };

  const handleRestart = async () => {
    const a = afterRef.current;
    const b = beforeRef.current;
    if (!a) return;
    a.currentTime = 0;
    if (b) b.currentTime = 0;
    setCurrentTime(0);
    if (!isPlaying) {
      await Promise.all([a.play().catch(() => {}), b ? b.play().catch(() => {}) : Promise.resolve()]);
      setIsPlaying(true);
    }
  };

  const handleSeek = (time: number) => {
    const a = afterRef.current;
    const b = beforeRef.current;
    if (a) a.currentTime = time;
    if (b) b.currentTime = time;
    setCurrentTime(time);
  };

  if (!pair) {
    return (
      <section className="pv-card p-6 sm:p-10 text-center">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#7C3AED] text-white shadow-lg shadow-blue-500/25 flex items-center justify-center">
          <SplitSquareHorizontal className="w-8 h-8" />
        </div>
        <h2 className="font-display text-2xl font-extrabold text-[#0F172A] dark:text-white mb-2">
          Preview Sebelum &amp; Sesudah
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto mb-6">
          Belum ada hasil pemrosesan yang aktif. Pilih video dari galeri lalu jalankan Kompresor atau Video Enhancer untuk membandingkan kualitas secara berdampingan.
        </p>
        <button
          type="button"
          onClick={(e) => {
            spawnButtonRipple(e);
            onGoToCompressor();
          }}
          className="pv-btn pv-btn-primary px-5 py-3 min-h-[46px] text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <Film className="w-4 h-4" />
          <span>Buka Kompresor Video</span>
        </button>
      </section>
    );
  }

  const reduction =
    pair.beforeSize && pair.beforeSize > 0
      ? calcReductionPercent(pair.beforeSize, pair.afterSize)
      : null;

  return (
    <section className="pv-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <p className="text-xs font-semibold text-[#2563EB] dark:text-[#22D3EE]">
            Inspeksi Kualitas Visual · Lokal
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F172A] dark:text-white mt-0.5">
            Preview Sebelum &amp; Sesudah
          </h2>
        </div>

        <button
          type="button"
          onClick={(e) => {
            spawnButtonRipple(e);
            onDownload(pair.afterUrl, pair.afterName);
          }}
          className="pv-btn pv-btn-primary px-4 py-2.5 min-h-[44px] text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Unduh Hasil</span>
        </button>
      </div>

      {hasBefore ? (
        <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 mb-4">
          <button
            type="button"
            onClick={() => setMode('split')}
            className={`min-h-[42px] rounded-lg px-3 py-2 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              mode === 'split'
                ? 'bg-white dark:bg-slate-800 text-[#2563EB] dark:text-[#22D3EE] shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <SplitSquareHorizontal className="w-4 h-4 shrink-0" />
            <span>Slider Split</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('side')}
            className={`min-h-[42px] rounded-lg px-3 py-2 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              mode === 'side'
                ? 'bg-white dark:bg-slate-800 text-[#2563EB] dark:text-[#22D3EE] shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Columns2 className="w-4 h-4 shrink-0" />
            <span>Berdampingan</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('toggle')}
            className={`min-h-[42px] rounded-lg px-3 py-2 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              mode === 'toggle'
                ? 'bg-white dark:bg-slate-800 text-[#2563EB] dark:text-[#22D3EE] shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ArrowLeftRight className="w-4 h-4 shrink-0" />
            <span>Saklar A/B</span>
          </button>
        </div>
      ) : (
        <div className="mb-4 rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/40 px-3.5 py-2.5 text-xs font-medium text-blue-800 dark:text-blue-200">
          Menampilkan video hasil tersimpan dari riwayat (file asli berukuran besar tidak disimpan penuh di cache riwayat).
        </div>
      )}

      {mode === 'split' && hasBefore ? (
        <div
          data-no-swipe="true"
          className="relative w-full aspect-video rounded-xl bg-black border border-slate-200 dark:border-slate-800 overflow-hidden select-none"
        >
          <video
            ref={afterRef}
            src={pair.afterUrl}
            playsInline
            muted={isMuted}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onLoadedMetadata={(e) => {
              if (e.currentTarget.duration) setDuration(e.currentTarget.duration);
            }}
            onEnded={() => setIsPlaying(false)}
            className="absolute inset-0 w-full h-full object-contain bg-black"
          />

          <div
            className="absolute inset-0 overflow-hidden"
            style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
          >
            <video
              ref={beforeRef}
              src={pair.beforeUrl}
              playsInline
              muted={isMuted}
              className="w-full h-full object-contain bg-black"
            />
          </div>

          <span className="absolute top-3 left-3 rounded-md bg-slate-900/85 text-white font-mono text-[11px] font-bold px-2.5 py-1 pointer-events-none backdrop-blur-xs">
            SEBELUM
          </span>
          <span className="absolute top-3 right-3 rounded-md bg-[#2563EB]/90 text-white font-mono text-[11px] font-bold px-2.5 py-1 pointer-events-none backdrop-blur-xs">
            SESUDAH
          </span>

          <div
            className="absolute top-0 bottom-0 w-0.5 bg-cyan-400 pointer-events-none"
            style={{ left: `calc(${splitPercent}% - 1px)` }}
          >
            <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 left-1/2 w-9 h-9 rounded-full bg-[#2563EB] text-white border-2 border-white shadow-lg flex items-center justify-center">
              <ArrowLeftRight className="w-4 h-4" />
            </div>
          </div>

          <input
            type="range"
            min={0}
            max={100}
            value={splitPercent}
            aria-label="Geser pembanding sebelum dan sesudah"
            onChange={(e) => setSplitPercent(Number(e.target.value))}
            className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10"
          />
        </div>
      ) : mode === 'side' && hasBefore ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-black overflow-hidden">
            <div className="bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 py-1.5 flex items-center justify-between text-xs font-mono font-bold text-[#0F172A] dark:text-slate-200">
              <span>SEBELUM (ASLI)</span>
              <span>{pair.beforeWidth}×{pair.beforeHeight}</span>
            </div>
            <video
              ref={beforeRef}
              src={pair.beforeUrl}
              playsInline
              muted={isMuted}
              className="w-full aspect-video object-contain bg-black"
            />
          </div>

          <div className="rounded-xl border border-blue-500/30 bg-black overflow-hidden">
            <div className="bg-blue-50 dark:bg-blue-950/60 border-b border-blue-200 dark:border-blue-800/60 px-3 py-1.5 flex items-center justify-between text-xs font-mono font-bold text-[#2563EB] dark:text-[#22D3EE]">
              <span>SESUDAH (HASIL)</span>
              <span>{pair.afterWidth}×{pair.afterHeight}</span>
            </div>
            <video
              ref={afterRef}
              src={pair.afterUrl}
              playsInline
              muted={isMuted}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => {
                if (e.currentTarget.duration) setDuration(e.currentTarget.duration);
              }}
              onEnded={() => setIsPlaying(false)}
              className="w-full aspect-video object-contain bg-black"
            />
          </div>
        </div>
      ) : (
        <div>
          {hasBefore && (
            <div className="grid grid-cols-2 gap-2 mb-3">
              <button
                type="button"
                onClick={() => setActiveToggle('before')}
                className={`pv-btn min-h-[44px] border font-display text-sm font-bold cursor-pointer ${
                  activeToggle === 'before'
                    ? 'bg-slate-900 dark:bg-slate-700 text-white border-transparent'
                    : 'bg-slate-50 dark:bg-slate-900 text-[#0F172A] dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                Tampilkan Sebelum (Asli)
              </button>
              <button
                type="button"
                onClick={() => setActiveToggle('after')}
                className={`pv-btn min-h-[44px] border font-display text-sm font-bold cursor-pointer ${
                  activeToggle === 'after'
                    ? 'bg-[#2563EB] text-white border-transparent'
                    : 'bg-slate-50 dark:bg-slate-900 text-[#0F172A] dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                Tampilkan Sesudah (Hasil)
              </button>
            </div>
          )}

          <div className="relative w-full aspect-video rounded-xl bg-black border border-slate-200 dark:border-slate-800 overflow-hidden">
            {hasBefore && (
              <video
                ref={beforeRef}
                src={pair.beforeUrl}
                playsInline
                muted={isMuted}
                className={`absolute inset-0 w-full h-full object-contain ${
                  activeToggle === 'before' ? 'opacity-100 z-10' : 'opacity-0 pointer-events-none'
                }`}
              />
            )}
            <video
              ref={afterRef}
              src={pair.afterUrl}
              playsInline
              muted={isMuted}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => {
                if (e.currentTarget.duration) setDuration(e.currentTarget.duration);
              }}
              onEnded={() => setIsPlaying(false)}
              className={`absolute inset-0 w-full h-full object-contain ${
                activeToggle === 'after' || !hasBefore
                  ? 'opacity-100 z-10'
                  : 'opacity-0 pointer-events-none'
              }`}
            />
            <span
              className={`absolute top-3 left-3 z-20 rounded-md font-mono text-[11px] font-bold px-2.5 py-1 backdrop-blur-xs ${
                activeToggle === 'before' && hasBefore
                  ? 'bg-slate-900/85 text-white'
                  : 'bg-[#2563EB]/90 text-white'
              }`}
            >
              {activeToggle === 'before' && hasBefore ? 'SEBELUM (ASLI)' : 'SESUDAH (HASIL)'}
            </span>
          </div>
        </div>
      )}

      {/* Synced Playback Controls */}
      <div
        data-no-swipe="true"
        className="mt-4 pv-surface p-3.5 flex flex-wrap items-center gap-3"
      >
        <button
          type="button"
          onClick={(e) => {
            spawnButtonRipple(e);
            handleTogglePlay();
          }}
          className="pv-btn pv-btn-primary px-4 py-2 min-h-[44px] font-display text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          <span>{isPlaying ? 'Jeda' : 'Putar'}</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            spawnButtonRipple(e);
            handleRestart();
          }}
          aria-label="Ulangi dari awal"
          className="pv-btn bg-white dark:bg-slate-800 text-[#0F172A] dark:text-white border border-slate-200 dark:border-slate-700 p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={(e) => {
            spawnButtonRipple(e);
            setIsMuted((m) => !m);
          }}
          aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
          className="pv-btn bg-white dark:bg-slate-800 text-[#0F172A] dark:text-white border border-slate-200 dark:border-slate-700 p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
        >
          {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>

        <div className="flex-1 min-w-[140px] flex items-center gap-2.5">
          <input
            type="range"
            min={0}
            max={Math.max(0.1, duration)}
            step={0.05}
            value={Math.min(currentTime, duration || 0.1)}
            aria-label="Posisi waktu video"
            onChange={(e) => handleSeek(Number(e.target.value))}
            className="w-full accent-[#2563EB] cursor-pointer"
          />
          <span className="font-mono text-xs font-bold text-[#0F172A] dark:text-slate-200 whitespace-nowrap">
            {formatDuration(currentTime)} / {formatDuration(duration)}
          </span>
        </div>
      </div>

      {/* Metrics Comparison Footer */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        {pair.beforeSize !== undefined && (
          <div className="pv-surface p-3.5">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Video Asli</div>
            <div className="font-mono text-sm font-bold text-[#0F172A] dark:text-white mt-0.5">
              {pair.beforeWidth}×{pair.beforeHeight} · {formatBytes(pair.beforeSize)}
            </div>
          </div>
        )}

        <div className="rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/35 p-3.5">
          <div className="text-[11px] font-semibold text-[#2563EB] dark:text-[#22D3EE]">Hasil MP4</div>
          <div className="font-mono text-sm font-extrabold text-[#0F172A] dark:text-white mt-0.5">
            {pair.afterWidth}×{pair.afterHeight} · {formatBytes(pair.afterSize)}
          </div>
        </div>

        {reduction !== null && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/35 p-3.5">
            <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">Selisih Ukuran</div>
            <div className="font-mono text-sm font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5">
              {reduction >= 0 ? `Berkurang ${reduction}%` : `Bertambah ${Math.abs(reduction)}%`}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
