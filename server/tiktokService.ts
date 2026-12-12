import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  FrameRateMode,
  LocalVideoFpsResult,
  TikTokCheckResult,
  TikTokQualityVariant,
} from '../src/types/video';

const ALLOWED_TIKTOK_HOSTS = new Set<string>([
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
  'vm.tiktok.com',
  'vt.tiktok.com',
]);

const SHORT_TIKTOK_HOSTS = new Set<string>(['vm.tiktok.com', 'vt.tiktok.com']);

const ALLOWED_MEDIA_HOST_SUFFIXES = [
  '.tiktok.com',
  '.tiktokcdn.com',
  '.tiktokcdn-us.com',
  '.tiktokv.com',
  '.byteoversea.com',
  '.musical.ly',
];

const WEB_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
};

const PROBE_TEMP_ROOT = path.resolve(os.tmpdir(), 'patch_video_tiktok_probe');
fs.mkdirSync(PROBE_TEMP_ROOT, { recursive: true });

const CACHE_TTL_MS = 2 * 60 * 1000;
const resultCache = new Map<string, { expiresAt: number; data: TikTokCheckResult }>();

export class TikTokCheckError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

function parseOptionalInt(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : null;
}

function parseOptionalPositiveInt(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

function parseFrameRateString(raw: unknown): number | null {
  if (typeof raw !== 'string' || !raw.includes('/')) return null;
  const [numStr, denStr] = raw.split('/');
  const num = Number(numStr);
  const den = Number(denStr);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0 || num <= 0) return null;
  const fps = num / den;
  if (!Number.isFinite(fps) || fps < 1 || fps > 240) return null;
  return Math.round(fps * 100) / 100;
}

export function validateTikTokUrlInput(rawInput: string): URL {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 500) {
    throw new TikTokCheckError(400, 'URL TikTok tidak boleh kosong atau terlalu panjang.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new TikTokCheckError(
      400,
      'Format URL tidak valid. Gunakan link lengkap seperti https://www.tiktok.com/@username/video/123456789.'
    );
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new TikTokCheckError(400, 'URL harus menggunakan protokol https:// atau http://.');
  }

  if (parsed.username || parsed.password) {
    throw new TikTokCheckError(400, 'URL TikTok tidak boleh mengandung kredensial.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_TIKTOK_HOSTS.has(host)) {
    throw new TikTokCheckError(
      400,
      'Domain tidak didukung. Masukkan URL resmi TikTok (tiktok.com, vm.tiktok.com, atau vt.tiktok.com).'
    );
  }

  parsed.protocol = 'https:';

  const isVideoPath =
    /\/@[^/]+\/video\/\d+/.test(parsed.pathname) ||
    /\/video\/\d+/.test(parsed.pathname) ||
    /\/v\/\d+/.test(parsed.pathname) ||
    /^\/t\/[A-Za-z0-9_-]+/.test(parsed.pathname) ||
    (SHORT_TIKTOK_HOSTS.has(host) && parsed.pathname.replace(/\//g, '').length >= 4);

  if (!isVideoPath) {
    throw new TikTokCheckError(
      400,
      'URL bukan link video TikTok. Contoh format yang valid: https://www.tiktok.com/@username/video/123456789'
    );
  }

  return parsed;
}

function assertSafeTikTokTarget(url: URL) {
  const host = url.hostname.toLowerCase();
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !ALLOWED_TIKTOK_HOSTS.has(host)) {
    throw new TikTokCheckError(400, 'Pengalihan URL keluar dari domain TikTok yang diizinkan.');
  }
  url.protocol = 'https:';
}

function isAllowedMediaCdnUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '443') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return null;
    }
    const allowed = ALLOWED_MEDIA_HOST_SUFFIXES.some(
      (suffix) => host === suffix.slice(1) || host.endsWith(suffix)
    );
    return allowed ? parsed : null;
  } catch {
    return null;
  }
}

async function resolveCanonicalUrl(initialUrl: URL): Promise<URL> {
  const host = initialUrl.hostname.toLowerCase();
  const needsRedirectResolution =
    SHORT_TIKTOK_HOSTS.has(host) || initialUrl.pathname.startsWith('/t/');

  if (!needsRedirectResolution) {
    return initialUrl;
  }

  let current = new URL(initialUrl.toString());
  for (let hop = 0; hop < 4; hop++) {
    assertSafeTikTokTarget(current);
    const res = await fetch(current.toString(), {
      method: 'GET',
      headers: WEB_HEADERS,
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) break;
      const nextUrl = new URL(loc, current);
      assertSafeTikTokTarget(nextUrl);
      current = nextUrl;
      if (/\/video\/\d+/.test(current.pathname)) {
        return current;
      }
      continue;
    }

    break;
  }

  return current;
}

function extractVideoIdFromUrl(url: URL): string | null {
  const match =
    url.pathname.match(/\/video\/(\d+)/) || url.pathname.match(/\/v\/(\d+)/);
  return match ? match[1] : null;
}

function extractHashtags(desc: string | null, rawItem: Record<string, unknown> | null): string[] {
  const tags = new Set<string>();

  if (rawItem && Array.isArray(rawItem.challenges)) {
    for (const ch of rawItem.challenges) {
      if (ch && typeof ch === 'object' && typeof (ch as { title?: unknown }).title === 'string') {
        const title = (ch as { title: string }).title.trim();
        if (title) tags.add(`#${title}`);
      }
    }
  }

  if (desc) {
    const matches = desc.match(/#[\p{L}\p{N}_]+/gu);
    if (matches) {
      for (const m of matches) tags.add(m);
    }
  }

  return Array.from(tags);
}

interface RawBitrateInfo {
  GearName?: string;
  Bitrate?: number;
  CodecType?: string;
  FPS?: number;
  PlayAddr?: {
    Width?: number;
    Height?: number;
    DataSize?: string | number;
    UrlList?: string[];
  };
}

function mapQualityVariant(label: string, entry: RawBitrateInfo | undefined): TikTokQualityVariant | null {
  if (!entry) return null;
  const w = parseOptionalPositiveInt(entry.PlayAddr?.Width);
  const h = parseOptionalPositiveInt(entry.PlayAddr?.Height);
  return {
    label,
    resolution: w && h ? `${w}×${h}` : null,
    fps: parseOptionalPositiveInt(entry.FPS),
    codec: entry.CodecType ? String(entry.CodecType).toUpperCase() : null,
    bitrateBps: parseOptionalPositiveInt(entry.Bitrate),
    fileSizeBytes: parseOptionalPositiveInt(entry.PlayAddr?.DataSize),
  };
}

function parseOptionalPositiveFloat(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : null;
}

export interface MediaStreamProbeResult {
  width: number | null;
  height: number | null;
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
  durationSec: number | null;
}

function inspectFrameTiming(
  filePath: string,
  countAllPackets: boolean
): Promise<{
  measuredAvgFps: number | null;
  isVariable: boolean | null;
  countedPackets: number | null;
}> {
  return new Promise((resolve) => {
    const proc = spawn(
      'ffprobe',
      [
        '-v',
        'quiet',
        '-print_format',
        'json',
        '-select_streams',
        'v:0',
        '-show_frames',
        '-show_entries',
        'frame=pkt_pts_time,best_effort_timestamp_time',
        '-read_intervals',
        '%+#90',
        filePath,
      ],
      { shell: false }
    );

    let stdout = '';
    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    proc.on('error', () => resolve({ measuredAvgFps: null, isVariable: null, countedPackets: null }));
    proc.on('close', async (code) => {
      let measuredAvgFps: number | null = null;
      let isVariable: boolean | null = null;

      if (code === 0 && stdout) {
        try {
          const parsed = JSON.parse(stdout) as {
            frames?: Array<{ pkt_pts_time?: string; best_effort_timestamp_time?: string }>;
          };
          const times = (parsed.frames ?? [])
            .map((f) => Number(f.best_effort_timestamp_time ?? f.pkt_pts_time))
            .filter((t) => Number.isFinite(t) && t >= 0);

          if (times.length >= 6) {
            const deltas: number[] = [];
            for (let i = 1; i < times.length; i++) {
              const dt = times[i] - times[i - 1];
              if (dt > 0.0005 && dt < 2.0) {
                deltas.push(dt);
              }
            }
            if (deltas.length >= 5) {
              const totalSpan = deltas.reduce((acc, v) => acc + v, 0);
              const mean = totalSpan / deltas.length;
              if (mean > 0) {
                const rawFps = 1 / mean;
                if (rawFps >= 1 && rawFps <= 240) {
                  measuredAvgFps = Math.round(rawFps * 100) / 100;
                }
                const variance =
                  deltas.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / deltas.length;
                const stdDev = Math.sqrt(variance);
                const cov = stdDev / mean;
                const minDt = Math.min(...deltas);
                const maxDt = Math.max(...deltas);
                const relSpread = (maxDt - minDt) / mean;
                isVariable = cov > 0.06 || relSpread > 0.28;
              }
            }
          }
        } catch {
          // ignore malformed frame data
        }
      }

      let countedPackets: number | null = null;
      if (countAllPackets) {
        countedPackets = await new Promise<number | null>((resolveCount) => {
          const countProc = spawn(
            'ffprobe',
            [
              '-v',
              'quiet',
              '-count_packets',
              '-select_streams',
              'v:0',
              '-show_entries',
              'stream=nb_read_packets',
              '-of',
              'csv=p=0',
              filePath,
            ],
            { shell: false }
          );
          let countOut = '';
          countProc.stdout.on('data', (d) => {
            countOut += d.toString();
          });
          countProc.on('error', () => resolveCount(null));
          countProc.on('close', () => {
            resolveCount(parseOptionalPositiveInt(countOut.trim()));
          });
        });
      }

      resolve({ measuredAvgFps, isVariable, countedPackets });
    });
  });
}

export function runFfprobeOnFile(
  filePath: string,
  options?: { isFullLocalFile?: boolean }
): Promise<MediaStreamProbeResult | null> {
  return new Promise((resolve) => {
    const proc = spawn(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { shell: false }
    );
    let stdout = '';
    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    proc.on('error', () => resolve(null));
    proc.on('close', async (code) => {
      if (code !== 0 || !stdout) {
        resolve(null);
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
            avg_frame_rate?: string;
            r_frame_rate?: string;
            nb_frames?: string;
            bit_rate?: string;
            duration?: string;
          }>;
        };
        const videoStream = parsed.streams?.find((s) => s.codec_type === 'video');
        if (!videoStream) {
          resolve(null);
          return;
        }

        const avgFrameRateRaw =
          typeof videoStream.avg_frame_rate === 'string' ? videoStream.avg_frame_rate : null;
        const rFrameRateRaw =
          typeof videoStream.r_frame_rate === 'string' ? videoStream.r_frame_rate : null;

        const avgFps = parseFrameRateString(avgFrameRateRaw);
        const realFps = parseFrameRateString(rFrameRateRaw);
        const nbFramesHeader = parseOptionalPositiveInt(videoStream.nb_frames);
        const durationSec =
          parseOptionalPositiveFloat(videoStream.duration) ??
          parseOptionalPositiveFloat(parsed.format?.duration);

        const needPacketCount = Boolean(options?.isFullLocalFile && !nbFramesHeader);
        const timing = await inspectFrameTiming(filePath, needPacketCount);

        const frameCount = nbFramesHeader ?? timing.countedPackets ?? null;
        const finalAvgFps = avgFps ?? timing.measuredAvgFps ?? null;
        const estimatedFps =
          !finalAvgFps && frameCount && durationSec && durationSec > 0
            ? Math.round((frameCount / durationSec) * 100) / 100
            : timing.measuredAvgFps;

        let frameRateMode: FrameRateMode = 'TIDAK TERSEDIA';
        if (timing.isVariable === true) {
          frameRateMode = 'VFR';
        } else if (finalAvgFps && realFps && Math.abs(finalAvgFps - realFps) > 1.5) {
          frameRateMode = 'VFR';
        } else if (timing.isVariable === false || (finalAvgFps && realFps)) {
          frameRateMode = 'CFR';
        }

        const primaryFps = finalAvgFps ?? realFps ?? estimatedFps ?? null;

        resolve({
          width: parseOptionalPositiveInt(videoStream.width),
          height: parseOptionalPositiveInt(videoStream.height),
          fps: primaryFps,
          avgFps: finalAvgFps,
          realFps,
          estimatedFps: estimatedFps ?? null,
          avgFrameRateRaw,
          rFrameRateRaw,
          frameCount,
          frameRateMode,
          codec: videoStream.codec_name ? String(videoStream.codec_name).toUpperCase() : null,
          bitrateBps:
            parseOptionalPositiveInt(videoStream.bit_rate) ??
            parseOptionalPositiveInt(parsed.format?.bit_rate),
          durationSec,
        });
      } catch {
        resolve(null);
      }
    });
  });
}

export async function analyzeLocalVideoWithFfprobe(
  filePath: string,
  fileName: string,
  fileSizeBytes: number
): Promise<LocalVideoFpsResult> {
  const probed = await runFfprobeOnFile(filePath, { isFullLocalFile: true });
  if (!probed) {
    throw new Error('FFprobe tidak dapat membaca stream video dari file lokal ini.');
  }
  const effectiveBitrateBps =
    probed.bitrateBps ??
    (probed.durationSec && probed.durationSec > 0 && fileSizeBytes > 0
      ? Math.round((fileSizeBytes * 8) / probed.durationSec)
      : null);

  return {
    fileName,
    fileSizeBytes,
    width: probed.width,
    height: probed.height,
    resolution: probed.width && probed.height ? `${probed.width}×${probed.height}` : null,
    codec: probed.codec,
    bitrateBps: effectiveBitrateBps,
    durationSec: probed.durationSec,
    avgFps: probed.avgFps,
    realFps: probed.realFps,
    estimatedFps: probed.estimatedFps,
    avgFrameRateRaw: probed.avgFrameRateRaw,
    rFrameRateRaw: probed.rFrameRateRaw,
    frameCount: probed.frameCount,
    frameRateMode: probed.frameRateMode,
    probedWithFfprobe: true,
    source: 'FFprobe Lokal Perangkat',
  };
}

async function probeTikTokMediaStream(
  candidateUrls: string[],
  cookiesHeader: string
): Promise<MediaStreamProbeResult | null> {
  for (const rawUrl of candidateUrls.slice(0, 3)) {
    let target = isAllowedMediaCdnUrl(rawUrl);
    if (!target) continue;

    const tempPath = path.resolve(PROBE_TEMP_ROOT, `${crypto.randomUUID()}.mp4`);
    if (!tempPath.startsWith(PROBE_TEMP_ROOT + path.sep)) continue;

    try {
      let res: globalThis.Response | null = null;
      for (let hop = 0; hop < 3; hop++) {
        const attempt = await fetch(target.toString(), {
          method: 'GET',
          headers: {
            'User-Agent': WEB_HEADERS['User-Agent'],
            Referer: 'https://www.tiktok.com/',
            Range: 'bytes=0-1572863', // bounded 1.5 MB header/stream sample
            ...(cookiesHeader ? { Cookie: cookiesHeader } : {}),
          },
          redirect: 'manual',
          signal: AbortSignal.timeout(5000),
        });

        if (attempt.status >= 300 && attempt.status < 400) {
          const loc = attempt.headers.get('location');
          if (!loc) break;
          const next = isAllowedMediaCdnUrl(new URL(loc, target).toString());
          if (!next) break;
          target = next;
          continue;
        }

        res = attempt;
        break;
      }

      if (!res || !res.ok) continue;

      const contentType = String(res.headers.get('content-type') || '').toLowerCase();
      if (contentType && !contentType.includes('video') && !contentType.includes('octet-stream')) {
        continue;
      }

      const buffer = Buffer.from(await res.arrayBuffer());
      if (buffer.length < 1024 || buffer.length > 2 * 1024 * 1024) continue;

      await fs.promises.writeFile(tempPath, buffer);
      const probed = await runFfprobeOnFile(tempPath);
      if (probed && (probed.fps || probed.width || probed.codec)) {
        return probed;
      }
    } catch {
      // Try next CDN URL mirror cleanly
    } finally {
      fs.promises.unlink(tempPath).catch(() => {});
    }
  }
  return null;
}

interface OEmbedPayload {
  title?: string;
  author_name?: string;
  author_unique_id?: string;
  thumbnail_url?: string;
  embed_product_id?: string;
}

async function fetchOEmbed(canonicalUrl: string): Promise<OEmbedPayload | null> {
  try {
    const oembedEndpoint = `https://www.tiktok.com/oembed?url=${encodeURIComponent(canonicalUrl)}`;
    const res = await fetch(oembedEndpoint, {
      headers: { 'User-Agent': 'curl/8.5.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as OEmbedPayload;
    return json && typeof json === 'object' ? json : null;
  } catch {
    return null;
  }
}

interface WebDetailResult {
  statusCode: number | null;
  statusMsg: string | null;
  wafBlocked: boolean;
  cookiesHeader: string;
  itemStruct: Record<string, unknown> | null;
}

async function fetchPublicWebDetail(canonicalUrl: string): Promise<WebDetailResult | null> {
  try {
    const res = await fetch(canonicalUrl, {
      headers: WEB_HEADERS,
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;

    const cookiesHeader =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers
            .getSetCookie()
            .map((c) => c.split(';')[0])
            .join('; ')
        : '';

    const html = await res.text();
    if (!html || html.length > 4_000_000) return null;

    if (html.includes('SlardarWAF') || html.includes('_wafchallengeid')) {
      return {
        statusCode: null,
        statusMsg: null,
        wafBlocked: true,
        cookiesHeader,
        itemStruct: null,
      };
    }

    const match = html.match(
      /<script[^>]*id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/
    );
    if (!match) return null;

    const parsed = JSON.parse(match[1]) as {
      __DEFAULT_SCOPE__?: Record<
        string,
        {
          statusCode?: number;
          statusMsg?: string;
          itemInfo?: { itemStruct?: Record<string, unknown> };
          queryData?: {
            itemInfo?: { itemStruct?: Record<string, unknown> };
            statusCode?: number;
            statusMsg?: string;
          };
        }
      >;
    };

    const scope = parsed?.__DEFAULT_SCOPE__;
    if (!scope) return null;

    let detail = scope['webapp.video-detail'];
    if (!detail) {
      for (const entry of Object.values(scope)) {
        if (entry?.itemInfo?.itemStruct) {
          detail = entry;
          break;
        }
        if (entry?.queryData?.itemInfo?.itemStruct) {
          detail = entry.queryData;
          break;
        }
      }
    }
    if (!detail) return null;

    return {
      statusCode: typeof detail.statusCode === 'number' ? detail.statusCode : null,
      statusMsg: typeof detail.statusMsg === 'string' ? detail.statusMsg : null,
      wafBlocked: false,
      cookiesHeader,
      itemStruct: detail.itemInfo?.itemStruct ?? null,
    };
  } catch {
    return null;
  }
}

export async function checkTikTokUrl(
  rawInput: string,
  options?: { forceRefresh?: boolean }
): Promise<TikTokCheckResult> {
  const initialUrl = validateTikTokUrlInput(rawInput);
  const resolvedUrl = await resolveCanonicalUrl(initialUrl);
  assertSafeTikTokTarget(resolvedUrl);

  const cleanUrl = `${resolvedUrl.origin}${resolvedUrl.pathname}`;
  if (!options?.forceRefresh) {
    const cached = resultCache.get(cleanUrl);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.data, requestedUrl: rawInput.trim() };
    }
  }

  const urlVideoId = extractVideoIdFromUrl(resolvedUrl);

  const webDetail = await fetchPublicWebDetail(cleanUrl);
  const oembed = await fetchOEmbed(cleanUrl);

  if (webDetail && !webDetail.itemStruct && webDetail.statusCode && webDetail.statusCode !== 0) {
    if (webDetail.statusCode === 10204 || webDetail.statusCode === 10217) {
      throw new TikTokCheckError(
        404,
        'Video TikTok tidak ditemukan atau telah dihapus (kode status 10204).'
      );
    }
    if (webDetail.statusCode === 10216 || webDetail.statusCode === 10222) {
      throw new TikTokCheckError(
        403,
        'Video TikTok bersifat privat atau aksesnya dibatasi oleh kreator.'
      );
    }
    throw new TikTokCheckError(
      404,
      `Video tidak tersedia dari sumber TikTok (${webDetail.statusMsg || `kode ${webDetail.statusCode}`}).`
    );
  }

  const item = webDetail?.itemStruct ?? null;
  const resolvedVideoId = String(
    item?.id || oembed?.embed_product_id || urlVideoId || ''
  );

  const hasRichOEmbed = Boolean(
    oembed && (oembed.title || oembed.author_name || oembed.author_unique_id || oembed.thumbnail_url)
  );

  if (!item && !hasRichOEmbed) {
    if (webDetail?.wafBlocked) {
      throw new TikTokCheckError(
        502,
        'TikTok menerapkan pembatasan akses halaman publik sementara (WAF) pada permintaan server. Coba lagi beberapa saat atau gunakan integrasi TikTok Display / Research API resmi.'
      );
    }
    throw new TikTokCheckError(
      404,
      'Video TikTok tidak ditemukan, bersifat privat, atau metadata publik tidak tersedia dari sumber TikTok.'
    );
  }

  if (!item && oembed) {
    return {
      requestedUrl: rawInput.trim(),
      canonicalUrl: cleanUrl,
      videoId: resolvedVideoId || 'TIDAK TERSEDIA',
      checkedAtIso: new Date().toISOString(),
      availability: 'partial_oembed_only',
      source: 'TikTok Official oEmbed API (Terbatas)',
      analytics: {
        username: oembed.author_unique_id || null,
        creatorName: oembed.author_name || null,
        creatorAvatarUrl: null,
        creatorVerified: null,
        caption: oembed.title || null,
        hashtags: extractHashtags(oembed.title || null, null),
        musicTitle: null,
        musicAuthor: null,
        durationSec: null,
        publishedAtIso: null,
        views: null,
        likes: null,
        comments: null,
        favorites: null,
        shares: null,
        downloads: null,
      },
      information: {
        videoId: resolvedVideoId || 'TIDAK TERSEDIA',
        source: 'TikTok Official oEmbed API',
        region: null,
        shadowBanStatus: 'TIDAK DAPAT DIVERIFIKASI',
        shadowBanNote:
          'TikTok oEmbed resmi tidak menyediakan statistik interaksi maupun status jangkauan shadow ban.',
        privacyStatus: 'TIDAK TERSEDIA (Data detail halaman dibatasi)',
        restrictions: [],
      },
      quality: {
        resolution: null,
        definition: null,
        fps: null,
        avgFps: null,
        realFps: null,
        estimatedFps: null,
        avgFrameRateRaw: null,
        rFrameRateRaw: null,
        frameCount: null,
        frameRateMode: 'TIDAK TERSEDIA',
        codec: null,
        bitrateBps: null,
        fileSizeBytes: null,
        streamProbedWithFfprobe: false,
        browserQuality: null,
        phoneQuality: null,
      },
      preview: {
        thumbnailUrl: oembed.thumbnail_url || null,
        embedUrl: resolvedVideoId ? `https://www.tiktok.com/embed/v2/${resolvedVideoId}` : null,
        originalUrl: cleanUrl,
      },
      notes: [
        'Hanya metadata dasar dari TikTok Official oEmbed yang tersedia; statistik detail dan kualitas stream membutuhkan akses metadata video penuh.',
      ],
    };
  }

  // Full public metadata itemStruct parsed safely
  const author = (item?.author ?? {}) as Record<string, unknown>;
  const music = (item?.music ?? {}) as Record<string, unknown>;
  const stats = (item?.stats ?? {}) as Record<string, unknown>;
  const statsV2 = (item?.statsV2 ?? {}) as Record<string, unknown>;
  const video = (item?.video ?? {}) as Record<string, unknown>;
  const playAddrStruct = (video.PlayAddrStruct ?? {}) as Record<string, unknown>;
  const bitrateInfo = Array.isArray(video.bitrateInfo)
    ? (video.bitrateInfo as RawBitrateInfo[])
    : [];

  const caption =
    typeof item?.desc === 'string' && item.desc.trim()
      ? item.desc
      : oembed?.title || null;

  const createTimeSec = parseOptionalPositiveInt(item?.createTime);
  const metaWidth = parseOptionalPositiveInt(video.width);
  const metaHeight = parseOptionalPositiveInt(video.height);

  const browserEntry =
    bitrateInfo.find((b) => String(b.GearName || '').startsWith('normal_')) ||
    bitrateInfo.find((b) => String(b.CodecType || '').toLowerCase().includes('h264')) ||
    bitrateInfo[0];

  const sortedPhoneCandidates = [...bitrateInfo]
    .filter((b) => String(b.GearName || '').startsWith('adapt_') || (b.PlayAddr?.Width ?? 0) > 0)
    .sort((a, b) => {
      const pixelsA = (a.PlayAddr?.Width ?? 0) * (a.PlayAddr?.Height ?? 0);
      const pixelsB = (b.PlayAddr?.Width ?? 0) * (b.PlayAddr?.Height ?? 0);
      if (pixelsB !== pixelsA) return pixelsB - pixelsA;
      return (b.Bitrate ?? 0) - (a.Bitrate ?? 0);
    });
  const phoneEntry = sortedPhoneCandidates[0];

  // Attempt genuine FFprobe inspection on accessible TikTok CDN video stream (to verify FPS, codec, bitrate, dimensions)
  const candidateStreamUrls: string[] = [];
  if (Array.isArray(playAddrStruct.UrlList)) {
    for (const u of playAddrStruct.UrlList) {
      if (typeof u === 'string') candidateStreamUrls.push(u);
    }
  }
  if (typeof video.playAddr === 'string') {
    candidateStreamUrls.push(video.playAddr);
  }
  if (Array.isArray(browserEntry?.PlayAddr?.UrlList)) {
    for (const u of browserEntry.PlayAddr.UrlList) {
      if (typeof u === 'string') candidateStreamUrls.push(u);
    }
  }

  const streamProbe =
    candidateStreamUrls.length > 0
      ? await probeTikTokMediaStream(candidateStreamUrls, webDetail?.cookiesHeader || '')
      : null;

  const width = streamProbe?.width ?? metaWidth;
  const height = streamProbe?.height ?? metaHeight;

  const metadataFps =
    parseOptionalPositiveFloat(video.fps) ??
    parseOptionalPositiveFloat(browserEntry?.FPS) ??
    parseOptionalPositiveFloat(phoneEntry?.FPS);

  const detectedFps = streamProbe?.fps ?? metadataFps ?? null;
  const avgFps = streamProbe?.avgFps ?? null;
  const realFps = streamProbe?.realFps ?? null;
  const estimatedFps = streamProbe?.estimatedFps ?? (streamProbe ? null : metadataFps);

  const browserVariant = mapQualityVariant(
    browserEntry?.GearName ? `Browser (${browserEntry.GearName})` : 'Browser Stream',
    browserEntry
  );
  if (browserVariant && !browserVariant.fps && streamProbe?.fps) {
    browserVariant.fps = streamProbe.fps;
  }

  const phoneVariant = mapQualityVariant(
    phoneEntry?.GearName ? `Phone (${phoneEntry.GearName})` : 'Phone Stream',
    phoneEntry
  );

  const isPrivate = Boolean(item?.privateItem || item?.secret);
  const isFriendOnly = Boolean(item?.forFriend);
  const restrictions: string[] = [];
  if (item?.duetEnabled === false) restrictions.push('Duet dinonaktifkan');
  if (item?.stitchEnabled === false) restrictions.push('Stitch dinonaktifkan');
  if (item?.shareEnabled === false) restrictions.push('Berbagi dinonaktifkan');
  if (item?.itemMute === true) restrictions.push('Audio dibisukan oleh platform');
  if (item?.isAd === true) restrictions.push('Konten iklan / promosi');

  const sourceLabel = streamProbe
    ? 'TikTok Public Web Metadata, Official oEmbed & FFprobe Stream'
    : oembed
    ? 'TikTok Public Web Metadata & Official oEmbed'
    : 'TikTok Public Web Metadata';

  const fullResult: TikTokCheckResult = {
    requestedUrl: rawInput.trim(),
    canonicalUrl: cleanUrl,
    videoId: resolvedVideoId || 'TIDAK TERSEDIA',
    checkedAtIso: new Date().toISOString(),
    availability: 'available',
    source: sourceLabel,
    analytics: {
      username: typeof author.uniqueId === 'string' ? author.uniqueId : oembed?.author_unique_id || null,
      creatorName: typeof author.nickname === 'string' ? author.nickname : oembed?.author_name || null,
      creatorAvatarUrl:
        typeof author.avatarMedium === 'string'
          ? author.avatarMedium
          : typeof author.avatarThumb === 'string'
          ? author.avatarThumb
          : null,
      creatorVerified: typeof author.verified === 'boolean' ? author.verified : null,
      caption,
      hashtags: extractHashtags(caption, item),
      musicTitle: typeof music.title === 'string' && music.title.trim() ? music.title : null,
      musicAuthor:
        typeof music.authorName === 'string' && music.authorName.trim() ? music.authorName : null,
      durationSec: parseOptionalPositiveInt(video.duration) ?? streamProbe?.durationSec ?? null,
      publishedAtIso: createTimeSec ? new Date(createTimeSec * 1000).toISOString() : null,
      views: parseOptionalInt(stats.playCount ?? statsV2.playCount),
      likes: parseOptionalInt(stats.diggCount ?? statsV2.diggCount),
      comments: parseOptionalInt(stats.commentCount ?? statsV2.commentCount),
      favorites: parseOptionalInt(stats.collectCount ?? statsV2.collectCount),
      shares: parseOptionalInt(stats.shareCount ?? statsV2.shareCount),
      downloads: parseOptionalInt(stats.downloadCount ?? statsV2.downloadCount),
    },
    information: {
      videoId: resolvedVideoId || 'TIDAK TERSEDIA',
      source: sourceLabel,
      region:
        typeof item?.locationCreated === 'string' && item.locationCreated.trim()
          ? item.locationCreated.trim().toUpperCase()
          : null,
      shadowBanStatus:
        isPrivate || isFriendOnly
          ? 'TERBATAS / TIDAK PUBLIK'
          : 'TIDAK DAPAT DIVERIFIKASI SECARA PASTI',
      shadowBanNote:
        isPrivate || isFriendOnly
          ? 'Video memiliki pembatasan privasi sehingga tidak tampil ke publik luas.'
          : 'Video dapat diakses publik, namun status shadow ban tidak tersedia di metadata publik TikTok dan hanya dapat dilihat dari analitik For You kreator.',
      privacyStatus: isPrivate
        ? 'Privat / Tersembunyi'
        : isFriendOnly
        ? 'Khusus Teman'
        : 'Publik (Dapat Diakses)',
      restrictions,
    },
    quality: {
      resolution: width && height ? `${width}×${height}` : null,
      definition:
        typeof video.definition === 'string'
          ? video.definition
          : typeof video.ratio === 'string'
          ? video.ratio
          : null,
      fps: detectedFps,
      avgFps,
      realFps,
      estimatedFps,
      avgFrameRateRaw: streamProbe?.avgFrameRateRaw ?? null,
      rFrameRateRaw: streamProbe?.rFrameRateRaw ?? null,
      frameCount: streamProbe?.frameCount ?? null,
      frameRateMode: streamProbe?.frameRateMode ?? 'TIDAK TERSEDIA',
      codec:
        streamProbe?.codec ??
        (typeof video.codecType === 'string' ? video.codecType.toUpperCase() : null),
      bitrateBps: parseOptionalPositiveInt(video.bitrate) ?? streamProbe?.bitrateBps ?? null,
      fileSizeBytes: parseOptionalPositiveInt(playAddrStruct.DataSize ?? video.size),
      streamProbedWithFfprobe: Boolean(streamProbe),
      browserQuality: browserVariant,
      phoneQuality: phoneVariant,
    },
    preview: {
      thumbnailUrl:
        typeof video.originCover === 'string'
          ? video.originCover
          : typeof video.cover === 'string'
          ? video.cover
          : oembed?.thumbnail_url || null,
      embedUrl: resolvedVideoId ? `https://www.tiktok.com/embed/v2/${resolvedVideoId}` : null,
      originalUrl: cleanUrl,
    },
    notes: [
      'Data diambil secara langsung dari metadata publik TikTok tanpa login atau cookie pengguna.',
      streamProbe
        ? 'FPS, codec, dan resolusi stream telah diverifikasi langsung menggunakan FFprobe dari file MP4 TikTok.'
        : 'Stream video CDN tidak mengizinkan pembacaan FFprobe langsung; hanya metadata publik yang ditampilkan.',
      'Field bertanda TIDAK TERSEDIA berarti tidak disediakan dalam metadata publik video tersebut.',
    ],
  };

  if (resultCache.size >= 100) {
    const firstKey = resultCache.keys().next().value;
    if (firstKey) resultCache.delete(firstKey);
  }
  resultCache.set(cleanUrl, { expiresAt: Date.now() + CACHE_TTL_MS, data: fullResult });

  return fullResult;
}
