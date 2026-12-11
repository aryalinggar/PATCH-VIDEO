import type {
  AudioBitrateKbps,
  EnhancePresetId,
  ResolutionPreset,
  VideoBitratePresetId,
} from '../types/video';

export interface ResolutionSpec {
  id: ResolutionPreset;
  label: string;
  shortSidePx: number;
  longSidePx: number;
  tag: string;
}

export const RESOLUTION_SPECS: Record<ResolutionPreset, ResolutionSpec> = {
  '480p': {
    id: '480p',
    label: '480p SD',
    shortSidePx: 480,
    longSidePx: 854,
    tag: '854×480',
  },
  '720p': {
    id: '720p',
    label: '720p HD',
    shortSidePx: 720,
    longSidePx: 1280,
    tag: '1280×720',
  },
  '1080p': {
    id: '1080p',
    label: '1080p FHD',
    shortSidePx: 1080,
    longSidePx: 1920,
    tag: '1920×1080',
  },
  '2K': {
    id: '2K',
    label: '2K QHD',
    shortSidePx: 1440,
    longSidePx: 2560,
    tag: '2560×1440',
  },
  '4K': {
    id: '4K',
    label: '4K UHD',
    shortSidePx: 2160,
    longSidePx: 3840,
    tag: '3840×2160',
  },
};

export interface VideoBitratePresetSpec {
  id: Exclude<VideoBitratePresetId, 'manual'>;
  label: string;
  kbps: number | null;
  tag: string;
}

export const VIDEO_BITRATE_PRESETS: VideoBitratePresetSpec[] = [
  { id: 'low', label: 'Low', kbps: 1000, tag: '1 Mbps' },
  { id: 'medium', label: 'Medium', kbps: 2000, tag: '2 Mbps' },
  { id: 'high', label: 'High', kbps: 5000, tag: '5 Mbps' },
  { id: 'very_high', label: 'Very High', kbps: 8000, tag: '8 Mbps' },
  { id: 'original', label: 'Original', kbps: null, tag: 'Sesuai Asli' },
];

export interface EnhancePresetSpec {
  id: EnhancePresetId;
  label: string;
  fps: number;
  videoBitrateKbps: number;
  maxrateKbps: number;
  bufsizeKbps: number;
  ffmpegPreset: 'veryfast' | 'medium' | 'slow';
  summary: string;
}

export const ENHANCE_PRESET_LIST: EnhancePresetSpec[] = [
  {
    id: 'smooth_30',
    label: 'Smooth 30 FPS',
    fps: 30,
    videoBitrateKbps: 8000,
    maxrateKbps: 9600,
    bufsizeKbps: 16000,
    ffmpegPreset: 'veryfast',
    summary: 'Gerakan stabil 30 FPS dengan encoding cepat dan ukuran seimbang.',
  },
  {
    id: 'fhd_60',
    label: 'Full HD 60 FPS',
    fps: 60,
    videoBitrateKbps: 12000,
    maxrateKbps: 14400,
    bufsizeKbps: 24000,
    ffmpegPreset: 'veryfast',
    summary: 'Frame rate mulus 60 FPS dengan bitrate 12 Mbps untuk konten dinamis.',
  },
  {
    id: 'high_quality',
    label: 'High Quality',
    fps: 60,
    videoBitrateKbps: 24000,
    maxrateKbps: 28800,
    bufsizeKbps: 48000,
    ffmpegPreset: 'medium',
    summary: 'Detail tajam 60 FPS dengan kompresi medium dan bitrate 24 Mbps.',
  },
  {
    id: 'ultra_quality',
    label: 'Ultra Quality',
    fps: 60,
    videoBitrateKbps: 40000,
    maxrateKbps: 48000,
    bufsizeKbps: 80000,
    ffmpegPreset: 'slow',
    summary: 'Kualitas maksimal 40 Mbps dengan preset slow untuk ketajaman frame.',
  },
  {
    id: 'cinematic',
    label: 'Cinematic',
    fps: 24,
    videoBitrateKbps: 20000,
    maxrateKbps: 24000,
    bufsizeKbps: 40000,
    ffmpegPreset: 'medium',
    summary: 'Nuansa film 24 FPS dengan bitrate padat 20 Mbps dan preset medium.',
  },
];

export const AUDIO_BITRATE_OPTIONS: AudioBitrateKbps[] = [64, 96, 128, 192, 320];

export const MIN_VIDEO_BITRATE_KBPS = 500;
export const MAX_VIDEO_BITRATE_KBPS = 50000;

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, i);
  return `${value >= 100 || i === 0 ? value.toFixed(0) : value.toFixed(2)} ${units[i]}`;
}

export function formatBitrate(kbps: number): string {
  if (!Number.isFinite(kbps) || kbps <= 0) return '—';
  if (kbps >= 1000) {
    const mbps = kbps / 1000;
    return `${Number.isInteger(mbps) ? mbps : mbps.toFixed(1)} Mbps`;
  }
  return `${Math.round(kbps)} Kbps`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDateTime(timestamp: number): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

export function calcTargetDimensions(
  srcWidth: number,
  srcHeight: number,
  preset: ResolutionPreset
): { width: number; height: number } {
  const spec = RESOLUTION_SPECS[preset];
  const safeW = srcWidth > 0 ? srcWidth : 1280;
  const safeH = srcHeight > 0 ? srcHeight : 720;
  const aspect = safeW / safeH;

  let targetW: number;
  let targetH: number;

  if (safeW >= safeH) {
    targetH = spec.shortSidePx;
    targetW = Math.round(targetH * aspect);
  } else {
    targetW = spec.shortSidePx;
    targetH = Math.round(targetW / aspect);
  }

  return {
    width: Math.max(2, Math.round(targetW / 2) * 2),
    height: Math.max(2, Math.round(targetH / 2) * 2),
  };
}

export function estimateOutputSizeBytes(
  durationSec: number,
  videoBitrateKbps: number,
  audioBitrateKbps: AudioBitrateKbps
): number {
  const safeDuration = Math.max(0.5, durationSec);
  const totalKbps = Math.max(500, videoBitrateKbps) + audioBitrateKbps;
  return Math.round((totalKbps * 1000 * safeDuration) / 8);
}

export function calcReductionPercent(originalBytes: number, compressedBytes: number): number {
  if (originalBytes <= 0) return 0;
  return Math.round(((originalBytes - compressedBytes) / originalBytes) * 100);
}
