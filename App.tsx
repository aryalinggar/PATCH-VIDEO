import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Film, History } from 'lucide-react';
import type {
  AppTab,
  AudioBitrateKbps,
  CompressionResult,
  EnhancePresetId,
  EnhanceResult,
  HistoryRecord,
  ResolutionPreset,
  VideoBitratePresetId,
  VideoCodec,
  VideoSource,
} from './types/video';
import {
  compressVideoWithFfmpeg,
  createSampleTestVideo,
  enhanceVideoWithFfmpeg,
  extractVideoMetadata,
  fetchFfmpegEngineInfo,
  type CompressionProgress,
  type FfmpegEngineInfo,
} from './utils/videoCompressor';
import {
  clearAllHistoryRecords,
  deleteHistoryRecord,
  listHistoryRecords,
  saveHistoryRecord,
} from './utils/historyDb';
import { formatBitrate, formatBytes, VIDEO_BITRATE_PRESETS } from './utils/formatters';
import { ThemeProvider, useThemePreference } from './utils/theme';
import { TopBar } from './components/TopBar';
import { DashboardPanel } from './components/DashboardPanel';
import { GalleryPicker } from './components/GalleryPicker';
import { CompressorPanel } from './components/CompressorPanel';
import { BeforeAfterPreview, type PreviewPair } from './components/BeforeAfterPreview';
import { VideoEnhancerPanel } from './components/VideoEnhancerPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { AndroidFfmpegLicenseCard } from './components/AndroidFfmpegLicenseCard';
import { TikTokCheckerPanel } from './components/TikTokCheckerPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { spawnButtonRipple } from './components/MotionPrimitives';

const MAX_ORIGINAL_BLOB_CACHE_BYTES = 50 * 1024 * 1024;
const TAB_ORDER: AppTab[] = [
  'dashboard',
  'compressor',
  'enhancer',
  'tiktok',
  'preview',
  'history',
  'settings',
];

interface WritableFileStreamLike {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
}

interface FileSystemFileHandleLike {
  createWritable(): Promise<WritableFileStreamLike>;
}

type SaveFilePickerWindow = Window & {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{
      description?: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<FileSystemFileHandleLike>;
};

function PatchVideoShell() {
  const { reduceMotion } = useThemePreference();

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [navDirection, setNavDirection] = useState<number>(1);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [source, setSource] = useState<VideoSource | null>(null);
  const [isReadingMeta, setIsReadingMeta] = useState(false);
  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [galleryError, setGalleryError] = useState<string | null>(null);

  // Compressor state
  const [resolution, setResolution] = useState<ResolutionPreset>('720p');
  const [codec, setCodec] = useState<VideoCodec>('h264');
  const [bitratePreset, setBitratePreset] = useState<VideoBitratePresetId>('medium');
  const [videoBitrateKbps, setVideoBitrateKbps] = useState<number>(2000);
  const [audioBitrateKbps, setAudioBitrateKbps] = useState<AudioBitrateKbps>(128);

  const [isCompressing, setIsCompressing] = useState(false);
  const [progress, setProgress] = useState<CompressionProgress | null>(null);
  const [result, setResult] = useState<CompressionResult | null>(null);
  const [compressError, setCompressError] = useState<string | null>(null);
  const [compressSaveFeedback, setCompressSaveFeedback] = useState<string | null>(null);

  // Video Enhancer state (FFmpeg)
  const [selectedEnhancePreset, setSelectedEnhancePreset] = useState<EnhancePresetId>('smooth_30');
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [enhanceProgress, setEnhanceProgress] = useState<CompressionProgress | null>(null);
  const [enhanceResult, setEnhanceResult] = useState<EnhanceResult | null>(null);
  const [enhanceError, setEnhanceError] = useState<string | null>(null);
  const [enhanceSaveFeedback, setEnhanceSaveFeedback] = useState<string | null>(null);

  const [previewPair, setPreviewPair] = useState<PreviewPair | null>(null);
  const [historyRecords, setHistoryRecords] = useState<HistoryRecord[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [engineInfo, setEngineInfo] = useState<FfmpegEngineInfo | null>(null);

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const compressAbortRef = useRef<AbortController | null>(null);
  const enhanceAbortRef = useRef<AbortController | null>(null);
  const historyPreviewUrlsRef = useRef<string[]>([]);
  const swipeTouchStartRef = useRef<{ x: number; y: number; ignored: boolean } | null>(null);

  const handleSelectTab = useCallback(
    (nextTab: AppTab) => {
      if (nextTab === activeTab) return;
      const curIdx = TAB_ORDER.indexOf(activeTab);
      const nextIdx = TAB_ORDER.indexOf(nextTab);
      setNavDirection(nextIdx >= curIdx ? 1 : -1);
      setActiveTab(nextTab);
    },
    [activeTab]
  );

  const revokeHistoryPreviewUrls = useCallback(() => {
    historyPreviewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    historyPreviewUrlsRef.current = [];
  }, []);

  const refreshHistory = useCallback(async () => {
    setIsLoadingHistory(true);
    try {
      const items = await listHistoryRecords();
      setHistoryRecords(items);
    } catch {
      setHistoryRecords([]);
    } finally {
      setIsLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    refreshHistory();
    fetchFfmpegEngineInfo().then((info) => setEngineInfo(info));
    return () => {
      revokeHistoryPreviewUrls();
    };
  }, [refreshHistory, revokeHistoryPreviewUrls]);

  const canNativeShare = useMemo(() => {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function'
    );
  }, []);

  const handleSelectBitratePreset = (presetId: VideoBitratePresetId) => {
    setBitratePreset(presetId);
    const matched = VIDEO_BITRATE_PRESETS.find((p) => p.id === presetId);
    if (matched && matched.kbps !== null) {
      setVideoBitrateKbps(matched.kbps);
    } else if (presetId === 'original' && source) {
      setVideoBitrateKbps(source.estimatedBitrateKbps);
    }
  };

  const handleChangeManualBitrate = (kbps: number) => {
    setBitratePreset('manual');
    setVideoBitrateKbps(kbps);
  };

  const handleFileSelected = async (file: File) => {
    setGalleryError(null);
    setCompressError(null);
    setEnhanceError(null);
    setCompressSaveFeedback(null);
    setEnhanceSaveFeedback(null);
    setIsReadingMeta(true);
    try {
      const meta = await extractVideoMetadata(file);
      setSource((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return meta;
      });
      setResult((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return null;
      });
      setEnhanceResult((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return null;
      });
      if (bitratePreset === 'original') {
        setVideoBitrateKbps(meta.estimatedBitrateKbps);
      }
    } catch (err) {
      setGalleryError(
        err instanceof Error ? err.message : 'Gagal membaca file video dari galeri.'
      );
    } finally {
      setIsReadingMeta(false);
    }
  };

  const handleGenerateSample = async () => {
    setGalleryError(null);
    setIsGeneratingSample(true);
    try {
      const sampleFile = await createSampleTestVideo();
      await handleFileSelected(sampleFile);
    } catch (err) {
      setGalleryError(
        err instanceof Error ? err.message : 'Gagal membuat video sampel lokal.'
      );
    } finally {
      setIsGeneratingSample(false);
    }
  };

  const triggerDownloadUrl = (url: string, fileName: string) => {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const saveMp4ToDevice = async (
    blob: Blob,
    fileName: string,
    url: string,
    preferPicker: boolean,
    setFeedback: (msg: string | null) => void
  ): Promise<void> => {
    if (!blob || blob.size <= 0) {
      throw new Error('File MP4 kosong (0 byte), tidak dapat disimpan.');
    }

    if (preferPicker) {
      const pickerWin = window as SaveFilePickerWindow;
      if (typeof pickerWin.showSaveFilePicker === 'function') {
        try {
          const handle = await pickerWin.showSaveFilePicker({
            suggestedName: fileName,
            types: [
              {
                description: 'MP4 Video',
                accept: { 'video/mp4': ['.mp4'] },
              },
            ],
          });
          const writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
          setFeedback(`File "${fileName}" berhasil disimpan ke folder pilihan Anda.`);
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            setFeedback('Pemilihan lokasi penyimpanan dibatalkan. File masih tersedia di Riwayat lokal.');
            return;
          }
        }
      }
    }

    triggerDownloadUrl(url, fileName);
    setFeedback(
      `File "${fileName}" tersimpan di Riwayat & dikirim ke folder Unduhan (Downloads) perangkat.`
    );
  };

  const handleStartCompress = async () => {
    if (!source || isCompressing) return;

    setCompressError(null);
    setCompressSaveFeedback(null);
    setIsCompressing(true);
    setProgress({
      phase: 'uploading',
      percent: 0,
      currentTimeSec: 0,
      durationSec: source.duration,
      speed: '—',
      elapsedMs: 0,
    });

    const controller = new AbortController();
    compressAbortRef.current = controller;

    try {
      const effectiveKbps =
        bitratePreset === 'original' ? source.estimatedBitrateKbps : videoBitrateKbps;

      const compressed = await compressVideoWithFfmpeg(
        source,
        {
          resolution,
          codec,
          bitratePreset,
          videoBitrateKbps: effectiveKbps,
          audioBitrateKbps,
        },
        (prog) => setProgress(prog),
        controller.signal
      );

      const historyEntry: HistoryRecord = {
        id: compressed.id,
        jobType: 'compress',
        originalName: source.name,
        originalSize: source.size,
        originalWidth: source.width,
        originalHeight: source.height,
        compressedName: compressed.fileName,
        compressedSize: compressed.size,
        compressedWidth: compressed.width,
        compressedHeight: compressed.height,
        resolution: compressed.resolution,
        codec: compressed.codec,
        videoBitrateKbps: compressed.videoBitrateKbps,
        audioBitrateKbps: compressed.audioBitrateKbps,
        duration: compressed.duration,
        mimeType: compressed.mimeType,
        processingMs: compressed.processingMs,
        createdAt: compressed.createdAt,
        thumbnailDataUrl: source.thumbnailDataUrl,
        compressedBlob: compressed.blob,
        ...(source.size <= MAX_ORIGINAL_BLOB_CACHE_BYTES ? { originalBlob: source.file } : {}),
      };

      await saveHistoryRecord(historyEntry);
      await refreshHistory();

      triggerDownloadUrl(compressed.objectUrl, compressed.fileName);

      setResult((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return compressed;
      });

      revokeHistoryPreviewUrls();
      setPreviewPair({
        title: compressed.fileName,
        beforeUrl: source.objectUrl,
        beforeSize: source.size,
        beforeWidth: source.width,
        beforeHeight: source.height,
        afterUrl: compressed.objectUrl,
        afterName: compressed.fileName,
        afterSize: compressed.size,
        afterWidth: compressed.width,
        afterHeight: compressed.height,
        duration: compressed.duration,
      });

      setCompressSaveFeedback(
        `MP4 valid (${formatBytes(compressed.size)}) disimpan ke Riwayat & Unduhan: ${compressed.fileName}`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setCompressError('Kompresi FFmpeg dibatalkan.');
      } else {
        setCompressError(
          err instanceof Error ? err.message : 'Terjadi kesalahan saat mengompres atau menyimpan video MP4.'
        );
      }
    } finally {
      setIsCompressing(false);
      compressAbortRef.current = null;
    }
  };

  const handleCancelCompress = () => {
    compressAbortRef.current?.abort();
  };

  const handleStartEnhance = async () => {
    if (!source || isEnhancing) return;

    setEnhanceError(null);
    setEnhanceSaveFeedback(null);
    setIsEnhancing(true);
    setEnhanceProgress({
      phase: 'uploading',
      percent: 0,
      currentTimeSec: 0,
      durationSec: source.duration,
      speed: '—',
      elapsedMs: 0,
    });

    const controller = new AbortController();
    enhanceAbortRef.current = controller;

    try {
      const enhanced = await enhanceVideoWithFfmpeg(
        source,
        selectedEnhancePreset,
        (prog) => setEnhanceProgress(prog),
        controller.signal
      );

      const historyEntry: HistoryRecord = {
        id: enhanced.id,
        jobType: 'enhance',
        originalName: source.name,
        originalSize: source.size,
        originalWidth: source.width,
        originalHeight: source.height,
        compressedName: enhanced.fileName,
        compressedSize: enhanced.size,
        compressedWidth: enhanced.width,
        compressedHeight: enhanced.height,
        resolution: 'source',
        enhancePresetLabel: enhanced.presetLabel,
        fps: enhanced.fps,
        codec: 'h264',
        videoBitrateKbps: enhanced.videoBitrateKbps,
        duration: enhanced.duration,
        mimeType: enhanced.mimeType,
        processingMs: enhanced.processingMs,
        createdAt: enhanced.createdAt,
        thumbnailDataUrl: source.thumbnailDataUrl,
        compressedBlob: enhanced.blob,
        ...(source.size <= MAX_ORIGINAL_BLOB_CACHE_BYTES ? { originalBlob: source.file } : {}),
      };

      await saveHistoryRecord(historyEntry);
      await refreshHistory();

      triggerDownloadUrl(enhanced.objectUrl, enhanced.fileName);

      setEnhanceResult((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return enhanced;
      });

      revokeHistoryPreviewUrls();
      setPreviewPair({
        title: enhanced.fileName,
        beforeUrl: source.objectUrl,
        beforeSize: source.size,
        beforeWidth: source.width,
        beforeHeight: source.height,
        afterUrl: enhanced.objectUrl,
        afterName: enhanced.fileName,
        afterSize: enhanced.size,
        afterWidth: enhanced.width,
        afterHeight: enhanced.height,
        duration: enhanced.duration,
      });

      setEnhanceSaveFeedback(
        `MP4 valid (${formatBytes(enhanced.size)}) disimpan ke Riwayat & Unduhan: ${enhanced.fileName}`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setEnhanceError('Pemrosesan Video Enhancer dibatalkan.');
      } else {
        setEnhanceError(
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan saat memproses atau menyimpan Video Enhancer.'
        );
      }
    } finally {
      setIsEnhancing(false);
      enhanceAbortRef.current = null;
    }
  };

  const handleCancelEnhance = () => {
    enhanceAbortRef.current?.abort();
  };

  const shareOrSaveMp4 = async (
    blob: Blob,
    fileName: string,
    url: string,
    setFeedback: (msg: string | null) => void
  ) => {
    if (!canNativeShare) {
      await saveMp4ToDevice(blob, fileName, url, true, setFeedback);
      return;
    }
    try {
      const mp4File = new File([blob], fileName, { type: 'video/mp4' });
      if (navigator.canShare({ files: [mp4File] })) {
        await navigator.share({
          files: [mp4File],
          title: fileName,
        });
        setFeedback(`File "${fileName}" dibagikan melalui lembar berbagi perangkat.`);
      } else {
        await saveMp4ToDevice(blob, fileName, url, true, setFeedback);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setFeedback('Berbagi dibatalkan oleh pengguna.');
      } else {
        setFeedback(
          err instanceof Error ? err.message : 'Gagal membagikan file MP4 ke aplikasi lain.'
        );
      }
    }
  };

  const handleDownloadRecord = (record: HistoryRecord) => {
    const url = URL.createObjectURL(record.compressedBlob);
    triggerDownloadUrl(url, record.compressedName);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handlePreviewRecord = (record: HistoryRecord) => {
    revokeHistoryPreviewUrls();
    const afterUrl = URL.createObjectURL(record.compressedBlob);
    historyPreviewUrlsRef.current.push(afterUrl);

    let beforeUrl: string | undefined;
    if (record.originalBlob) {
      beforeUrl = URL.createObjectURL(record.originalBlob);
      historyPreviewUrlsRef.current.push(beforeUrl);
    }

    setPreviewPair({
      title: record.compressedName,
      beforeUrl,
      beforeSize: record.originalSize,
      beforeWidth: record.originalWidth,
      beforeHeight: record.originalHeight,
      afterUrl,
      afterName: record.compressedName,
      afterSize: record.compressedSize,
      afterWidth: record.compressedWidth,
      afterHeight: record.compressedHeight,
      duration: record.duration,
    });
    handleSelectTab('preview');
  };

  const handleDeleteRecord = async (id: string) => {
    await deleteHistoryRecord(id);
    await refreshHistory();
  };

  const handleClearAllHistory = async () => {
    await clearAllHistoryRecords();
    await refreshHistory();
  };

  const handlePickVideoClick = () => {
    galleryInputRef.current?.click();
  };

  // Safe horizontal swipe navigation between tabs (does not intercept sliders, video controls, or horizontal scroll boxes)
  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) {
      swipeTouchStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    const isInteractiveElement = Boolean(
      target?.closest(
        '[data-no-swipe="true"], input, textarea, select, video, iframe, .overflow-x-auto'
      )
    );
    swipeTouchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      ignored: isInteractiveElement,
    };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = swipeTouchStartRef.current;
    swipeTouchStartRef.current = null;
    if (!start || start.ignored || e.changedTouches.length !== 1) return;

    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < 76 || Math.abs(dx) < Math.abs(dy) * 1.8) return;

    const curIdx = TAB_ORDER.indexOf(activeTab);
    if (dx < 0 && curIdx < TAB_ORDER.length - 1) {
      handleSelectTab(TAB_ORDER[curIdx + 1]);
    } else if (dx > 0 && curIdx > 0) {
      handleSelectTab(TAB_ORDER[curIdx - 1]);
    }
  };

  return (
    <MotionConfig reducedMotion={reduceMotion ? 'always' : 'never'}>
      <div className="min-h-screen pv-canvas-bg bg-[#F4F7FB] dark:bg-[#090E1A] text-[#0F172A] dark:text-[#F8FAFC] pb-24 md:pb-12 transition-colors duration-200">
        <input
          ref={galleryInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,video/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              void handleFileSelected(file);
              if (
                activeTab === 'dashboard' ||
                activeTab === 'preview' ||
                activeTab === 'history' ||
                activeTab === 'settings'
              ) {
                handleSelectTab('compressor');
              }
            }
            e.target.value = '';
          }}
        />

        <TopBar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          onPickVideoClick={handlePickVideoClick}
          historyCount={historyRecords.length}
          drawerOpen={drawerOpen}
          onSetDrawerOpen={setDrawerOpen}
        />

        <main
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-7 overflow-x-clip"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={reduceMotion ? false : { opacity: 0, x: navDirection * 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, x: navDirection * -14 }}
              transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'dashboard' && (
                <DashboardPanel
                  source={source}
                  historyRecords={historyRecords}
                  engineInfo={engineInfo}
                  onSelectTab={handleSelectTab}
                  onPickVideoClick={handlePickVideoClick}
                  onGenerateSample={handleGenerateSample}
                  isGeneratingSample={isGeneratingSample}
                  onPreviewRecord={handlePreviewRecord}
                />
              )}

              {activeTab === 'compressor' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-8 space-y-6">
                    <GalleryPicker
                      source={source}
                      isReadingMeta={isReadingMeta}
                      isGeneratingSample={isGeneratingSample}
                      errorMsg={galleryError}
                      onFileSelected={handleFileSelected}
                      onGenerateSample={handleGenerateSample}
                      onOpenGallery={handlePickVideoClick}
                    />

                    <CompressorPanel
                      source={source}
                      resolution={resolution}
                      onChangeResolution={setResolution}
                      codec={codec}
                      onChangeCodec={setCodec}
                      bitratePreset={bitratePreset}
                      onSelectBitratePreset={handleSelectBitratePreset}
                      videoBitrateKbps={videoBitrateKbps}
                      onChangeManualBitrateKbps={handleChangeManualBitrate}
                      audioBitrateKbps={audioBitrateKbps}
                      onChangeAudioBitrateKbps={setAudioBitrateKbps}
                      isCompressing={isCompressing}
                      progress={progress}
                      result={result}
                      errorMsg={compressError}
                      onStartCompress={handleStartCompress}
                      onCancelCompress={handleCancelCompress}
                      onOpenPreview={() => handleSelectTab('preview')}
                      onSaveMp4ToGallery={() => {
                        if (!result) return;
                        saveMp4ToDevice(
                          result.blob,
                          result.fileName,
                          result.objectUrl,
                          true,
                          setCompressSaveFeedback
                        ).catch((err) => {
                          setCompressSaveFeedback(
                            err instanceof Error ? err.message : 'Gagal menyimpan file MP4.'
                          );
                        });
                      }}
                      onShareMp4={() => {
                        if (!result) return;
                        shareOrSaveMp4(
                          result.blob,
                          result.fileName,
                          result.objectUrl,
                          setCompressSaveFeedback
                        );
                      }}
                      canNativeShare={canNativeShare}
                      saveFeedback={compressSaveFeedback}
                    />
                  </div>

                  <aside className="lg:col-span-4 space-y-6">
                    <div className="pv-card p-5">
                      <h3 className="font-display text-base font-extrabold text-[#0F172A] dark:text-white mb-3">
                        Ringkasan Encoding FFmpeg
                      </h3>
                      <div className="space-y-2.5 text-xs font-mono border-t border-slate-200 dark:border-slate-800 pt-3">
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500 dark:text-slate-400">Video Sumber</span>
                          <span className="font-bold text-[#0F172A] dark:text-white truncate max-w-[170px]">
                            {source ? source.name : '—'}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500 dark:text-slate-400">Resolusi</span>
                          <span className="font-bold text-[#2563EB] dark:text-[#22D3EE]">
                            {resolution}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500 dark:text-slate-400">Codec / Format</span>
                          <span className="font-bold text-[#0F172A] dark:text-white">
                            {codec.toUpperCase()} · MP4
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500 dark:text-slate-400">Video Bitrate</span>
                          <span className="font-bold text-[#0F172A] dark:text-white">
                            {bitratePreset === 'original'
                              ? `Original (~${formatBitrate(source?.estimatedBitrateKbps ?? videoBitrateKbps)})`
                              : formatBitrate(videoBitrateKbps)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500 dark:text-slate-400">Audio Bitrate</span>
                          <span className="font-bold text-[#0F172A] dark:text-white">
                            {audioBitrateKbps} Kbps (AAC)
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500 dark:text-slate-400">Hasil Terakhir</span>
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            {result ? formatBytes(result.size) : 'Belum ada'}
                          </span>
                        </div>
                      </div>

                      {previewPair && (
                        <button
                          type="button"
                          onClick={(e) => {
                            spawnButtonRipple(e);
                            handleSelectTab('preview');
                          }}
                          className="pv-btn pv-btn-primary w-full mt-4 px-3.5 py-2.5 min-h-[44px] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Film className="w-4 h-4" />
                          <span>Buka Preview Sebelum &amp; Sesudah</span>
                        </button>
                      )}
                    </div>

                    <AndroidFfmpegLicenseCard engineInfo={engineInfo} />

                    <div className="pv-card p-5">
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <h3 className="font-display text-base font-extrabold text-[#0F172A] dark:text-white">
                          Riwayat Terbaru
                        </h3>
                        <button
                          type="button"
                          onClick={() => handleSelectTab('history')}
                          className="text-xs font-semibold text-[#2563EB] dark:text-[#22D3EE] hover:underline cursor-pointer"
                        >
                          Semua ({historyRecords.length})
                        </button>
                      </div>

                      {historyRecords.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Belum ada video yang diproses. Hasil kompresi MP4 Anda akan muncul di sini.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {historyRecords.slice(0, 3).map((rec) => (
                            <button
                              key={rec.id}
                              type="button"
                              onClick={() => handlePreviewRecord(rec)}
                              className="pv-surface pv-btn w-full text-left p-3 hover:border-teal-400/50 dark:hover:border-cyan-400/40 cursor-pointer"
                            >
                              <div className="font-display text-xs font-bold text-[#0F172A] dark:text-white truncate">
                                {rec.compressedName}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center justify-between">
                                <span>
                                  {rec.jobType === 'enhance'
                                    ? `${rec.enhancePresetLabel || 'Enhancer'} · ${formatBytes(rec.compressedSize)}`
                                    : `${rec.resolution} · ${rec.codec ? rec.codec.toUpperCase() : 'MP4'} · ${formatBytes(rec.compressedSize)}`}
                                </span>
                                <History className="w-3.5 h-3.5 shrink-0 text-teal-500" />
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </aside>
                </div>
              )}

              {activeTab === 'enhancer' && (
                <div className="max-w-5xl mx-auto">
                  <VideoEnhancerPanel
                    source={source}
                    isReadingMeta={isReadingMeta}
                    isGeneratingSample={isGeneratingSample}
                    galleryError={galleryError}
                    onFileSelected={handleFileSelected}
                    onGenerateSample={handleGenerateSample}
                    onOpenGallery={handlePickVideoClick}
                    selectedPreset={selectedEnhancePreset}
                    onSelectPreset={setSelectedEnhancePreset}
                    isEnhancing={isEnhancing}
                    progress={enhanceProgress}
                    result={enhanceResult}
                    errorMsg={enhanceError}
                    onStartEnhance={handleStartEnhance}
                    onCancelEnhance={handleCancelEnhance}
                    onOpenPreview={() => handleSelectTab('preview')}
                    onSaveMp4ToGallery={() => {
                      if (!enhanceResult) return;
                      saveMp4ToDevice(
                        enhanceResult.blob,
                        enhanceResult.fileName,
                        enhanceResult.objectUrl,
                        true,
                        setEnhanceSaveFeedback
                      ).catch((err) => {
                        setEnhanceSaveFeedback(
                          err instanceof Error ? err.message : 'Gagal menyimpan file MP4.'
                        );
                      });
                    }}
                    onShareMp4={() => {
                      if (!enhanceResult) return;
                      shareOrSaveMp4(
                        enhanceResult.blob,
                        enhanceResult.fileName,
                        enhanceResult.objectUrl,
                        setEnhanceSaveFeedback
                      );
                    }}
                    canNativeShare={canNativeShare}
                    saveFeedback={enhanceSaveFeedback}
                  />
                </div>
              )}

              {activeTab === 'tiktok' && (
                <div className="max-w-5xl mx-auto">
                  <TikTokCheckerPanel activeSource={source} />
                </div>
              )}

              {activeTab === 'preview' && (
                <div className="max-w-5xl mx-auto">
                  <BeforeAfterPreview
                    pair={previewPair}
                    onGoToCompressor={() => handleSelectTab('compressor')}
                    onDownload={triggerDownloadUrl}
                  />
                </div>
              )}

              {activeTab === 'history' && (
                <div className="max-w-5xl mx-auto">
                  <HistoryPanel
                    records={historyRecords}
                    isLoading={isLoadingHistory}
                    onPreviewRecord={handlePreviewRecord}
                    onDownloadRecord={handleDownloadRecord}
                    onDeleteRecord={handleDeleteRecord}
                    onClearAll={handleClearAllHistory}
                    onGoToCompressor={() => handleSelectTab('compressor')}
                  />
                </div>
              )}

              {activeTab === 'settings' && (
                <div className="max-w-4xl mx-auto">
                  <SettingsPanel
                    engineInfo={engineInfo}
                    historyRecords={historyRecords}
                    onClearAllHistory={handleClearAllHistory}
                  />
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <PatchVideoShell />
    </ThemeProvider>
  );
}
