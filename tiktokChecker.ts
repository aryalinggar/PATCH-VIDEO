import type { LocalVideoFpsResult, TikTokCheckResult } from '../types/video';

const CLIENT_ALLOWED_TIKTOK_HOSTS = new Set<string>([
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
  'vm.tiktok.com',
  'vt.tiktok.com',
]);

const PROBE_CHUNK_BYTES = 4 * 1024 * 1024;

export function validateClientTikTokUrl(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return 'Masukkan URL video TikTok terlebih dahulu.';
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return 'Format URL tidak valid. Contoh: https://www.tiktok.com/@username/video/123456789';
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return 'URL harus diawali dengan https:// atau http://.';
  }

  const host = parsed.hostname.toLowerCase();
  if (!CLIENT_ALLOWED_TIKTOK_HOSTS.has(host)) {
    return 'URL harus berasal dari domain resmi TikTok (tiktok.com, vm.tiktok.com, atau vt.tiktok.com).';
  }

  const isShortHost = host === 'vm.tiktok.com' || host === 'vt.tiktok.com';
  const hasVideoPath =
    /\/@[^/]+\/video\/\d+/.test(parsed.pathname) ||
    /\/video\/\d+/.test(parsed.pathname) ||
    /\/v\/\d+/.test(parsed.pathname) ||
    /^\/t\/[A-Za-z0-9_-]+/.test(parsed.pathname) ||
    (isShortHost && parsed.pathname.replace(/\//g, '').length >= 4);

  if (!hasVideoPath) {
    return 'URL belum mengarah ke video TikTok spesifik. Contoh: https://www.tiktok.com/@username/video/123456789';
  }

  return null;
}

export async function checkTikTokVideo(
  url: string,
  options?: { signal?: AbortSignal; forceRefresh?: boolean }
): Promise<TikTokCheckResult> {
  const res = await fetch('/api/tiktok/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: url.trim(),
      forceRefresh: Boolean(options?.forceRefresh),
    }),
    signal: options?.signal,
  });

  const text = await res.text();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Respons server tidak valid (HTTP ${res.status}).`);
  }

  if (!res.ok) {
    throw new Error(
      typeof parsed.error === 'string'
        ? parsed.error
        : `Gagal memeriksa video TikTok (HTTP ${res.status}).`
    );
  }

  return parsed as unknown as TikTokCheckResult;
}

export async function analyzeLocalVideoFps(
  file: File,
  signal?: AbortSignal
): Promise<LocalVideoFpsResult> {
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

  const initJson = (await initRes.json().catch(() => ({}))) as {
    uploadId?: string;
    error?: string;
  };
  if (!initRes.ok || !initJson.uploadId) {
    throw new Error(initJson.error || `Gagal menyiapkan analisis video lokal (HTTP ${initRes.status}).`);
  }

  const uploadId = initJson.uploadId;
  try {
    let offset = 0;
    while (offset < file.size) {
      const end = Math.min(file.size, offset + PROBE_CHUNK_BYTES);
      const chunkRes = await fetch(`/api/uploads/${uploadId}/chunk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file.slice(offset, end),
        signal,
      });
      if (!chunkRes.ok) {
        const errBody = (await chunkRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `Gagal mengirim video lokal ke FFprobe (HTTP ${chunkRes.status}).`);
      }
      offset = end;
    }

    const probeRes = await fetch('/api/probe/local-fps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uploadId }),
      signal,
    });
    const probeJson = (await probeRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (!probeRes.ok) {
      throw new Error(
        typeof probeJson.error === 'string'
          ? probeJson.error
          : `Analisis FFprobe lokal gagal (HTTP ${probeRes.status}).`
      );
    }

    return probeJson as unknown as LocalVideoFpsResult;
  } catch (err) {
    fetch(`/api/uploads/${uploadId}`, { method: 'DELETE' }).catch(() => {});
    throw err;
  }
}
