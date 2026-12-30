import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crop,
  FlipHorizontal2,
  RotateCcw,
  RotateCw,
  Scissors,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Type,
  X,
} from 'lucide-react';

export type MediaEditorMode = 'story' | 'post' | 'cover';

export interface MediaEditorResult {
  file: File;
  durationSeconds?: number;
  trimStartSec?: number;
  trimEndSec?: number;
}

interface MediaEditorModalProps {
  file: File;
  mode: MediaEditorMode;
  minVideoSeconds?: number;
  maxVideoSeconds?: number;
  onCancel: () => void;
  onApply: (result: MediaEditorResult) => void;
}

type AspectPresetId = '9:16' | '1:1' | '4:5' | '16:9' | 'free';
type FilterPresetId = 'original' | 'pyramide' | 'cinema' | 'bw' | 'gold' | 'vivid';
type EditorToolTab = 'frame' | 'filters' | 'text' | 'trim';

interface FilterPreset {
  id: FilterPresetId;
  label: string;
  brightness: number;
  contrast: number;
  saturation: number;
  sepia: number;
  hueRotate: number;
  tint?: string;
}

const FILTER_PRESETS: FilterPreset[] = [
  { id: 'original', label: 'Original', brightness: 100, contrast: 100, saturation: 100, sepia: 0, hueRotate: 0 },
  {
    id: 'pyramide',
    label: 'Chaleur Pyramide',
    brightness: 104,
    contrast: 108,
    saturation: 118,
    sepia: 18,
    hueRotate: -6,
    tint: 'rgba(255, 102, 0, 0.12)',
  },
  {
    id: 'cinema',
    label: 'Cinéma',
    brightness: 96,
    contrast: 122,
    saturation: 88,
    sepia: 12,
    hueRotate: 4,
    tint: 'rgba(61, 43, 31, 0.14)',
  },
  { id: 'bw', label: 'N&B', brightness: 102, contrast: 118, saturation: 0, sepia: 0, hueRotate: 0 },
  {
    id: 'gold',
    label: 'Doré',
    brightness: 106,
    contrast: 110,
    saturation: 112,
    sepia: 32,
    hueRotate: -8,
    tint: 'rgba(212, 175, 55, 0.14)',
  },
  { id: 'vivid', label: 'Vif', brightness: 105, contrast: 115, saturation: 140, sepia: 0, hueRotate: 0 },
];

const STICKERS = ['👑', '🔥', '💿', '🎤', '⭐', '🎧', '✨', '🚀', '🎶', 'NOUVEAU', 'PYRAMIDE', 'EXCLUSIF'];

const ASPECT_OPTIONS: Array<{ id: AspectPresetId; label: string; ratio: number | null }> = [
  { id: '9:16', label: '9:16 Story', ratio: 9 / 16 },
  { id: '1:1', label: '1:1 Cover', ratio: 1 },
  { id: '4:5', label: '4:5 Fil actu', ratio: 4 / 5 },
  { id: '16:9', label: '16:9 Large', ratio: 16 / 9 },
  { id: 'free', label: 'Libre', ratio: null },
];

function getDefaultAspect(mode: MediaEditorMode): AspectPresetId {
  if (mode === 'story') return '9:16';
  if (mode === 'cover') return '1:1';
  return '4:5';
}

function formatSec(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const MediaEditorModal: React.FC<MediaEditorModalProps> = ({
  file,
  mode,
  minVideoSeconds = 10,
  maxVideoSeconds = 300,
  onCancel,
  onApply,
}) => {
  const isVideo = file.type.startsWith('video/');
  const [objectUrl, setObjectUrl] = useState<string>('');
  const [activeTab, setActiveTab] = useState<EditorToolTab>(isVideo ? 'trim' : 'frame');

  // Frame / Crop / Transform state
  const [aspectId, setAspectId] = useState<AspectPresetId>(() => getDefaultAspect(mode));
  const [rotation, setRotation] = useState<number>(0);
  const [flipH, setFlipH] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1);
  const [panX, setPanX] = useState<number>(0);
  const [panY, setPanY] = useState<number>(0);

  // Filters & Adjustments state
  const [filterId, setFilterId] = useState<FilterPresetId>('original');
  const [brightness, setBrightness] = useState<number>(100);
  const [contrast, setContrast] = useState<number>(100);
  const [saturation, setSaturation] = useState<number>(100);

  // Text & Sticker Overlay state
  const [overlayText, setOverlayText] = useState<string>('');
  const [textColor, setTextColor] = useState<string>('#FFFFFF');
  const [textBg, setTextBg] = useState<boolean>(true);
  const [textSize, setTextSize] = useState<number>(38);
  const [textX, setTextX] = useState<number>(50);
  const [textY, setTextY] = useState<number>(80);

  const [sticker, setSticker] = useState<string>('');
  const [stickerSize, setStickerSize] = useState<number>(64);
  const [stickerX, setStickerX] = useState<number>(50);
  const [stickerY, setStickerY] = useState<number>(22);

  // Image dimensions & canvas ref
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);

  // Video trim state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [trimStart, setTrimStart] = useState<number>(0);
  const [trimEnd, setTrimEnd] = useState<number>(0);
  const [exporting, setExporting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Dragging pan state for image canvas
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    if (isVideo || !objectUrl) return;
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setImgLoaded(true);
    };
    img.onerror = () => setErrorMsg("Impossible de charger l'image dans l'éditeur.");
    img.src = objectUrl;
  }, [isVideo, objectUrl]);

  const activePreset = useMemo(
    () => FILTER_PRESETS.find((p) => p.id === filterId) || FILTER_PRESETS[0],
    [filterId]
  );

  const cssFilterString = useMemo(() => {
    const b = Math.round((brightness * activePreset.brightness) / 100);
    const c = Math.round((contrast * activePreset.contrast) / 100);
    const s = Math.round((saturation * activePreset.saturation) / 100);
    return `brightness(${b}%) contrast(${c}%) saturate(${s}%) sepia(${activePreset.sepia}%) hue-rotate(${activePreset.hueRotate}deg)`;
  }, [activePreset, brightness, contrast, saturation]);

  const renderImageCanvas = useCallback(
    (targetCanvas: HTMLCanvasElement | null, exportFullRes: boolean) => {
      const img = imgRef.current;
      if (!targetCanvas || !img) return;
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return;

      const aspectOpt = ASPECT_OPTIONS.find((a) => a.id === aspectId) || ASPECT_OPTIONS[1];
      const baseMax = exportFullRes ? 1280 : 680;
      const isSwapped = rotation % 180 !== 0;
      const naturalW = isSwapped ? img.naturalHeight : img.naturalWidth;
      const naturalH = isSwapped ? img.naturalWidth : img.naturalHeight;
      const ratio = aspectOpt.ratio ?? naturalW / Math.max(1, naturalH);

      let outW = baseMax;
      let outH = Math.round(baseMax / ratio);
      if (outH > baseMax) {
        outH = baseMax;
        outW = Math.round(baseMax * ratio);
      }
      targetCanvas.width = Math.max(120, outW);
      targetCanvas.height = Math.max(120, outH);

      ctx.save();
      ctx.fillStyle = '#14100d';
      ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);

      // Cover scaling inside output aspect frame
      const coverScale = Math.max(targetCanvas.width / naturalW, targetCanvas.height / naturalH);
      const scale = coverScale * zoom;

      ctx.filter = cssFilterString;
      ctx.translate(
        targetCanvas.width / 2 + (panX / 100) * targetCanvas.width,
        targetCanvas.height / 2 + (panY / 100) * targetCanvas.height
      );
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(flipH ? -scale : scale, scale);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      ctx.restore();

      // Subtle color tint for preset mood
      if (activePreset.tint) {
        ctx.save();
        ctx.fillStyle = activePreset.tint;
        ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
        ctx.restore();
      }

      // Draw sticker
      if (sticker) {
        const px = (stickerX / 100) * targetCanvas.width;
        const py = (stickerY / 100) * targetCanvas.height;
        const scaledSize = (stickerSize / 680) * Math.max(targetCanvas.width, targetCanvas.height);
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (sticker.length > 2) {
          // Badge text sticker
          ctx.font = `900 ${Math.round(scaledSize * 0.48)}px system-ui, -apple-system, sans-serif`;
          const metrics = ctx.measureText(sticker);
          const padX = scaledSize * 0.34;
          const padY = scaledSize * 0.22;
          const bw = metrics.width + padX * 2;
          const bh = scaledSize * 0.78 + padY;
          ctx.fillStyle = 'rgba(255, 102, 0, 0.92)';
          ctx.beginPath();
          const r = 14;
          const x = px - bw / 2;
          const y = py - bh / 2;
          ctx.roundRect(x, y, bw, bh, r);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.65)';
          ctx.lineWidth = Math.max(2, scaledSize * 0.04);
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(sticker, px, py + 1);
        } else {
          ctx.font = `${Math.round(scaledSize)}px system-ui, Apple Color Emoji, Segoe UI Emoji, sans-serif`;
          ctx.shadowColor = 'rgba(0,0,0,0.45)';
          ctx.shadowBlur = 12;
          ctx.fillText(sticker, px, py);
        }
        ctx.restore();
      }

      // Draw overlay text
      if (overlayText.trim()) {
        const px = (textX / 100) * targetCanvas.width;
        const py = (textY / 100) * targetCanvas.height;
        const scaledFont = Math.max(16, (textSize / 680) * Math.max(targetCanvas.width, targetCanvas.height));
        ctx.save();
        ctx.font = `800 ${Math.round(scaledFont)}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const lines = overlayText.trim().split('\n').slice(0, 4);
        const lineHeight = scaledFont * 1.24;
        const maxWidth = Math.max(...lines.map((l) => ctx.measureText(l).width));
        const totalH = lines.length * lineHeight;

        if (textBg) {
          const padX = scaledFont * 0.6;
          const padY = scaledFont * 0.35;
          ctx.fillStyle = 'rgba(20, 16, 13, 0.72)';
          ctx.beginPath();
          ctx.roundRect(
            px - maxWidth / 2 - padX,
            py - totalH / 2 - padY,
            maxWidth + padX * 2,
            totalH + padY * 2,
            16
          );
          ctx.fill();
        } else {
          ctx.shadowColor = 'rgba(0,0,0,0.75)';
          ctx.shadowBlur = 10;
        }
        ctx.fillStyle = textColor;
        lines.forEach((line, idx) => {
          const ly = py - totalH / 2 + lineHeight / 2 + idx * lineHeight;
          ctx.fillText(line, px, ly);
        });
        ctx.restore();
      }
    },
    [
      activePreset.tint,
      aspectId,
      cssFilterString,
      flipH,
      overlayText,
      panX,
      panY,
      rotation,
      sticker,
      stickerSize,
      stickerX,
      stickerY,
      textBg,
      textColor,
      textSize,
      textX,
      textY,
      zoom,
    ]
  );

  useEffect(() => {
    if (!isVideo && imgLoaded) {
      renderImageCanvas(canvasRef.current, false);
    }
  }, [imgLoaded, isVideo, renderImageCanvas]);

  const handleResetAll = () => {
    setAspectId(getDefaultAspect(mode));
    setRotation(0);
    setFlipH(false);
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setFilterId('original');
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setOverlayText('');
    setSticker('');
    if (videoDuration > 0) {
      setTrimStart(0);
      setTrimEnd(Math.min(videoDuration, maxVideoSeconds));
    }
  };

  const keptDuration = Math.max(0, trimEnd - trimStart);
  const videoTrimWarning =
    isVideo && videoDuration > 0 && (keptDuration < minVideoSeconds || keptDuration > maxVideoSeconds)
      ? `La séquence retenue (${Math.round(keptDuration)}s) doit être entre ${minVideoSeconds}s et ${maxVideoSeconds}s.`
      : null;

  const handleConfirmApply = async () => {
    setErrorMsg(null);
    if (isVideo) {
      if (videoTrimWarning) {
        setErrorMsg(videoTrimWarning);
        return;
      }
      onApply({
        file,
        durationSeconds: Math.max(1, Math.round(keptDuration || videoDuration)),
        trimStartSec: Number(trimStart.toFixed(1)),
        trimEndSec: Number(trimEnd.toFixed(1)),
      });
      return;
    }

    setExporting(true);
    try {
      const offscreen = document.createElement('canvas');
      renderImageCanvas(offscreen, true);
      const blob = await new Promise<Blob | null>((resolve) =>
        offscreen.toBlob(resolve, 'image/jpeg', 0.9)
      );
      if (!blob) {
        throw new Error("Impossible d'exporter l'image modifiée.");
      }
      const cleanBase = file.name.replace(/\.[^.]+$/, '') || 'pyramide_media';
      const editedFile = new File([blob], `${cleanBase}_edite.jpg`, { type: 'image/jpeg' });
      onApply({ file: editedFile });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur lors de l'export.");
    } finally {
      setExporting(false);
    }
  };

  const modeLabel =
    mode === 'story' ? 'Story 24h' : mode === 'cover' ? 'Cover projet' : 'Fil Actu';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-4xl max-h-[94vh] flex flex-col rounded-2xl border border-stone-700 bg-stone-950 text-stone-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-stone-800 bg-stone-900/90">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#FF6600] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">
                Studio d’édition · {modeLabel}
              </h3>
              <p className="text-[11px] text-stone-400 truncate">
                {file.name} {isVideo ? '(Aperçu vidéo + découpe début/fin)' : '(Retouche image avant publication)'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-[11px] font-semibold text-stone-200"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Réinitialiser</span>
            </button>
            <button
              type="button"
              onClick={onCancel}
              aria-label="Fermer l'éditeur"
              className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 min-h-0">
          {/* Preview Stage */}
          <div className="lg:col-span-7 flex flex-col items-center justify-center bg-black/70 p-4 gap-3 min-h-[260px]">
            {isVideo ? (
              <div className="relative w-full max-w-md flex flex-col items-center gap-2">
                <div className="relative w-full rounded-xl overflow-hidden bg-stone-950 border border-stone-800">
                  <video
                    ref={videoRef}
                    src={objectUrl}
                    controls
                    playsInline
                    style={{
                      filter: cssFilterString,
                      transform: `rotate(${rotation}deg) scaleX(${flipH ? -1 : 1})`,
                    }}
                    className="w-full max-h-[360px] object-contain transition-transform"
                    onLoadedMetadata={(e) => {
                      const dur = e.currentTarget.duration || 0;
                      setVideoDuration(dur);
                      setTrimStart(0);
                      setTrimEnd(Math.min(dur, maxVideoSeconds));
                    }}
                    onTimeUpdate={(e) => {
                      const v = e.currentTarget;
                      if (trimEnd > trimStart && v.currentTime >= trimEnd) {
                        v.currentTime = trimStart;
                        v.pause();
                      }
                    }}
                  />
                  {sticker && (
                    <span
                      style={{ left: `${stickerX}%`, top: `${stickerY}%` }}
                      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 text-3xl drop-shadow"
                    >
                      {sticker.length > 2 ? (
                        <span className="px-2 py-0.5 rounded-lg bg-[#FF6600] text-white text-xs font-black">
                          {sticker}
                        </span>
                      ) : (
                        sticker
                      )}
                    </span>
                  )}
                  {overlayText.trim() && (
                    <span
                      style={{
                        left: `${textX}%`,
                        top: `${textY}%`,
                        color: textColor,
                      }}
                      className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 px-3 py-1 rounded-xl text-sm font-bold text-center whitespace-pre-wrap ${
                        textBg ? 'bg-black/70' : ''
                      }`}
                    >
                      {overlayText}
                    </span>
                  )}
                </div>
                {videoDuration > 0 && (
                  <p className="text-[11px] font-mono text-stone-300">
                    Séquence retenue : <strong className="text-[#FF6600]">{formatSec(trimStart)}</strong> →{' '}
                    <strong className="text-[#FF6600]">{formatSec(trimEnd)}</strong> ({Math.round(keptDuration)}s /{' '}
                    {Math.round(videoDuration)}s)
                  </p>
                )}
              </div>
            ) : (
              <div className="w-full flex flex-col items-center gap-2">
                <canvas
                  ref={canvasRef}
                  className="max-w-full max-h-[420px] rounded-xl border border-stone-800 shadow-lg cursor-grab active:cursor-grabbing touch-none"
                  onPointerDown={(e) => {
                    dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (!dragRef.current.active) return;
                    const dx = e.clientX - dragRef.current.lastX;
                    const dy = e.clientY - dragRef.current.lastY;
                    dragRef.current.lastX = e.clientX;
                    dragRef.current.lastY = e.clientY;
                    setPanX((p) => Math.max(-50, Math.min(50, p + dx * 0.25)));
                    setPanY((p) => Math.max(-50, Math.min(50, p + dy * 0.25)));
                  }}
                  onPointerUp={() => {
                    dragRef.current.active = false;
                  }}
                />
                <p className="text-[11px] text-stone-400">
                  Glissez l’image pour ajuster le cadrage · Aspect : {aspectId}
                </p>
              </div>
            )}
          </div>

          {/* Controls Panel */}
          <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-stone-800 bg-stone-900/70 p-4 space-y-4">
            {/* Tool tabs */}
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-stone-950 border border-stone-800">
              {([
                { id: 'frame', label: 'Format', icon: Crop, show: true },
                { id: 'filters', label: 'Filtres', icon: SlidersHorizontal, show: true },
                { id: 'text', label: 'Texte', icon: Type, show: true },
                { id: 'trim', label: 'Découpe', icon: Scissors, show: isVideo },
              ] as const)
                .filter((t) => t.show)
                .map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`flex flex-col items-center gap-0.5 py-2 rounded-lg text-[10px] font-semibold transition-colors ${
                        activeTab === t.id
                          ? 'bg-[#FF6600] text-white'
                          : 'text-stone-400 hover:text-stone-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
            </div>

            {/* Frame / Transform */}
            {activeTab === 'frame' && (
              <div className="space-y-4 text-xs">
                {!isVideo && (
                  <div className="space-y-2">
                    <p className="font-semibold text-stone-300">Format de recadrage</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {ASPECT_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAspectId(opt.id)}
                          className={`py-2 px-2 rounded-lg border text-[11px] font-semibold ${
                            aspectId === opt.id
                              ? 'border-[#FF6600] bg-[#FF6600]/20 text-[#FF8533]'
                              : 'border-stone-700 bg-stone-950 text-stone-300 hover:border-stone-500'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="font-semibold text-stone-300">Rotation & miroir</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setRotation((r) => (r + 90) % 360)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-stone-700 bg-stone-950 hover:border-[#FF6600] font-semibold"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Pivoter 90° ({rotation}°)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFlipH((f) => !f)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border font-semibold ${
                        flipH
                          ? 'border-[#FF6600] bg-[#FF6600]/20 text-[#FF8533]'
                          : 'border-stone-700 bg-stone-950 hover:border-[#FF6600]'
                      }`}
                    >
                      <FlipHorizontal2 className="w-3.5 h-3.5" />
                      <span>Miroir H</span>
                    </button>
                  </div>
                </div>

                {!isVideo && (
                  <div className="space-y-2">
                    <label className="flex justify-between text-stone-300">
                      <span>Zoom</span>
                      <span className="font-mono">{zoom.toFixed(2)}×</span>
                    </label>
                    <input
                      type="range"
                      min={1}
                      max={3}
                      step={0.05}
                      value={zoom}
                      onChange={(e) => setZoom(Number(e.target.value))}
                      className="w-full accent-[#FF6600]"
                    />
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <label className="flex justify-between text-[11px] text-stone-400">
                          <span>Décalage X</span>
                          <span>{Math.round(panX)}</span>
                        </label>
                        <input
                          type="range"
                          min={-45}
                          max={45}
                          value={panX}
                          onChange={(e) => setPanX(Number(e.target.value))}
                          className="w-full accent-[#FF6600]"
                        />
                      </div>
                      <div>
                        <label className="flex justify-between text-[11px] text-stone-400">
                          <span>Décalage Y</span>
                          <span>{Math.round(panY)}</span>
                        </label>
                        <input
                          type="range"
                          min={-45}
                          max={45}
                          value={panY}
                          onChange={(e) => setPanY(Number(e.target.value))}
                          className="w-full accent-[#FF6600]"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Filters & Adjustments */}
            {activeTab === 'filters' && (
              <div className="space-y-4 text-xs">
                <div className="space-y-2">
                  <p className="font-semibold text-stone-300">Filtres prédéfinis</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {FILTER_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setFilterId(p.id)}
                        className={`py-2 px-2.5 rounded-lg border text-[11px] font-semibold text-left ${
                          filterId === p.id
                            ? 'border-[#FF6600] bg-[#FF6600]/20 text-[#FF8533]'
                            : 'border-stone-700 bg-stone-950 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div>
                    <label className="flex justify-between text-stone-300">
                      <span>Luminosité</span>
                      <span className="font-mono">{brightness}%</span>
                    </label>
                    <input
                      type="range"
                      min={50}
                      max={160}
                      value={brightness}
                      onChange={(e) => setBrightness(Number(e.target.value))}
                      className="w-full accent-[#FF6600]"
                    />
                  </div>
                  <div>
                    <label className="flex justify-between text-stone-300">
                      <span>Contraste</span>
                      <span className="font-mono">{contrast}%</span>
                    </label>
                    <input
                      type="range"
                      min={50}
                      max={180}
                      value={contrast}
                      onChange={(e) => setContrast(Number(e.target.value))}
                      className="w-full accent-[#FF6600]"
                    />
                  </div>
                  <div>
                    <label className="flex justify-between text-stone-300">
                      <span>Saturation</span>
                      <span className="font-mono">{saturation}%</span>
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={200}
                      value={saturation}
                      onChange={(e) => setSaturation(Number(e.target.value))}
                      className="w-full accent-[#FF6600]"
                    />
                  </div>
                </div>
                {isVideo && (
                  <p className="text-[11px] text-amber-300/90 bg-amber-950/40 border border-amber-800/50 rounded-lg p-2">
                    Pour les vidéos, la découpe début/fin est sauvegardée et respectée à la lecture pour rester fluide sur tous les appareils.
                  </p>
                )}
              </div>
            )}

            {/* Text & Stickers */}
            {activeTab === 'text' && (
              <div className="space-y-3 text-xs">
                <div className="space-y-1.5">
                  <label className="font-semibold text-stone-300">Texte superposé</label>
                  <textarea
                    rows={2}
                    maxLength={90}
                    value={overlayText}
                    onChange={(e) => setOverlayText(e.target.value)}
                    placeholder="Ex. : Nouveau single disponible !"
                    className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-2 text-xs text-stone-100"
                  />
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-300">
                      <span>Couleur</span>
                      <input
                        type="color"
                        value={textColor}
                        onChange={(e) => setTextColor(e.target.value)}
                        className="w-7 h-6 rounded border border-stone-700 cursor-pointer"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setTextBg((v) => !v)}
                      className={`px-2 py-1 rounded-md border text-[11px] font-semibold ${
                        textBg
                          ? 'border-[#FF6600] bg-[#FF6600]/20 text-[#FF8533]'
                          : 'border-stone-700 bg-stone-950 text-stone-400'
                      }`}
                    >
                      Fond sombre {textBg ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  {!isVideo && (
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <div>
                        <label className="text-[10px] text-stone-400">Taille ({textSize})</label>
                        <input
                          type="range"
                          min={20}
                          max={72}
                          value={textSize}
                          onChange={(e) => setTextSize(Number(e.target.value))}
                          className="w-full accent-[#FF6600]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-stone-400">Pos. X</label>
                        <input
                          type="range"
                          min={10}
                          max={90}
                          value={textX}
                          onChange={(e) => setTextX(Number(e.target.value))}
                          className="w-full accent-[#FF6600]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-stone-400">Pos. Y</label>
                        <input
                          type="range"
                          min={10}
                          max={90}
                          value={textY}
                          onChange={(e) => setTextY(Number(e.target.value))}
                          className="w-full accent-[#FF6600]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 pt-2 border-t border-stone-800">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 font-semibold text-stone-300">
                      <Smile className="w-3.5 h-3.5 text-[#FF6600]" />
                      Autocollants Pyramide
                    </span>
                    {sticker && (
                      <button
                        type="button"
                        onClick={() => setSticker('')}
                        className="text-[11px] text-stone-400 hover:text-red-400"
                      >
                        Retirer
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {STICKERS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSticker(s)}
                        className={`px-2 py-1 rounded-lg border text-xs font-bold ${
                          sticker === s
                            ? 'border-[#FF6600] bg-[#FF6600]/20 text-white'
                            : 'border-stone-700 bg-stone-950 text-stone-200 hover:border-stone-500'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  {sticker && !isVideo && (
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <div>
                        <label className="text-[10px] text-stone-400">Taille ({stickerSize})</label>
                        <input
                          type="range"
                          min={36}
                          max={120}
                          value={stickerSize}
                          onChange={(e) => setStickerSize(Number(e.target.value))}
                          className="w-full accent-[#FF6600]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-stone-400">Pos. X</label>
                        <input
                          type="range"
                          min={8}
                          max={92}
                          value={stickerX}
                          onChange={(e) => setStickerX(Number(e.target.value))}
                          className="w-full accent-[#FF6600]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-stone-400">Pos. Y</label>
                        <input
                          type="range"
                          min={8}
                          max={92}
                          value={stickerY}
                          onChange={(e) => setStickerY(Number(e.target.value))}
                          className="w-full accent-[#FF6600]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Video Trim */}
            {activeTab === 'trim' && isVideo && (
              <div className="space-y-4 text-xs">
                <p className="font-semibold text-stone-300">
                  Découper le début et la fin de la vidéo
                </p>
                {videoDuration > 0 ? (
                  <div className="space-y-3">
                    <div>
                      <label className="flex justify-between text-stone-300">
                        <span>Début</span>
                        <span className="font-mono text-[#FF6600]">{formatSec(trimStart)}</span>
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, trimEnd - 1)}
                        step={0.5}
                        value={trimStart}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setTrimStart(val);
                          if (videoRef.current) videoRef.current.currentTime = val;
                        }}
                        className="w-full accent-[#FF6600]"
                      />
                    </div>
                    <div>
                      <label className="flex justify-between text-stone-300">
                        <span>Fin</span>
                        <span className="font-mono text-[#FF6600]">{formatSec(trimEnd)}</span>
                      </label>
                      <input
                        type="range"
                        min={Math.min(videoDuration, trimStart + 1)}
                        max={videoDuration}
                        step={0.5}
                        value={trimEnd}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setTrimEnd(val);
                          if (videoRef.current) videoRef.current.currentTime = Math.max(trimStart, val - 1);
                        }}
                        className="w-full accent-[#FF6600]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!videoRef.current) return;
                        videoRef.current.currentTime = trimStart;
                        void videoRef.current.play();
                      }}
                      className="w-full py-2 rounded-lg border border-stone-700 bg-stone-950 hover:border-[#FF6600] font-semibold"
                    >
                      Prévisualiser l’extrait ({formatSec(trimStart)} → {formatSec(trimEnd)})
                    </button>
                  </div>
                ) : (
                  <p className="text-stone-400">Chargement de la durée vidéo...</p>
                )}
              </div>
            )}

            {(errorMsg || videoTrimWarning) && (
              <p className="rounded-lg border border-red-700/60 bg-red-950/50 px-3 py-2 text-[11px] text-red-200">
                {errorMsg || videoTrimWarning}
              </p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-stone-800 bg-stone-900/90">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-stone-700 text-xs font-semibold text-stone-300 hover:bg-stone-800"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={exporting || Boolean(videoTrimWarning)}
            onClick={handleConfirmApply}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#FF6600] hover:bg-[#e55c00] text-xs font-bold text-white disabled:opacity-60"
          >
            <Check className="w-4 h-4" />
            <span>{exporting ? 'Export...' : 'Appliquer les modifications'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
