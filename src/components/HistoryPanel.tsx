import React, { useState } from 'react';
import { History, Download, Trash2, Play, Film } from 'lucide-react';
import type { HistoryRecord, ResolutionPreset } from '../types/video';
import {
  calcReductionPercent,
  formatBitrate,
  formatBytes,
  formatDateTime,
  formatDuration,
} from '../utils/formatters';
import { SkeletonCard, spawnButtonRipple } from './MotionPrimitives';

interface HistoryPanelProps {
  records: HistoryRecord[];
  isLoading: boolean;
  onPreviewRecord: (record: HistoryRecord) => void;
  onDownloadRecord: (record: HistoryRecord) => void;
  onDeleteRecord: (id: string) => void;
  onClearAll: () => void;
  onGoToCompressor: () => void;
}

const FILTER_OPTIONS: Array<'ALL' | ResolutionPreset> = ['ALL', '480p', '720p', '1080p', '2K', '4K'];

export function HistoryPanel({
  records,
  isLoading,
  onPreviewRecord,
  onDownloadRecord,
  onDeleteRecord,
  onClearAll,
  onGoToCompressor,
}: HistoryPanelProps) {
  const [filter, setFilter] = useState<'ALL' | ResolutionPreset>('ALL');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered =
    filter === 'ALL' ? records : records.filter((item) => item.resolution === filter);

  return (
    <section className="pv-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <p className="text-xs font-semibold text-teal-600 dark:text-teal-400">
            Penyimpanan Lokal Perangkat · IndexedDB
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F172A] dark:text-white mt-0.5">
            Riwayat Pemrosesan
          </h2>
        </div>

        {records.length > 0 && (
          <div className="flex items-center gap-2">
            {!confirmClear ? (
              <button
                type="button"
                onClick={(e) => {
                  spawnButtonRipple(e);
                  setConfirmClear(true);
                }}
                className="pv-btn bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 px-3.5 py-2 min-h-[40px] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Kosongkan Riwayat</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="pv-btn bg-rose-600 text-white px-3.5 py-2 min-h-[40px] text-xs font-bold cursor-pointer"
                >
                  Ya, Hapus Semua
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="pv-btn bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-3.5 py-2 min-h-[40px] text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {records.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 mb-5">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setFilter(opt)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg font-mono text-xs font-bold cursor-pointer transition-colors ${
                filter === opt
                  ? 'bg-white dark:bg-slate-800 text-teal-600 dark:text-cyan-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {opt === 'ALL' ? `Semua (${records.length})` : opt}
            </button>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="space-y-3" aria-label="Memuat riwayat">
          <SkeletonCard className="h-24 w-full" />
          <SkeletonCard className="h-24 w-full" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="pv-surface p-8 text-center">
          <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-gradient-to-br from-teal-500 to-blue-600 text-white flex items-center justify-center shadow-lg shadow-teal-500/20">
            <History className="w-7 h-7" />
          </div>
          <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white mb-1">
            {records.length === 0 ? 'Belum Ada Riwayat Pemrosesan' : `Tidak Ada Hasil untuk ${filter}`}
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto mb-5">
            Setiap video yang selesai dikompres atau ditingkatkan dengan Video Enhancer akan otomatis tersimpan di perangkat ini.
          </p>
          <button
            type="button"
            onClick={(e) => {
              spawnButtonRipple(e);
              onGoToCompressor();
            }}
            className="pv-btn pv-btn-primary px-5 py-3 min-h-[46px] text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Film className="w-4 h-4" />
            <span>Mulai Kompres Video</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const reduction = calcReductionPercent(item.originalSize, item.compressedSize);
            return (
              <article
                key={item.id}
                className="pv-surface p-3.5 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-4 hover:border-teal-400/50 dark:hover:border-cyan-400/40"
              >
                <div className="relative w-full sm:w-36 h-24 rounded-xl bg-black border border-slate-200 dark:border-slate-800 shrink-0 overflow-hidden flex items-center justify-center">
                  {item.thumbnailDataUrl ? (
                    <img
                      src={item.thumbnailDataUrl}
                      alt={item.compressedName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Film className="w-6 h-6 text-cyan-400" />
                  )}
                  <span className="absolute bottom-1.5 right-1.5 rounded-md bg-slate-950/85 text-cyan-300 font-mono text-[10px] font-bold px-1.5 py-0.5 backdrop-blur-xs">
                    {item.jobType === 'enhance' ? `${item.fps || 30} FPS` : item.resolution}
                  </span>
                </div>

                <div className="flex-1 min-w-0">
                  <h3 className="font-display text-base font-bold text-[#0F172A] dark:text-white truncate">
                    {item.compressedName}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono text-slate-600 dark:text-slate-400">
                    <span>{formatDateTime(item.createdAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(item.duration)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {item.originalWidth}×{item.originalHeight} → {item.compressedWidth}×{item.compressedHeight}
                    </span>
                    {item.enhancePresetLabel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{item.enhancePresetLabel}</span>
                      </>
                    )}
                    {item.codec && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{item.codec.toUpperCase()}</span>
                      </>
                    )}
                    {item.videoBitrateKbps && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{formatBitrate(item.videoBitrateKbps)}</span>
                      </>
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono font-bold text-[#0F172A] dark:text-white">
                    <span>
                      {formatBytes(item.originalSize)} → {formatBytes(item.compressedSize)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={reduction >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                      {reduction >= 0 ? `Hemat ${reduction}%` : `+${Math.abs(reduction)}%`}
                    </span>
                  </div>
                </div>

                <div className="flex sm:flex-col lg:flex-row items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      spawnButtonRipple(e);
                      onPreviewRecord(item);
                    }}
                    className="pv-btn flex-1 sm:w-full lg:w-auto bg-teal-600 hover:bg-teal-700 text-white px-3.5 py-2 min-h-[44px] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      spawnButtonRipple(e);
                      onDownloadRecord(item);
                    }}
                    aria-label={`Unduh ${item.compressedName}`}
                    className="pv-btn bg-white dark:bg-slate-800 text-[#0F172A] dark:text-white border border-slate-200 dark:border-slate-700 px-3.5 py-2 min-h-[44px] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#22D3EE]" />
                    <span>Unduh</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      spawnButtonRipple(e);
                      onDeleteRecord(item.id);
                    }}
                    aria-label={`Hapus ${item.compressedName}`}
                    className="pv-btn bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/50 p-2 min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
