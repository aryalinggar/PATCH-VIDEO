import express from 'express';
import type { Request, Response } from 'express';
import multer from 'multer';
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import dotenv from 'dotenv';
import {
  TikTokCheckError,
  analyzeLocalVideoWithFfprobe,
  checkTikTokUrl,
} from './server/tiktokService';

dotenv.config();

type ResolutionPreset = '480p' | '720p' | '1080p' | '2K' | '4K';
type VideoCodec = 'h264' | 'h265';
type BitrateMode = 'preset' | 'manual' | 'original';
type EnhancePresetId = 'smooth_30' | 'fhd_60' | 'high_quality' | 'ultra_quality' | 'cinematic';
type JobType = 'compress' | 'enhance';
type AudioStrategy = 'copy' | 'transcoded_aac' | 'none';

interface EnhancePresetSpec {
  id: EnhancePresetId;
  label: string;
  fps: number;
  videoBitrateKbps: number;
  maxrateKbps: number;
  bufsizeKbps: number;
  ffmpegPreset: 'veryfast' | 'medium' | 'slow';
}

const ENHANCE_PRESETS: Record<EnhancePresetId, EnhancePresetSpec> = {
  smooth_30: {
    id: 'smooth_30',
    label: 'Smooth 30 FPS',
    fps: 30,
    videoBitrateKbps: 8000,
    maxrateKbps: 9600,
    bufsizeKbps: 16000,
    ffmpegPreset: 'veryfast',
  },
  fhd_60: {
    id: 'fhd_60',
    label: 'Full HD 60 FPS',
    fps: 60,
    videoBitrateKbps: 12000,
    maxrateKbps: 14400,
    bufsizeKbps: 24000,
    ffmpegPreset: 'veryfast',
  },
  high_quality: {
    id: 'high_quality',
    label: 'High Quality',
    fps: 60,
    videoBitrateKbps: 24000,
    maxrateKbps: 28800,
    bufsizeKbps: 48000,
    ffmpegPreset: 'medium',
  },
  ultra_quality: {
    id: 'ultra_quality',
    label: 'Ultra Quality',
    fps: 60,
    videoBitrateKbps: 40000,
    maxrateKbps: 48000,
    bufsizeKbps: 80000,
    ffmpegPreset: 'slow',
  },
  cinematic: {
    id: 'cinematic',
    label: 'Cinematic',
    fps: 24,
    videoBitrateKbps: 20000,
    maxrateKbps: 24000,
    bufsizeKbps: 40000,
    ffmpegPreset: 'medium',
  },
};

interface ProbeInfo {
  durationSec: number;
  width: number;
  height: number;
  hasAudio: boolean;
  audioCodec: string;
  videoBitrateKbps: number;
}

interface JobProgressSnapshot {
  jobId: string;
  jobType: JobType;
  status: 'queued' | 'probing' | 'encoding' | 'completed' | 'cancelled' | 'error';
  percent: number;
  currentTimeSec: number;
  durationSec: number;
  speed: string;
  appliedVideoBitrateKbps: number;
  appliedAudioBitrateKbps: number;
  audioStrategy: AudioStrategy;
  codec: VideoCodec;
  resolution: ResolutionPreset | 'source';
  enhancePreset?: EnhancePresetId;
  fps?: number;
  targetWidth: number;
  targetHeight: number;
  originalSize: number;
  outputSize: number;
  outputFileName?: string;
  processingMs: number;
  ffmpegCommandPreview: string;
  error?: string;
}

interface CompressionJob extends JobProgressSnapshot {
  inputPath: string;
  outputPath: string;
  outputFileName: string;
  bitrateMode: BitrateMode;
  requestedVideoBitrateKbps: number;
  cancelled: boolean;
  createdAt: number;
  startedAt: number;
  process?: ChildProcess;
  listeners: Set<Response>;
}

const PORT = Number(process.env.PORT || 3000);
const TEMP_ROOT = path.resolve(os.tmpdir(), 'patch_video_jobs');
fs.mkdirSync(TEMP_ROOT, { recursive: true });

const ALLOWED_RESOLUTIONS = new Set<ResolutionPreset>(['480p', '720p', '1080p', '2K', '4K']);
const RESOLUTION_SHORT_SIDE: Record<ResolutionPreset, number> = {
  '480p': 480,
  '720p': 720,
  '1080p': 1080,
  '2K': 1440,
  '4K': 2160,
};
const ALLOWED_CODECS = new Set<VideoCodec>(['h264', 'h265']);
const ALLOWED_BITRATE_MODES = new Set<BitrateMode>(['preset', 'manual', 'original']);
const ALLOWED_AUDIO_BITRATES = new Set<number>([64, 96, 128, 192, 320]);
const ALLOWED_ENHANCE_PRESETS = new Set<EnhancePresetId>([
  'smooth_30',
  'fhd_60',
  'high_quality',
  'ultra_quality',
  'cinematic',
]);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let cachedCfrFlag: '-fps_mode' | '-vsync' | null = null;
function detectFfmpegCfrFlag(): Promise<'-fps_mode' | '-vsync'> {
  if (cachedCfrFlag) return Promise.resolve(cachedCfrFlag);
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', ['-h', 'full'], { shell: false });
    let out = '';
    proc.stdout.on('data', (chunk) => {
      out += chunk.toString();
    });
    proc.on('close', () => {
      cachedCfrFlag = /-fps_mode\b/.test(out) ? '-fps_mode' : '-vsync';
      resolve(cachedCfrFlag);
    });
    proc.on('error', () => {
      cachedCfrFlag = '-vsync';
      resolve('-vsync');
    });
  });
}

interface StagedUpload {
  uploadId: string;
  filePath: string;
  originalName: string;
  expectedSize: number;
  receivedBytes: number;
  createdAt: number;
}

const jobs = new Map<string, CompressionJob>();
const stagedUploads = new Map<string, StagedUpload>();

function makeUniqueStamp(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const hms = `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
  const rand = crypto.randomBytes(2).toString('hex');
  return `${ymd}_${hms}_${rand}`;
}

function isPathInsideTempRoot(targetPath: string): boolean {
  const resolved = path.resolve(targetPath);
  return resolved.startsWith(TEMP_ROOT + path.sep);
}

function safeUnlink(filePath: string) {
  if (!filePath || !isPathInsideTempRoot(filePath)) return;
  fs.promises.unlink(filePath).catch(() => {});
}

function sanitizeBaseName(originalName: string): string {
  const base = path.basename(originalName, path.extname(originalName));
  const clean = base.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return (clean || 'video').slice(0, 64);
}

function calcTargetDimensions(
  srcWidth: number,
  srcHeight: number,
  preset: ResolutionPreset
): { width: number; height: number } {
  const shortSide = RESOLUTION_SHORT_SIDE[preset];
  const safeW = srcWidth > 0 ? srcWidth : 1280;
  const safeH = srcHeight > 0 ? srcHeight : 720;
  const aspect = safeW / safeH;

  let targetW: number;
  let targetH: number;

  if (safeW >= safeH) {
    targetH = shortSide;
    targetW = Math.round(targetH * aspect);
  } else {
    targetW = shortSide;
    targetH = Math.round(targetW / aspect);
  }

  return {
    width: Math.max(2, Math.round(targetW / 2) * 2),
    height: Math.max(2, Math.round(targetH / 2) * 2),
  };
}

function toSnapshot(job: CompressionJob): JobProgressSnapshot {
  return {
    jobId: job.jobId,
    jobType: job.jobType,
    status: job.status,
    percent: job.percent,
    currentTimeSec: job.currentTimeSec,
    durationSec: job.durationSec,
    speed: job.speed,
    appliedVideoBitrateKbps: job.appliedVideoBitrateKbps,
    appliedAudioBitrateKbps: job.appliedAudioBitrateKbps,
    audioStrategy: job.audioStrategy,
    codec: job.codec,
    resolution: job.resolution,
    ...(job.enhancePreset ? { enhancePreset: job.enhancePreset } : {}),
    ...(job.fps ? { fps: job.fps } : {}),
    targetWidth: job.targetWidth,
    targetHeight: job.targetHeight,
    originalSize: job.originalSize,
    outputSize: job.outputSize,
    outputFileName: job.outputFileName,
    processingMs: job.processingMs,
    ffmpegCommandPreview: job.ffmpegCommandPreview,
    ...(job.error ? { error: job.error } : {}),
  };
}

function broadcastJob(job: CompressionJob) {
  const payload = `data: ${JSON.stringify(toSnapshot(job))}\n\n`;
  for (const res of job.listeners) {
    try {
      res.write(payload);
    } catch {
      job.listeners.delete(res);
    }
  }
}

function probeVideo(filePath: string, fileSizeBytes: number): Promise<ProbeInfo> {
  return new Promise((resolve, reject) => {
    const args = [
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      filePath,
    ];

    const proc = spawn('ffprobe', args, { shell: false });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    proc.on('error', (err) => {
      reject(new Error(`Gagal menjalankan ffprobe: ${err.message}`));
    });
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`File video tidak dapat dibaca oleh FFprobe (${stderr.trim() || 'kode ' + code}).`));
        return;
      }

      try {
        const parsed = JSON.parse(stdout) as {
          format?: { duration?: string; bit_rate?: string };
          streams?: Array<{
            codec_type?: string;
            codec_name?: string;
            width?: number;
            height?: number;
            duration?: string;
            bit_rate?: string;
          }>;
        };

        const streams = parsed.streams ?? [];
        const videoStream = streams.find((s) => s.codec_type === 'video');
        if (!videoStream) {
          reject(new Error('Stream video tidak ditemukan di dalam file.'));
          return;
        }
        const audioStream = streams.find((s) => s.codec_type === 'audio');

        const durationSec = Math.max(
          0.2,
          Number(videoStream.duration || parsed.format?.duration || 1) || 1
        );
        const width = Number(videoStream.width || 1280);
        const height = Number(videoStream.height || 720);

        const rawVideoBps = Number(videoStream.bit_rate || 0);
        const rawFormatBps = Number(parsed.format?.bit_rate || 0);
        const estimatedBps = (fileSizeBytes * 8) / durationSec;
        const effectiveBps = rawVideoBps > 0 ? rawVideoBps : rawFormatBps > 0 ? rawFormatBps * 0.9 : estimatedBps * 0.9;
        const videoBitrateKbps = Math.min(50000, Math.max(500, Math.round(effectiveBps / 1000)));

        resolve({
          durationSec,
          width,
          height,
          hasAudio: Boolean(audioStream),
          audioCodec: String(audioStream?.codec_name || '').toLowerCase(),
          videoBitrateKbps,
        });
      } catch {
        reject(new Error('Gagal mem-parsing metadata FFprobe.'));
      }
    });
  });
}

function executeFfmpegProcess(job: CompressionJob, args: string[]): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { shell: false });
    job.process = proc;

    let stderrTail = '';
    let stdoutBuffer = '';

    proc.stdout.on('data', (chunk) => {
      stdoutBuffer += chunk.toString();
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() ?? '';

      let updated = false;
      for (const line of lines) {
        const eqIdx = line.indexOf('=');
        if (eqIdx === -1) continue;
        const key = line.slice(0, eqIdx).trim();
        const value = line.slice(eqIdx + 1).trim();

        if (key === 'out_time_us' || key === 'out_time_ms') {
          const us = Number(value);
          if (Number.isFinite(us) && us >= 0) {
            const sec = us / 1_000_000;
            job.currentTimeSec = Math.min(job.durationSec, sec);
            job.percent = Math.min(99, Math.max(0, Math.round((sec / Math.max(0.1, job.durationSec)) * 100)));
            job.processingMs = Date.now() - job.startedAt;
            updated = true;
          }
        } else if (key === 'speed' && value !== 'N/A') {
          job.speed = value;
          updated = true;
        } else if (key === 'progress' && value === 'end') {
          job.percent = 100;
          job.currentTimeSec = job.durationSec;
          updated = true;
        }
      }

      if (updated && !job.cancelled) {
        broadcastJob(job);
      }
    });

    proc.stderr.on('data', (chunk) => {
      stderrTail = (stderrTail + chunk.toString()).slice(-1800);
    });

    proc.on('error', (err) => {
      reject(new Error(`Gagal menjalankan proses FFmpeg: ${err.message}`));
    });

    proc.on('close', (code) => {
      job.process = undefined;
      if (job.cancelled) {
        resolve();
        return;
      }
      if (code === 0) {
        resolve();
      } else {
        const lastErrLine = stderrTail.trim().split(/\r?\n/).slice(-3).join(' ');
        reject(new Error(`FFmpeg berhenti dengan kode ${code}. ${lastErrLine}`));
      }
    });
  });
}

async function runCompressionJob(job: CompressionJob) {
  try {
    job.status = 'probing';
    broadcastJob(job);

    const probe = await probeVideo(job.inputPath, job.originalSize);
    if (job.cancelled) {
      job.status = 'cancelled';
      safeUnlink(job.inputPath);
      broadcastJob(job);
      return;
    }

    job.durationSec = probe.durationSec * 2;
    const dims = calcTargetDimensions(probe.width, probe.height, job.resolution as ResolutionPreset);
    job.targetWidth = dims.width;
    job.targetHeight = dims.height;

    const targetVideoKbps =
      job.bitrateMode === 'original'
        ? probe.videoBitrateKbps
        : Math.min(50000, Math.max(500, job.requestedVideoBitrateKbps));
    job.appliedVideoBitrateKbps = targetVideoKbps;
    job.audioStrategy = probe.hasAudio ? 'transcoded_aac' : 'none';

    const minrateKbps = Math.max(250, Math.round(targetVideoKbps * 0.75));
    const maxrateKbps = Math.round(targetVideoKbps * 1.15);
    const bufsizeKbps = Math.round(targetVideoKbps * 2);
    const encoder = job.codec === 'h265' ? 'libx265' : 'libx264';
    const cfrFlag = await detectFfmpegCfrFlag();

    const buildCompressArgs = (withAudio: boolean): string[] => {
      const args: string[] = [
        '-hwaccel',
        'auto',
        '-y',
        '-itsscale',
        '2',
        '-i',
        job.inputPath,
        '-vf',
        `scale=${dims.width}:${dims.height}:flags=lanczos`,
        '-c:v',
        encoder,
        '-preset',
        'fast',
        '-pix_fmt',
        'yuv420p',
        cfrFlag,
        'cfr',
        '-b:v',
        `${targetVideoKbps}k`,
        '-minrate',
        `${minrateKbps}k`,
        '-maxrate',
        `${maxrateKbps}k`,
        '-bufsize',
        `${bufsizeKbps}k`,
      ];

      if (job.codec === 'h265') {
        args.push('-tag:v', 'hvc1');
      }

      if (withAudio) {
        args.push(
          '-af',
          'atempo=0.5',
          '-c:a',
          'aac',
          '-b:a',
          `${job.appliedAudioBitrateKbps}k`,
          '-ar',
          '48000',
          '-ac',
          '2'
        );
      } else {
        args.push('-an');
      }

      args.push('-movflags', '+faststart', '-f', 'mp4', '-progress', 'pipe:1', '-nostats', job.outputPath);
      return args;
    };

    const formatCompressPreview = (withAudio: boolean) =>
      `ffmpeg -hwaccel auto -y -itsscale 2 -i input -vf scale=${dims.width}:${dims.height} -c:v ${encoder} -b:v ${targetVideoKbps}k -maxrate ${maxrateKbps}k -bufsize ${bufsizeKbps}k -pix_fmt yuv420p ${cfrFlag} cfr ${
        withAudio ? `-af atempo=0.5 -c:a aac -b:a ${job.appliedAudioBitrateKbps}k -ar 48000` : '-an'
      } -movflags +faststart output.mp4`;

    job.ffmpegCommandPreview = formatCompressPreview(probe.hasAudio);
    job.status = 'encoding';
    broadcastJob(job);

    try {
      await executeFfmpegProcess(job, buildCompressArgs(probe.hasAudio));
    } catch (primaryErr) {
      if (!job.cancelled && probe.hasAudio) {
        safeUnlink(job.outputPath);
        job.audioStrategy = 'none';
        job.appliedAudioBitrateKbps = 0;
        job.percent = 0;
        job.currentTimeSec = 0;
        job.ffmpegCommandPreview = formatCompressPreview(false);
        broadcastJob(job);
        await executeFfmpegProcess(job, buildCompressArgs(false));
      } else {
        throw primaryErr;
      }
    }

    safeUnlink(job.inputPath);

    if (job.cancelled) {
      safeUnlink(job.outputPath);
      job.status = 'cancelled';
      job.processingMs = Date.now() - job.startedAt;
      broadcastJob(job);
      return;
    }

    const outStats = await fs.promises.stat(job.outputPath);
    if (!outStats.size || outStats.size <= 0) {
      throw new Error('File MP4 hasil kompresi kosong (0 byte).');
    }

    const verified = await probeVideo(job.outputPath, outStats.size);
    if (verified.width <= 0 || verified.height <= 0 || verified.durationSec <= 0) {
      throw new Error('Validasi MP4 gagal: stream video output tidak valid.');
    }

    job.targetWidth = verified.width;
    job.targetHeight = verified.height;
    job.durationSec = verified.durationSec;
    job.outputSize = outStats.size;
    job.percent = 100;
    job.currentTimeSec = verified.durationSec;
    job.processingMs = Date.now() - job.startedAt;
    job.status = 'completed';
    broadcastJob(job);
  } catch (err) {
    safeUnlink(job.inputPath);
    safeUnlink(job.outputPath);
    if (job.cancelled) {
      job.status = 'cancelled';
    } else {
      job.status = 'error';
      job.error = err instanceof Error ? err.message : 'Terjadi kesalahan saat kompresi FFmpeg.';
    }
    job.processingMs = Date.now() - job.startedAt;
    broadcastJob(job);
  }
}

async function runEnhancementJob(job: CompressionJob, preset: EnhancePresetSpec) {
  try {
    job.status = 'probing';
    broadcastJob(job);

    const probe = await probeVideo(job.inputPath, job.originalSize);
    if (job.cancelled) {
      job.status = 'cancelled';
      safeUnlink(job.inputPath);
      broadcastJob(job);
      return;
    }

    job.durationSec = probe.durationSec * 2;
    const evenW = Math.max(2, Math.round(probe.width / 2) * 2);
    const evenH = Math.max(2, Math.round(probe.height / 2) * 2);
    job.targetWidth = evenW;
    job.targetHeight = evenH;
    job.appliedVideoBitrateKbps = preset.videoBitrateKbps;

    const cfrFlag = await detectFfmpegCfrFlag();

    const buildEnhanceArgs = (audioMode: AudioStrategy): string[] => {
      const args: string[] = [
        '-hwaccel',
        'auto',
        '-y',
        '-itsscale',
        '2',
        '-i',
        job.inputPath,
        '-vf',
        `fps=${preset.fps},scale=trunc(iw/2)*2:trunc(ih/2)*2`,
        '-c:v',
        'libx264',
        '-preset',
        preset.ffmpegPreset,
        '-pix_fmt',
        'yuv420p',
        cfrFlag,
        'cfr',
        '-b:v',
        `${preset.videoBitrateKbps}k`,
        '-maxrate',
        `${preset.maxrateKbps}k`,
        '-bufsize',
        `${preset.bufsizeKbps}k`,
      ];

      if (audioMode === 'transcoded_aac') {
        args.push('-af', 'atempo=0.5', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2');
      } else {
        args.push('-an');
      }

      args.push('-movflags', '+faststart', '-f', 'mp4', '-progress', 'pipe:1', '-nostats', job.outputPath);
      return args;
    };

    const formatPreview = (audioMode: AudioStrategy) =>
      `ffmpeg -hwaccel auto -y -itsscale 2 -i input -vf fps=${preset.fps} -c:v libx264 -b:v ${preset.videoBitrateKbps}k -maxrate ${preset.maxrateKbps}k -bufsize ${preset.bufsizeKbps}k -preset ${preset.ffmpegPreset} -pix_fmt yuv420p ${cfrFlag} cfr ${
        audioMode === 'transcoded_aac' ? '-af atempo=0.5 -c:a aac -b:a 192k -ar 48000' : '-an'
      } -movflags +faststart output.mp4`;

    // Because -itsscale 2 slows video to half speed (2x duration), audio must be stretched with atempo=0.5 & re-encoded to AAC (never -c:a copy)
    const chosenAudio: AudioStrategy = probe.hasAudio ? 'transcoded_aac' : 'none';

    job.audioStrategy = chosenAudio;
    job.appliedAudioBitrateKbps = chosenAudio === 'transcoded_aac' ? 192 : 0;
    job.ffmpegCommandPreview = formatPreview(chosenAudio);
    job.status = 'encoding';
    broadcastJob(job);

    try {
      await executeFfmpegProcess(job, buildEnhanceArgs(chosenAudio));
    } catch (primaryErr) {
      if (!job.cancelled && chosenAudio === 'transcoded_aac') {
        safeUnlink(job.outputPath);
        job.audioStrategy = 'none';
        job.appliedAudioBitrateKbps = 0;
        job.percent = 0;
        job.currentTimeSec = 0;
        job.ffmpegCommandPreview = formatPreview('none');
        broadcastJob(job);
        await executeFfmpegProcess(job, buildEnhanceArgs('none'));
      } else {
        throw primaryErr;
      }
    }

    safeUnlink(job.inputPath);

    if (job.cancelled) {
      safeUnlink(job.outputPath);
      job.status = 'cancelled';
      job.processingMs = Date.now() - job.startedAt;
      broadcastJob(job);
      return;
    }

    const outStats = await fs.promises.stat(job.outputPath);
    if (!outStats.size || outStats.size <= 0) {
      throw new Error('File MP4 hasil Video Enhancer kosong (0 byte).');
    }

    const verified = await probeVideo(job.outputPath, outStats.size);
    if (verified.width <= 0 || verified.height <= 0 || verified.durationSec <= 0) {
      throw new Error('Validasi MP4 gagal: stream video hasil enhancer tidak valid.');
    }

    job.targetWidth = verified.width;
    job.targetHeight = verified.height;
    job.durationSec = verified.durationSec;
    job.outputSize = outStats.size;
    job.percent = 100;
    job.currentTimeSec = verified.durationSec;
    job.processingMs = Date.now() - job.startedAt;
    job.status = 'completed';
    broadcastJob(job);
  } catch (err) {
    safeUnlink(job.inputPath);
    safeUnlink(job.outputPath);
    if (job.cancelled) {
      job.status = 'cancelled';
    } else {
      job.status = 'error';
      job.error = err instanceof Error ? err.message : 'Terjadi kesalahan pada proses Video Enhancer FFmpeg.';
    }
    job.processingMs = Date.now() - job.startedAt;
    broadcastJob(job);
  }
}

// Sweep expired temp jobs and abandoned staged uploads older than 20 minutes
setInterval(() => {
  const cutoff = Date.now() - 20 * 60 * 1000;
  for (const [id, job] of jobs.entries()) {
    if (job.createdAt < cutoff && job.status !== 'encoding' && job.status !== 'probing') {
      safeUnlink(job.inputPath);
      safeUnlink(job.outputPath);
      for (const res of job.listeners) {
        try {
          res.end();
        } catch {
          // ignore
        }
      }
      jobs.delete(id);
    }
  }
  for (const [upId, staged] of stagedUploads.entries()) {
    if (staged.createdAt < cutoff) {
      safeUnlink(staged.filePath);
      stagedUploads.delete(upId);
    }
  }
}, 5 * 60 * 1000);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, TEMP_ROOT);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = /^\.[a-z0-9]{1,6}$/.test(ext) ? ext : '.mp4';
    cb(null, `${crypto.randomUUID()}_in${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 500 * 1024 * 1024, // 500 MB max
  },
  fileFilter: (_req, file, cb) => {
    const isVideoMime = file.mimetype.startsWith('video/') || file.mimetype === 'application/octet-stream';
    if (!isVideoMime) {
      cb(new Error('Hanya file video yang diizinkan.'));
      return;
    }
    cb(null, true);
  },
});

async function startServer() {
  const app = express();
  app.use(express.json());

  // Initialize a staged chunked upload inside app-internal temp directory (avoids Cloud Run 32 MB single-request limit)
  app.post('/api/uploads/init', async (req: Request, res: Response) => {
    try {
      const fileName = String(req.body?.fileName || 'video.mp4');
      const fileSize = Number(req.body?.fileSize || 0);
      if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > 500 * 1024 * 1024) {
        res.status(400).json({ error: 'Ukuran video harus antara 1 byte hingga 500 MB.' });
        return;
      }

      const uploadId = crypto.randomUUID();
      const ext = path.extname(fileName).toLowerCase();
      const safeExt = /^\.[a-z0-9]{1,6}$/.test(ext) ? ext : '.mp4';
      const filePath = path.resolve(TEMP_ROOT, `${uploadId}_staged${safeExt}`);

      if (!isPathInsideTempRoot(filePath)) {
        res.status(400).json({ error: 'Path file temporer tidak valid.' });
        return;
      }

      await fs.promises.writeFile(filePath, Buffer.alloc(0));
      stagedUploads.set(uploadId, {
        uploadId,
        filePath,
        originalName: fileName,
        expectedSize: fileSize,
        receivedBytes: 0,
        createdAt: Date.now(),
      });

      res.status(201).json({ uploadId });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Gagal menyiapkan upload sementara.',
      });
    }
  });

  // Append raw binary chunk (up to 10 MB per request)
  app.post(
    '/api/uploads/:uploadId/chunk',
    express.raw({ type: 'application/octet-stream', limit: '10mb' }),
    async (req: Request, res: Response) => {
      const uploadId = String(req.params.uploadId || '');
      if (!UUID_REGEX.test(uploadId)) {
        res.status(400).json({ error: 'ID upload tidak valid.' });
        return;
      }

      const staged = stagedUploads.get(uploadId);
      if (!staged || !isPathInsideTempRoot(staged.filePath)) {
        res.status(404).json({ error: 'Sesi upload tidak ditemukan atau sudah kedaluwarsa.' });
        return;
      }

      const chunk = req.body as Buffer;
      if (!Buffer.isBuffer(chunk) || chunk.length === 0) {
        res.status(400).json({ error: 'Chunk video kosong.' });
        return;
      }

      if (staged.receivedBytes + chunk.length > 500 * 1024 * 1024) {
        safeUnlink(staged.filePath);
        stagedUploads.delete(uploadId);
        res.status(413).json({ error: 'Total ukuran file melebihi batas 500 MB.' });
        return;
      }

      await fs.promises.appendFile(staged.filePath, chunk);
      staged.receivedBytes += chunk.length;
      res.json({ uploadId, receivedBytes: staged.receivedBytes });
    }
  );

  // Cancel & cleanup staged upload
  app.delete('/api/uploads/:uploadId', (req: Request, res: Response) => {
    const uploadId = String(req.params.uploadId || '');
    if (!UUID_REGEX.test(uploadId)) {
      res.status(400).json({ error: 'ID upload tidak valid.' });
      return;
    }
    const staged = stagedUploads.get(uploadId);
    if (staged) {
      safeUnlink(staged.filePath);
      stagedUploads.delete(uploadId);
    }
    res.json({ deleted: true });
  });

  // Engine & Android license info endpoint
  app.get('/api/ffmpeg/info', async (_req: Request, res: Response) => {
    try {
      const versionOut = await new Promise<string>((resolve) => {
        const proc = spawn('ffmpeg', ['-version'], { shell: false });
        let out = '';
        proc.stdout.on('data', (d) => {
          out += d.toString();
        });
        proc.on('close', () => resolve(out.split(/\r?\n/)[0] || 'FFmpeg'));
        proc.on('error', () => resolve('Tidak tersedia'));
      });

      res.json({
        available: versionOut !== 'Tidak tersedia',
        engineVersion: versionOut,
        supportedCodecs: ['h264', 'h265'],
        supportedResolutions: ['480p', '720p', '1080p', '2K', '4K'],
        videoBitrateRangeKbps: { min: 500, max: 50000 },
        audioBitratesKbps: [64, 96, 128, 192, 320],
        outputFormat: 'mp4',
      });
    } catch {
      res.status(500).json({ available: false });
    }
  });

  // Helper to resolve either staged chunked uploadId or direct multipart upload
  const resolveInputFile = (
    req: Request,
    res: Response,
    onResolved: (fileInfo: { path: string; originalname: string; size: number }) => void
  ) => {
    const contentType = String(req.headers['content-type'] || '');
    if (contentType.includes('application/json')) {
      const uploadId = String(req.body?.uploadId || '');
      if (!UUID_REGEX.test(uploadId)) {
        res.status(400).json({ error: 'ID upload video tidak valid.' });
        return;
      }
      const staged = stagedUploads.get(uploadId);
      if (!staged || !isPathInsideTempRoot(staged.filePath) || !fs.existsSync(staged.filePath)) {
        res.status(404).json({ error: 'File upload video tidak ditemukan di penyimpanan sementara.' });
        return;
      }
      stagedUploads.delete(uploadId);
      onResolved({
        path: staged.filePath,
        originalname: staged.originalName,
        size: staged.receivedBytes,
      });
      return;
    }

    upload.single('video')(req, res, (uploadErr) => {
      if (uploadErr) {
        res.status(400).json({
          error: uploadErr instanceof Error ? uploadErr.message : 'Gagal mengunggah video.',
        });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'File video tidak ditemukan dalam permintaan.' });
        return;
      }
      onResolved({
        path: req.file.path,
        originalname: req.file.originalname,
        size: req.file.size,
      });
    });
  };

  // Start real FFmpeg compression job
  app.post('/api/compress', (req: Request, res: Response) => {
    resolveInputFile(req, res, (inputFile) => {
      const rawRes = String(req.body?.resolution || '720p') as ResolutionPreset;
      const rawCodec = String(req.body?.codec || 'h264') as VideoCodec;
      const rawMode = String(req.body?.bitrateMode || 'preset') as BitrateMode;
      const rawVideoKbps = Number(req.body?.videoBitrateKbps ?? 2000);
      const rawAudioKbps = Number(req.body?.audioBitrateKbps ?? 128);

      if (!ALLOWED_RESOLUTIONS.has(rawRes)) {
        safeUnlink(inputFile.path);
        res.status(400).json({ error: 'Resolusi tidak valid. Gunakan 480p, 720p, 1080p, 2K, atau 4K.' });
        return;
      }

      if (!ALLOWED_CODECS.has(rawCodec)) {
        safeUnlink(inputFile.path);
        res.status(400).json({ error: 'Codec tidak valid. Gunakan H.264 atau H.265.' });
        return;
      }

      if (!ALLOWED_BITRATE_MODES.has(rawMode)) {
        safeUnlink(inputFile.path);
        res.status(400).json({ error: 'Mode bitrate tidak valid.' });
        return;
      }

      if (rawMode !== 'original' && (!Number.isFinite(rawVideoKbps) || rawVideoKbps < 500 || rawVideoKbps > 50000)) {
        safeUnlink(inputFile.path);
        res.status(400).json({ error: 'Video bitrate harus berada di antara 500 Kbps hingga 50.000 Kbps (50 Mbps).' });
        return;
      }

      if (!ALLOWED_AUDIO_BITRATES.has(rawAudioKbps)) {
        safeUnlink(inputFile.path);
        res.status(400).json({ error: 'Audio bitrate harus 64, 96, 128, 192, atau 320 Kbps.' });
        return;
      }

      const jobId = crypto.randomUUID();
      const outputPath = path.resolve(TEMP_ROOT, `${jobId}_out.mp4`);
      if (!isPathInsideTempRoot(inputFile.path) || !isPathInsideTempRoot(outputPath)) {
        safeUnlink(inputFile.path);
        res.status(400).json({ error: 'Path file tidak valid.' });
        return;
      }

      const safeBase = sanitizeBaseName(inputFile.originalname);
      const outputFileName = `${safeBase}_patch_${rawRes}_${rawCodec}_${makeUniqueStamp()}.mp4`;

      const job: CompressionJob = {
        jobId,
        jobType: 'compress',
        status: 'queued',
        percent: 0,
        currentTimeSec: 0,
        durationSec: 1,
        speed: '0x',
        appliedVideoBitrateKbps: rawMode === 'original' ? 0 : Math.round(rawVideoKbps),
        appliedAudioBitrateKbps: rawAudioKbps,
        audioStrategy: 'transcoded_aac',
        codec: rawCodec,
        resolution: rawRes,
        targetWidth: 0,
        targetHeight: 0,
        originalSize: inputFile.size,
        outputSize: 0,
        processingMs: 0,
        ffmpegCommandPreview: '',
        inputPath: inputFile.path,
        outputPath,
        outputFileName,
        bitrateMode: rawMode,
        requestedVideoBitrateKbps: Math.round(rawVideoKbps),
        cancelled: false,
        createdAt: Date.now(),
        startedAt: Date.now(),
        listeners: new Set(),
      };

      jobs.set(jobId, job);
      void runCompressionJob(job);

      res.status(202).json(toSnapshot(job));
    });
  });

  // Start real FFmpeg Video Enhancer job
  app.post('/api/enhance', (req: Request, res: Response) => {
    resolveInputFile(req, res, (inputFile) => {
      const rawPreset = String(req.body?.presetId || 'smooth_30') as EnhancePresetId;
      if (!ALLOWED_ENHANCE_PRESETS.has(rawPreset)) {
        safeUnlink(inputFile.path);
        res.status(400).json({
          error: 'Preset Video Enhancer tidak valid.',
        });
        return;
      }

      const preset = ENHANCE_PRESETS[rawPreset];
      const jobId = crypto.randomUUID();
      const outputPath = path.resolve(TEMP_ROOT, `${jobId}_out.mp4`);
      if (!isPathInsideTempRoot(inputFile.path) || !isPathInsideTempRoot(outputPath)) {
        safeUnlink(inputFile.path);
        res.status(400).json({ error: 'Path file tidak valid.' });
        return;
      }

      const safeBase = sanitizeBaseName(inputFile.originalname);
      const outputFileName = `${safeBase}_enhanced_${preset.id}_${makeUniqueStamp()}.mp4`;

      const job: CompressionJob = {
        jobId,
        jobType: 'enhance',
        status: 'queued',
        percent: 0,
        currentTimeSec: 0,
        durationSec: 1,
        speed: '0x',
        appliedVideoBitrateKbps: preset.videoBitrateKbps,
        appliedAudioBitrateKbps: 0,
        audioStrategy: 'copy',
        codec: 'h264',
        resolution: 'source',
        enhancePreset: preset.id,
        fps: preset.fps,
        targetWidth: 0,
        targetHeight: 0,
        originalSize: inputFile.size,
        outputSize: 0,
        processingMs: 0,
        ffmpegCommandPreview: '',
        inputPath: inputFile.path,
        outputPath,
        outputFileName,
        bitrateMode: 'preset',
        requestedVideoBitrateKbps: preset.videoBitrateKbps,
        cancelled: false,
        createdAt: Date.now(),
        startedAt: Date.now(),
        listeners: new Set(),
      };

      jobs.set(jobId, job);
      void runEnhancementJob(job, preset);

      res.status(202).json(toSnapshot(job));
    });
  });

  // Real-time SSE progress stream
  app.get('/api/compress/:jobId/events', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!UUID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'ID pekerjaan tidak valid.' });
      return;
    }

    const job = jobs.get(jobId);
    if (!job) {
      res.status(404).json({ error: 'Pekerjaan kompresi tidak ditemukan.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    job.listeners.add(res);
    res.write(`data: ${JSON.stringify(toSnapshot(job))}\n\n`);

    req.on('close', () => {
      job.listeners.delete(res);
    });
  });

  // Polling fallback status
  app.get('/api/compress/:jobId/status', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!UUID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'ID pekerjaan tidak valid.' });
      return;
    }
    const job = jobs.get(jobId);
    if (!job) {
      res.status(404).json({ error: 'Pekerjaan kompresi tidak ditemukan.' });
      return;
    }
    res.json(toSnapshot(job));
  });

  // Cancel active FFmpeg job
  app.post('/api/compress/:jobId/cancel', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!UUID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'ID pekerjaan tidak valid.' });
      return;
    }

    const job = jobs.get(jobId);
    if (!job) {
      res.status(404).json({ error: 'Pekerjaan kompresi tidak ditemukan.' });
      return;
    }

    job.cancelled = true;
    job.status = 'cancelled';
    if (job.process && !job.process.killed) {
      const proc = job.process;
      proc.kill('SIGTERM');
      setTimeout(() => {
        if (!proc.killed) {
          proc.kill('SIGKILL');
        }
      }, 1500);
    }

    safeUnlink(job.inputPath);
    safeUnlink(job.outputPath);
    broadcastJob(job);
    res.json(toSnapshot(job));
  });

  // Download resulting MP4
  app.get('/api/compress/:jobId/download', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!UUID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'ID pekerjaan tidak valid.' });
      return;
    }

    const job = jobs.get(jobId);
    if (!job || job.status !== 'completed' || !isPathInsideTempRoot(job.outputPath)) {
      res.status(404).json({ error: 'File MP4 hasil belum siap atau sudah kedaluwarsa.' });
      return;
    }

    if (!fs.existsSync(job.outputPath)) {
      res.status(404).json({ error: 'File MP4 tidak ditemukan.' });
      return;
    }

    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Content-Disposition', `attachment; filename="${job.outputFileName}"`);
    const stream = fs.createReadStream(job.outputPath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Gagal membaca stream MP4.' });
      }
    });
    stream.pipe(res);
  });

  // Explicit cleanup once client saves MP4 locally
  app.delete('/api/compress/:jobId', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!UUID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'ID pekerjaan tidak valid.' });
      return;
    }
    const job = jobs.get(jobId);
    if (job) {
      safeUnlink(job.inputPath);
      safeUnlink(job.outputPath);
      for (const listener of job.listeners) {
        try {
          listener.end();
        } catch {
          // ignore
        }
      }
      jobs.delete(jobId);
    }
    res.json({ deleted: true });
  });

  // TikTok Checker public metadata & oEmbed route (read-only, no login/cookies required)
  app.post('/api/tiktok/check', async (req: Request, res: Response) => {
    try {
      const url = typeof req.body?.url === 'string' ? req.body.url : '';
      const forceRefresh = Boolean(req.body?.forceRefresh);
      const result = await checkTikTokUrl(url, { forceRefresh });
      res.json(result);
    } catch (err) {
      if (err instanceof TikTokCheckError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal memeriksa metadata video TikTok dari server.',
      });
    }
  });

  // Local video FFprobe FPS & CFR/VFR analyzer endpoint (fallback & local inspection)
  app.post('/api/probe/local-fps', (req: Request, res: Response) => {
    resolveInputFile(req, res, async (inputFile) => {
      try {
        if (!isPathInsideTempRoot(inputFile.path)) {
          res.status(400).json({ error: 'Path file sementara tidak valid.' });
          return;
        }
        const probed = await analyzeLocalVideoWithFfprobe(
          inputFile.path,
          inputFile.originalname,
          inputFile.size
        );
        res.json(probed);
      } catch (err) {
        res.status(422).json({
          error:
            err instanceof Error
              ? err.message
              : 'Gagal menganalisis FPS video lokal dengan FFprobe.',
        });
      } finally {
        safeUnlink(inputFile.path);
      }
    });
  });

  // Always return structured JSON on /api/* 404s and unexpected Express errors (never HTML)
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    const message = err instanceof Error ? err.message : 'Terjadi kesalahan internal pada server API.';
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  });

  // Mount Vite middleware in development or serve dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PATCH VIDEO server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PATCH VIDEO server:', err);
  process.exit(1);
});
