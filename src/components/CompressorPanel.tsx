import React from 'react';
import {
  Zap,
  Download,
  SplitSquareHorizontal,
  XCircle,
  Loader2,
  CheckCircle2,
  Info,
  Share2,
  AlertTriangle,
} from 'lucide-react';
import type {
  AudioBitrateKbps,
  CompressionResult,
  ResolutionPreset,
  VideoBitratePresetId,
  VideoCodec,
  VideoSource,
} from '../types/video';
import type { CompressionProgress } from '../utils/videoCompressor';
import {
  AUDIO_BITRATE_OPTIONS,
  MAX_VIDEO_BITRATE_KBPS,
  MIN_VIDEO_BITRATE_KBPS,
  RESOLUTION_SPECS,
  VIDEO_BITRATE_PRESETS,
  calcReductionPercent,
  calcTargetDimensions,
  estimateOutputSizeBytes,
  formatBitrate,
  formatBytes,
  formatDuration,
} from '../utils/formatters';
import { IndeterminateShimmerBar, spawnButtonRipple } from './MotionPrimitives';

interface CompressorPanelProps {
  source: VideoSource | null;
  resolution: ResolutionPreset;
  onChangeResolution: (res: ResolutionPreset) => void;
  codec: VideoCodec;
  onChangeCodec: (codec: VideoCodec) => void;
  bitratePreset: VideoBitratePresetId;
  onSelectBitratePreset: (preset: VideoBitratePresetId) => void;
  videoBitrateKbps: number;
  onChangeManualBitrateKbps: (kbps: number) => void;
  audioBitrateKbps: AudioBitrateKbps;
  onChangeAudioBitrateKbps: (kbps: AudioBitrateKbps) => void;
  isCompressing: boolean;
  progress: CompressionProgress | null;
  result: CompressionResult | null;
  errorMsg: string | null;
  onStartCompress: () => void;
  onCancelCompress: () => void;
  onOpenPreview: () => void;
  onSaveMp4ToGallery: () => void;
  onShareMp4?: () => void;
  canNativeShare: boolean;
  saveFeedback: string | null;
}

const RESOLUTIONS: ResolutionPreset[] = ['480p', '720p', '1080p', '2K', '4K'];

const CODECS: Array<{ id: VideoCodec; label: string; desc: string }> = [
  { id: 'h264', label: 'H.264 (AVC)', desc: 'Kompatibel di semua HP & pemutar MP4' },
  { id: 'h265', label: 'H.265 (HEVC)', desc: 'Kompresi lebih efisien pada bitrate sama' },
];

export function CompressorPanel({
  source,
  resolution,
  onChangeResolution,
  codec,
  onChangeCodec,
  bitratePreset,
  onSelectBitratePreset,
  videoBitrateKbps,
  onChangeManualBitrateKbps,
  audioBitrateKbps,
  onChangeAudioBitrateKbps,
  isCompressing,
  progress,
  result,
  errorMsg,
  onStartCompress,
  onCancelCompress,
  onOpenPreview,
  onSaveMp4ToGallery,
  onShareMp4,
  canNativeShare,
  saveFeedback,
}: CompressorPanelProps) {
  const targetDims = source
    ? calcTargetDimensions(source.width, source.height, resolution)
    : calcTargetDimensions(1920, 1080, resolution);

  const effectiveVideoBitrateKbps =
    bitratePreset === 'original'
      ? source?.estimatedBitrateKbps ?? videoBitrateKbps
      : videoBitrateKbps;

  const estimatedBytes = source
    ? estimateOutputSizeBytes(source.duration, effectiveVideoBitrateKbps, audioBitrateKbps)
    : 0;

  const estimatedReduction = source ? calcReductionPercent(source.size, estimatedBytes) : 0;
  const actualReduction =
    source && result ? calcReductionPercent(source.size, result.size) : 0;

  const handleManualInputChange = (rawVal: string) => {
    const num = Number(rawVal);
    if (!Number.isFinite(num)) return;
    onChangeManualBitrateKbps(Math.round(num));
  };

  const handleManualInputBlur = () => {
    const clamped = Math.min(
      MAX_VIDEO_BITRATE_KBPS,
      Math.max(MIN_VIDEO_BITRATE_KBPS, Math.round(videoBitrateKbps || MIN_VIDEO_BITRATE_KBPS))
    );
    onChangeManualBitrateKbps(clamped);
  };

  const phaseLabel =
    progress?.phase === 'uploading'
      ? 'Mengunggah video ke mesin FFmpeg...'
      : progress?.phase === 'probing'
      ? 'Menganalisis stream video (FFprobe)...'
      : progress?.phase === 'verifying'
      ? 'Memverifikasi file MP4 & menyimpan hasil...'
      : `Encoding ${codec.toUpperCase()} · ${resolution} · ${formatBitrate(
          progress?.appliedVideoBitrateKbps || effectiveVideoBitrateKbps
        )}`;

  const showIndeterminatePhase =
    progress?.phase === 'probing' || progress?.phase === 'verifying';

  return (
    <section className="pv-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <p className="text-xs font-semibold text-[#2563EB] dark:text-[#3B82F6]">
            Langkah 02 · Mesin Utama FFmpeg (MP4)
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F172A] dark:text-white mt-0.5">
            Compress Video
          </h2>
        </div>
        <span className="font-mono text-xs font-semibold text-[#2563EB] dark:text-[#22D3EE] whitespace-nowrap">
          Electric Blue · H.264 / H.265
        </span>
      </div>

      {/* 1. Resolution Selector: 480p, 720p, 1080p, 2K, 4K */}
      <div className="mb-6">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <label className="text-sm font-bold text-[#0F172A] dark:text-white">
            Resolusi Output
          </label>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
            Dimensi: {targetDims.width}×{targetDims.height}px
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {RESOLUTIONS.map((res) => {
            const spec = RESOLUTION_SPECS[res];
            const isSelected = resolution === res;
            const dims = source
              ? calcTargetDimensions(source.width, source.height, res)
              : { width: spec.longSidePx, height: spec.shortSidePx };

            return (
              <button
                key={res}
                type="button"
                disabled={isCompressing}
                onClick={(e) => {
                  spawnButtonRipple(e);
                  onChangeResolution(res);
                }}
                className={`pv-btn min-h-[60px] p-3 border text-left cursor-pointer ${
                  isSelected
                    ? 'bg-gradient-to-br from-[#2563EB] to-[#0284C7] text-white border-transparent shadow-md shadow-blue-500/25'
                    : 'bg-slate-50 dark:bg-[#0B1220] text-[#0F172A] dark:text-slate-100 border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500/50'
                }`}
              >
                <div className="font-display text-base font-extrabold leading-tight">
                  {res}
                </div>
                <div
                  className={`font-mono text-[11px] font-medium mt-0.5 ${
                    isSelected ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {dims.width}×{dims.height}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Codec Selection: H.264 & H.265 */}
      <div className="mb-6">
        <label className="block text-sm font-bold text-[#0F172A] dark:text-white mb-2.5">
          Codec Video
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {CODECS.map((item) => {
            const active = codec === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={isCompressing}
                onClick={(e) => {
                  spawnButtonRipple(e);
                  onChangeCodec(item.id);
                }}
                className={`pv-btn min-h-[58px] p-3.5 border text-left cursor-pointer ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950/55 border-[#2563EB] dark:border-[#3B82F6] text-[#0F172A] dark:text-white shadow-sm shadow-blue-500/15'
                    : 'bg-slate-50 dark:bg-[#0B1220] border-slate-200 dark:border-slate-800 text-[#0F172A] dark:text-slate-200 hover:border-blue-400/60'
                }`}
              >
                <div className="font-display text-sm font-bold flex items-center justify-between gap-2">
                  <span>{item.label}</span>
                  {active && (
                    <span className="font-mono text-[11px] font-bold text-[#2563EB] dark:text-[#22D3EE]">
                      Aktif
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {item.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Video Bitrate Presets + Custom Slider + Manual Input */}
      <div className="mb-6 pv-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <label className="text-sm font-bold text-[#0F172A] dark:text-white">
            Video Bitrate (500 Kbps – 50 Mbps)
          </label>
          <span className="font-mono text-xs font-bold text-[#2563EB] dark:text-[#22D3EE]">
            {bitratePreset === 'original'
              ? `Original (~${formatBitrate(effectiveVideoBitrateKbps)})`
              : formatBitrate(videoBitrateKbps)}
          </span>
        </div>

        {/* Presets: Low, Medium, High, Very High, Original */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-4">
          {VIDEO_BITRATE_PRESETS.map((preset) => {
            const active = bitratePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={isCompressing}
                onClick={(e) => {
                  spawnButtonRipple(e);
                  onSelectBitratePreset(preset.id);
                }}
                className={`pv-btn min-h-[50px] px-3 py-2 border text-left cursor-pointer ${
                  active
                    ? 'bg-[#2563EB] text-white border-transparent shadow-md shadow-blue-500/20'
                    : 'bg-white dark:bg-slate-900 text-[#0F172A] dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-blue-400/60'
                }`}
              >
                <div className="font-display text-xs font-bold leading-tight">{preset.label}</div>
                <div
                  className={`font-mono text-[11px] mt-0.5 ${
                    active ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {preset.tag}
                </div>
              </button>
            );
          })}
        </div>

        {/* Custom Slider + Manual Numeric Input */}
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <label htmlFor="manual-bitrate-input" className="text-xs font-bold text-[#0F172A] dark:text-slate-200">
              Atur Manual (Kbps)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="manual-bitrate-input"
                type="number"
                min={MIN_VIDEO_BITRATE_KBPS}
                max={MAX_VIDEO_BITRATE_KBPS}
                step={100}
                disabled={isCompressing}
                value={bitratePreset === 'original' ? effectiveVideoBitrateKbps : videoBitrateKbps}
                onChange={(e) => handleManualInputChange(e.target.value)}
                onBlur={handleManualInputBlur}
                className="w-28 min-h-[38px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 font-mono text-sm font-bold text-right text-[#0F172A] dark:text-white bg-slate-50 dark:bg-slate-950 focus:outline-none focus:border-[#2563EB]"
              />
              <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                Kbps
              </span>
            </div>
          </div>

          <input
            type="range"
            aria-label="Slider custom video bitrate"
            min={MIN_VIDEO_BITRATE_KBPS}
            max={MAX_VIDEO_BITRATE_KBPS}
            step={100}
            disabled={isCompressing}
            value={Math.min(
              MAX_VIDEO_BITRATE_KBPS,
              Math.max(
                MIN_VIDEO_BITRATE_KBPS,
                bitratePreset === 'original' ? effectiveVideoBitrateKbps : videoBitrateKbps
              )
            )}
            onChange={(e) => onChangeManualBitrateKbps(Number(e.target.value))}
            className="w-full accent-[#2563EB] cursor-pointer"
          />

          <div className="flex justify-between font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-1">
            <span>500 Kbps</span>
            <span>10 Mbps</span>
            <span>25 Mbps</span>
            <span>50 Mbps</span>
          </div>
        </div>
      </div>

      {/* 4. Audio Bitrate: 64, 96, 128, 192, 320 Kbps */}
      <div className="mb-6">
        <label className="block text-sm font-bold text-[#0F172A] dark:text-white mb-2.5">
          Audio Bitrate (AAC)
        </label>
        <div className="grid grid-cols-5 gap-2">
          {AUDIO_BITRATE_OPTIONS.map((kbps) => {
            const active = audioBitrateKbps === kbps;
            return (
              <button
                key={kbps}
                type="button"
                disabled={isCompressing}
                onClick={(e) => {
                  spawnButtonRipple(e);
                  onChangeAudioBitrateKbps(kbps);
                }}
                className={`pv-btn min-h-[44px] border font-mono text-xs sm:text-sm font-bold cursor-pointer ${
                  active
                    ? 'bg-[#2563EB] text-white border-transparent shadow-sm shadow-blue-500/25'
                    : 'bg-slate-50 dark:bg-[#0B1220] text-[#0F172A] dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-blue-400/60'
                }`}
              >
                {kbps} Kbps
              </button>
            );
          })}
        </div>
      </div>

      {/* 5. Estimation Strip */}
      {source && (
        <div className="mb-6 pv-surface p-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-2">
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Ukuran Asli
              </div>
              <div className="font-mono text-base font-bold text-[#0F172A] dark:text-white">
                {formatBytes(source.size)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Estimasi MP4
              </div>
              <div className="font-mono text-base font-extrabold text-[#2563EB] dark:text-[#22D3EE]">
                ~{formatBytes(estimatedBytes)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Selisih Estimasi
              </div>
              <div className="font-mono text-sm font-bold text-[#0F172A] dark:text-white">
                {estimatedReduction >= 0
                  ? `Hemat ~${estimatedReduction}%`
                  : `+${Math.abs(estimatedReduction)}%`}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Total Bitrate
              </div>
              <div className="font-mono text-sm font-bold text-[#0F172A] dark:text-white">
                {formatBitrate(effectiveVideoBitrateKbps + audioBitrateKbps)}
              </div>
            </div>
          </div>

          {estimatedBytes >= source.size && (
            <div className="mt-2.5 flex items-start gap-2 rounded-xl text-xs font-medium text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-800/60 px-3 py-2">
              <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <span>
                Bitrate target menghasilkan ukuran lebih besar dari file asli. Turunkan bitrate video (mis. 1–2 Mbps) untuk memperkecil ukuran.
              </span>
            </div>
          )}
        </div>
      )}

      {/* 6. Action / Real-time FFmpeg Progress + Cancel */}
      {!isCompressing ? (
        <button
          type="button"
          disabled={!source}
          onClick={(e) => {
            spawnButtonRipple(e);
            onStartCompress();
          }}
          className="pv-btn pv-btn-primary w-full px-6 py-4 min-h-[52px] text-sm sm:text-base font-extrabold flex items-center justify-center gap-2.5 cursor-pointer"
        >
          <Zap className="w-5 h-5 shrink-0" />
          <span>
            {source
              ? `Kompres MP4 (${resolution} · ${codec.toUpperCase()} · ${
                  bitratePreset === 'original' ? 'Original' : formatBitrate(videoBitrateKbps)
                })`
              : 'Pilih Video Terlebih Dahulu'}
          </span>
        </button>
      ) : (
        <div className="rounded-2xl border border-blue-500/30 bg-slate-900 dark:bg-[#090E1A] text-white p-4 sm:p-5 shadow-lg shadow-blue-500/10">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2.5 font-display font-bold text-xs sm:text-sm min-w-0">
              <Loader2 className="w-4 h-4 text-[#22D3EE] animate-spin shrink-0" />
              <span className="truncate">{phaseLabel}</span>
            </div>
            {!showIndeterminatePhase && (
              <span className="font-mono text-base font-extrabold text-[#22D3EE] shrink-0">
                {progress?.percent ?? 0}%
              </span>
            )}
          </div>

          {showIndeterminatePhase ? (
            <div className="mb-3">
              <IndeterminateShimmerBar accent="blue" />
            </div>
          ) : (
            <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden mb-3">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#06B6D4] transition-all duration-150"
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
                onCancelCompress();
              }}
              className="pv-btn bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 px-3.5 py-1.5 min-h-[40px] font-sans font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
              <span>Cancel</span>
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

      {/* 7. Compression Output Result */}
      {result && source && !isCompressing && (
        <div className="mt-6 rounded-2xl border border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/25 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <div className="flex items-center gap-2 font-display text-lg font-extrabold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
              <span>Kompresi FFmpeg Selesai (MP4)</span>
            </div>
            <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">
              {actualReduction >= 0
                ? `Hemat ${actualReduction}%`
                : `Lebih besar ${Math.abs(actualReduction)}%`}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-white dark:bg-[#111827] border border-emerald-200/80 dark:border-slate-800 p-3.5 mb-3.5">
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Ukuran Asli</div>
              <div className="font-mono text-sm font-bold text-[#0F172A] dark:text-white">
                {formatBytes(source.size)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Hasil MP4</div>
              <div className="font-mono text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                {formatBytes(result.size)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Video &amp; Codec</div>
              <div className="font-mono text-xs font-bold text-[#0F172A] dark:text-white">
                {result.width}×{result.height} · {result.codec.toUpperCase()}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Bitrate Diterapkan</div>
              <div className="font-mono text-xs font-bold text-[#0F172A] dark:text-white">
                V {formatBitrate(result.videoBitrateKbps)} · A {result.audioBitrateKbps}k
              </div>
            </div>
          </div>

          {result.ffmpegCommandPreview && (
            <div className="rounded-xl bg-slate-900 dark:bg-[#090E1A] text-cyan-300 border border-slate-800 p-2.5 mb-3.5 font-mono text-[11px] overflow-x-auto whitespace-nowrap">
              {result.ffmpegCommandPreview}
            </div>
          )}

          {/* Inline Playable Verification */}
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
              <SplitSquareHorizontal className="w-4 h-4 text-[#2563EB] dark:text-[#22D3EE] shrink-0" />
              <span>Bandingkan Sebelum &amp; Sesudah</span>
            </button>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={(e) => {
                  spawnButtonRipple(e);
                  onSaveMp4ToGallery();
                }}
                className="pv-btn pv-btn-primary flex-1 px-4 py-3 min-h-[46px] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Simpan MP4 ke Galeri</span>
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
    </section>
  );
}
