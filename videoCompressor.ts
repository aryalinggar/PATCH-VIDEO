import type {
  AudioBitrateKbps,
  AudioStrategy,
  CompressionResult,
  EnhancePresetId,
  EnhanceResult,
  ResolutionPreset,
  VideoBitratePresetId,
  VideoCodec,
  VideoSource,
} from '../types/video';
import { ENHANCE_PRESET_LIST } from './formatters';

const CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB chunks (safe below Cloud Run 32 MB request limit)

export interface CompressionProgress {
  phase: 'uploading' | 'probing' | 'encoding' | 'verifying';
  percent: number;
  currentTimeSec: number;
  durationSec: number;
  speed: string;
  elapsedMs: number;
  appliedVideoBitrateKbps?: number;
}

export interface FfmpegCompressOptions {
  resolution: ResolutionPreset;
  codec: VideoCodec;
  bitratePreset: VideoBitratePresetId;
  videoBitrateKbps: number;
  audioBitrateKbps: AudioBitrateKbps;
}

interface ServerJobSnapshot {
  jobId: string;
  jobType: 'compress' | 'enhance';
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

export interface FfmpegEngineInfo {
  available: boolean;
  engineVersion: string;
  supportedCodecs: string[];
  supportedResolutions: string[];
}

export async function fetchFfmpegEngineInfo(): Promise<FfmpegEngineInfo | null> {
  try {
    const res = await fetch('/api/ffmpeg/info');
    if (!res.ok) return null;
    return (await res.json()) as FfmpegEngineInfo;
  } catch {
    return null;
  }
}

export async function extractVideoMetadata(file: File): Promise<VideoSource> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;
  video.src = objectUrl;

  await new Promise<void>((resolve, reject) => {
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Gagal membaca file video. Pastikan format video didukung oleh perangkat.'));
    };
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('error', onError);
    };
    video.addEventListener('loadedmetadata', onLoaded);
    video.addEventListener('error', onError);
  });

  const width = video.videoWidth || 1280;
  const height = video.videoHeight || 720;
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
  const estimatedBitrateKbps = Math.min(
    50000,
    Math.max(500, Math.round(((file.size * 8) / duration) / 1000))
  );

  let thumbnailDataUrl = '';
  try {
    const seekTarget = Math.min(0.6, duration * 0.15);
    video.currentTime = seekTarget;
    await new Promise<void>((resolve) => {
      const done = () => {
        video.removeEventListener('seeked', done);
        resolve();
      };
      video.addEventListener('seeked', done);
      setTimeout(done, 800);
    });

    const thumbW = 480;
    const thumbH = Math.max(120, Math.round((thumbW * height) / width));
    const canvas = document.createElement('canvas');
    canvas.width = thumbW;
    canvas.height = thumbH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, thumbW, thumbH);
      thumbnailDataUrl = canvas.toDataURL('image/jpeg', 0.82);
    }
  } catch {
    thumbnailDataUrl = '';
  }

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    file,
    objectUrl,
    name: file.name,
    size: file.size,
    width,
    height,
    duration,
    estimatedBitrateKbps,
    mimeType: file.type || 'video/mp4',
    thumbnailDataUrl,
  };
}

async function safeParseJsonResponse(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(
      `Server mengembalikan respons non-JSON (HTTP ${res.status}). Pastikan ukuran file valid dan koneksi stabil.`
    );
  }
}

async function uploadFileInChunks(
  file: File,
  sourceDuration: number,
  startTime: number,
  onProgress: (progress: CompressionProgress) => void,
  signal?: AbortSignal
): Promise<string> {
  if (signal?.aborted) {
    throw new DOMException('Proses dibatalkan oleh pengguna.', 'AbortError');
  }

  const initRes = await fetch('/api/uploads/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || 'video/mp4',
    }),
    signal,
  });

  const initJson = await safeParseJsonResponse(initRes);
  if (!initRes.ok || typeof initJson.uploadId !== 'string') {
    throw new Error(
      typeof initJson.error === 'string'
        ? initJson.error
        : `Gagal memulai unggahan video (HTTP ${initRes.status}).`
    );
  }

  const uploadId = initJson.uploadId;
  const cleanupStaged = () => {
    fetch(`/api/uploads/${uploadId}`, { method: 'DELETE' }).catch(() => {});
  };

  try {
    let offset = 0;
    const totalBytes = Math.max(1, file.size);

    while (offset < file.size) {
      if (signal?.aborted) {
        cleanupStaged();
        throw new DOMException('Proses dibatalkan oleh pengguna.', 'AbortError');
      }

      const end = Math.min(file.size, offset + CHUNK_SIZE_BYTES);
      const slice = file.slice(offset, end);
      const baseOffset = offset;

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `/api/uploads/${uploadId}/chunk`, true);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');

        const onAbort = () => {
          xhr.abort();
          reject(new DOMException('Proses dibatalkan oleh pengguna.', 'AbortError'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });

        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            const uploadedSoFar = Math.min(totalBytes, baseOffset + e.loaded);
            const pct = Math.min(100, Math.round((uploadedSoFar / totalBytes) * 100));
            onProgress({
              phase: 'uploading',
              percent: pct,
              currentTimeSec: 0,
              durationSec: sourceDuration,
              speed: '—',
              elapsedMs: Math.round(performance.now() - startTime),
            });
          }
        };

        xhr.onload = () => {
          signal?.removeEventListener('abort', onAbort);
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve();
          } else {
            let errMsg = `Gagal mengirim potongan video (HTTP ${xhr.status}).`;
            try {
              const parsed = JSON.parse(xhr.responseText);
              if (parsed?.error) errMsg = String(parsed.error);
            } catch {
              // keep HTTP message
            }
            reject(new Error(errMsg));
          }
        };

        xhr.onerror = () => {
          signal?.removeEventListener('abort', onAbort);
          reject(new Error('Koneksi ke mesin FFmpeg terputus saat mengunggah video.'));
        };

        xhr.send(slice);
      });

      offset = end;
    }

    return uploadId;
  } catch (err) {
    cleanupStaged();
    throw err;
  }
}

async function verifyMp4Blob(blob: Blob, expectedSize: number): Promise<void> {
  if (!blob || blob.size <= 0) {
    throw new Error('File MP4 hasil kosong (0 byte). Penyimpanan dibatalkan.');
  }
  if (expectedSize > 0 && blob.size !== expectedSize) {
    throw new Error(
      `Ukuran file terunduh (${blob.size} B) tidak cocok dengan ukuran hasil FFmpeg (${expectedSize} B).`
    );
  }
  const headerBuf = await blob.slice(0, 16).arrayBuffer();
  const bytes = new Uint8Array(headerBuf);
  if (bytes.length < 8) {
    throw new Error('Header file MP4 tidak lengkap.');
  }
  const boxType = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
  if (boxType !== 'ftyp') {
    throw new Error('File hasil bukan kontainer MP4 yang valid.');
  }
}

async function runFfmpegJobFlow(
  endpoint: string,
  file: File,
  payloadBody: Record<string, unknown>,
  sourceDuration: number,
  onProgress: (progress: CompressionProgress) => void,
  signal?: AbortSignal
): Promise<{ snapshot: ServerJobSnapshot; blob: Blob }> {
  const startTime = performance.now();

  // Step 1: Upload video safely in 4 MB chunks into internal temp storage
  const uploadId = await uploadFileInChunks(file, sourceDuration, startTime, onProgress, signal);

  if (signal?.aborted) {
    fetch(`/api/uploads/${uploadId}`, { method: 'DELETE' }).catch(() => {});
    throw new DOMException('Proses dibatalkan oleh pengguna.', 'AbortError');
  }

  // Step 2: Start FFmpeg processing job referencing staged uploadId
  const startRes = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payloadBody, uploadId }),
    signal,
  });

  const startJson = await safeParseJsonResponse(startRes);
  if (!startRes.ok || typeof startJson.jobId !== 'string') {
    fetch(`/api/uploads/${uploadId}`, { method: 'DELETE' }).catch(() => {});
    throw new Error(
      typeof startJson.error === 'string'
        ? startJson.error
        : `Gagal memulai proses FFmpeg (HTTP ${startRes.status}).`
    );
  }

  const initialJob = startJson as unknown as ServerJobSnapshot;
  const jobId = initialJob.jobId;

  const cancelJobOnServer = () => {
    fetch(`/api/compress/${jobId}/cancel`, { method: 'POST' }).catch(() => {});
  };
  signal?.addEventListener('abort', cancelJobOnServer, { once: true });

  // Step 3: Subscribe to real-time FFmpeg progress via SSE (with polling fallback)
  const completedSnapshot = await new Promise<ServerJobSnapshot>((resolve, reject) => {
    let settled = false;
    let pollTimer: number | null = null;
    const eventSource = new EventSource(`/api/compress/${jobId}/events`);

    const cleanup = () => {
      if (pollTimer !== null) window.clearInterval(pollTimer);
      eventSource.close();
      signal?.removeEventListener('abort', onLocalAbort);
    };

    const handleSnapshot = (snap: ServerJobSnapshot) => {
      if (settled) return;

      if (snap.status === 'probing' || snap.status === 'queued') {
        onProgress({
          phase: 'probing',
          percent: 0,
          currentTimeSec: 0,
          durationSec: snap.durationSec || sourceDuration,
          speed: '—',
          elapsedMs: Math.round(performance.now() - startTime),
          appliedVideoBitrateKbps: snap.appliedVideoBitrateKbps,
        });
      } else if (snap.status === 'encoding') {
        onProgress({
          phase: 'encoding',
          percent: snap.percent,
          currentTimeSec: snap.currentTimeSec,
          durationSec: snap.durationSec || sourceDuration,
          speed: snap.speed || '—',
          elapsedMs: Math.round(performance.now() - startTime),
          appliedVideoBitrateKbps: snap.appliedVideoBitrateKbps,
        });
      } else if (snap.status === 'completed') {
        settled = true;
        cleanup();
        resolve(snap);
      } else if (snap.status === 'cancelled') {
        settled = true;
        cleanup();
        reject(new DOMException('Proses dibatalkan oleh pengguna.', 'AbortError'));
      } else if (snap.status === 'error') {
        settled = true;
        cleanup();
        reject(new Error(snap.error || 'Proses FFmpeg gagal.'));
      }
    };

    const onLocalAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException('Proses dibatalkan oleh pengguna.', 'AbortError'));
    };
    signal?.addEventListener('abort', onLocalAbort, { once: true });

    eventSource.onmessage = (event) => {
      try {
        const snap = JSON.parse(event.data) as ServerJobSnapshot;
        handleSnapshot(snap);
      } catch {
        // ignore malformed chunk
      }
    };

    eventSource.onerror = () => {
      if (pollTimer === null && !settled) {
        pollTimer = window.setInterval(async () => {
          try {
            const res = await fetch(`/api/compress/${jobId}/status`);
            if (res.ok) {
              const snap = (await res.json()) as ServerJobSnapshot;
              handleSnapshot(snap);
            }
          } catch {
            // retry next tick
          }
        }, 700);
      }
    };
  });

  signal?.removeEventListener('abort', cancelJobOnServer);

  if (signal?.aborted) {
    throw new DOMException('Proses dibatalkan oleh pengguna.', 'AbortError');
  }

  // Step 4: Download & strictly verify MP4 container + byte size before completing
  onProgress({
    phase: 'verifying',
    percent: 100,
    currentTimeSec: completedSnapshot.durationSec,
    durationSec: completedSnapshot.durationSec,
    speed: completedSnapshot.speed,
    elapsedMs: Math.round(performance.now() - startTime),
    appliedVideoBitrateKbps: completedSnapshot.appliedVideoBitrateKbps,
  });

  const downloadRes = await fetch(`/api/compress/${jobId}/download`, { signal });
  if (!downloadRes.ok) {
    throw new Error(`Gagal mengambil file MP4 hasil FFmpeg (HTTP ${downloadRes.status}).`);
  }
  const mp4Blob = new Blob([await downloadRes.arrayBuffer()], { type: 'video/mp4' });
  await verifyMp4Blob(mp4Blob, completedSnapshot.outputSize);

  fetch(`/api/compress/${jobId}`, { method: 'DELETE' }).catch(() => {});

  return { snapshot: completedSnapshot, blob: mp4Blob };
}

export async function compressVideoWithFfmpeg(
  source: VideoSource,
  options: FfmpegCompressOptions,
  onProgress: (progress: CompressionProgress) => void,
  signal?: AbortSignal
): Promise<CompressionResult> {
  const bitrateMode =
    options.bitratePreset === 'original'
      ? 'original'
      : options.bitratePreset === 'manual'
      ? 'manual'
      : 'preset';

  const { snapshot, blob } = await runFfmpegJobFlow(
    '/api/compress',
    source.file,
    {
      resolution: options.resolution,
      codec: options.codec,
      bitrateMode,
      videoBitrateKbps: options.videoBitrateKbps,
      audioBitrateKbps: options.audioBitrateKbps,
    },
    source.duration,
    onProgress,
    signal
  );

  const baseName = source.name.replace(/\.[^/.]+$/, '');
  const fileName =
    snapshot.outputFileName || `${baseName}_patch_${options.resolution}_${options.codec}_${Date.now()}.mp4`;

  return {
    id: snapshot.jobId,
    blob,
    objectUrl: URL.createObjectURL(blob),
    fileName,
    mimeType: 'video/mp4',
    size: blob.size,
    width: snapshot.targetWidth,
    height: snapshot.targetHeight,
    duration: snapshot.durationSec || source.duration,
    resolution: options.resolution,
    codec: options.codec,
    videoBitrateKbps: snapshot.appliedVideoBitrateKbps,
    audioBitrateKbps: options.audioBitrateKbps,
    bitratePreset: options.bitratePreset,
    ffmpegCommandPreview: snapshot.ffmpegCommandPreview,
    processingMs: snapshot.processingMs,
    createdAt: Date.now(),
  };
}

export async function enhanceVideoWithFfmpeg(
  source: VideoSource,
  presetId: EnhancePresetId,
  onProgress: (progress: CompressionProgress) => void,
  signal?: AbortSignal
): Promise<EnhanceResult> {
  const { snapshot, blob } = await runFfmpegJobFlow(
    '/api/enhance',
    source.file,
    { presetId },
    source.duration,
    onProgress,
    signal
  );

  const spec = ENHANCE_PRESET_LIST.find((p) => p.id === presetId);
  const baseName = source.name.replace(/\.[^/.]+$/, '');
  const fileName = snapshot.outputFileName || `${baseName}_enhanced_${presetId}_${Date.now()}.mp4`;

  return {
    id: snapshot.jobId,
    blob,
    objectUrl: URL.createObjectURL(blob),
    fileName,
    mimeType: 'video/mp4',
    size: blob.size,
    width: snapshot.targetWidth,
    height: snapshot.targetHeight,
    duration: snapshot.durationSec || source.duration,
    presetId,
    presetLabel: spec?.label || presetId,
    fps: snapshot.fps || spec?.fps || 30,
    videoBitrateKbps: snapshot.appliedVideoBitrateKbps,
    audioStrategy: snapshot.audioStrategy,
    ffmpegCommandPreview: snapshot.ffmpegCommandPreview,
    processingMs: snapshot.processingMs,
    createdAt: Date.now(),
  };
}

export async function createSampleTestVideo(): Promise<File> {
  const width = 1280;
  const height = 720;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas tidak didukung di browser ini.');
  }

  const stream = canvas.captureStream(30);
  const candidates = ['video/mp4', 'video/webm;codecs=vp8', 'video/webm'];
  const mimeType = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

  const recorder = new MediaRecorder(stream, {
    ...(mimeType ? { mimeType } : {}),
    videoBitsPerSecond: 4_500_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const stopped = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || 'video/webm' }));
  });

  recorder.start(200);
  const totalFrames = 90;

  for (let frame = 0; frame < totalFrames; frame++) {
    const t = frame / totalFrames;
    ctx.fillStyle = frame % 30 < 15 ? '#0F172A' : '#1E293B';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#2563EB';
    const xPos = Math.round(t * (width - 280));
    ctx.fillRect(xPos, 140, 280, 280);

    ctx.fillStyle = '#22D3EE';
    ctx.fillRect(xPos + 24, 164, 232, 232);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '900 64px sans-serif';
    ctx.fillText('PATCH VIDEO TEST', 72, 100);
    ctx.font = '700 32px monospace';
    ctx.fillText(`FRAME ${String(frame + 1).padStart(2, '0')} / ${totalFrames}`, 72, 540);
    ctx.fillText('1280x720 · SAMPEL LOKAL', 72, 596);

    await new Promise((r) => setTimeout(r, 33));
  }

  recorder.stop();
  const blob = await stopped;
  const ext = (blob.type || mimeType).includes('mp4') ? 'mp4' : 'webm';
  return new File([blob], `sampel_patch_video.${ext}`, { type: blob.type || `video/${ext}` });
}
