import React, { useState } from 'react';
import { FolderOpen, Film, AlertTriangle, Loader2, Clapperboard } from 'lucide-react';
import type { VideoSource } from '../types/video';
import { formatBytes, formatDuration } from '../utils/formatters';
import { spawnButtonRipple } from './MotionPrimitives';

interface GalleryPickerProps {
  source: VideoSource | null;
  isReadingMeta: boolean;
  isGeneratingSample: boolean;
  errorMsg: string | null;
  onFileSelected: (file: File) => void;
  onGenerateSample: () => void;
  onOpenGallery: () => void;
}

export function GalleryPicker({
  source,
  isReadingMeta,
  isGeneratingSample,
  errorMsg,
  onFileSelected,
  onGenerateSample,
  onOpenGallery,
}: GalleryPickerProps) {
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onFileSelected(files[0]);
  };

  return (
    <section className="pv-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <p className="text-xs font-semibold text-[#2563EB] dark:text-[#22D3EE]">
            Langkah 01 · Input Video Galeri
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F172A] dark:text-white mt-0.5">
            Pilih Video dari Galeri
          </h2>
        </div>
        <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
          Lokal · MP4 / WebM / MOV
        </span>
      </div>

      {!source ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-colors ${
            isDragging
              ? 'border-[#2563EB] bg-blue-50/70 dark:bg-blue-950/30'
              : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B1220]'
          }`}
        >
          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#06B6D4] text-white shadow-lg shadow-blue-500/25 flex items-center justify-center">
            {isReadingMeta ? (
              <Loader2 className="w-7 h-7 animate-spin" />
            ) : (
              <FolderOpen className="w-7 h-7" />
            )}
          </div>

          <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white mb-1">
            {isReadingMeta ? 'Membaca metadata video...' : 'Ketuk untuk buka galeri video perangkat'}
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto mb-5">
            Mendukung MP4, WebM, dan MOV langsung dari penyimpanan Android atau komputer Anda.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              disabled={isReadingMeta || isGeneratingSample}
              onClick={(e) => {
                spawnButtonRipple(e);
                onOpenGallery();
              }}
              className="pv-btn pv-btn-primary w-full sm:w-auto px-5 py-3 min-h-[46px] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4 shrink-0" />
              <span>Buka Galeri Video</span>
            </button>

            <button
              type="button"
              disabled={isReadingMeta || isGeneratingSample}
              onClick={(e) => {
                spawnButtonRipple(e);
                onGenerateSample();
              }}
              className="pv-btn w-full sm:w-auto bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:border-blue-400 px-4 py-3 min-h-[46px] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              {isGeneratingSample ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0 text-[#2563EB]" />
              ) : (
                <Clapperboard className="w-4 h-4 shrink-0 text-[#2563EB] dark:text-[#22D3EE]" />
              )}
              <span>{isGeneratingSample ? 'Membuat Sampel...' : 'Buat Video Sampel (3 dtk)'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="pv-surface p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
          <div className="relative w-full sm:w-44 h-28 rounded-xl bg-slate-950 overflow-hidden shrink-0 flex items-center justify-center border border-slate-200 dark:border-slate-800">
            {source.thumbnailDataUrl ? (
              <img
                src={source.thumbnailDataUrl}
                alt={`Pratinjau ${source.name}`}
                className="w-full h-full object-cover"
              />
            ) : (
              <Film className="w-8 h-8 text-cyan-400" />
            )}
            <span className="absolute bottom-1.5 right-1.5 rounded-md bg-slate-950/85 text-white font-mono text-[11px] font-bold px-2 py-0.5 backdrop-blur-xs">
              {formatDuration(source.duration)}
            </span>
          </div>

          <div className="flex-1 min-w-0">
            <h3 className="font-display text-base sm:text-lg font-bold text-[#0F172A] dark:text-white truncate">
              {source.name}
            </h3>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm font-mono text-slate-600 dark:text-slate-300">
              <span>{source.width}×{source.height}</span>
              <span aria-hidden="true">·</span>
              <span className="font-bold text-[#0F172A] dark:text-white">{formatBytes(source.size)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatDuration(source.duration)}</span>
              <span aria-hidden="true">·</span>
              <span>{source.mimeType.replace('video/', '').toUpperCase()}</span>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={(e) => {
                  spawnButtonRipple(e);
                  onOpenGallery();
                }}
                className="pv-btn bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:border-blue-400 px-3.5 py-2 min-h-[42px] text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                <FolderOpen className="w-4 h-4 text-[#2563EB] dark:text-[#22D3EE] shrink-0" />
                <span>Ganti Video</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="mt-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 p-3 flex items-start gap-2.5 text-sm font-medium text-rose-700 dark:text-rose-200"
        >
          <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}
    </section>
  );
}
