import React, { useState } from 'react';
import { ShieldCheck, ChevronDown, ChevronUp, Cpu, AlertCircle } from 'lucide-react';
import type { FfmpegEngineInfo } from '../utils/videoCompressor';
import { spawnButtonRipple } from './MotionPrimitives';

interface AndroidFfmpegLicenseCardProps {
  engineInfo: FfmpegEngineInfo | null;
}

export function AndroidFfmpegLicenseCard({ engineInfo }: AndroidFfmpegLicenseCardProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <section className="pv-card p-5">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-500/12 text-[#2563EB] dark:text-[#22D3EE] flex items-center justify-center shrink-0">
            <Cpu className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-[#0F172A] dark:text-white">
              Mesin FFmpeg &amp; Lisensi APK
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Kompatibilitas Android &amp; status codec
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            spawnButtonRipple(e);
            setExpanded((v) => !v);
          }}
          className="pv-btn min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
        >
          <span>{expanded ? 'Tutup' : 'Detail'}</span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      <div className="pv-surface p-3 text-xs font-mono space-y-1.5">
        <div className="flex justify-between gap-2">
          <span className="text-slate-500 dark:text-slate-400">Engine Aktif</span>
          <span className="font-bold text-[#0F172A] dark:text-white truncate max-w-[200px]">
            {engineInfo?.available ? engineInfo.engineVersion : 'FFmpeg Server'}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-slate-500 dark:text-slate-400">Encoder Video</span>
          <span className="font-bold text-[#2563EB] dark:text-[#22D3EE]">
            libx264 · libx265 · AAC
          </span>
        </div>
      </div>

      {expanded && (
        <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 p-3 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-amber-900 dark:text-amber-200 block mb-0.5">
                Status FFmpegKit Android:
              </span>
              Paket resmi <code className="font-mono">com.arthenica:ffmpeg-kit</code> diarsipkan pada Januari 2025 serta dihapus dari Maven Central.
            </div>
          </div>

          <div className="pv-surface p-3">
            <div className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 mb-1.5">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Alternatif Aktif &amp; Audit Lisensi APK:</span>
            </div>
            <ul className="space-y-1.5 list-disc pl-4 text-slate-600 dark:text-slate-300">
              <li>
                <strong className="text-[#0F172A] dark:text-white">Jetpack Media3 Transformer (Apache-2.0):</strong> Aman untuk APK komersial Play Store; mendukung H.264/H.265 hardware MediaCodec tanpa lisensi GPL.
              </li>
              <li>
                <strong className="text-[#0F172A] dark:text-white">Community FFmpegKit / FFmpegKitNext (SDK 35):</strong> Varian <strong className="text-[#0F172A] dark:text-white">LGPL</strong> aman untuk APK komersial (<code className="font-mono">h264_mediacodec</code>). Varian <strong className="text-[#0F172A] dark:text-white">GPL</strong> (<code className="font-mono">libx264</code>/<code className="font-mono">libx265</code>) mensyaratkan keterbukaan source APK di bawah GPL.
              </li>
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
