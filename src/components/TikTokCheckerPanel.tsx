import React, { useRef, useState } from 'react';
import {
  Search,
  ClipboardPaste,
  Loader2,
  Eye,
  Heart,
  MessageCircle,
  Bookmark,
  Share2,
  Download,
  Music2,
  Clock,
  Calendar,
  ExternalLink,
  ShieldAlert,
  Info,
  Film,
  Monitor,
  Smartphone,
  CheckCircle2,
  UserCheck,
  AlertTriangle,
  Play,
  Image as ImageIcon,
  RefreshCw,
  Gauge,
  FolderOpen,
} from 'lucide-react';
import type {
  LocalVideoFpsResult,
  TikTokCheckResult,
  TikTokQualityVariant,
  VideoSource,
} from '../types/video';
import {
  analyzeLocalVideoFps,
  checkTikTokVideo,
  validateClientTikTokUrl,
} from '../utils/tiktokChecker';
import { formatBytes, formatDuration } from '../utils/formatters';
import {
  AnimatedCard,
  AnimatedMetricValue,
  IndeterminateShimmerBar,
  SkeletonCard,
  spawnButtonRipple,
} from './MotionPrimitives';

interface TikTokCheckerPanelProps {
  activeSource?: VideoSource | null;
}

function formatMetricText(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) {
    return 'TIDAK TERSEDIA';
  }
  return new Intl.NumberFormat('id-ID').format(val);
}

function formatFpsValue(fps: number | null | undefined, rawRatio?: string | null): string {
  if (!fps || !Number.isFinite(fps) || fps <= 0) {
    return 'TIDAK TERSEDIA';
  }
  return rawRatio ? `${fps} FPS (${rawRatio})` : `${fps} FPS`;
}

function formatBps(bps: number | null | undefined): string {
  if (!bps || !Number.isFinite(bps) || bps <= 0) {
    return 'TIDAK TERSEDIA';
  }
  const kbps = bps / 1000;
  if (kbps >= 1000) {
    return `${(kbps / 1000).toFixed(2)} Mbps`;
  }
  return `${Math.round(kbps)} Kbps`;
}

function formatPublishedDate(iso: string | null | undefined, includeSeconds = false): string {
  if (!iso) return 'TIDAK TERSEDIA';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'TIDAK TERSEDIA';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
  });
}

function isSafeHttpsUrl(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function VariantSummary({
  title,
  icon: Icon,
  variant,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  variant: TikTokQualityVariant | null;
}) {
  return (
    <div className="pv-surface p-3.5">
      <div className="flex items-center gap-2 text-xs font-bold text-cyan-600 dark:text-cyan-300 mb-2">
        <Icon className="w-4 h-4 shrink-0" />
        <span>{title}</span>
      </div>

      {!variant ? (
        <p className="font-mono text-xs font-bold text-slate-400 dark:text-slate-500">
          TIDAK TERSEDIA
        </p>
      ) : (
        <div className="space-y-1.5 font-mono text-xs">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Profil Stream</span>
            <span className="font-bold text-[#0F172A] dark:text-white truncate max-w-[160px]">
              {variant.label}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Resolusi</span>
            <span className="font-bold text-[#0F172A] dark:text-white">
              {variant.resolution || 'TIDAK TERSEDIA'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">FPS</span>
            <span className="font-bold text-[#0F172A] dark:text-white">
              {variant.fps ? `${variant.fps} FPS` : 'TIDAK TERSEDIA'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Codec</span>
            <span className="font-bold text-[#0F172A] dark:text-white">
              {variant.codec || 'TIDAK TERSEDIA'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Bitrate</span>
            <span className="font-bold text-[#0F172A] dark:text-white">
              {formatBps(variant.bitrateBps)}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Ukuran</span>
            <span className="font-bold text-[#0F172A] dark:text-white">
              {variant.fileSizeBytes ? formatBytes(variant.fileSizeBytes) : 'TIDAK TERSEDIA'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export function TikTokCheckerPanel({ activeSource }: TikTokCheckerPanelProps) {
  const [urlInput, setUrlInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isRechecking, setIsRechecking] = useState(false);
  const [recheckStatusText, setRecheckStatusText] = useState<string | null>(null);
  const [recheckError, setRecheckError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [clipboardNotice, setClipboardNotice] = useState<string | null>(null);
  const [result, setResult] = useState<TikTokCheckResult | null>(null);
  const [thumbBroken, setThumbBroken] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [showEmbedPlayer, setShowEmbedPlayer] = useState(false);

  // Local Video FFprobe FPS Fallback / Inspector state
  const [isProbingLocal, setIsProbingLocal] = useState(false);
  const [localFpsError, setLocalFpsError] = useState<string | null>(null);
  const [localFpsResult, setLocalFpsResult] = useState<LocalVideoFpsResult | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const recheckInFlightRef = useRef(false);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePasteLink = async () => {
    setClipboardNotice(null);
    setErrorMsg(null);
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
      setClipboardNotice('Clipboard browser tidak tersedia. Tempel link secara manual di kolom URL.');
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setClipboardNotice('Clipboard kosong. Salin URL video TikTok terlebih dahulu.');
        return;
      }
      setUrlInput(text.trim());
    } catch {
      setClipboardNotice('Izin membaca clipboard ditolak browser. Tempel URL langsung ke kolom input.');
    }
  };

  const handleCheckVideo = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isLoading || recheckInFlightRef.current) return;
    setClipboardNotice(null);
    setErrorMsg(null);
    setRecheckError(null);
    setRecheckStatusText(null);

    const validationError = validateClientTikTokUrl(urlInput);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setThumbBroken(false);
    setAvatarBroken(false);
    setShowEmbedPlayer(false);

    try {
      const data = await checkTikTokVideo(urlInput, {
        signal: controller.signal,
        forceRefresh: false,
      });
      setResult(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setResult(null);
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menganalisis video TikTok.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleRecheckVideo = async () => {
    if (!result || isLoading || isRechecking || recheckInFlightRef.current) {
      return;
    }

    const targetUrl = result.requestedUrl || result.canonicalUrl || urlInput;
    const validationError = validateClientTikTokUrl(targetUrl);
    if (validationError) {
      setRecheckError(validationError);
      return;
    }

    recheckInFlightRef.current = true;
    setIsRechecking(true);
    setRecheckError(null);
    setRecheckStatusText('Mengambil ulang analitik, informasi kreator & video dari TikTok...');

    const controller = new AbortController();
    abortRef.current = controller;

    const progressTimer = window.setTimeout(() => {
      if (recheckInFlightRef.current) {
        setRecheckStatusText('Mendeteksi ulang avg_frame_rate, r_frame_rate, CFR/VFR & bitrate via FFprobe...');
      }
    }, 1000);

    try {
      const freshData = await checkTikTokVideo(targetUrl, {
        signal: controller.signal,
        forceRefresh: true,
      });
      setResult(freshData);
      setUrlInput(freshData.requestedUrl || targetUrl);
      setThumbBroken(false);
      setAvatarBroken(false);
      setRecheckStatusText(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setRecheckError(
        err instanceof Error
          ? `${err.message} Hasil pemeriksaan sebelumnya tetap dipertahankan.`
          : 'Pemeriksaan ulang gagal. Hasil pemeriksaan sebelumnya tetap dipertahankan.'
      );
      setRecheckStatusText(null);
    } finally {
      window.clearTimeout(progressTimer);
      recheckInFlightRef.current = false;
      setIsRechecking(false);
    }
  };

  const handleInspectLocalFile = async (file: File) => {
    if (isProbingLocal) return;
    setLocalFpsError(null);
    setIsProbingLocal(true);
    try {
      const probed = await analyzeLocalVideoFps(file);
      setLocalFpsResult(probed);
    } catch (err) {
      setLocalFpsError(
        err instanceof Error ? err.message : 'Gagal menganalisis FPS video lokal dengan FFprobe.'
      );
    } finally {
      setIsProbingLocal(false);
    }
  };

  const statCards = result
    ? [
        { label: 'Views', raw: result.analytics.views, icon: Eye, color: 'text-cyan-600 dark:text-cyan-300' },
        { label: 'Likes', raw: result.analytics.likes, icon: Heart, color: 'text-fuchsia-600 dark:text-fuchsia-400' },
        { label: 'Comments', raw: result.analytics.comments, icon: MessageCircle, color: 'text-blue-600 dark:text-blue-400' },
        { label: 'Favorites', raw: result.analytics.favorites, icon: Bookmark, color: 'text-violet-600 dark:text-violet-400' },
        { label: 'Shares', raw: result.analytics.shares, icon: Share2, color: 'text-teal-600 dark:text-teal-300' },
        { label: 'Downloads', raw: result.analytics.downloads, icon: Download, color: 'text-emerald-600 dark:text-emerald-400' },
      ]
    : [];

  return (
    <div className="space-y-6">
      <input
        ref={localFileInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,video/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleInspectLocalFile(file);
          e.target.value = '';
        }}
      />

      {/* 1. Multicolor Cyan/Blue/Magenta Header Input */}
      <AnimatedCard>
        <section className="pv-card p-5 sm:p-7 bg-gradient-to-br from-white via-cyan-50/40 to-fuchsia-50/30 dark:from-[#111827] dark:via-[#0D1A2E] dark:to-[#1B1230]">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
            <div>
              <p className="text-xs font-semibold text-cyan-600 dark:text-cyan-300">
                Analisis Metadata Publik TikTok &amp; FFprobe Stream
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-[#0F172A] dark:text-white mt-0.5 text-balance">
                TIKTOK CHECKER
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 max-w-2xl">
                Periksa analitik interaksi, detail kreator, preview embed, deteksi FPS (CFR/VFR, avg &amp; real frame rate), serta pemeriksaan ulang dengan RECHECK tanpa login atau cookie akun.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-fuchsia-600 dark:text-fuchsia-300 whitespace-nowrap">
              Cyan · Blue · Magenta
            </span>
          </div>

          <form onSubmit={handleCheckVideo} className="space-y-3">
            <label htmlFor="tiktok-url-input" className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Link Video TikTok (mendukung tiktok.com, vm.tiktok.com, vt.tiktok.com)
            </label>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="tiktok-url-input"
                type="url"
                inputMode="url"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="https://www.tiktok.com/@username/video/123456789"
                disabled={isLoading || isRechecking}
                className="flex-1 min-h-[48px] rounded-xl bg-white dark:bg-[#090E1A] border border-slate-300 dark:border-slate-700 focus:border-cyan-500 dark:focus:border-cyan-400 focus:outline-none px-3.5 py-2.5 font-mono text-xs sm:text-sm text-[#0F172A] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors"
              />

              <div className="flex gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    spawnButtonRipple(e);
                    void handlePasteLink();
                  }}
                  disabled={isLoading || isRechecking}
                  className="pv-btn bg-white dark:bg-slate-800 text-[#0F172A] dark:text-white border border-slate-300 dark:border-slate-700 hover:border-cyan-400 px-4 py-2.5 min-h-[48px] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <ClipboardPaste className="w-4 h-4 text-cyan-500 shrink-0" />
                  <span>PASTE LINK</span>
                </button>

                <button
                  type="submit"
                  disabled={isLoading || isRechecking}
                  className="pv-btn pv-btn-tiktok flex-1 sm:flex-none px-5 py-2.5 min-h-[48px] text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>MENGANALISIS...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4 shrink-0" />
                      <span>CHECK VIDEO</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {clipboardNotice && (
              <div className="rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                {clipboardNotice}
              </div>
            )}

            {/* Shimmer + Skeleton Loading State (No Fake Percentage) */}
            {isLoading && (
              <div className="space-y-4 pt-2">
                <div className="pv-surface p-4 border-cyan-400/40 space-y-2.5">
                  <div className="flex items-center gap-2.5">
                    <Loader2 className="w-4 h-4 text-cyan-500 animate-spin shrink-0" />
                    <span className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
                      Mengambil metadata publik &amp; menganalisis stream FFprobe...
                    </span>
                  </div>
                  <IndeterminateShimmerBar accent="cyan" />
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <SkeletonCard className="lg:col-span-5 h-64" />
                  <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <SkeletonCard className="h-24" />
                    <SkeletonCard className="h-24" />
                    <SkeletonCard className="h-24" />
                    <SkeletonCard className="h-24" />
                    <SkeletonCard className="h-24" />
                    <SkeletonCard className="h-24" />
                  </div>
                </div>
              </div>
            )}

            {errorMsg && !isLoading && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 p-3.5 flex items-start gap-2.5 text-sm font-medium text-rose-700 dark:text-rose-200"
              >
                <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
          </form>
        </section>
      </AnimatedCard>

      {/* 2. Results View */}
      {result && !isLoading && (
        <div className="space-y-6">
          {/* Recheck Control Bar */}
          <AnimatedCard>
            <section className="pv-card p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-display text-base sm:text-lg font-extrabold text-[#0F172A] dark:text-white">
                    Hasil Pemeriksaan Video
                  </div>
                  <div className="font-mono text-xs text-slate-600 dark:text-slate-300 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-cyan-600 dark:text-cyan-300 font-bold">
                      Terakhir diperiksa:
                    </span>
                    <span>{formatPublishedDate(result.checkedAtIso, true)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate max-w-[260px]">ID {result.videoId}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    spawnButtonRipple(e);
                    void handleRecheckVideo();
                  }}
                  disabled={isRechecking || isLoading}
                  className="pv-btn pv-btn-tiktok px-4 py-2.5 min-h-[44px] text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 shrink-0 ${isRechecking ? 'animate-spin' : ''}`} />
                  <span>{isRechecking ? 'MEMERIKSA ULANG...' : 'RECHECK'}</span>
                </button>
              </div>

              {isRechecking && (
                <div className="mt-3.5 pv-surface p-3.5 space-y-2">
                  <div className="flex items-center gap-2.5 text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                    <Loader2 className="w-4 h-4 text-cyan-500 animate-spin shrink-0" />
                    <span>
                      {recheckStatusText || 'Memperbarui data video TikTok dan deteksi stream FFprobe...'}
                    </span>
                  </div>
                  <IndeterminateShimmerBar accent="cyan" />
                </div>
              )}

              {recheckError && !isRechecking && (
                <div
                  role="alert"
                  className="mt-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 p-3 flex items-start gap-2.5 text-xs sm:text-sm font-medium text-rose-700 dark:text-rose-200"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                  <span>{recheckError}</span>
                </div>
              )}
            </section>
          </AnimatedCard>

          {result.availability === 'partial_oembed_only' && (
            <div className="pv-card p-4 border-amber-300/60 dark:border-amber-700/40 bg-amber-50/70 dark:bg-amber-950/25 flex items-start gap-3">
              <Info className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 leading-relaxed">
                TikTok hanya mengembalikan metadata oEmbed dasar untuk permintaan ini, sehingga metrik detail dan spesifikasi kualitas stream ditampilkan sebagai <strong>TIDAK TERSEDIA</strong> tanpa angka perkiraan.
              </div>
            </div>
          )}

          {/* Top Grid: Video Preview + Analytics */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Video Preview + Creator Card */}
            <AnimatedCard delay={0.04} className="lg:col-span-5 pv-card p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="font-display text-base font-extrabold text-[#0F172A] dark:text-white">
                    Video Preview
                  </h3>
                  {isSafeHttpsUrl(result.preview.embedUrl) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        spawnButtonRipple(e);
                        setShowEmbedPlayer((v) => !v);
                      }}
                      className="pv-btn min-h-[38px] px-3 py-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-cyan-400 text-xs font-bold text-[#2563EB] dark:text-[#22D3EE] flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {showEmbedPlayer ? (
                        <>
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>Thumbnail</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          <span>Putar Embed</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="relative w-full aspect-[9/12] max-h-[380px] rounded-xl bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-hidden mb-4 flex items-center justify-center">
                  {showEmbedPlayer && isSafeHttpsUrl(result.preview.embedUrl) ? (
                    <iframe
                      src={result.preview.embedUrl}
                      title={`TikTok Preview ${result.videoId}`}
                      className="w-full h-full border-0 bg-black"
                      sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
                      allow="encrypted-media"
                      loading="lazy"
                    />
                  ) : isSafeHttpsUrl(result.preview.thumbnailUrl) && !thumbBroken ? (
                    <img
                      src={result.preview.thumbnailUrl}
                      alt={`Thumbnail video ${result.videoId}`}
                      referrerPolicy="no-referrer"
                      onError={() => setThumbBroken(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="p-6 text-center flex flex-col items-center justify-center gap-2 text-slate-400">
                      <Film className="w-10 h-10 text-cyan-400" />
                      <p className="text-xs font-bold text-white">
                        Thumbnail CDN tidak dapat dimuat langsung
                      </p>
                      <p className="text-[11px] text-slate-400 max-w-xs">
                        Gunakan tombol Putar Embed atau buka video asli di TikTok.
                      </p>
                    </div>
                  )}
                </div>

                {/* Creator Identity */}
                <div className="pv-surface p-3 flex items-center gap-3 mb-4">
                  {isSafeHttpsUrl(result.analytics.creatorAvatarUrl) && !avatarBroken ? (
                    <img
                      src={result.analytics.creatorAvatarUrl}
                      alt={result.analytics.creatorName || 'Avatar kreator'}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarBroken(true)}
                      className="w-11 h-11 rounded-full object-cover border border-slate-300 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-gradient-to-br from-cyan-500 to-fuchsia-600 text-white font-display font-black text-lg flex items-center justify-center shrink-0">
                      {(result.analytics.creatorName || result.analytics.username || 'T')
                        .charAt(0)
                        .toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-display text-sm font-bold text-[#0F172A] dark:text-white truncate">
                        {result.analytics.creatorName || 'TIDAK TERSEDIA'}
                      </span>
                      {result.analytics.creatorVerified && (
                        <CheckCircle2
                          className="w-4 h-4 text-cyan-500 shrink-0"
                          aria-label="Kreator terverifikasi"
                        />
                      )}
                    </div>
                    <div className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                      {result.analytics.username ? `@${result.analytics.username}` : 'Username TIDAK TERSEDIA'}
                    </div>
                  </div>
                </div>
              </div>

              {isSafeHttpsUrl(result.preview.originalUrl) && (
                <a
                  href={result.preview.originalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pv-btn pv-btn-primary w-full px-4 py-3 min-h-[46px] text-sm font-bold flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <span>Buka Video Asli di TikTok</span>
                  <ExternalLink className="w-4 h-4 shrink-0" />
                </a>
              )}
            </AnimatedCard>

            {/* Video Analytics Cards */}
            <AnimatedCard delay={0.08} className="lg:col-span-7 pv-card p-5 sm:p-6 flex flex-col justify-between">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#0F172A] dark:text-white">
                    Video Analytics
                  </h3>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-cyan-500" />
                      <span>
                        {result.analytics.durationSec !== null
                          ? formatDuration(result.analytics.durationSec)
                          : 'TIDAK TERSEDIA'}
                      </span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-fuchsia-500" />
                      <span>{formatPublishedDate(result.analytics.publishedAtIso)}</span>
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5">
                  {statCards.map((stat) => {
                    const Icon = stat.icon;
                    const unavailable = formatMetricText(stat.raw) === 'TIDAK TERSEDIA';
                    return (
                      <div key={stat.label} className="pv-surface p-3.5">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            {stat.label}
                          </span>
                          <Icon className={`w-4 h-4 ${stat.color} shrink-0`} />
                        </div>
                        <div
                          className={`font-mono font-black tracking-tight ${
                            unavailable
                              ? 'text-xs text-slate-400 dark:text-slate-500'
                              : 'text-lg sm:text-xl text-[#0F172A] dark:text-white'
                          }`}
                        >
                          <AnimatedMetricValue value={stat.raw} />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Caption & Hashtags */}
                <div className="pv-surface p-3.5 mb-3">
                  <div className="text-xs font-bold text-[#2563EB] dark:text-[#22D3EE] mb-1.5">
                    Caption &amp; Hashtag
                  </div>
                  <p className="text-xs sm:text-sm text-[#0F172A] dark:text-slate-100 leading-relaxed whitespace-pre-line break-words">
                    {result.analytics.caption || 'TIDAK TERSEDIA'}
                  </p>
                  <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-500 dark:text-slate-400">
                    {result.analytics.hashtags.length > 0
                      ? result.analytics.hashtags.join('  ')
                      : 'Hashtag: Tidak ada / tidak tercantum'}
                  </div>
                </div>

                {/* Music / Sound */}
                <div className="pv-surface p-3.5 flex items-start gap-3">
                  <Music2 className="w-4 h-4 text-fuchsia-500 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Musik / Sound
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-white break-words mt-0.5">
                      {result.analytics.musicTitle
                        ? result.analytics.musicAuthor
                          ? `${result.analytics.musicTitle} · ${result.analytics.musicAuthor}`
                          : result.analytics.musicTitle
                        : 'TIDAK TERSEDIA'}
                    </div>
                  </div>
                </div>
              </div>
            </AnimatedCard>
          </div>

          {/* Bottom Grid: Video Information & Video Quality / FPS Detection */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Video Information */}
            <AnimatedCard delay={0.1} className="pv-card p-5 sm:p-6">
              <div className="flex items-center gap-2 mb-4">
                <UserCheck className="w-5 h-5 text-cyan-500 shrink-0" />
                <h3 className="font-display text-lg font-extrabold text-[#0F172A] dark:text-white">
                  Video Information
                </h3>
              </div>

              <div className="space-y-3 text-xs font-mono border-t border-slate-200 dark:border-slate-800 pt-3">
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Video ID</span>
                  <span className="font-bold text-[#0F172A] dark:text-white text-right break-all">
                    {result.information.videoId}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Source</span>
                  <span className="font-bold text-[#2563EB] dark:text-[#22D3EE] text-right">
                    {result.information.source}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Region</span>
                  <span className="font-bold text-[#0F172A] dark:text-white text-right">
                    {result.information.region || 'TIDAK TERSEDIA'}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Privasi Video</span>
                  <span className="font-bold text-[#0F172A] dark:text-white text-right">
                    {result.information.privacyStatus || 'TIDAK TERSEDIA'}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Pembatasan</span>
                  <span className="font-bold text-[#0F172A] dark:text-white text-right">
                    {result.information.restrictions.length > 0
                      ? result.information.restrictions.join(', ')
                      : 'Tidak ada pembatasan terdeteksi'}
                  </span>
                </div>
              </div>

              <div className="mt-4 pv-surface p-3.5">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-600 dark:text-amber-400 mb-1">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>Status Shadow Ban: {result.information.shadowBanStatus}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {result.information.shadowBanNote}
                </p>
              </div>
            </AnimatedCard>

            {/* Video Quality & Detailed FFprobe FPS Detection */}
            <AnimatedCard delay={0.12} className="pv-card p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <Film className="w-5 h-5 text-fuchsia-500 shrink-0" />
                  <h3 className="font-display text-lg font-extrabold text-[#0F172A] dark:text-white">
                    Video Quality &amp; Deteksi FPS
                  </h3>
                </div>
                {result.quality.streamProbedWithFfprobe && (
                  <span className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    FFprobe Verified
                  </span>
                )}
              </div>

              <div className="space-y-2.5 text-xs font-mono border-t border-slate-200 dark:border-slate-800 pt-3 mb-4">
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Resolusi Video</span>
                  <span className="font-bold text-[#0F172A] dark:text-white text-right">
                    {result.quality.resolution
                      ? result.quality.definition
                        ? `${result.quality.resolution} (${result.quality.definition})`
                        : result.quality.resolution
                      : 'TIDAK TERSEDIA'}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">FPS Utama</span>
                  <span className="font-bold text-[#2563EB] dark:text-[#22D3EE] text-right">
                    {formatFpsValue(result.quality.fps)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Average Frame Rate (avg_frame_rate)</span>
                  <span className="font-bold text-[#0F172A] dark:text-white text-right">
                    {formatFpsValue(result.quality.avgFps, result.quality.avgFrameRateRaw)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Real Frame Rate (r_frame_rate)</span>
                  <span className="font-bold text-[#0F172A] dark:text-white text-right">
                    {formatFpsValue(result.quality.realFps, result.quality.rFrameRateRaw)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">FPS Estimasi</span>
                  <span className="font-bold text-[#0F172A] dark:text-white text-right">
                    {formatFpsValue(result.quality.estimatedFps)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Mode Frame Rate</span>
                  <span className="font-bold text-[#0F172A] dark:text-white text-right">
                    {result.quality.frameRateMode === 'CFR'
                      ? 'Constant Frame Rate (CFR)'
                      : result.quality.frameRateMode === 'VFR'
                      ? 'Variable Frame Rate (VFR)'
                      : 'TIDAK TERSEDIA'}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Jumlah Frame</span>
                  <span className="font-bold text-[#0F172A] dark:text-white text-right">
                    {result.quality.frameCount ? formatMetricText(result.quality.frameCount) : 'TIDAK TERSEDIA'}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Codec Video</span>
                  <span className="font-bold text-[#0F172A] dark:text-white text-right">
                    {result.quality.codec || 'TIDAK TERSEDIA'}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Bitrate</span>
                  <span className="font-bold text-[#0F172A] dark:text-white text-right">
                    {formatBps(result.quality.bitrateBps)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Ukuran File</span>
                  <span className="font-bold text-[#0F172A] dark:text-white text-right">
                    {result.quality.fileSizeBytes
                      ? formatBytes(result.quality.fileSizeBytes)
                      : 'TIDAK TERSEDIA'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <VariantSummary
                  title="Kualitas Browser"
                  icon={Monitor}
                  variant={result.quality.browserQuality}
                />
                <VariantSummary
                  title="Kualitas Phone"
                  icon={Smartphone}
                  variant={result.quality.phoneQuality}
                />
              </div>
            </AnimatedCard>
          </div>

          {/* Transparent Notes */}
          <section className="pv-card p-4 sm:p-5 text-xs leading-relaxed space-y-1 text-slate-600 dark:text-slate-300">
            <div className="font-bold text-[#0F172A] dark:text-white">
              Catatan Sumber Data &amp; Integrasi API Resmi
            </div>
            {result.notes.map((note, idx) => (
              <p key={idx}>{note}</p>
            ))}
            <p className="text-slate-500 dark:text-slate-400">
              Untuk akses metrik privat (jumlah download privat, analitik For You shadow ban, atau akun privat), integrasi resmi memerlukan TikTok Display / Research API di server backend melalui variabel lingkungan.
            </p>
          </section>
        </div>
      )}

      {/* 3. Local Video FFprobe FPS Detector (Fallback / Standalone 30 FPS / 60 FPS / VFR Inspector) */}
      <AnimatedCard delay={0.08}>
        <section className="pv-card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <p className="text-xs font-semibold text-cyan-600 dark:text-cyan-300">
                FFprobe Stream Analyzer · Alternatif Lokal
              </p>
              <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#0F172A] dark:text-white mt-0.5 flex items-center gap-2">
                <Gauge className="w-5 h-5 text-[#2563EB] dark:text-[#22D3EE]" />
                <span>Deteksi FPS Video Lokal (CFR vs VFR)</span>
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
                Jika stream video dari URL TikTok dibatasi CDN atau Anda ingin memeriksa video 30 FPS, 60 FPS, maupun VFR langsung dari perangkat, pilih video lokal untuk dianalisis dengan mesin FFprobe.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 shrink-0">
              {activeSource && (
                <button
                  type="button"
                  disabled={isProbingLocal}
                  onClick={(e) => {
                    spawnButtonRipple(e);
                    void handleInspectLocalFile(activeSource.file);
                  }}
                  className="pv-btn bg-white dark:bg-slate-800 text-[#0F172A] dark:text-white border border-slate-300 dark:border-slate-700 hover:border-cyan-400 px-3.5 py-2 min-h-[42px] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Film className="w-4 h-4 text-[#2563EB] dark:text-[#22D3EE]" />
                  <span>Analisis Video Aktif</span>
                </button>
              )}

              <button
                type="button"
                disabled={isProbingLocal}
                onClick={(e) => {
                  spawnButtonRipple(e);
                  localFileInputRef.current?.click();
                }}
                className="pv-btn pv-btn-primary px-4 py-2 min-h-[42px] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {isProbingLocal ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menganalisis FFprobe...</span>
                  </>
                ) : (
                  <>
                    <FolderOpen className="w-4 h-4" />
                    <span>Pilih Video Lokal</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {isProbingLocal && (
            <div className="pv-surface p-3.5 space-y-2 mb-4">
              <div className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                Membaca avg_frame_rate, r_frame_rate, jumlah frame &amp; interval PTS via FFprobe...
              </div>
              <IndeterminateShimmerBar accent="blue" />
            </div>
          )}

          {localFpsError && (
            <div
              role="alert"
              className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 p-3 flex items-start gap-2.5 text-xs sm:text-sm font-medium text-rose-700 dark:text-rose-200"
            >
              <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <span>{localFpsError}</span>
            </div>
          )}

          {localFpsResult && !isProbingLocal && (
            <div className="pv-surface p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-display text-sm font-bold text-[#0F172A] dark:text-white truncate">
                  {localFpsResult.fileName}
                </div>
                <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  {localFpsResult.frameRateMode === 'CFR'
                    ? 'Constant Frame Rate (CFR)'
                    : localFpsResult.frameRateMode === 'VFR'
                    ? 'Variable Frame Rate (VFR)'
                    : 'TIDAK TERSEDIA'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
                <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">avg_frame_rate</div>
                  <div className="font-bold text-[#2563EB] dark:text-[#22D3EE] mt-0.5">
                    {formatFpsValue(localFpsResult.avgFps, localFpsResult.avgFrameRateRaw)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">r_frame_rate</div>
                  <div className="font-bold text-[#0F172A] dark:text-white mt-0.5">
                    {formatFpsValue(localFpsResult.realFps, localFpsResult.rFrameRateRaw)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Jumlah Frame &amp; Durasi</div>
                  <div className="font-bold text-[#0F172A] dark:text-white mt-0.5">
                    {localFpsResult.frameCount ? `${formatMetricText(localFpsResult.frameCount)} fr` : 'TIDAK TERSEDIA'}
                    {' · '}
                    {localFpsResult.durationSec ? `${localFpsResult.durationSec.toFixed(2)}s` : '—'}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Resolusi &amp; Codec</div>
                  <div className="font-bold text-[#0F172A] dark:text-white mt-0.5">
                    {localFpsResult.resolution || 'TIDAK TERSEDIA'} · {localFpsResult.codec || '—'}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </AnimatedCard>
    </div>
  );
}
