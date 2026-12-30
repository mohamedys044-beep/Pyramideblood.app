import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Laptop,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Smartphone,
  Tablet,
  Volume2,
  VolumeX,
} from 'lucide-react';
import posterBg1 from '../assets/images/promo_poster_lancement_1_1797893685630.jpg';
import posterBg2 from '../assets/images/promo_poster_devices_2_1797893686602.jpg';
import fakeArtistKalyx from '../assets/images/promo_fake_artist_kalyx_1797893686500.jpg';
import fakeArtistAya from '../assets/images/promo_fake_artist_aya_1797893687710.jpg';
import fakeOrganizerConcert from '../assets/images/promo_fake_organizer_concert_1797893687458.jpg';
import fakeCompanyStudio from '../assets/images/promo_fake_company_studio_1797893688720.jpg';
import launch3dAbidjan from '../assets/images/launch_3d_abidjan_1798123243062.jpg';
import launch3dStudio from '../assets/images/launch_3d_studio_1798123244650.jpg';
import adVisualGalerie from '../assets/images/ad_visual_galerie_1798123243404.jpg';
import adVisualBoutique from '../assets/images/ad_visual_boutique_1798123258954.jpg';
import adVisualPages from '../assets/images/ad_visual_pages_1798123258575.jpg';
import {
  LaunchAndPassPubShowcase,
  type NewPromoAdRoute,
} from './LaunchAndPassPubShowcase';

export type PromoRouteId =
  | 'pub-audio-2027'
  | 'promo-lancement'
  | 'affiche-1'
  | 'affiche-2'
  | NewPromoAdRoute;

const LAUNCH_3D_SLIDES = [
  { src: launch3dAbidjan, alt: 'Personnages et scène 3D Abidjan — lancement Pyramide Janvier 2027' },
  { src: launch3dStudio, alt: 'Studio audio 3D Pyramide' },
  { src: adVisualGalerie, alt: 'Interface 3D Galerie PY hors-ligne' },
  { src: adVisualBoutique, alt: 'Interface 3D Boutique Pyramide' },
  { src: adVisualPages, alt: 'Interface 3D Pages créateurs Pyramide' },
];

const LAUNCH_AUDIO_TRACKS = [
  { id: 'hip_hop', label: 'Version 1 · 20s', streamUrl: '/api/ads/audio/stream/hip_hop', downloadUrl: '/api/ads/audio/download/hip_hop' },
  { id: 'drill', label: 'Version 2 · 20s', streamUrl: '/api/ads/audio/stream/drill', downloadUrl: '/api/ads/audio/download/drill' },
  { id: 'rap', label: 'Version 3 · 20s', streamUrl: '/api/ads/audio/stream/rap', downloadUrl: '/api/ads/audio/download/rap' },
];

interface PromoCampaignViewProps {
  route: PromoRouteId;
  onNavigateRoute: (next: PromoRouteId) => void;
  onBackHome: () => void;
}

interface FakeAdProfile {
  id: string;
  kind: 'Artiste' | 'Organisateur' | 'Société';
  name: string;
  subtitle: string;
  location: string;
  stat: string;
  themeLabel: string;
  themeCover: string;
  photo: string;
}

const FAKE_PROMO_PROFILES: FakeAdProfile[] = [
  {
    id: 'kalyx',
    kind: 'Artiste',
    name: 'Kalyx B.',
    subtitle: 'Afro-Drill · Rap Urbain',
    location: "Côte d'Ivoire",
    stat: '142 000 écoutes · 3 800 ventes',
    themeLabel: 'Pyramide Blood',
    themeCover: '/assets/themes/pyramide_blood.jpg',
    photo: fakeArtistKalyx,
  },
  {
    id: 'aya',
    kind: 'Artiste',
    name: 'Aya Solange',
    subtitle: 'Afro-Soul · RnB',
    location: 'Sénégal',
    stat: '98 500 écoutes · 2 450 ventes',
    themeLabel: 'Forêt Tropicale',
    themeCover: '/assets/themes/foret_tropicale.jpg',
    photo: fakeArtistAya,
  },
  {
    id: 'lagune',
    kind: 'Organisateur',
    name: 'Lagune Live Events',
    subtitle: 'Concerts & Festivals',
    location: "Côte d'Ivoire",
    stat: '24 événements publiés',
    themeLabel: 'Volcan',
    themeCover: '/assets/themes/volcan.jpg',
    photo: fakeOrganizerConcert,
  },
  {
    id: 'solis',
    kind: 'Société',
    name: 'Solis Audio & Media',
    subtitle: 'Label & Studio de Production',
    location: 'Mali · Ghana',
    stat: '18 artistes produits',
    themeLabel: 'Money',
    themeCover: '/assets/themes/money.jpg',
    photo: fakeCompanyStudio,
  },
];

const PAYMENT_CHANNELS = [
  { label: 'Orange Money', color: '#FF7900' },
  { label: 'MTN MoMo', color: '#FFCC00', textDark: true },
  { label: 'Moov Money', color: '#0066B3' },
  { label: 'Wave', color: '#1DC4FF', textDark: true },
  { label: 'Visa / Mastercard', color: '#1E293B' },
];

interface AdScene {
  id: string;
  durationMs: number;
  kicker: string;
  headline: string;
  caption: string;
  subtitle: string;
}

const AD_SCENES: AdScene[] = [
  {
    id: 'intro',
    durationMs: 6500,
    kicker: 'Sortie officielle · Janvier 2027',
    headline: 'Pyramide arrive sur iPhone et partout en Afrique',
    caption: 'Streaming Plate-forme monétisé · 2027 FAMYSLabel',
    subtitle: "Hey la famille ! Tu es prêt pour le lancement de Pyramide en janvier 2027 ? C'est la nouvelle plateforme musicale où on soutient nos artistes au max !",
  },
  {
    id: 'artists',
    durationMs: 6500,
    kicker: 'Pages Artistes · Exemples IA',
    headline: 'Des pages artistes vivantes avec 14 styles de thème',
    caption: '0 % de commission Pyramide · 30 % Artiste / 70 % Production',
    subtitle: "Découvre tes artistes préférés avec des pages uniques, 14 couvertures et modes écran visibles par tous les abonnés.",
  },
  {
    id: 'orgs',
    durationMs: 6500,
    kicker: 'Organisateurs & Sociétés · Exemples IA',
    headline: 'Concerts, labels et entreprises au même endroit',
    caption: 'Lagune Live Events · Solis Audio & Media (profils fictifs de pub)',
    subtitle: "Retrouve les plus grands organisateurs de concerts, festivals et sociétés de production de toute l'Afrique.",
  },
  {
    id: 'payments',
    durationMs: 6500,
    kicker: 'Boutique & Paiements simples',
    headline: 'Orange, MTN, Moov, Wave et Carte Visa / Mastercard',
    caption: 'Single dès 50 FCFA · Mixtape 500 FCFA · Album 1 000 FCFA · Clip 200 FCFA',
    subtitle: "Achète tes singles, albums et clips en quelques secondes avec Orange Money, MTN, Moov, Wave et carte Visa ou Mastercard.",
  },
  {
    id: 'download',
    durationMs: 7000,
    kicker: 'Disponible sur tous vos écrans',
    headline: 'Android · iOS · Tablette · Ordinateur',
    caption: 'Téléchargement gratuit sur Google · Pyramideblood.com',
    subtitle: "Disponible sur Android, iOS, tablette et ordinateur. Télécharge gratuitement sur Google et sur Pyramideblood point com ! Pyramide, c'est là qu'on voit les vrais fans.",
  },
];

const FULL_VOICEOVER_SCRIPT = AD_SCENES.map((s) => s.subtitle).join(' ');

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const ir = img.width / img.height;
  const br = w / h;
  let sx = 0,
    sy = 0,
    sw = img.width,
    sh = img.height;
  if (ir > br) {
    sw = img.height * br;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / br;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

const PROMO_TABS: { id: PromoRouteId; label: string }[] = [
  { id: 'pub-audio-2027', label: 'Pub Audio 3D (2027)' },
  { id: 'promo-lancement', label: 'Vidéo iPhone (Voix)' },
  { id: 'affiche-1', label: 'Affiche Pro #1' },
  { id: 'affiche-2', label: 'Affiche Pro #2' },
];

export const PromoCampaignView: React.FC<PromoCampaignViewProps> = ({
  route,
  onNavigateRoute,
  onBackHome,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingPoster, setDownloadingPoster] = useState(false);

  // 3D January 2027 Audio Ad state
  const [launchSlideIdx, setLaunchSlideIdx] = useState(0);
  const [launchTrackIdx, setLaunchTrackIdx] = useState(0);
  const [launchPlaying, setLaunchPlaying] = useState(false);
  const [launchProgress, setLaunchProgress] = useState(0);
  const [launchTime, setLaunchTime] = useState(0);
  const [launchDuration, setLaunchDuration] = useState(20);
  const launchAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (route !== 'pub-audio-2027') {
      launchAudioRef.current?.pause();
      setLaunchPlaying(false);
      return;
    }
    const interval = window.setInterval(() => {
      setLaunchSlideIdx((prev) => (prev + 1) % LAUNCH_3D_SLIDES.length);
    }, 4000);
    return () => window.clearInterval(interval);
  }, [route]);

  const toggleLaunchAudio = useCallback(() => {
    const el = launchAudioRef.current;
    if (!el) return;
    if (launchPlaying) {
      el.pause();
      setLaunchPlaying(false);
    } else {
      el.play()
        .then(() => setLaunchPlaying(true))
        .catch(() => setLaunchPlaying(false));
    }
  }, [launchPlaying]);

  const selectLaunchTrack = useCallback((idx: number) => {
    setLaunchTrackIdx(idx);
    setLaunchProgress(0);
    setLaunchTime(0);
    window.setTimeout(() => {
      const el = launchAudioRef.current;
      if (el) {
        el.currentTime = 0;
        el.play()
          .then(() => setLaunchPlaying(true))
          .catch(() => setLaunchPlaying(false));
      }
    }, 60);
  }, []);

  // Interactive video / audio reel state
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [sceneIdx, setSceneIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'loading' | 'playing_ai' | 'playing_local' | 'ready'>('idle');
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const sceneStartRef = useRef<number>(0);

  const totalDurationMs = useMemo(
    () => AD_SCENES.reduce((acc, s) => acc + s.durationMs, 0),
    []
  );

  const baseUrl = useMemo(() => {
    try {
      return `${window.location.origin}/`;
    } catch {
      return 'https://pyramideblood.com/';
    }
  }, []);

  const copyShareLink = useCallback(
    async (target: PromoRouteId) => {
      const url = `${baseUrl}#${target}`;
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        // ignore clipboard fallback issues
      }
      setCopiedId(target);
      window.setTimeout(() => setCopiedId(null), 2200);
    },
    [baseUrl]
  );

  const stopAudioAndSpeech = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // ignore
    }
  }, []);

  const speakWithBrowserFallback = useCallback(() => {
    try {
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(FULL_VOICEOVER_SCRIPT);
      utter.lang = 'fr-FR';
      utter.rate = 1.02;
      utter.pitch = 1.08;
      const voices = window.speechSynthesis.getVoices();
      const preferredFemale = voices.find(
        (v) =>
          v.lang.toLowerCase().startsWith('fr') &&
          /amelie|amélie|aurelie|aurélie|denise|julie|marie|hortense|audrey|céline|celine|claire|female|femme|google français/i.test(
            v.name
          )
      );
      const anyFr = voices.find((v) => v.lang.toLowerCase().startsWith('fr'));
      if (preferredFemale) utter.voice = preferredFemale;
      else if (anyFr) utter.voice = anyFr;
      window.speechSynthesis.speak(utter);
      setVoiceStatus('playing_local');
    } catch {
      setVoiceStatus('ready');
    }
  }, []);

  const fetchAndStartVoice = useCallback(async () => {
    if (muted) return;
    if (audioDataUrl && audioRef.current) {
      try {
        audioRef.current.currentTime = 0;
        await audioRef.current.play();
        setVoiceStatus('playing_ai');
        return;
      } catch {
        // fall through
      }
    }

    setVoiceStatus('loading');
    try {
      const resp = await fetch('/api/promo/voiceover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: FULL_VOICEOVER_SCRIPT }),
      });
      const data = (await resp.json().catch(() => null)) as {
        audioBase64?: string | null;
        mimeType?: string | null;
      } | null;
      if (data?.audioBase64) {
        const url = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
        setAudioDataUrl(url);
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.muted = muted;
        await audio.play();
        setVoiceStatus('playing_ai');
        return;
      }
    } catch {
      // ignore network error and fall back gracefully
    }
    speakWithBrowserFallback();
  }, [audioDataUrl, muted, speakWithBrowserFallback]);

  const startReel = useCallback(() => {
    setSceneIdx(0);
    setProgress(0);
    sceneStartRef.current = Date.now();
    setPlaying(true);
    void fetchAndStartVoice();
  }, [fetchAndStartVoice]);

  const togglePlay = useCallback(() => {
    if (playing) {
      setPlaying(false);
      stopAudioAndSpeech();
      return;
    }
    startReel();
  }, [playing, startReel, stopAudioAndSpeech]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (audioRef.current) audioRef.current.muted = next;
      if (next) {
        try {
          window.speechSynthesis?.cancel();
        } catch {
          // ignore
        }
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!playing) {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    sceneStartRef.current = Date.now();
    timerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - sceneStartRef.current;
      const pct = Math.min(100, (elapsed / totalDurationMs) * 100);
      setProgress(pct);

      let acc = 0;
      let idx = AD_SCENES.length - 1;
      for (let i = 0; i < AD_SCENES.length; i++) {
        acc += AD_SCENES[i].durationMs;
        if (elapsed < acc) {
          idx = i;
          break;
        }
      }
      setSceneIdx(idx);

      if (elapsed >= totalDurationMs) {
        setPlaying(false);
        setProgress(100);
      }
    }, 100);

    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [playing, totalDurationMs]);

  useEffect(() => {
    return () => {
      stopAudioAndSpeech();
    };
  }, [stopAudioAndSpeech]);

  useEffect(() => {
    if (route !== 'promo-lancement' && playing) {
      setPlaying(false);
      stopAudioAndSpeech();
    }
  }, [route, playing, stopAudioAndSpeech]);

  const handleDownloadPoster = useCallback(async (variant: 'affiche-1' | 'affiche-2') => {
    setDownloadingPoster(true);
    try {
      const W = 1080;
      const H = 1440;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const bgImg = await loadImg(variant === 'affiche-1' ? posterBg1 : posterBg2);
      const iconImg = await loadImg('/pwa-192x192.png');
      const kalyxImg = await loadImg(fakeArtistKalyx);
      const ayaImg = await loadImg(fakeArtistAya);
      const orgImg = await loadImg(fakeOrganizerConcert);
      const compImg = await loadImg(fakeCompanyStudio);

      drawCoverImage(ctx, bgImg, 0, 0, W, H);
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, 'rgba(42,27,18,0.88)');
      grad.addColorStop(0.45, 'rgba(42,27,18,0.52)');
      grad.addColorStop(1, 'rgba(26,16,10,0.96)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Header icon + wordmark
      ctx.save();
      drawRoundedRect(ctx, 72, 64, 108, 108, 26);
      ctx.clip();
      ctx.drawImage(iconImg, 72, 64, 108, 108);
      ctx.restore();

      ctx.strokeStyle = 'rgba(74,222,128,0.65)';
      ctx.lineWidth = 3;
      drawRoundedRect(ctx, 72, 64, 108, 108, 26);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 54px Outfit, sans-serif';
      ctx.fillText('Pyramide', 208, 118);
      ctx.fillStyle = '#4ADE80';
      ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('SORTIE OFFICIELLE · JANVIER 2027', 208, 158);

      // Title
      ctx.fillStyle = '#FFF9F3';
      ctx.font = '800 56px Outfit, sans-serif';
      if (variant === 'affiche-1') {
        ctx.fillText('Soutenons au max', 72, 278);
        ctx.fillStyle = '#4ADE80';
        ctx.fillText('nos artistes.', 72, 344);
        ctx.fillStyle = '#E6C29F';
        ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('Streaming Plate-forme monétisé · 2027 FAMYSLabel', 72, 396);
      } else {
        ctx.fillText('Artistes, Concerts', 72, 278);
        ctx.fillStyle = '#4ADE80';
        ctx.fillText('& Labels en direct.', 72, 344);
        ctx.fillStyle = '#E6C29F';
        ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('Disponible sur Android, iOS, Tablette & Ordinateur', 72, 396);
      }

      // Priority page showcase cards (2x2)
      const cards =
        variant === 'affiche-1'
          ? [
              { title: 'Kalyx B. · Afro-Drill', sub: 'Page Artiste (exemple IA)', img: kalyxImg },
              { title: 'Aya Solange · Afro-Soul', sub: '14 Thèmes & Couvertures', img: ayaImg },
            ]
          : [
              { title: 'Lagune Live Events', sub: 'Page Organisateur (exemple IA)', img: orgImg },
              { title: 'Solis Audio & Media', sub: 'Page Société / Label (exemple IA)', img: compImg },
            ];

      cards.forEach((card, i) => {
        const cx = 72 + i * 484;
        const cy = 468;
        const cw = 452;
        const ch = 430;
        ctx.save();
        drawRoundedRect(ctx, cx, cy, cw, ch, 28);
        ctx.fillStyle = 'rgba(78,55,40,0.86)';
        ctx.fill();
        ctx.clip();
        drawCoverImage(ctx, card.img, cx, cy, cw, 310);
        const cg = ctx.createLinearGradient(0, cy + 200, 0, cy + 310);
        cg.addColorStop(0, 'rgba(0,0,0,0)');
        cg.addColorStop(1, 'rgba(42,27,18,0.92)');
        ctx.fillStyle = cg;
        ctx.fillRect(cx, cy + 200, cw, 110);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 28px Outfit, sans-serif';
        ctx.fillText(card.title, cx + 24, cy + 358);
        ctx.fillStyle = '#4ADE80';
        ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(card.sub, cx + 24, cy + 394);
        ctx.restore();

        ctx.strokeStyle = 'rgba(74,222,128,0.45)';
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, cx, cy, cw, ch, 28);
        ctx.stroke();
      });

      // Key info strip
      ctx.fillStyle = 'rgba(21,128,61,0.28)';
      drawRoundedRect(ctx, 72, 944, W - 144, 150, 24);
      ctx.fill();
      ctx.strokeStyle = 'rgba(74,222,128,0.5)';
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        variant === 'affiche-1'
          ? 'Boutique : Single 50 F · Mixtape 500 F · Album 1 000 F · Clip 200 F'
          : 'Pages Artiste dès 2 000 F · Organisateur dès 1 000 F · Pass Pub 25 F',
        108,
        1002
      );
      ctx.fillStyle = '#E6C29F';
      ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        'Orange · MTN · Moov · Wave · Carte (Visa / Mastercard)',
        108,
        1056
      );

      // Platforms
      ctx.fillStyle = '#4ADE80';
      ctx.font = '700 28px Outfit, sans-serif';
      ctx.fillText('Disponible sur : Android · iOS · Tablette · Ordinateur', 72, 1170);

      // Download CTA footer
      drawRoundedRect(ctx, 72, 1218, W - 144, 134, 28);
      ctx.fillStyle = '#15803D';
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 38px Outfit, sans-serif';
      ctx.fillText('Téléchargement gratuit sur Google', 118, 1280);
      ctx.fillStyle = '#DCFCE7';
      ctx.font = '700 30px "JetBrains Mono", monospace';
      ctx.fillText('Pyramideblood.com', 118, 1326);

      ctx.fillStyle = '#E6C29F';
      ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillText("C'est sur Pyramide qu'on voit les vrais fans", 72, 1404);

      const link = document.createElement('a');
      link.download = `pyramide-${variant}-janvier-2027.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } finally {
      setDownloadingPoster(false);
    }
  }, []);

  if (
    route === 'pub-ouverture-1' ||
    route === 'pub-ouverture-2' ||
    route === 'pub-ouverture-3' ||
    route === 'pub-pass-1' ||
    route === 'pub-pass-2' ||
    route === 'pub-pass-3'
  ) {
    return (
      <LaunchAndPassPubShowcase
        route={route}
        onNavigateRoute={(next) => onNavigateRoute(next)}
        onBackHome={onBackHome}
      />
    );
  }

  const currentScene = AD_SCENES[sceneIdx];

  return (
    <div className="min-h-screen w-full bg-[#4E3728] text-[#FBF4EC] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 border-b border-white/15 bg-[#4E3728]/95 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 text-sm font-bold text-[#FBF4EC] hover:text-emerald-300 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <img
              src="/pwa-192x192.png"
              alt="Pyramide"
              className="w-8 h-8 rounded-lg border border-emerald-400/50 object-cover"
            />
            <span className="font-display">Pyramide</span>
          </button>

          <nav className="flex items-center gap-1.5 overflow-x-auto">
            {PROMO_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigateRoute(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  route === tab.id
                    ? 'bg-emerald-700 text-white'
                    : 'text-[#E6C29F] hover:bg-white/10'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => copyShareLink(route)}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-400/50 text-xs font-semibold text-emerald-300 hover:bg-emerald-700/30 whitespace-nowrap shrink-0"
          >
            {copiedId === route ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedId === route ? 'Lien copié' : 'Copier le lien'}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
        {/* ROUTE 0: January 2027 3D Characters & Environment Launch Audio Ad */}
        {route === 'pub-audio-2027' && (
          <div className="space-y-8">
            <div className="rounded-3xl border border-emerald-500/35 bg-[#3B281D] overflow-hidden shadow-2xl">
              {/* Pure 3D scene viewport — ZERO text or genre headers overlaid on top of artwork */}
              <div className="w-full aspect-[16/9] bg-[#1F140E] overflow-hidden">
                <img
                  key={LAUNCH_3D_SLIDES[launchSlideIdx].src}
                  src={LAUNCH_3D_SLIDES[launchSlideIdx].src}
                  alt={LAUNCH_3D_SLIDES[launchSlideIdx].alt}
                  className="w-full h-full object-cover transition-opacity duration-700"
                />
              </div>

              {/* Thumbnail switcher (clean artwork, no text overlaid) */}
              <div className="px-4 sm:px-6 py-3 bg-[#2B1D14] border-t border-white/10 flex items-center gap-2.5 overflow-x-auto">
                {LAUNCH_3D_SLIDES.map((slide, idx) => (
                  <button
                    key={slide.alt}
                    type="button"
                    onClick={() => setLaunchSlideIdx(idx)}
                    className={`w-16 h-10 sm:w-20 sm:h-12 rounded-xl overflow-hidden border-2 shrink-0 transition-all ${
                      idx === launchSlideIdx
                        ? 'border-emerald-400 scale-105'
                        : 'border-white/15 opacity-70 hover:opacity-100'
                    }`}
                    aria-label={`Afficher la scène ${idx + 1}`}
                  >
                    <img src={slide.src} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>

              {/* Audio player & launch details cleanly BELOW the artwork */}
              <div className="p-6 sm:p-8 space-y-6">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                      Publicité audio officielle · Lancement Janvier 2027
                    </p>
                    <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white leading-tight">
                      Pyramide — Sortie Janvier 2027
                    </h1>
                    <p className="text-sm text-[#E6C29F] max-w-2xl leading-relaxed">
                      Scènes 3D avec personnages et décor urbain d’Abidjan accompagnées du spot audio officiel (20 secondes).
                      Disponible sur Android, iOS, Tablette et Ordinateur · <strong>Pyramideblood.com</strong>.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void copyShareLink('pub-audio-2027')}
                      className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-2"
                    >
                      {copiedId === 'pub-audio-2027' ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
                      <span>{copiedId === 'pub-audio-2027' ? 'Lien copié !' : 'Copier le lien'}</span>
                    </button>
                    <a
                      href={LAUNCH_AUDIO_TRACKS[launchTrackIdx].downloadUrl}
                      download={`Pyramide_Pub_Lancement_Janvier_2027_V${launchTrackIdx + 1}.mp3`}
                      className="min-h-[44px] px-4 rounded-xl border border-emerald-400/50 text-emerald-300 hover:bg-emerald-700/20 text-xs font-semibold inline-flex items-center gap-2"
                    >
                      <Download className="w-4 h-4" />
                      <span>Télécharger MP3</span>
                    </a>
                  </div>
                </div>

                {/* Audio controls */}
                <div className="rounded-2xl border border-white/15 bg-[#2B1D14] p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    <button
                      type="button"
                      onClick={toggleLaunchAudio}
                      className="w-14 h-14 rounded-2xl bg-[#FF6600] hover:bg-[#e55c00] text-white flex items-center justify-center shrink-0 shadow-lg transition-colors"
                      aria-label={launchPlaying ? 'Pause' : 'Écouter la publicité audio'}
                    >
                      {launchPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
                    </button>
                    <div className="flex-1 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-white">
                        <span>Spot de lancement · {LAUNCH_AUDIO_TRACKS[launchTrackIdx].label}</span>
                        <span className="font-mono text-emerald-400 tabular-nums">
                          {Math.floor(launchTime)}s / {Math.round(launchDuration)}s
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#FF6600] to-emerald-400 transition-all duration-150"
                          style={{ width: `${launchProgress}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {LAUNCH_AUDIO_TRACKS.map((track, idx) => (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => selectLaunchTrack(idx)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                          idx === launchTrackIdx
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white/10 text-[#E6C29F] hover:bg-white/15'
                        }`}
                      >
                        {track.label}
                      </button>
                    ))}
                  </div>

                  <audio
                    key={LAUNCH_AUDIO_TRACKS[launchTrackIdx].streamUrl}
                    ref={launchAudioRef}
                    src={LAUNCH_AUDIO_TRACKS[launchTrackIdx].streamUrl}
                    preload="metadata"
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d) && d > 0) setLaunchDuration(d);
                    }}
                    onTimeUpdate={(e) => {
                      const t = e.currentTarget.currentTime;
                      const d = e.currentTarget.duration || launchDuration || 20;
                      if (Number.isFinite(t)) {
                        setLaunchTime(t);
                        setLaunchProgress(Math.min(100, (t / d) * 100));
                      }
                    }}
                    onPlay={() => setLaunchPlaying(true)}
                    onPause={() => setLaunchPlaying(false)}
                    onEnded={() => {
                      setLaunchPlaying(false);
                      setLaunchProgress(100);
                    }}
                    className="hidden"
                  />
                </div>

                {/* Direct shareable link box */}
                <div className="rounded-xl border border-white/10 bg-black/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-amber-300 break-all">{`${baseUrl}#pub-audio-2027`}</span>
                  <div className="flex items-center gap-3 shrink-0 text-[#E6C29F]">
                    <span className="inline-flex items-center gap-1"><Smartphone className="w-3.5 h-3.5" /> Android · iOS</span>
                    <span className="inline-flex items-center gap-1"><Tablet className="w-3.5 h-3.5" /> Tablette</span>
                    <span className="inline-flex items-center gap-1"><Laptop className="w-3.5 h-3.5" /> PC</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-center">
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Ouvrir l’application Pyramideblood.com</span>
              </button>
            </div>
          </div>
        )}

        {/* ROUTE 1: Interactive iPhone Video Launch Ad with Charismatic Female Urban Voice */}
        {route === 'promo-lancement' && (
          <div className="space-y-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              {/* Left: Editorial Copy & Controls */}
              <div className="lg:col-span-6 space-y-6">
                <p className="text-xs sm:text-sm font-semibold text-emerald-400">
                  Publicité officielle de lancement · Sortie Janvier 2027
                </p>
                <h1
                  className="font-display font-extrabold tracking-tight leading-[1.08] text-white"
                  style={{ fontSize: 'clamp(2.1rem, 4vw, 3.3rem)', textWrap: 'balance' }}
                >
                  Pyramide arrive sur iPhone et partout en Afrique
                </h1>
                <p className="text-sm sm:text-base leading-relaxed text-[#E6C29F] max-w-[54ch]">
                  Spot de lancement avec voix femme urbaine et charismatique présentant les nouvelles pages artistes, organisateurs et sociétés, les 14 thèmes de profil et les paiements par Orange, MTN, Moov, Wave et Carte (Visa · Mastercard).
                </p>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="min-h-[48px] px-6 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold inline-flex items-center gap-2 transition-colors"
                  >
                    {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    <span>
                      {playing
                        ? 'Mettre en pause la pub'
                        : progress >= 100
                          ? 'Relancer la publicité'
                          : 'Lire la publicité (Voix femme)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleMute}
                    className="min-h-[48px] px-4 rounded-xl border border-emerald-400/50 text-emerald-300 hover:bg-emerald-700/20 text-xs font-semibold inline-flex items-center gap-1.5"
                    aria-label={muted ? 'Activer le son' : 'Couper le son'}
                  >
                    {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    <span>{muted ? 'Muet' : 'Son actif'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={startReel}
                    className="min-h-[48px] px-3.5 rounded-xl border border-white/20 text-[#FBF4EC] hover:bg-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
                    aria-label="Recommencer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>

                {/* Progress & Scene Selector */}
                <div className="space-y-2.5 max-w-lg">
                  <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-100"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#E6C29F]">
                    <span>
                      Scène {sceneIdx + 1}/{AD_SCENES.length} · {currentScene.kicker}
                    </span>
                    <span>
                      {voiceStatus === 'loading'
                        ? 'Préparation voix femme...'
                        : voiceStatus === 'playing_ai'
                          ? 'Voix studio active'
                          : voiceStatus === 'playing_local'
                            ? 'Voix navigateur active'
                            : 'Voix femme urbaine prête'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {AD_SCENES.map((s, idx) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSceneIdx(idx);
                          const before = AD_SCENES.slice(0, idx).reduce((a, b) => a + b.durationMs, 0);
                          setProgress((before / totalDurationMs) * 100);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                          sceneIdx === idx
                            ? 'bg-emerald-700 text-white'
                            : 'bg-white/10 text-[#E6C29F] hover:bg-white/20'
                        }`}
                      >
                        0{idx + 1}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Payment & Availability Summary */}
                <div className="pt-4 border-t border-white/15 space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    {PAYMENT_CHANNELS.map((ch) => (
                      <span
                        key={ch.label}
                        className="px-2.5 py-1 rounded-md"
                        style={{
                          backgroundColor: ch.color,
                          color: ch.textDark ? '#0F172A' : '#FFFFFF',
                        }}
                      >
                        {ch.label}
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-5 text-xs text-[#E6C29F]">
                    <span className="inline-flex items-center gap-1.5">
                      <Smartphone className="w-4 h-4 text-emerald-400" />
                      Android &amp; iOS
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Tablet className="w-4 h-4 text-emerald-400" />
                      Tablette
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Laptop className="w-4 h-4 text-emerald-400" />
                      Ordinateur
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={onBackHome}
                      className="px-5 py-2.5 rounded-xl border border-emerald-400 text-emerald-300 hover:bg-emerald-700 hover:text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors"
                    >
                      <Download className="w-4 h-4" />
                      <span>Téléchargement sur Google · Pyramideblood.com</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Right: Realistic iPhone Showcase Frame */}
              <div className="lg:col-span-6 flex justify-center">
                <div
                  className="relative w-[300px] sm:w-[330px] rounded-[46px] p-3 border-[5px] border-stone-300/60 bg-stone-950 shadow-[0_24px_70px_rgba(0,0,0,0.6),0_0_50px_rgba(34,197,94,0.22)]"
                  aria-label="Présentation Pyramide sur iPhone"
                >
                  {/* Dynamic Island */}
                  <div className="absolute top-5 left-1/2 -translate-x-1/2 w-24 h-6 rounded-full bg-black z-30 flex items-center justify-end pr-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-950 border border-emerald-500/40" />
                  </div>

                  {/* Screen */}
                  <div className="relative h-[590px] sm:h-[630px] w-full rounded-[36px] overflow-hidden bg-[#4E3728] flex flex-col justify-between">
                    {/* Background visual adapting per scene */}
                    <img
                      src={
                        sceneIdx === 0
                          ? posterBg1
                          : sceneIdx === 1
                            ? fakeArtistKalyx
                            : sceneIdx === 2
                              ? fakeOrganizerConcert
                              : sceneIdx === 3
                                ? fakeCompanyStudio
                                : posterBg2
                      }
                      alt={currentScene.headline}
                      className="absolute inset-0 w-full h-full object-cover transition-all duration-700 scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#2A1B12] via-[#2A1B12]/60 to-[#2A1B12]/75" />

                    {/* Top mini header inside iPhone */}
                    <div className="relative z-20 pt-10 px-5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <img
                          src="/pwa-192x192.png"
                          alt="Icône Pyramide"
                          className="w-8 h-8 rounded-lg border border-emerald-400/60"
                        />
                        <div>
                          <p className="font-display text-sm font-extrabold text-white leading-none">
                            Pyramide
                          </p>
                          <p className="text-[9px] text-emerald-300 font-semibold">
                            Janvier 2027
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-[#E6C29F]">
                        0{sceneIdx + 1}/05
                      </span>
                    </div>

                    {/* Center Dynamic Scene Visuals inside iPhone */}
                    <div className="relative z-20 px-4 flex-1 flex flex-col justify-center gap-3">
                      {sceneIdx === 0 && (
                        <div className="text-center space-y-4">
                          <img
                            src="/pwa-512x512.png"
                            alt="Logo officiel Pyramide 3D"
                            loading="eager"
                            decoding="sync"
                            className="w-24 h-24 rounded-3xl mx-auto bg-[#8B6242] object-cover border border-emerald-400/50 pyr-logo-animate"
                          />
                          <div className="space-y-1">
                            <p className="text-xs font-bold text-emerald-300">
                              Sortie Janvier 2027
                            </p>
                            <h2 className="font-display text-2xl font-extrabold text-white leading-tight">
                              Soutenons au max nos artistes
                            </h2>
                            <p className="text-[11px] text-[#E6C29F]">
                              Streaming Plate-forme monétisé · 2027 FAMYSLabel
                            </p>
                          </div>
                        </div>
                      )}

                      {sceneIdx === 1 && (
                        <div className="space-y-2.5">
                          <p className="text-[10px] font-semibold text-emerald-300 text-center">
                            Profils fictifs IA · Vitrine publicitaire
                          </p>
                          {FAKE_PROMO_PROFILES.slice(0, 2).map((p) => (
                            <div
                              key={p.id}
                              className="relative rounded-2xl overflow-hidden border border-emerald-400/40 p-3 flex items-center gap-3"
                            >
                              <img
                                src={p.themeCover}
                                alt=""
                                aria-hidden="true"
                                className="absolute inset-0 w-full h-full object-cover"
                              />
                              <div className="absolute inset-0 bg-black/70" />
                              <img
                                src={p.photo}
                                alt={p.name}
                                className="relative z-10 w-14 h-14 rounded-xl object-cover ring-2 ring-emerald-400/70 shrink-0"
                              />
                              <div className="relative z-10 min-w-0">
                                <div className="flex items-center gap-1">
                                  <p className="text-sm font-extrabold text-white truncate">
                                    {p.name}
                                  </p>
                                  <BadgeCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                </div>
                                <p className="text-[10px] text-[#E6C29F] truncate">
                                  {p.subtitle} · {p.location}
                                </p>
                                <p className="text-[10px] font-mono text-emerald-300 truncate">
                                  {p.stat}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {sceneIdx === 2 && (
                        <div className="space-y-2.5">
                          <p className="text-[10px] font-semibold text-emerald-300 text-center">
                            Organisateurs &amp; Sociétés (exemples IA)
                          </p>
                          {FAKE_PROMO_PROFILES.slice(2, 4).map((p) => (
                            <div
                              key={p.id}
                              className="relative rounded-2xl overflow-hidden border border-emerald-400/40 p-3"
                            >
                              <img
                                src={p.photo}
                                alt={p.name}
                                className="absolute inset-0 w-full h-full object-cover"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/30" />
                              <div className="relative z-10 pt-10">
                                <p className="text-[10px] font-bold text-emerald-300">
                                  {p.kind} · {p.location}
                                </p>
                                <p className="text-sm font-extrabold text-white">
                                  {p.name}
                                </p>
                                <p className="text-[10px] text-[#E6C29F]">
                                  {p.subtitle} · {p.stat}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {sceneIdx === 3 && (
                        <div className="rounded-2xl bg-[#2A1B12]/90 border border-emerald-400/40 p-4 space-y-3">
                          <div className="flex items-center gap-2 text-emerald-300 text-xs font-bold">
                            <CreditCard className="w-4 h-4" />
                            <span>Paiements multi-réseaux</span>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {PAYMENT_CHANNELS.map((ch) => (
                              <span
                                key={ch.label}
                                className="px-2 py-2 rounded-lg text-[10px] font-bold text-center"
                                style={{
                                  backgroundColor: ch.color,
                                  color: ch.textDark ? '#0F172A' : '#FFFFFF',
                                }}
                              >
                                {ch.label}
                              </span>
                            ))}
                          </div>
                          <p className="text-[10px] text-[#E6C29F] leading-relaxed">
                            Single 50 FCFA · Mixtape 500 FCFA · Album 1 000 FCFA · Clip 200 FCFA · 0 % commission Pyramide.
                          </p>
                        </div>
                      )}

                      {sceneIdx === 4 && (
                        <div className="text-center space-y-3">
                          <img
                            src="/pwa-192x192.png"
                            alt="Pyramide"
                            className="w-16 h-16 rounded-2xl mx-auto border border-emerald-400/50"
                          />
                          <p className="font-display text-xl font-extrabold text-white leading-tight">
                            Android · iOS · Tablette · Ordinateur
                          </p>
                          <div className="rounded-xl bg-emerald-700 px-4 py-3 text-white space-y-0.5">
                            <p className="text-xs font-bold">Téléchargez gratuitement sur Google</p>
                            <p className="text-sm font-mono font-extrabold text-emerald-100">
                              pyramidebloodstream
                            </p>
                            <p className="text-[10px] font-mono text-emerald-200/90">
                              pyramideblood.com
                            </p>
                          </div>
                          <p className="text-[11px] font-semibold text-[#E6C29F]">
                            C&apos;est sur Pyramide qu&apos;on voit les vrais fans
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Subtitle overlay inside iPhone */}
                    <div className="relative z-20 p-4 bg-gradient-to-t from-black/95 to-transparent space-y-2">
                      <p className="text-[11px] leading-snug text-white font-medium text-center">
                        « {currentScene.subtitle} »
                      </p>
                      <div className="h-1 w-full bg-white/20 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-400 transition-all duration-100"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Faux profils IA showcase row */}
            <section className="space-y-4 pt-6 border-t border-white/15">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-emerald-400">
                    Vitrine publicitaire · Exemples fictifs IA
                  </p>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                    Aperçu des pages Artistes, Organisateurs &amp; Sociétés
                  </h2>
                </div>
                <span className="text-xs text-[#E6C29F]">
                  Profils fictifs générés pour la campagne de lancement
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {FAKE_PROMO_PROFILES.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-2xl overflow-hidden border border-white/15 bg-[#5F4432]"
                  >
                    <div className="relative h-40 overflow-hidden">
                      <img
                        src={p.photo}
                        alt={p.name}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                      <span className="absolute bottom-2.5 left-3 text-[10px] font-bold text-emerald-300">
                        {p.kind} · {p.location}
                      </span>
                    </div>
                    <div className="p-3.5 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-sm font-bold text-white truncate">{p.name}</h3>
                        <BadgeCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                      </div>
                      <p className="text-xs text-[#E6C29F] truncate">{p.subtitle}</p>
                      <p className="text-[11px] font-mono text-emerald-300 truncate">{p.stat}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* ROUTE 2 & 3: Professional Downloadable Advertising Posters */}
        {(route === 'affiche-1' || route === 'affiche-2') && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* Poster visual */}
            <div className="lg:col-span-6 flex justify-center">
              <div className="relative w-full max-w-[460px] aspect-[3/4] rounded-3xl overflow-hidden border-2 border-emerald-400/50 shadow-2xl bg-[#2A1B12] flex flex-col justify-between p-6 text-white">
                <img
                  src={route === 'affiche-1' ? posterBg1 : posterBg2}
                  alt={route === 'affiche-1' ? 'Affiche publicitaire Pyramide 1' : 'Affiche publicitaire Pyramide 2'}
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-[#2A1B12]/90 via-[#2A1B12]/50 to-[#1A100A]/95" />

                {/* Top brand header */}
                <div className="relative z-10 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <img
                      src="/pwa-192x192.png"
                      alt="Icône Pyramide"
                      className="w-12 h-12 rounded-xl border border-emerald-400/60 shadow-md"
                    />
                    <div>
                      <p className="font-display text-xl font-extrabold leading-none">Pyramide</p>
                      <p className="text-[10px] font-bold text-emerald-300 tracking-wide">
                        Sortie Janvier 2027
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-[#E6C29F]">
                    Pyramideblood.com
                  </span>
                </div>

                {/* Headline + Priority page screenshot mockups */}
                <div className="relative z-10 space-y-4 my-auto py-4">
                  <div className="space-y-1">
                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold leading-tight">
                      {route === 'affiche-1' ? (
                        <>
                          Soutenons au max <span className="text-emerald-400">nos artistes.</span>
                        </>
                      ) : (
                        <>
                          Artistes, Concerts <span className="text-emerald-400">&amp; Labels en direct.</span>
                        </>
                      )}
                    </h2>
                    <p className="text-xs text-[#E6C29F]">
                      {route === 'affiche-1'
                        ? 'Streaming Plate-forme monétisé · 2027 FAMYSLabel'
                        : 'Disponible sur Android, iOS, Tablette & Ordinateur'}
                    </p>
                  </div>

                  {/* Two priority page mini captures */}
                  <div className="grid grid-cols-2 gap-3">
                    {(route === 'affiche-1'
                      ? FAKE_PROMO_PROFILES.slice(0, 2)
                      : FAKE_PROMO_PROFILES.slice(2, 4)
                    ).map((card) => (
                      <div
                        key={card.id}
                        className="rounded-xl overflow-hidden border border-emerald-400/40 bg-[#4E3728]/90"
                      >
                        <div className="relative h-28 overflow-hidden">
                          <img
                            src={card.photo}
                            alt={card.name}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 to-transparent" />
                          <span className="absolute bottom-1.5 left-2 text-[9px] font-bold text-emerald-300">
                            {card.kind}
                          </span>
                        </div>
                        <div className="p-2">
                          <p className="text-xs font-extrabold text-white truncate">{card.name}</p>
                          <p className="text-[9px] text-[#E6C29F] truncate">{card.stat}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Bottom info block */}
                <div className="relative z-10 space-y-2.5">
                  <div className="rounded-xl border border-emerald-400/40 bg-emerald-950/60 px-3 py-2 text-[10px] leading-snug">
                    <p className="font-bold text-white">
                      {route === 'affiche-1'
                        ? 'Single 50 F · Mixtape 500 F · Album 1 000 F · Clip 200 F · 0 % commission'
                        : 'Artiste dès 2 000 F · Organisateur dès 1 000 F · Pass Pub dès 25 F'}
                    </p>
                    <p className="text-[#E6C29F]">
                      Orange · MTN · Moov · Wave · Carte (Visa / Mastercard)
                    </p>
                  </div>

                  <div className="rounded-xl bg-emerald-700 px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-white leading-tight">
                        Téléchargement gratuit sur Google
                      </p>
                      <p className="text-[11px] font-mono text-emerald-100">
                        Pyramideblood.com
                      </p>
                    </div>
                    <Download className="w-5 h-5 text-white shrink-0" />
                  </div>
                </div>
              </div>
            </div>

            {/* Right panel: Actions & Shareable Links */}
            <div className="lg:col-span-6 space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-emerald-400">
                  {route === 'affiche-1'
                    ? 'Affiche publicitaire professionnelle #1'
                    : 'Affiche publicitaire professionnelle #2'}
                </p>
                <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white leading-tight">
                  {route === 'affiche-1'
                    ? 'Affiche Lancement & Pages Artistes'
                    : 'Affiche Multi-Appareils, Organisateurs & Sociétés'}
                </h1>
                <p className="text-sm leading-relaxed text-[#E6C29F]">
                  {route === 'affiche-1'
                    ? 'Affiche haute définition (1080×1440 PNG) mettant en avant le lancement de janvier 2027, les tarifs officiels de la Boutique, les paiements Mobile Money & Visa/Mastercard et des exemples IA de pages artistes.'
                    : 'Affiche haute définition (1080×1440 PNG) mettant en avant la disponibilité Android, iOS, Tablette & Ordinateur, les abonnements pages créateurs, les concerts et sociétés.'}
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={downloadingPoster}
                  onClick={() => handleDownloadPoster(route)}
                  className="min-h-[48px] px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-60"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>
                    {downloadingPoster
                      ? 'Génération PNG HD...'
                      : "Télécharger l'affiche (PNG HD)"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => copyShareLink(route)}
                  className="min-h-[48px] px-5 rounded-xl border border-emerald-400 text-emerald-300 hover:bg-emerald-700/20 text-sm font-semibold inline-flex items-center gap-2"
                >
                  {copiedId === route ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
                  <span>{copiedId === route ? 'Lien copié !' : 'Copier le lien de partage'}</span>
                </button>
              </div>

              <div className="rounded-2xl border border-white/15 bg-[#5F4432] p-5 space-y-3 text-xs">
                <p className="font-bold text-white text-sm">
                  Tous vos liens publicitaires prêts à partager
                </p>
                {PROMO_TABS.map((t) => {
                  const full = `${baseUrl}#${t.id}`;
                  return (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-2 py-2 border-t border-white/10 first:border-t-0"
                    >
                      <button
                        type="button"
                        onClick={() => onNavigateRoute(t.id)}
                        className="text-left min-w-0 hover:text-emerald-300"
                      >
                        <p className="font-bold text-white">{t.label}</p>
                        <p className="font-mono text-[11px] text-[#E6C29F] truncate">{full}</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => copyShareLink(t.id)}
                        className="px-2.5 py-1.5 rounded-lg border border-emerald-400/40 text-emerald-300 hover:bg-emerald-700/30 shrink-0 inline-flex items-center gap-1"
                      >
                        {copiedId === t.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === t.id ? 'Copié' : 'Copier'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Revenir à la page de téléchargement Pyramideblood.com</span>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
