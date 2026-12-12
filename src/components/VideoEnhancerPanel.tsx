import React from 'react';
import {
  Zap,
  XCircle,
  Loader2,
  CheckCircle2,
  Download,
  Share2,
  SplitSquareHorizontal,
  Film,
  Volume2,
  AlertTriangle,
} from 'lucide-react';
import type { EnhancePresetId, EnhanceResult, VideoSource } from '../types/video';
import type { CompressionProgress } from '../utils/videoCompressor';
import {
  ENHANCE_PRESET_LIST,
  calcReductionPercent,
  formatBitrate,
  formatBytes,
  formatDuration,
} from '../utils/formatters';
import { GalleryPicker } from './GalleryPicker';
import { IndeterminateShimmerBar, spawnButtonRipple } from './MotionPrimitives';

interface VideoEnhancerPanelProps {
  source: VideoSource | null;
  isReadingMeta: boolean;
  isGeneratingSample: boolean;
  galleryError: string | null;
  onFileSelected: (file: File) => void;
  onGenerateSample: () => void;
  onOpenGallery: () => void;
  selectedPreset: EnhancePresetId;
  onSelectPreset: (id: EnhancePresetId) => void;
  isEnhancing: boolean;
  progress: CompressionProgress | null;
  result: EnhanceResult | null;
  errorMsg: string | null;
  onStartEnhance: () => void;
  onCancelEnhance: () => void;
  onOpenPreview: () => void;
  onSaveMp4ToGallery: () => void;
  onShareMp4?: () => void;
  canNativeShare: boolean;
  saveFeedback: string | null;
}

export function VideoEnhancerPanel({
  source,
  isReadingMeta,
  isGeneratingSample,
  galleryError,
  onFileSelected,
  onGenerateSample,
  onOpenGallery,
  selectedPreset,
  onSelectPreset,
  isEnhancing,
  progress,
  result,
  errorMsg,
  onStartEnhance,
  onCancelEnhance,
  onOpenPreview,
  onSaveMp4ToGallery,
  onShareMp4,
  canNativeShare,
  saveFeedback,
}: VideoEnhancerPanelProps) {
  const activeSpec =
    ENHANCE_PRESET_LIST.find((p) => p.id === selectedPreset) ?? ENHANCE_PRESET_LIST[0];

  const previewCommand = `ffmpeg -hwaccel auto -y -itsscale 2 -i input -vf fps=${activeSpec.fps} -c:v libx264 -b:v ${activeSpec.videoBitrateKbps}k -maxrate ${activeSpec.maxrateKbps}k -bufsize ${activeSpec.bufsizeKbps}k -preset ${activeSpec.ffmpegPreset} -pix_fmt yuv420p -vsync cfr -af atempo=0.5 -c:a aac -b:a 192k -ar 48000 -movflags +faststart output.mp4`;

  const sizeDiffPercent =
    source && result ? calcReductionPercent(source.size, result.size) : 0;

  const phaseLabel =
    progress?.phase === 'uploading'
      ? 'Mengunggah video ke mesin FFmpeg...'
      : progress?.phase === 'probing'
      ? 'Memeriksa codec video & audio (FFprobe)...'
      : progress?.phase === 'verifying'
      ? 'Memverifikasi file MP4 & menyimpan hasil...'
      : `FFmpeg Enhancer · ${activeSpec.label} (${activeSpec.fps} FPS)`;

  const showIndeterminatePhase =
    progress?.phase === 'probing' || progress?.phase === 'verifying';

  const audioStrategyLabel =
    result?.audioStrategy === 'copy'
      ? 'Audio disalin langsung (-c:a copy)'
      : result?.audioStrategy === 'transcoded_aac'
      ? 'Audio disinkronkan (atempo=0.5 · AAC 192 Kbps 48 kHz)'
      : 'Video tanpa track audio (-an)';

  return (
    <div className="space-y-6">
      <GalleryPicker
        source={source}
        isReadingMeta={isReadingMeta}
        isGeneratingSample={isGeneratingSample}
        errorMsg={galleryError}
        onFileSelected={onFileSelected}
        onGenerateSample={onGenerateSample}
        onOpenGallery={onOpenGallery}
      />

      {source && (
        <section className="pv-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <p className="text-xs font-semibold text-violet-600 dark:text-violet-400">
                Pratinjau Sumber
              </p>
              <h3 className="font-display text-lg sm:text-xl font-bold text-[#0F172A] dark:text-white">
                Preview Video Sebelum Diproses
              </h3>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
              {source.width}×{source.height} · {formatBytes(source.size)}
            </span>
          </div>

          <div className="w-full aspect-video rounded-xl bg-black border border-slate-200 dark:border-slate-800 overflow-hidden">
            <video
              key={source.objectUrl}
              src={source.objectUrl}
              controls
              playsInline
              preload="metadata"
              className="w-full h-full object-contain bg-black"
            />
          </div>
        </section>
      )}

      {/* Preset Video Enhancer Berbasis FFmpeg — Violet & Blue Identity */}
      <section className="pv-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <p className="text-xs font-semibold text-violet-600 dark:text-violet-400">
              Mesin Utama FFmpeg · H.264 MP4
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F172A] dark:text-white mt-0.5">
              VIDEO ENHANCER
            </h2>
          </div>
          <span className="font-mono text-xs font-semibold text-violet-600 dark:text-violet-300 whitespace-nowrap">
            Violet &amp; Blue · 5 Preset Lokal
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-5">
          {ENHANCE_PRESET_LIST.map((preset, idx) => {
            const active = selectedPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={isEnhancing}
                onClick={(e) => {
                  spawnButtonRipple(e);
                  onSelectPreset(preset.id);
                }}
                className={`pv-btn p-4 border text-left cursor-pointer ${
                  active
                    ? 'bg-gradient-to-br from-violet-600 to-blue-600 text-white border-transparent shadow-lg shadow-violet-500/25'
                    : 'bg-slate-50 dark:bg-[#0B1220] text-[#0F172A] dark:text-slate-100 border-slate-200 dark:border-slate-800 hover:border-violet-400 dark:hover:border-violet-500/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-display text-base font-bold">
                    0{idx + 1}. {preset.label}
                  </span>
                  <span
                    className={`font-mono text-[11px] font-bold shrink-0 ${
                      active ? 'text-cyan-200' : 'text-violet-600 dark:text-violet-400'
                    }`}
                  >
                    {preset.fps} FPS
                  </span>
                </div>
                <div
                  className={`font-mono text-xs font-semibold mb-1.5 ${
                    active ? 'text-blue-100' : 'text-[#2563EB] dark:text-cyan-300'
                  }`}
                >
                  H.264 · {formatBitrate(preset.videoBitrateKbps)} · {preset.ffmpegPreset}
                </div>
                <p
                  className={`text-xs leading-snug ${
                    active ? 'text-violet-100' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {preset.summary}
                </p>
              </button>
            );
          })}
        </div>

        <div className="mb-5 pv-surface p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span className="text-xs font-bold text-[#0F172A] dark:text-slate-200">
              Konfigurasi FFmpeg Aktif ({activeSpec.label})
            </span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              CFR + Audio AAC 192k (atempo=0.5)
            </span>
          </div>
          <div className="rounded-xl bg-slate-900 dark:bg-[#090E1A] text-violet-300 p-2.5 font-mono text-[11px] overflow-x-auto whitespace-nowrap">
            {previewCommand}
          </div>
        </div>

        {!isEnhancing ? (
          <button
            type="button"
            disabled={!source}
            onClick={(e) => {
              spawnButtonRipple(e);
              onStartEnhance();
            }}
            className="pv-btn pv-btn-violet w-full px-6 py-4 min-h-[52px] text-sm sm:text-base font-extrabold flex items-center justify-center gap-2.5 cursor-pointer"
          >
            <Zap className="w-5 h-5 shrink-0" />
            <span>
              {source
                ? `Proses Video Enhancer (${activeSpec.label})`
                : 'Pilih Video dari Galeri Terlebih Dahulu'}
            </span>
          </button>
        ) : (
          <div className="rounded-2xl border border-violet-500/30 bg-slate-900 dark:bg-[#090E1A] text-white p-4 sm:p-5 shadow-lg shadow-violet-500/10">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2.5 font-display font-bold text-xs sm:text-sm min-w-0">
                <Loader2 className="w-4 h-4 text-violet-400 animate-spin shrink-0" />
                <span className="truncate">{phaseLabel}</span>
              </div>
              {!showIndeterminatePhase && (
                <span className="font-mono text-base font-extrabold text-cyan-300 shrink-0">
                  {progress?.percent ?? 0}%
                </span>
              )}
            </div>

            {showIndeterminatePhase ? (
              <div className="mb-3">
                <IndeterminateShimmerBar accent="violet" />
              </div>
            ) : (
              <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden mb-3">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 to-blue-500 transition-all duration-150"
                  style={{ width: `${progress?.percent ?? 0}%` }}
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-slate-300">
              <span>
                {formatDuration(progress?.currentTimeSec ?? 0)} /{' '}
                {formatDuration(progress?.durationSec ?? source?.duration ?? 0)} · Speed{' '}
                {progress?.speed || '—'} · {((progress?.elapsedMs ?? 0) / 1000).toFixed(1)} dtk
              </span>
              <button
                type="button"
                onClick={(e) => {
                  spawnButtonRipple(e);
                  onCancelEnhance();
                }}
                className="pv-btn bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 px-3.5 py-1.5 min-h-[40px] font-sans font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-4 h-4" />
                <span>Batal</span>
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 p-3.5 flex items-start gap-2.5 text-sm font-medium text-rose-700 dark:text-rose-200"
          >
            <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {result && source && !isEnhancing && (
          <div className="mt-6 rounded-2xl border border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/25 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
              <div className="flex items-center gap-2 font-display text-lg font-extrabold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                <span>Video Enhancer Selesai ({result.presetLabel})</span>
              </div>
              <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">
                {sizeDiffPercent >= 0
                  ? `Lebih kecil ${sizeDiffPercent}%`
                  : `Ukuran +${Math.abs(sizeDiffPercent)}%`}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-white dark:bg-[#111827] border border-emerald-200/80 dark:border-slate-800 p-3.5 mb-3">
              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Ukuran Sebelum</div>
                <div className="font-mono text-sm font-bold text-[#0F172A] dark:text-white">
                  {formatBytes(source.size)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Ukuran Sesudah</div>
                <div className="font-mono text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                  {formatBytes(result.size)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">FPS &amp; Bitrate</div>
                <div className="font-mono text-xs font-bold text-[#0F172A] dark:text-white">
                  {result.fps} FPS · {formatBitrate(result.videoBitrateKbps)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Resolusi MP4</div>
                <div className="font-mono text-xs font-bold text-[#0F172A] dark:text-white">
                  {result.width}×{result.height}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 mb-3 flex items-center gap-2 text-xs font-semibold text-[#0F172A] dark:text-slate-200">
              <Volume2 className="w-4 h-4 text-violet-500 shrink-0" />
              <span>{audioStrategyLabel}</span>
            </div>

            {result.ffmpegCommandPreview && (
              <div className="rounded-xl bg-slate-900 dark:bg-[#090E1A] text-violet-300 border border-slate-800 p-2.5 mb-3 font-mono text-[11px] overflow-x-auto whitespace-nowrap">
                {result.ffmpegCommandPreview}
              </div>
            )}

            <div className="mb-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-black overflow-hidden">
              <video
                key={result.objectUrl}
                src={result.objectUrl}
                controls
                playsInline
                preload="metadata"
                className="w-full max-h-64 object-contain bg-black"
              />
            </div>

            {saveFeedback && (
              <div className="mb-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/60 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                {saveFeedback}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={(e) => {
                  spawnButtonRipple(e);
                  onOpenPreview();
                }}
                className="pv-btn bg-white dark:bg-slate-800 text-[#0F172A] dark:text-white border border-slate-200 dark:border-slate-700 px-4 py-3 min-h-[46px] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <SplitSquareHorizontal className="w-4 h-4 text-violet-500 shrink-0" />
                <span>Bandingkan Sebelum &amp; Sesudah</span>
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    spawnButtonRipple(e);
                    onSaveMp4ToGallery();
                  }}
                  className="pv-btn pv-btn-violet flex-1 px-4 py-3 min-h-[46px] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Simpan ke Galeri (MP4)</span>
                </button>

                {canNativeShare && onShareMp4 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      spawnButtonRipple(e);
                      onShareMp4();
                    }}
                    aria-label="Bagikan MP4 ke aplikasi galeri"
                    className="pv-btn bg-white dark:bg-slate-800 text-[#0F172A] dark:text-white border border-slate-200 dark:border-slate-700 px-3.5 py-3 min-h-[46px] flex items-center justify-center cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {!source && (
          <div className="mt-4 pv-surface p-3.5 flex items-center gap-2.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            <Film className="w-4 h-4 text-violet-500 shrink-0" />
            <span>Pilih video dari galeri di atas untuk melihat pratinjau sebelum diproses dan menjalankan preset Video Enhancer.</span>
          </div>
        )}
      </section>
    </div>
  );
}
