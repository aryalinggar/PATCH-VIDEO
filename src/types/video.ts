export type ResolutionPreset = '480p' | '720p' | '1080p' | '2K' | '4K';

export type VideoCodec = 'h264' | 'h265';

export type VideoBitratePresetId =
  | 'low'
  | 'medium'
  | 'high'
  | 'very_high'
  | 'original'
  | 'manual';

export type AudioBitrateKbps = 64 | 96 | 128 | 192 | 320;

export type EnhancePresetId =
  | 'smooth_30'
  | 'fhd_60'
  | 'high_quality'
  | 'ultra_quality'
  | 'cinematic';

export type AudioStrategy = 'copy' | 'transcoded_aac' | 'none';

export type AppTab =
  | 'dashboard'
  | 'compressor'
  | 'enhancer'
  | 'tiktok'
  | 'preview'
  | 'history'
  | 'settings';

export type ThemePreference = 'light' | 'dark' | 'system';

export type FrameRateMode = 'CFR' | 'VFR' | 'TIDAK TERSEDIA';

export interface LocalVideoFpsResult {
  fileName: string;
  fileSizeBytes: number;
  width: number | null;
  height: number | null;
  resolution: string | null;
  codec: string | null;
  bitrateBps: number | null;
  durationSec: number | null;
  avgFps: number | null;
  realFps: number | null;
  estimatedFps: number | null;
  avgFrameRateRaw: string | null;
  rFrameRateRaw: string | null;
  frameCount: number | null;
  frameRateMode: FrameRateMode;
  probedWithFfprobe: boolean;
  source: string;
}

export interface TikTokQualityVariant {
  label: string;
  resolution: string | null;
  fps: number | null;
  codec: string | null;
  bitrateBps: number | null;
  fileSizeBytes: number | null;
}

export interface TikTokCheckResult {
  requestedUrl: string;
  canonicalUrl: string;
  videoId: string;
  checkedAtIso: string;
  availability: 'available' | 'partial_oembed_only';
  source: string;
  analytics: {
    username: string | null;
    creatorName: string | null;
    creatorAvatarUrl: string | null;
    creatorVerified: boolean | null;
    caption: string | null;
    hashtags: string[];
    musicTitle: string | null;
    musicAuthor: string | null;
    durationSec: number | null;
    publishedAtIso: string | null;
    views: number | null;
    likes: number | null;
    comments: number | null;
    favorites: number | null;
    shares: number | null;
    downloads: number | null;
  };
  information: {
    videoId: string;
    source: string;
    region: string | null;
    shadowBanStatus: string;
    shadowBanNote: string;
    privacyStatus: string | null;
    restrictions: string[];
  };
  quality: {
    resolution: string | null;
    definition: string | null;
    fps: number | null;
    avgFps: number | null;
    realFps: number | null;
    estimatedFps: number | null;
    avgFrameRateRaw: string | null;
    rFrameRateRaw: string | null;
    frameCount: number | null;
    frameRateMode: FrameRateMode;
    codec: string | null;
    bitrateBps: number | null;
    fileSizeBytes: number | null;
    streamProbedWithFfprobe?: boolean;
    browserQuality: TikTokQualityVariant | null;
    phoneQuality: TikTokQualityVariant | null;
  };
  preview: {
    thumbnailUrl: string | null;
    embedUrl: string | null;
    originalUrl: string;
  };
  notes: string[];
}

export interface VideoSource {
  id: string;
  file: File;
  objectUrl: string;
  name: string;
  size: number;
  width: number;
  height: number;
  duration: number;
  estimatedBitrateKbps: number;
  mimeType: string;
  thumbnailDataUrl: string;
}

export interface CompressionResult {
  id: string;
  blob: Blob;
  objectUrl: string;
  fileName: string;
  mimeType: string;
  size: number;
  width: number;
  height: number;
  duration: number;
  resolution: ResolutionPreset;
  codec: VideoCodec;
  videoBitrateKbps: number;
  audioBitrateKbps: AudioBitrateKbps;
  bitratePreset: VideoBitratePresetId;
  ffmpegCommandPreview: string;
  processingMs: number;
  createdAt: number;
}

export interface EnhanceResult {
  id: string;
  blob: Blob;
  objectUrl: string;
  fileName: string;
  mimeType: string;
  size: number;
  width: number;
  height: number;
  duration: number;
  presetId: EnhancePresetId;
  presetLabel: string;
  fps: number;
  videoBitrateKbps: number;
  audioStrategy: AudioStrategy;
  ffmpegCommandPreview: string;
  processingMs: number;
  createdAt: number;
}

export interface HistoryRecord {
  id: string;
  jobType?: 'compress' | 'enhance';
  originalName: string;
  originalSize: number;
  originalWidth: number;
  originalHeight: number;
  compressedName: string;
  compressedSize: number;
  compressedWidth: number;
  compressedHeight: number;
  resolution: ResolutionPreset | 'source';
  enhancePresetLabel?: string;
  fps?: number;
  codec?: VideoCodec;
  videoBitrateKbps?: number;
  audioBitrateKbps?: AudioBitrateKbps;
  duration: number;
  mimeType: string;
  processingMs: number;
  createdAt: number;
  thumbnailDataUrl: string;
  compressedBlob: Blob;
  originalBlob?: Blob;
}
