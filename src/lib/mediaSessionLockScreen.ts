import { EMBEDDED_PYRAMIDE_LOGO_DATA_URL } from './embeddedLogo';

export interface LockScreenMediaPayload {
  title: string;
  artist: string;
  album?: string;
  trackCoverUrl?: string | null;
  appLogoUrl?: string | null;
  isPlaying?: boolean;
  onPlay?: () => void;
  onPause?: () => void;
  onNext?: () => void;
  onPrevious?: () => void;
  onSeekBackward?: (offsetSec: number) => void;
  onSeekForward?: (offsetSec: number) => void;
  onSeekTo?: (timeSec: number) => void;
}

const DEFAULT_APP_COVER_SVG = EMBEDDED_PYRAMIDE_LOGO_DATA_URL;

let cachedCompositeKey = '';
let cachedCompositeDataUrl: string | null = null;

function loadImageWithTimeout(src: string, timeoutMs = 2500): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), timeoutMs);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

export const LOCK_SCREEN_HEADER_TEXT = 'Pyramide bLOOd.com';
export const LOCK_SCREEN_MARQUEE_TEXT =
  "C'est sur Pyramide qu'on voit les vrais fans, Soutenons au max nos artistes !";

async function buildCompositeCover(trackCoverUrl: string): Promise<string | null> {
  const key = `${trackCoverUrl}__blood_v2`;
  if (cachedCompositeKey === key && cachedCompositeDataUrl) {
    return cachedCompositeDataUrl;
  }
  try {
    const trackImg = await loadImageWithTimeout(trackCoverUrl);
    if (!trackImg) return null;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Cover image filling the square lock-screen frame (object-cover crop)
    const imgRatio = trackImg.width / Math.max(1, trackImg.height);
    let sx = 0;
    let sy = 0;
    let sw = trackImg.width;
    let sh = trackImg.height;
    if (imgRatio > 1) {
      sw = trackImg.height;
      sx = (trackImg.width - sw) / 2;
    } else if (imgRatio < 1) {
      sh = trackImg.width;
      sy = (trackImg.height - sh) / 2;
    }
    ctx.drawImage(trackImg, sx, sy, sw, sh, 0, 0, 512, 512);

    // Top header band: Pyramide bLOOd.com
    const topGrad = ctx.createLinearGradient(0, 0, 0, 110);
    topGrad.addColorStop(0, 'rgba(0,0,0,0.88)');
    topGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, 512, 110);

    ctx.fillStyle = 'rgba(0,0,0,0.52)';
    ctx.beginPath();
    ctx.roundRect(106, 18, 300, 44, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = 'bold 24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(LOCK_SCREEN_HEADER_TEXT, 256, 41);

    // Bottom message band: scrolling fan support message
    const botGrad = ctx.createLinearGradient(0, 390, 0, 512);
    botGrad.addColorStop(0, 'rgba(0,0,0,0)');
    botGrad.addColorStop(1, 'rgba(0,0,0,0.92)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, 390, 512, 122);

    ctx.fillStyle = 'rgba(15,15,15,0.82)';
    ctx.fillRect(0, 452, 512, 60);
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(0, 452, 512, 2);

    ctx.font = 'bold 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(LOCK_SCREEN_MARQUEE_TEXT, 256, 483, 484);

    const dataUrl = canvas.toDataURL('image/png');
    cachedCompositeKey = key;
    cachedCompositeDataUrl = dataUrl;
    return dataUrl;
  } catch {
    return null;
  }
}

export async function updateLockScreenMediaSession(payload: LockScreenMediaPayload): Promise<void> {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

  const trackCover = (payload.trackCoverUrl || '').trim();
  const appCover = (payload.appLogoUrl || '').trim() || DEFAULT_APP_COVER_SVG;

  const applyMetadata = (primaryArtwork: string | null) => {
    const artworkList: MediaImage[] = [];
    if (primaryArtwork) {
      artworkList.push({ src: primaryArtwork, sizes: '512x512', type: 'image/png' });
    }
    if (trackCover && trackCover !== primaryArtwork) {
      artworkList.push({ src: trackCover, sizes: '512x512' });
    }
    if (appCover && appCover !== trackCover && appCover !== primaryArtwork) {
      artworkList.push({ src: appCover, sizes: '256x256' });
    }
    if (artworkList.length === 0) {
      artworkList.push({ src: DEFAULT_APP_COVER_SVG, sizes: '256x256', type: 'image/svg+xml' });
    }

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: payload.title || 'Pyramide Streaming',
        artist: payload.artist || 'Pyramide Officiel',
        album: payload.album || 'Pyramide · Musique & Clips',
        artwork: artworkList,
      });
      navigator.mediaSession.playbackState = payload.isPlaying === false ? 'paused' : 'playing';
    } catch {
      // Ignore MediaMetadata errors on older browsers
    }
  };

  // Immediate update with direct track cover + app cover so lock screen shows instantly
  applyMetadata(null);

  const safeSetHandler = (
    action: MediaSessionAction,
    handler: MediaSessionActionHandler | null
  ) => {
    try {
      navigator.mediaSession.setActionHandler(action, handler);
    } catch {
      // Some action handlers may not be supported on all platforms
    }
  };

  safeSetHandler('play', payload.onPlay ?? null);
  safeSetHandler('pause', payload.onPause ?? null);
  safeSetHandler('nexttrack', payload.onNext ?? null);
  safeSetHandler('previoustrack', payload.onPrevious ?? null);
  safeSetHandler(
    'seekbackward',
    payload.onSeekBackward
      ? (details) => payload.onSeekBackward?.(details.seekOffset || 10)
      : null
  );
  safeSetHandler(
    'seekforward',
    payload.onSeekForward
      ? (details) => payload.onSeekForward?.(details.seekOffset || 10)
      : null
  );
  safeSetHandler(
    'seekto',
    payload.onSeekTo
      ? (details) => {
          if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
            payload.onSeekTo?.(details.seekTime);
          }
        }
      : null
  );

  // Upgrade to composite artwork combining track cover + Pyramide app cover emblem (skip remote fetch offline)
  const isRemoteTrackCover = /^https?:\/\//i.test(trackCover);
  const canFetchComposite = !isRemoteTrackCover || navigator.onLine !== false;
  if (trackCover && canFetchComposite) {
    const composite = await buildCompositeCover(trackCover);
    if (composite) {
      applyMetadata(composite);
    }
  }
}

export function updateLockScreenPositionState(params: {
  duration: number;
  position: number;
  playbackRate?: number;
}): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  if (typeof navigator.mediaSession.setPositionState !== 'function') return;
  const dur = Number(params.duration);
  const pos = Number(params.position);
  if (!Number.isFinite(dur) || dur <= 0 || !Number.isFinite(pos) || pos < 0) return;
  try {
    navigator.mediaSession.setPositionState({
      duration: dur,
      position: Math.min(pos, dur),
      playbackRate: params.playbackRate ?? 1,
    });
  } catch {
    // Ignore unsupported browsers or transient states
  }
}

export function setLockScreenPlaybackState(state: 'playing' | 'paused' | 'none'): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.playbackState = state;
  } catch {
    // ignore
  }
}
