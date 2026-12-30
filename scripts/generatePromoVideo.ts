import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const OUT_DIR = path.resolve(process.cwd(), 'uploads');
const ASSETS_DIR = '/tmp/pyr_promo_assets';
const WORK_DIR = '/tmp/pyr_promo_frames';
const VOICE_RAW_WAV = '/tmp/pyr_voice_raw.wav';
const VOICE_NORM_WAV = '/tmp/pyr_voice_norm.wav';
const BEAT_WAV = '/tmp/pyr_beat.wav';
const MIXED_AUDIO_WAV = '/tmp/pyr_mixed_audio.wav';
const FINAL_MP4 = path.join(OUT_DIR, 'pyramide_pub_janvier_2027.mp4');

const FPS = 18;
const DURATION_SEC = 90;
const TOTAL_FRAMES = FPS * DURATION_SEC;

interface ArtistSeed {
  slug: string;
  query: string;
  display: string;
  country: string;
  badgeColor: string;
  fallbackTitle: string;
  priceLabel: string;
}

interface LoadedArtist extends ArtistSeed {
  portraitDataUri: string;
  coverDataUri: string;
  trackTitle: string;
}

interface LoadedCompany {
  slug: string;
  name: string;
  tagline: string;
  accent: string;
  logoDataUri: string;
}

const ARTIST_SEEDS: ArtistSeed[] = [
  // Côte d'Ivoire
  { slug: 'himra', query: 'Himra', display: 'Himra', country: "Côte d'Ivoire", badgeColor: '#FF6600', fallbackTitle: "C'est pas un jeu", priceLabel: '50 F' },
  { slug: 'didi_b', query: 'Didi B', display: 'Didi B', country: "Côte d'Ivoire", badgeColor: '#FF6600', fallbackTitle: 'Salo', priceLabel: '50 F' },
  { slug: 'suspect_95', query: 'Suspect 95', display: 'Suspect 95', country: "Côte d'Ivoire", badgeColor: '#FF6600', fallbackTitle: 'On ne pleure pas', priceLabel: '50 F' },
  { slug: 'josey', query: 'Josey', display: 'Josey', country: "Côte d'Ivoire", badgeColor: '#FF6600', fallbackTitle: "N'zohi zreh", priceLabel: '200 F' },
  { slug: 'yode_siro', query: 'Yodé & Siro', display: 'Yodé et Siro', country: "Côte d'Ivoire", badgeColor: '#FF6600', fallbackTitle: 'Antilaleca', priceLabel: '1 000 F' },
  // Nigeria
  { slug: 'asake', query: 'Asake', display: 'Asake', country: 'Nigeria', badgeColor: '#10B981', fallbackTitle: 'Badman Gangsta', priceLabel: '50 F' },
  { slug: 'davido', query: 'Davido', display: 'Davido', country: 'Nigeria', badgeColor: '#10B981', fallbackTitle: 'Fall', priceLabel: '1 000 F' },
  { slug: 'omah_lay', query: 'Omah Lay', display: 'Omah Lay', country: 'Nigeria', badgeColor: '#10B981', fallbackTitle: 'Back to Lagos', priceLabel: '50 F' },
  { slug: 'rema', query: 'Rema', display: 'Rema', country: 'Nigeria', badgeColor: '#10B981', fallbackTitle: 'Calm Down', priceLabel: '200 F' },
  { slug: 'ayra_starr', query: 'Ayra Starr', display: 'Ayra Starr', country: 'Nigeria', badgeColor: '#10B981', fallbackTitle: 'Rush', priceLabel: '500 F' },
  // RD Congo
  { slug: 'ferre_gola', query: 'Ferre Gola', display: 'Ferré Gola', country: 'RD Congo', badgeColor: '#38BDF8', fallbackTitle: 'Visas', priceLabel: '1 000 F' },
  { slug: 'koffi_olomide', query: 'Koffi Olomide', display: 'Koffi Olomidé', country: 'RD Congo', badgeColor: '#38BDF8', fallbackTitle: 'Choc', priceLabel: '1 000 F' },
  { slug: 'innoss_b', query: "Innoss'B", display: "Innoss'B", country: 'RD Congo', badgeColor: '#38BDF8', fallbackTitle: 'Yo Pe', priceLabel: '200 F' },
  // France
  { slug: 'ninho', query: 'Ninho', display: 'Ninho', country: 'France', badgeColor: '#F59E0B', fallbackTitle: 'Bantu Mentalité', priceLabel: '1 000 F' },
  { slug: 'la_fouine', query: 'La Fouine', display: 'La Fouine', country: 'France', badgeColor: '#F59E0B', fallbackTitle: 'Flying Blue', priceLabel: '500 F' },
  { slug: 'niska', query: 'Niska', display: 'Niska', country: 'France', badgeColor: '#F59E0B', fallbackTitle: 'OG', priceLabel: '50 F' },
  { slug: 'jul', query: 'Jul', display: 'JuL', country: 'France', badgeColor: '#F59E0B', fallbackTitle: 'Paixão', priceLabel: '1 000 F' },
  { slug: 'gims', query: 'Gims', display: 'Gims', country: 'France', badgeColor: '#F59E0B', fallbackTitle: 'Himalaya', priceLabel: '200 F' },
  { slug: 'sdm', query: 'SDM', display: 'SDM', country: 'France', badgeColor: '#F59E0B', fallbackTitle: 'Ça chauffe', priceLabel: '50 F' },
];

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function escXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncateText(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 1) + '…';
}

async function fetchImageAsDataUri(url: string, cacheFile: string): Promise<string> {
  if (fs.existsSync(cacheFile)) {
    const ext = cacheFile.endsWith('.png') ? 'image/png' : 'image/jpeg';
    const b64 = fs.readFileSync(cacheFile).toString('base64');
    return `data:${ext};base64,${b64}`;
  }
  const resp = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  const ctype = resp.headers.get('content-type') || '';
  if (!resp.ok || !ctype.startsWith('image/')) {
    return '';
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.length < 100) return '';
  fs.writeFileSync(cacheFile, buf);
  const mime = ctype.includes('png') ? 'image/png' : 'image/jpeg';
  return `data:${mime};base64,${buf.toString('base64')}`;
}

async function loadRealAssets(): Promise<{ artists: LoadedArtist[]; companies: LoadedCompany[] }> {
  ensureDir(ASSETS_DIR);
  const artists: LoadedArtist[] = [];

  for (const seed of ARTIST_SEEDS) {
    let picUrl = '';
    let coverUrl = '';
    let trackTitle = seed.fallbackTitle;

    try {
      const r = await fetch(`https://api.deezer.com/search/artist?q=${encodeURIComponent(seed.query)}&limit=1`);
      const j = (await r.json()) as { data?: Array<{ id: number; picture_medium?: string }> };
      const hit = j.data?.[0];
      if (hit) {
        picUrl = hit.picture_medium || '';
        const tr = await fetch(`https://api.deezer.com/artist/${hit.id}/top?limit=1`);
        const tj = (await tr.json()) as {
          data?: Array<{ title_short?: string; title?: string; album?: { cover_medium?: string } }>;
        };
        const top = tj.data?.[0];
        if (top) {
          trackTitle = top.title_short || top.title || seed.fallbackTitle;
          coverUrl = top.album?.cover_medium || '';
        }
      }
    } catch {
      // Fallback handled gracefully
    }

    const portraitDataUri = picUrl
      ? await fetchImageAsDataUri(picUrl, path.join(ASSETS_DIR, `artist_${seed.slug}.jpg`))
      : '';
    const coverDataUri = coverUrl
      ? await fetchImageAsDataUri(coverUrl, path.join(ASSETS_DIR, `cover_${seed.slug}.jpg`))
      : portraitDataUri;

    artists.push({
      ...seed,
      portraitDataUri,
      coverDataUri: coverDataUri || portraitDataUri,
      trackTitle,
    });
  }

  const companySpecs: Array<{
    slug: string;
    name: string;
    tagline: string;
    accent: string;
    wikiApi?: string;
    faviconUrl?: string;
  }> = [
    {
      slug: 'orange',
      name: 'Orange Money',
      tagline: 'Partenaire Mobile Money',
      accent: '#FF7900',
      wikiApi: 'https://fr.wikipedia.org/api/rest_v1/page/summary/Orange_(entreprise)',
    },
    {
      slug: 'mtn',
      name: 'MTN MoMo',
      tagline: 'Paiement Mobile Instantané',
      accent: '#FFCC00',
      wikiApi: 'https://en.wikipedia.org/api/rest_v1/page/summary/MTN_Group',
    },
    {
      slug: 'wave',
      name: 'Wave',
      tagline: 'Mobile Money & Wave Carte',
      accent: '#1DC3F2',
      faviconUrl: 'https://www.google.com/s2/favicons?domain=wave.com&sz=256',
    },
    {
      slug: 'djamo',
      name: 'Djamo',
      tagline: 'Extensions Cloud 50-500 Go',
      accent: '#7C3AED',
      faviconUrl: 'https://www.google.com/s2/favicons?domain=djamo.com&sz=256',
    },
    {
      slug: 'orabank',
      name: 'Orabank',
      tagline: 'Campagnes & Règlements',
      accent: '#10B981',
      faviconUrl: 'https://www.google.com/s2/favicons?domain=orabank.net&sz=256',
    },
  ];

  const companies: LoadedCompany[] = [];
  for (const c of companySpecs) {
    let logoUrl = c.faviconUrl || '';
    if (c.wikiApi) {
      try {
        const wr = await fetch(c.wikiApi);
        const wj = (await wr.json()) as { thumbnail?: { source?: string } };
        if (wj.thumbnail?.source) logoUrl = wj.thumbnail.source;
      } catch {
        // ignore
      }
    }
    const logoDataUri = logoUrl
      ? await fetchImageAsDataUri(logoUrl, path.join(ASSETS_DIR, `co_${c.slug}.png`))
      : '';
    companies.push({
      slug: c.slug,
      name: c.name,
      tagline: c.tagline,
      accent: c.accent,
      logoDataUri,
    });
  }

  return { artists, companies };
}

function buildFallbackBeatWav(filepath: string, durationSec: number) {
  const sampleRate = 24000;
  const totalSamples = Math.floor(sampleRate * durationSec);
  const buffer = Buffer.alloc(44 + totalSamples * 2);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + totalSamples * 2, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(totalSamples * 2, 40);

  const chords = [
    [261.63, 329.63, 392.0, 493.88],
    [220.0, 261.63, 329.63, 392.0],
  ];
  const beatDur = 60 / 108;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const chord = chords[Math.floor(t / (beatDur * 4)) % chords.length];
    const beatPos = (t % beatDur) / beatDur;
    const kick = Math.sin(2 * Math.PI * (52 + 50 * Math.exp(-beatPos * 18)) * t) * 0.22 * Math.exp(-beatPos * 10);
    const pad = (Math.sin(2 * Math.PI * chord[0] * 0.5 * t) + Math.sin(2 * Math.PI * chord[1] * 0.5 * t)) * 0.05;
    const sample = (kick + pad) * Math.min(1, t / 0.8) * Math.min(1, Math.max(0, (durationSec - t) / 1.5));
    buffer.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sample * 32767))), 44 + i * 2);
  }
  fs.writeFileSync(filepath, buffer);
}

async function buildHimraAsapjoWeezyMusicBed(outWav: string): Promise<string[]> {
  ensureDir(ASSETS_DIR);
  const clipFiles: string[] = [];
  const usedLabels: string[] = [];

  const fetchPreview = async (query: string, labelMatch: RegExp | null, filename: string, label: string) => {
    try {
      const r = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=10`);
      const j = (await r.json()) as {
        data?: Array<{ title?: string; artist?: { name?: string }; preview?: string }>;
      };
      const candidates = (j.data || []).filter((t) => Boolean(t.preview));
      const match = labelMatch
        ? candidates.find((t) => labelMatch.test(`${t.artist?.name || ''} ${t.title || ''}`)) || candidates[0]
        : candidates[0];
      if (!match?.preview) return false;
      const resp = await fetch(match.preview, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!resp.ok) return false;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length < 5000) return false;
      const mp3Path = path.join(ASSETS_DIR, filename);
      fs.writeFileSync(mp3Path, buf);
      clipFiles.push(mp3Path);
      usedLabels.push(`${match.artist?.name || label} — ${match.title || label}`);
      return true;
    } catch {
      return false;
    }
  };

  // 1) Himra ("C'EST PAS UN JEU" / "NUMBER ONE")
  await fetchPreview('Himra', /Himra/i, 'bg_himra_1.mp3', 'Himra');
  // 2) AsapJo ("BIRDMAN & WEEZY")
  await fetchPreview('AsapJo BIRDMAN WEEZY', /AsapJo|WEEZY/i, 'bg_asapjo_weezy.mp3', 'AsapJo — Birdman & Weezy');
  // 3) Himra ("LIL WAYNE" = Weezy / fallback "NUMBER ONE")
  await fetchPreview('Himra LIL WAYNE', /Himra/i, 'bg_himra_weezy.mp3', 'Himra — Lil Wayne (Weezy)');

  if (clipFiles.length === 0) {
    buildFallbackBeatWav(outWav, DURATION_SEC);
    return ['Bande Afrobeat Synthèse'];
  }

  // Ensure we have at least 3 clips (~90s) by repeating if needed
  while (clipFiles.length < 3) {
    clipFiles.push(clipFiles[0]);
  }

  // Smoothly crossfade 4 segments (Himra -> AsapJo Birdman & Weezy -> Himra Lil Wayne -> Himra) to cover >90s cleanly
  const clip4 = clipFiles.length > 1 ? clipFiles[1] : clipFiles[0];
  execFileSync('ffmpeg', [
    '-y',
    '-i',
    clipFiles[0],
    '-i',
    clipFiles[1],
    '-i',
    clipFiles[2],
    '-i',
    clip4,
    '-filter_complex',
    `[0:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:28[a0];` +
      `[1:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:28[a1];` +
      `[2:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:28[a2];` +
      `[3:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:20[a3];` +
      `[a0][a1]acrossfade=d=1.2:c1=tri:c2=tri[m01];` +
      `[m01][a2]acrossfade=d=1.2:c1=tri:c2=tri[m02];` +
      `[m02][a3]acrossfade=d=1.2:c1=tri:c2=tri,atrim=0:${DURATION_SEC},afade=t=in:st=0:d=1.0,afade=t=out:st=87.5:d=2.5[bed]`,
    '-map',
    '[bed]',
    '-ar',
    '44100',
    '-ac',
    '2',
    '-t',
    String(DURATION_SEC),
    outWav,
  ]);

  return usedLabels;
}

async function generateFemaleVoiceover(outPath: string) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY manquante.');
  }

  const ttsAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  // Aucun nom d'artiste cité dans la voix off ; accent mis sur iPhone, toutes les rubriques en 1 clic,
  // accès universel pour TOUS les artistes du monde et TOUS les fans en compte utilisateur, 15.01.2027, Play Store & Apple Store.
  const voiceScript =
    "Le quinze janvier deux mille vingt-sept, depuis Abidjan en Côte d'Ivoire, découvrez Pyramide sur mobile : la plateforme musicale ouverte à tous les artistes du monde entier et à tous les fans en compte utilisateur ! " +
    'Sur votre iPhone, explorez chaque rubrique en un seul clic. ' +
    "Un clic sur Accueil : suivez vos artistes préférés partout dans le monde, leurs stories vingt-quatre heures, leur fil d'actualité, les classements par pays et les annonces d'entreprises. " +
    "Un clic sur Boutique : écoutez dix secondes gratuites, achetez vos singles à cinquante francs, clips à deux cents, mixtapes à cinq cents et albums à mille francs via Orange Money, MTN MoMo ou Wave, ou lancez Radio P Y en direct du lundi au samedi. " +
    "Un clic sur Galerie P Y : profitez de dix gigas hors-ligne protégés contre le piratage, avec paroles synchronisées et reçus compacts. " +
    "Un clic sur Pages : tout artiste du monde crée sa page avec zéro pour cent de commission Pyramide, trente pour cent artiste, soixante-neuf pour cent net production, badge Superfan moins dix pour cent, et campagnes sept jours pour les sociétés. " +
    "Un clic sur Compte : deux comptes sur un même appareil, Pass sans pub à cinquante francs par semaine, et sécurité totale Cyber-Shield sous contrôle P Y bLOOd. " +
    "Pyramide : bientôt disponible sur Google Play Store et Apple App Store, le quinze janvier deux mille vingt-sept. Soutenons aux max nos artistes !";

  const response = await ttsAi.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: voiceScript,
            speechMetadata: {
              style:
                'Warm, charismatic, crisp French-speaking West African woman commercial voiceover announcer, smooth inspiring rhythm, crystal-clear French pronunciation',
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Kore' },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('Aucune piste audio renvoyée par le service vocal.');
  }

  fs.writeFileSync(outPath, Buffer.from(base64Audio, 'base64'));
}

function getAudioDurationSec(filepath: string): number {
  const out = execFileSync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    filepath,
  ])
    .toString()
    .trim();
  return parseFloat(out) || 80;
}

function renderLogoSvg(cx: number, cy: number, size: number): string {
  const scale = size / 120;
  const tx = cx - size / 2;
  const ty = cy - size / 2;
  return `
  <g transform="translate(${tx.toFixed(1)}, ${ty.toFixed(1)}) scale(${scale.toFixed(3)})">
    <polygon points="60,26 12,102 60,102" fill="#FF6600"/>
    <polygon points="60,26 108,102 60,102" fill="#C19A6B"/>
    <line x1="60" y1="26" x2="60" y2="102" stroke="#1C1917" stroke-opacity="0.25" stroke-width="1.5"/>
    <g fill="#14110F">
      <circle cx="60" cy="10.5" r="4"/>
      <path d="M55.5 26 L56.5 16.2 C56.6 15 57.5 14.3 58.8 14.3 L61.2 14.3 C62.3 14.3 63.3 15 63.6 16 L66.5 12.2 L68.3 13.4 L64.5 18.8 L64.5 26 Z"/>
      <path d="M56.5 16.5 L52 21.5 L53.5 22.8 L56.8 19 Z"/>
      <circle cx="68.5" cy="11.2" r="2"/>
    </g>
    <g fill="#14110F">
      <path d="M10 104 C28 100 92 100 110 104 L110 110 L10 110 Z"/>
      <circle cx="22" cy="95" r="3"/><circle cx="37" cy="93.5" r="3.2"/><circle cx="52" cy="94.5" r="3"/>
      <circle cx="67.5" cy="94" r="3.1"/><circle cx="83" cy="93.5" r="3.2"/><circle cx="98" cy="95" r="3"/>
    </g>
  </g>`;
}

function renderStoreBadges(x: number, y: number): string {
  return `
  <g transform="translate(${x}, ${y})">
    <rect x="0" y="0" width="246" height="56" rx="12" fill="#14110F" stroke="#57534E" stroke-width="1.5"/>
    <polygon points="24,13 47,28 24,43" fill="#10B981"/>
    <polygon points="24,13 37,28 24,28" fill="#38BDF8"/>
    <polygon points="24,43 37,28 24,28" fill="#F59E0B"/>
    <text x="60" y="21" font-family="DejaVu Sans" font-size="10" fill="#A8A29E">BIENTÔT DISPONIBLE SUR</text>
    <text x="60" y="40" font-family="DejaVu Sans" font-size="16" font-weight="bold" fill="#FFFFFF">Google Play Store</text>

    <rect x="266" y="0" width="246" height="56" rx="12" fill="#14110F" stroke="#57534E" stroke-width="1.5"/>
    <circle cx="298" cy="30" r="11" fill="#FFFFFF"/>
    <circle cx="307" cy="26" r="4.5" fill="#14110F"/>
    <ellipse cx="300" cy="14" rx="3.5" ry="2" transform="rotate(-30 300 14)" fill="#FFFFFF"/>
    <text x="322" y="21" font-family="DejaVu Sans" font-size="10" fill="#A8A29E">BIENTÔT DISPONIBLE SUR</text>
    <text x="322" y="40" font-family="DejaVu Sans" font-size="16" font-weight="bold" fill="#FFFFFF">Apple App Store</text>
  </g>`;
}

function renderAbidjanSkyline(opacity: number): string {
  return `
  <g opacity="${opacity.toFixed(2)}" fill="#1C1917">
    <rect x="0" y="610" width="1280" height="110" fill="#090706"/>
    <rect x="70" y="535" width="38" height="80" rx="2"/>
    <rect x="120" y="490" width="48" height="125" rx="2"/>
    <polygon points="144,462 124,490 164,490" fill="#FF6600" fill-opacity="0.35"/>
    <rect x="180" y="518" width="42" height="97" rx="2"/>
    <rect x="235" y="472" width="54" height="143" rx="3"/>
    <rect x="305" y="540" width="50" height="75" rx="2"/>
    <rect x="920" y="520" width="44" height="95" rx="2"/>
    <rect x="978" y="465" width="56" height="150" rx="3"/>
    <rect x="1048" y="505" width="46" height="110" rx="2"/>
    <rect x="1110" y="485" width="52" height="130" rx="3"/>
    <rect x="1176" y="530" width="45" height="85" rx="2"/>
    <path d="M0 622 Q320 608 640 622 T1280 622" stroke="#FF6600" stroke-opacity="0.35" stroke-width="2" fill="none"/>
    <path d="M0 638 Q320 628 640 638 T1280 638" stroke="#10B981" stroke-opacity="0.25" stroke-width="1.5" fill="none"/>
  </g>`;
}

function renderTopHeader(t: number, rightBadge: string): string {
  return `
  <g>
    <rect x="44" y="22" width="300" height="38" rx="19" fill="#1C1917" stroke="#292524" stroke-width="1.5"/>
    <rect x="58" y="32" width="9" height="18" rx="1" fill="#F77F00"/>
    <rect x="67" y="32" width="9" height="18" rx="1" fill="#FFFFFF"/>
    <rect x="76" y="32" width="9" height="18" rx="1" fill="#009E60"/>
    <text x="98" y="46" font-family="DejaVu Sans" font-size="13" font-weight="bold" fill="#F5F5F4">ABIDJAN · CÔTE D'IVOIRE</text>

    <rect x="364" y="22" width="524" height="38" rx="19" fill="#14110F" stroke="#292524" stroke-width="1"/>
    <text x="626" y="46" font-family="DejaVu Sans" font-size="12" font-weight="bold" fill="#D6D3D1" text-anchor="middle">🌍 OUVERTE À TOUS LES ARTISTES &amp; FANS DU MONDE ENTIER</text>

    <rect x="908" y="22" width="328" height="38" rx="19" fill="#FF6600" fill-opacity="0.18" stroke="#FF6600" stroke-width="1.5"/>
    <circle cx="930" cy="41" r="5" fill="#FF6600" opacity="${(0.55 + 0.45 * Math.sin(t * 6)).toFixed(2)}"/>
    <text x="946" y="46" font-family="DejaVu Sans" font-size="13" font-weight="bold" fill="#FF7900">${escXml(rightBadge)}</text>
  </g>`;
}

function renderClipImage(
  id: string,
  dataUri: string,
  x: number,
  y: number,
  w: number,
  h: number,
  rx: number,
  fallbackLabel: string,
  accent: string
): { def: string; el: string } {
  if (!dataUri) {
    return {
      def: '',
      el: `
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="#292524" stroke="${accent}" stroke-width="1.5"/>
      <text x="${x + w / 2}" y="${y + h / 2 + 5}" font-family="DejaVu Sans" font-size="13" font-weight="bold" fill="${accent}" text-anchor="middle">${escXml(fallbackLabel.slice(0, 2).toUpperCase())}</text>`,
    };
  }
  return {
    def: `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/></clipPath>`,
    el: `<image xlink:href="${dataUri}" x="${x}" y="${y}" width="${w}" height="${h}" clip-path="url(#${id})" preserveAspectRatio="xMidYMid slice"/>`,
  };
}

function renderTouchTap(x: number, y: number, active: boolean, pulsePhase: number): string {
  if (!active) return '';
  const r = 14 + 14 * pulsePhase;
  const op = (1 - pulsePhase * 0.7).toFixed(2);
  return `
  <g>
    <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="none" stroke="#FF6600" stroke-width="2.5" opacity="${op}"/>
    <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8" fill="#FFFFFF" fill-opacity="0.88" stroke="#FF6600" stroke-width="2"/>
  </g>`;
}

// Realistic iPhone 16 Pro Titanium Bezel at x=62, y=82, w=328, h=564 (screen inside: 74, 94, 304, 540)
function renderIphoneFrame(
  activeTab: 'accueil' | 'boutique' | 'galerie' | 'pages' | 'compte',
  screenBodySvg: string,
  tapX: number,
  tapY: number,
  tapActive: boolean,
  pulsePhase: number
): string {
  const navTabs: Array<{ id: typeof activeTab; label: string; x: number }> = [
    { id: 'accueil', label: 'Accueil', x: 104 },
    { id: 'boutique', label: 'Boutique', x: 164 },
    { id: 'galerie', label: 'Galerie', x: 226 },
    { id: 'pages', label: 'Pages', x: 286 },
    { id: 'compte', label: 'Compte', x: 344 },
  ];

  const tabBarSvg = navTabs
    .map((tab) => {
      const on = tab.id === activeTab;
      return `
      <circle cx="${tab.x}" cy="602" r="${on ? 10 : 7}" fill="${on ? '#FF6600' : '#292524'}"/>
      <text x="${tab.x}" y="622" font-family="DejaVu Sans" font-size="9" font-weight="bold" fill="${on ? '#FF7900' : '#A8A29E'}" text-anchor="middle">${escXml(tab.label)}</text>`;
    })
    .join('');

  return `
  <g>
    <!-- Side Titanium Buttons -->
    <rect x="58" y="172" width="4" height="32" rx="2" fill="#78716C"/>
    <rect x="58" y="218" width="4" height="44" rx="2" fill="#78716C"/>
    <rect x="58" y="272" width="4" height="44" rx="2" fill="#78716C"/>
    <rect x="390" y="224" width="4" height="62" rx="2" fill="#78716C"/>

    <!-- Outer Titanium Frame -->
    <rect x="62" y="82" width="328" height="564" rx="48" fill="#1C1917" stroke="#78716C" stroke-width="3.5"/>
    <!-- Inner OLED Screen -->
    <rect x="74" y="94" width="304" height="540" rx="38" fill="#0C0A09" stroke="#292524" stroke-width="1"/>

    <!-- iOS Status Bar + Dynamic Island -->
    <text x="98" y="118" font-family="DejaVu Sans" font-size="11" font-weight="bold" fill="#FFFFFF">9:41</text>
    <rect x="176" y="103" width="100" height="22" rx="11" fill="#000000" stroke="#292524" stroke-width="1"/>
    <circle cx="258" cy="114" r="4" fill="#1E293B"/>
    <text x="352" y="118" font-family="DejaVu Sans" font-size="10" font-weight="bold" fill="#FFFFFF" text-anchor="end">5G · 100%</text>

    <!-- App Top Bar Inside iPhone -->
    <rect x="86" y="130" width="280" height="38" rx="10" fill="#181513"/>
    ${renderLogoSvg(106, 149, 24)}
    <text x="124" y="154" font-family="DejaVu Sans" font-size="13" font-weight="bold" fill="#FFFFFF">Pyramide</text>
    <rect x="242" y="138" width="116" height="22" rx="7" fill="#FF6600" fill-opacity="0.2" stroke="#FF6600" stroke-width="1"/>
    <text x="300" y="153" font-family="DejaVu Sans" font-size="9.5" font-weight="bold" fill="#FF7900" text-anchor="middle">2 Comptes / iPhone</text>

    <!-- Dynamic Screen Body -->
    ${screenBodySvg}

    <!-- iPhone Bottom Tab Bar -->
    <rect x="80" y="582" width="292" height="46" rx="18" fill="#14110F" stroke="#292524" stroke-width="1"/>
    ${tabBarSvg}
    <!-- iOS Home Indicator -->
    <rect x="176" y="627" width="100" height="4" rx="2" fill="#D6D3D1" fill-opacity="0.5"/>

    ${renderTouchTap(tapX, tapY, tapActive, pulsePhase)}
  </g>`;
}

function renderFrameSvg(
  frameIdx: number,
  artists: LoadedArtist[],
  companies: LoadedCompany[]
): string {
  const t = frameIdx / FPS;
  const defs: string[] = [];
  let sceneContent = '';
  let progressLabel = 'PYRAMIDE SUR IPHONE · 15.01.2027';
  const topRightBadge = 'SORTIE · 15.01.2027';

  if (t < 11.0) {
    // SCENE 1 (0 -> 11s): IPHONE LAUNCH INTRO — ABIDJAN 15.01.2027 · MONDIAL ARTISTES & FANS · PLAY STORE & APPLE STORE
    const appear = easeOutCubic(t / 1.2);
    progressLabel = 'PRÉSENTATION IPHONE · OUVERTE À TOUS LES ARTISTES & FANS DU MONDE';

    // Inside iPhone: Welcome Splash + Global Artist & User Account cards
    const p0 = renderClipImage('s1_p0', artists[0].portraitDataUri, 98, 224, 52, 52, 26, 'H', '#FF6600');
    const p1 = renderClipImage('s1_p1', artists[1].portraitDataUri, 158, 224, 52, 52, 26, 'D', '#FF6600');
    const p2 = renderClipImage('s1_p2', artists[8].portraitDataUri, 218, 224, 52, 52, 26, 'R', '#10B981');
    const p3 = renderClipImage('s1_p3', artists[10].portraitDataUri, 278, 224, 52, 52, 26, 'F', '#38BDF8');
    [p0, p1, p2, p3].forEach((c) => {
      if (c.def) defs.push(c.def);
    });

    const iphoneScreen = `
      <rect x="86" y="178" width="280" height="120" rx="14" fill="#181513" stroke="#FF6600" stroke-width="1.2"/>
      <text x="226" y="204" font-family="DejaVu Sans" font-size="13" font-weight="bold" fill="#FF7900" text-anchor="middle">TOUS LES ARTISTES DU MONDE</text>
      ${p0.el}${p1.el}${p2.el}${p3.el}
      <text x="226" y="290" font-family="DejaVu Sans" font-size="10" fill="#D6D3D1" text-anchor="middle">0% Commission · Créez votre Page Artiste</text>

      <rect x="86" y="310" width="280" height="114" rx="14" fill="#181513" stroke="#10B981" stroke-width="1.2"/>
      <text x="226" y="336" font-family="DejaVu Sans" font-size="13" font-weight="bold" fill="#34D399" text-anchor="middle">TOUS LES FANS (COMPTE UTILISATEUR)</text>
      <text x="104" y="362" font-family="DejaVu Sans" font-size="11" fill="#FFFFFF">✓ 2 comptes connectés sur 1 iPhone</text>
      <text x="104" y="384" font-family="DejaVu Sans" font-size="11" fill="#FFFFFF">✓ Boutique dès 50 FCFA · Radio PY Live</text>
      <text x="104" y="406" font-family="DejaVu Sans" font-size="11" fill="#FFFFFF">✓ 10 Go hors-ligne DRM &amp; Lyrics</text>

      <rect x="86" y="436" width="280" height="132" rx="14" fill="#FF6600" fill-opacity="0.14" stroke="#FF6600" stroke-width="1.5"/>
      ${renderLogoSvg(226, 476, 48)}
      <text x="226" y="520" font-family="DejaVu Sans" font-size="16" font-weight="bold" fill="#FFFFFF" text-anchor="middle">SORTIE LE 15.01.2027</text>
      <text x="226" y="544" font-family="DejaVu Sans" font-size="11" fill="#C19A6B" text-anchor="middle">Abidjan, Côte d'Ivoire · Monde Entier</text>`;

    const phoneMarkup = renderIphoneFrame('accueil', iphoneScreen, 226, 480, t > 6 && t < 8, (t * 2) % 1);

    sceneContent = `
      ${renderAbidjanSkyline(0.8)}
      ${phoneMarkup}
      <g transform="translate(432, 92)" opacity="${appear.toFixed(2)}">
        <text x="0" y="34" font-family="DejaVu Sans" font-size="15" font-weight="bold" fill="#FF7900">PRÉSENTATION MOBILE OFFICIELLE · IPHONE &amp; ANDROID</text>
        <text x="0" y="96" font-family="DejaVu Sans" font-size="56" font-weight="bold" fill="#FFFFFF">PYRAMIDE</text>
        <text x="0" y="136" font-family="DejaVu Sans" font-size="24" font-weight="bold" fill="#C19A6B">Soutenons aux max nos artistes.</text>

        <rect x="0" y="164" width="796" height="96" rx="16" fill="#181513" stroke="#292524" stroke-width="1.5"/>
        <text x="24" y="198" font-family="DejaVu Sans" font-size="18" font-weight="bold" fill="#FFFFFF">🌍 Plateforme Universelle : Artistes &amp; Fans du Monde Entier</text>
        <text x="24" y="226" font-family="DejaVu Sans" font-size="14" fill="#D6D3D1">Tous les artistes internationaux ou indépendants peuvent publier leurs œuvres.</text>
        <text x="24" y="248" font-family="DejaVu Sans" font-size="14" fill="#34D399">Tous les fans partout dans le monde peuvent ouvrir un compte utilisateur gratuit.</text>

        <rect x="0" y="282" width="520" height="52" rx="14" fill="#FF6600"/>
        <text x="260" y="315" font-family="DejaVu Sans" font-size="21" font-weight="bold" fill="#FFFFFF" text-anchor="middle">LANCEMENT OFFICIEL · 15.01.2027</text>

        ${renderStoreBadges(0, 356)}

        <text x="0" y="454" font-family="DejaVu Sans" font-size="14" fill="#A8A29E">Toutes les rubriques expliquées en 1 clic : Accueil · Boutique · Radio PY · Galerie PY · Pages · Compte</text>
      </g>`;
  } else if (t < 25.0) {
    // SCENE 2 (11 -> 25s): 1 CLIC SUR "ACCUEIL" (IPHONE + PORTRAITS INTERNATIONAUX & ENTREPRISES)
    const lt = t - 11.0; // 0 -> 14s
    progressLabel = '1 CLIC · RUBRIQUE ACCUEIL (STORIES 24H · FIL ACTU · CLASSEMENTS · ANNONCES)';

    const page = lt < 4.7 ? 0 : lt < 9.4 ? 1 : 2;
    const phoneStories = artists.slice(page * 4, page * 4 + 4).map((a, idx) => {
      const x = 94 + idx * 70;
      const c = renderClipImage(`s2i_st_${idx}`, a.portraitDataUri, x, 198, 52, 52, 26, a.display, a.badgeColor);
      if (c.def) defs.push(c.def);
      return `
        <circle cx="${x + 26}" cy="224" r="28" fill="none" stroke="#FF6600" stroke-width="2"/>
        ${c.el}
        <text x="${x + 26}" y="264" font-family="DejaVu Sans" font-size="9" font-weight="bold" fill="#E7E5E4" text-anchor="middle">${escXml(truncateText(a.display, 10))}</text>`;
    }).join('');

    const feedArtist = artists[page * 5];
    const feedArtist2 = artists[page * 5 + 1];
    const f1 = renderClipImage('s2i_f1', feedArtist.coverDataUri, 98, 304, 86, 86, 12, feedArtist.display, '#FF6600');
    const f2 = renderClipImage('s2i_f2', feedArtist2.coverDataUri, 98, 424, 86, 86, 12, feedArtist2.display, '#10B981');
    [f1, f2].forEach((c) => {
      if (c.def) defs.push(c.def);
    });

    const iphoneScreen = `
      <text x="90" y="188" font-family="DejaVu Sans" font-size="11" font-weight="bold" fill="#FF7900">STORIES 24H · MONDE</text>
      ${phoneStories}
      <text x="90" y="288" font-family="DejaVu Sans" font-size="11" font-weight="bold" fill="#FFFFFF">FIL D'ACTUALITÉ &amp; PRODUITS</text>

      <rect x="88" y="296" width="276" height="104" rx="12" fill="#181513" stroke="#292524" stroke-width="1"/>
      ${f1.el}
      <text x="194" y="322" font-family="DejaVu Sans" font-size="13" font-weight="bold" fill="#FFFFFF">${escXml(feedArtist.display)}</text>
      <text x="194" y="340" font-family="DejaVu Sans" font-size="10.5" fill="#D6D3D1">${escXml(truncateText(feedArtist.trackTitle, 18))}</text>
      <text x="194" y="360" font-family="DejaVu Sans" font-size="10" fill="#34D399">${escXml(feedArtist.country)} · ♥ Likes · 💬</text>
      <rect x="194" y="370" width="100" height="20" rx="6" fill="#FF6600"/>
      <text x="244" y="384" font-family="DejaVu Sans" font-size="9.5" font-weight="bold" fill="#FFFFFF" text-anchor="middle">Voir Profil &amp; Sons</text>

      <rect x="88" y="414" width="276" height="104" rx="12" fill="#181513" stroke="#292524" stroke-width="1"/>
      ${f2.el}
      <text x="194" y="440" font-family="DejaVu Sans" font-size="13" font-weight="bold" fill="#FFFFFF">${escXml(feedArtist2.display)}</text>
      <text x="194" y="458" font-family="DejaVu Sans" font-size="10.5" fill="#D6D3D1">${escXml(truncateText(feedArtist2.trackTitle, 18))}</text>
      <text x="194" y="478" font-family="DejaVu Sans" font-size="10" fill="#34D399">${escXml(feedArtist2.country)} · Partage</text>
      <rect x="194" y="488" width="100" height="20" rx="6" fill="#292524"/>
      <text x="244" y="502" font-family="DejaVu Sans" font-size="9.5" font-weight="bold" fill="#FBBF24" text-anchor="middle">Top Classement ★</text>

      <rect x="88" y="528" width="276" height="44" rx="10" fill="#0F172A" stroke="#38BDF8" stroke-width="1"/>
      <text x="226" y="547" font-family="DejaVu Sans" font-size="10" font-weight="bold" fill="#38BDF8" text-anchor="middle">ANNONCES ENTREPRISES &amp; ÉVÉNEMENTS</text>
      <text x="226" y="563" font-family="DejaVu Sans" font-size="9.5" fill="#E2E8F0" text-anchor="middle">Concerts &amp; Promotions 7 jours dans le monde</text>`;

    const phoneMarkup = renderIphoneFrame('accueil', iphoneScreen, 104, 602, lt < 1.2, (lt * 2) % 1);

    // Right panel: Real global stars showcase + search/rankings
    const showcaseBatch = artists.slice(page * 6, page * 6 + 6);
    const gridCards = showcaseBatch
      .map((a, idx) => {
        const col = idx % 3;
        const row = Math.floor(idx / 3);
        const cx = 432 + col * 272;
        const cy = 224 + row * 124;
        const pClip = renderClipImage(`s2r_${idx}`, a.portraitDataUri, cx + 12, cy + 16, 66, 66, 33, a.display, a.badgeColor);
        const cClip = renderClipImage(`s2rc_${idx}`, a.coverDataUri, cx + 188, cy + 16, 56, 56, 10, a.trackTitle, a.badgeColor);
        if (pClip.def) defs.push(pClip.def);
        if (cClip.def) defs.push(cClip.def);
        return `
        <rect x="${cx}" y="${cy}" width="256" height="110" rx="14" fill="#181513" stroke="#292524" stroke-width="1.2"/>
        ${pClip.el}
        ${cClip.el}
        <text x="${cx + 86}" y="${cy + 36}" font-family="DejaVu Sans" font-size="13" font-weight="bold" fill="#FFFFFF">${escXml(truncateText(a.display, 11))}</text>
        <text x="${cx + 86}" y="${cy + 56}" font-family="DejaVu Sans" font-size="11" fill="${a.badgeColor}">${escXml(a.country)}</text>
        <text x="${cx + 14}" y="${cy + 98}" font-family="DejaVu Sans" font-size="11" fill="#D6D3D1">♪ ${escXml(truncateText(a.trackTitle, 24))}</text>`;
      })
      .join('');

    const coLogos = companies.slice(0, 4).map((co, idx) => {
      const x = 432 + idx * 204;
      const cl = renderClipImage(`s2_co_${idx}`, co.logoDataUri, x + 10, 540, 32, 32, 8, co.name, co.accent);
      if (cl.def) defs.push(cl.def);
      return `
      <rect x="${x}" y="528" width="192" height="56" rx="12" fill="#14110F" stroke="${co.accent}" stroke-width="1"/>
      ${cl.el}
      <text x="${x + 50}" y="552" font-family="DejaVu Sans" font-size="12" font-weight="bold" fill="#FFFFFF">${escXml(co.name)}</text>
      <text x="${x + 50}" y="570" font-family="DejaVu Sans" font-size="9.5" fill="#A8A29E">Pub Entreprise · 7j</text>`;
    }).join('');

    sceneContent = `
      ${phoneMarkup}
      <g transform="translate(432, 88)">
        <rect x="0" y="0" width="210" height="30" rx="8" fill="#FF6600" fill-opacity="0.2" stroke="#FF6600" stroke-width="1"/>
        <text x="105" y="20" font-family="DejaVu Sans" font-size="12" font-weight="bold" fill="#FF7900" text-anchor="middle">1 CLIC · RUBRIQUE ACCUEIL</text>
        <text x="0" y="66" font-family="DejaVu Sans" font-size="34" font-weight="bold" fill="#FFFFFF">Le monde musical en direct</text>
        <text x="0" y="96" font-family="DejaVu Sans" font-size="14" fill="#D6D3D1">Stories 24h · Fil d'actu · Recherche &amp; Filtres Pays/Genres · Classements Mondiaux &amp; Annonces</text>
      </g>
      ${gridCards}
      <text x="432" y="514" font-family="DejaVu Sans" font-size="13" font-weight="bold" fill="#38BDF8">ENTREPRISES &amp; ÉVÉNEMENTS DIFFUSÉS DANS ACCUEIL</text>
      ${coLogos}`;
  } else if (t < 41.0) {
    // SCENE 3 (25 -> 41s): 1 CLIC SUR "BOUTIQUE" & "MODE RADIO PY"
    const lt = t - 25.0; // 0 -> 16s
    const showRadio = lt > 8.8;
    progressLabel = '1 CLIC · BOUTIQUE (50F À 1000F · MOBILE MONEY) & MODE RADIO PY EN DIRECT';

    const b0 = artists[0]; // Himra
    const b1 = artists[8]; // Rema
    const b2 = artists[13]; // Ninho
    const c0 = renderClipImage('s3i_0', b0.coverDataUri, 96, 224, 56, 56, 10, b0.display, '#FF6600');
    const c1 = renderClipImage('s3i_1', b1.coverDataUri, 96, 304, 56, 56, 10, b1.display, '#10B981');
    const c2 = renderClipImage('s3i_2', b2.coverDataUri, 96, 384, 56, 56, 10, b2.display, '#F59E0B');
    [c0, c1, c2].forEach((c) => {
      if (c.def) defs.push(c.def);
    });

    const wave = Math.abs(Math.sin(lt * 8));
    const iphoneScreen = showRadio
      ? `
      <rect x="88" y="178" width="136" height="28" rx="8" fill="#1C1917"/>
      <text x="156" y="196" font-family="DejaVu Sans" font-size="10" font-weight="bold" fill="#A8A29E" text-anchor="middle">Catalogue</text>
      <rect x="230" y="178" width="134" height="28" rx="8" fill="#10B981"/>
      <text x="297" y="196" font-family="DejaVu Sans" font-size="10" font-weight="bold" fill="#0C0A09" text-anchor="middle">Mode Radio PY ●</text>

      <rect x="88" y="218" width="276" height="346" rx="16" fill="#0D291E" stroke="#10B981" stroke-width="1.5"/>
      <text x="226" y="252" font-family="DejaVu Sans" font-size="15" font-weight="bold" fill="#34D399" text-anchor="middle">RADIO PY · EN DIRECT</text>
      <text x="226" y="276" font-family="DejaVu Sans" font-size="10.5" fill="#D1FAE5" text-anchor="middle">Émission en ligne continue (Wi-Fi / Forfait)</text>

      <rect x="108" y="296" width="236" height="62" rx="10" fill="#14110F"/>
      <text x="226" y="320" font-family="DejaVu Sans" font-size="11.5" font-weight="bold" fill="#FFFFFF" text-anchor="middle">Lun - Ven : 09h-12h &amp; 15h-20h</text>
      <text x="226" y="342" font-family="DejaVu Sans" font-size="10" fill="#A7F3D0" text-anchor="middle">Sélection variée d'artistes et genres</text>

      <rect x="108" y="370" width="236" height="72" rx="10" fill="#14110F"/>
      <text x="226" y="394" font-family="DejaVu Sans" font-size="11.5" font-weight="bold" fill="#FBBF24" text-anchor="middle">Samedi : Spéciale Top Hits</text>
      <text x="226" y="416" font-family="DejaVu Sans" font-size="10" fill="#FFFFFF" text-anchor="middle">Top Afrique · Amérique · Europe · Côte d'Ivoire</text>

      <rect x="108" y="464" width="236" height="12" rx="6" fill="#064E3B"/>
      <rect x="108" y="464" width="${(80 + 150 * wave).toFixed(0)}" height="12" rx="6" fill="#10B981"/>
      <text x="226" y="508" font-family="DejaVu Sans" font-size="10" font-weight="bold" fill="#A7F3D0" text-anchor="middle">Sans pause · Sans zap · Sans retour</text>
      <text x="226" y="534" font-family="DejaVu Sans" font-size="10" fill="#D6D3D1" text-anchor="middle">Accessible à tous les utilisateurs</text>`
      : `
      <rect x="88" y="178" width="136" height="28" rx="8" fill="#FF6600"/>
      <text x="156" y="196" font-family="DejaVu Sans" font-size="10" font-weight="bold" fill="#FFFFFF" text-anchor="middle">Catalogue 1 Clic</text>
      <rect x="230" y="178" width="134" height="28" rx="8" fill="#1C1917" stroke="#10B981" stroke-width="1"/>
      <text x="297" y="196" font-family="DejaVu Sans" font-size="10" font-weight="bold" fill="#34D399" text-anchor="middle">Mode Radio PY</text>

      <rect x="88" y="214" width="276" height="76" rx="12" fill="#181513" stroke="#FF6600" stroke-width="1.2"/>
      ${c0.el}
      <text x="162" y="242" font-family="DejaVu Sans" font-size="12" font-weight="bold" fill="#FFFFFF">${escXml(b0.display)} · Single 50 F</text>
      <text x="162" y="260" font-family="DejaVu Sans" font-size="10" fill="#34D399">Extrait 10s gratuit · + Panier</text>
      <rect x="162" y="268" width="90" height="16" rx="5" fill="#FF6600"/>
      <text x="207" y="280" font-family="DejaVu Sans" font-size="9" font-weight="bold" fill="#FFFFFF" text-anchor="middle">Ajouté ✓</text>

      <rect x="88" y="296" width="276" height="76" rx="12" fill="#181513"/>
      ${c1.el}
      <text x="162" y="324" font-family="DejaVu Sans" font-size="12" font-weight="bold" fill="#FFFFFF">${escXml(b1.display)} · Clip 200 F</text>
      <text x="162" y="342" font-family="DejaVu Sans" font-size="10" fill="#D6D3D1">Mixtape 500 F · Album 1 000 F</text>

      <rect x="88" y="378" width="276" height="76" rx="12" fill="#181513"/>
      ${c2.el}
      <text x="162" y="406" font-family="DejaVu Sans" font-size="12" font-weight="bold" fill="#FFFFFF">${escXml(b2.display)} · Album 1 000 F</text>
      <text x="162" y="424" font-family="DejaVu Sans" font-size="10" fill="#FBBF24">Multi-contenus -10% + Superfan</text>

      <rect x="88" y="464" width="276" height="106" rx="12" fill="#1C1917" stroke="#FF6600" stroke-width="1"/>
      <text x="226" y="488" font-family="DejaVu Sans" font-size="11.5" font-weight="bold" fill="#FFFFFF" text-anchor="middle">Paiement Mobile Money en 1 Clic</text>
      <text x="226" y="508" font-family="DejaVu Sans" font-size="10" fill="#A8A29E" text-anchor="middle">Orange Money · MTN MoMo · Wave (0% frais client)</text>
      <rect x="106" y="522" width="240" height="34" rx="10" fill="#FF6600"/>
      <text x="226" y="544" font-family="DejaVu Sans" font-size="12" font-weight="bold" fill="#FFFFFF" text-anchor="middle">${lt > 5.5 ? '✓ Payé &amp; Débloqué dans Galerie PY' : 'Payer avec Mobile Money'}</text>`;

    const tapX = lt < 1.2 ? 164 : showRadio && lt < 10.2 ? 297 : 226;
    const tapY = lt < 1.2 ? 602 : showRadio && lt < 10.2 ? 192 : 539;
    const tapActive = (lt < 1.2) || (lt > 5.0 && lt < 6.0) || (lt > 8.6 && lt < 9.8);
    const phoneMarkup = renderIphoneFrame('boutique', iphoneScreen, tapX, tapY, tapActive, (lt * 2) % 1);

    const oClip = renderClipImage('s3_o', companies[0].logoDataUri, 456, 360, 40, 40, 8, 'OM', '#FF7900');
    const mClip = renderClipImage('s3_m', companies[1].logoDataUri, 720, 360, 40, 40, 8, 'MTN', '#FFCC00');
    const wClip = renderClipImage('s3_w', companies[2].logoDataUri, 984, 360, 40, 40, 8, 'Wave', '#1DC3F2');
    [oClip, mClip, wClip].forEach((c) => {
      if (c.def) defs.push(c.def);
    });

    sceneContent = `
      ${phoneMarkup}
      <g transform="translate(432, 88)">
        <rect x="0" y="0" width="286" height="30" rx="8" fill="#FF6600" fill-opacity="0.2" stroke="#FF6600" stroke-width="1"/>
        <text x="143" y="20" font-family="DejaVu Sans" font-size="12" font-weight="bold" fill="#FF7900" text-anchor="middle">1 CLIC · BOUTIQUE &amp; RADIO PY</text>
        <text x="0" y="66" font-family="DejaVu Sans" font-size="34" font-weight="bold" fill="#FFFFFF">Tarifs accessibles &amp; Radio Live</text>

        <!-- Pricing Grid -->
        <rect x="0" y="92" width="190" height="92" rx="14" fill="#181513" stroke="#FF6600" stroke-width="1.5"/>
        <text x="95" y="126" font-family="DejaVu Sans" font-size="14" font-weight="bold" fill="#A8A29E" text-anchor="middle">SINGLE (1 TITRE)</text>
        <text x="95" y="164" font-family="DejaVu Sans" font-size="28" font-weight="bold" fill="#FF7900" text-anchor="middle">50 F</text>

        <rect x="204" y="92" width="190" height="92" rx="14" fill="#181513" stroke="#292524" stroke-width="1.5"/>
        <text x="299" y="126" font-family="DejaVu Sans" font-size="14" font-weight="bold" fill="#A8A29E" text-anchor="middle">CLIP OFFICIEL</text>
        <text x="299" y="164" font-family="DejaVu Sans" font-size="28" font-weight="bold" fill="#FFFFFF" text-anchor="middle">200 F</text>

        <rect x="408" y="92" width="190" height="92" rx="14" fill="#181513" stroke="#292524" stroke-width="1.5"/>
        <text x="503" y="126" font-family="DejaVu Sans" font-size="14" font-weight="bold" fill="#A8A29E" text-anchor="middle">MIXTAPE (6-8)</text>
        <text x="503" y="164" font-family="DejaVu Sans" font-size="28" font-weight="bold" fill="#FFFFFF" text-anchor="middle">500 F</text>

        <rect x="612" y="92" width="190" height="92" rx="14" fill="#181513" stroke="#292524" stroke-width="1.5"/>
        <text x="707" y="126" font-family="DejaVu Sans" font-size="14" font-weight="bold" fill="#A8A29E" text-anchor="middle">ALBUM (10-20)</text>
        <text x="707" y="164" font-family="DejaVu Sans" font-size="28" font-weight="bold" fill="#FBBF24" text-anchor="middle">1 000 F</text>

        <text x="0" y="218" font-family="DejaVu Sans" font-size="14" fill="#34D399">✓ Extraits gratuits 10s · Remises panier jusqu'à -10% · Remise Superfan -10%</text>
        <text x="0" y="246" font-family="DejaVu Sans" font-size="15" font-weight="bold" fill="#FFFFFF">Mobile Money 1 Clic (0% frais ajoutés au fan) :</text>
      </g>

      <rect x="432" y="348" width="254" height="64" rx="14" fill="#181513" stroke="#FF7900" stroke-width="1.2"/>
      ${oClip.el}
      <text x="510" y="378" font-family="DejaVu Sans" font-size="14" font-weight="bold" fill="#FFFFFF">Orange Money</text>
      <text x="510" y="396" font-family="DejaVu Sans" font-size="11" fill="#A8A29E">Validation instantanée</text>

      <rect x="698" y="348" width="254" height="64" rx="14" fill="#181513" stroke="#FFCC00" stroke-width="1.2"/>
      ${mClip.el}
      <text x="776" y="378" font-family="DejaVu Sans" font-size="14" font-weight="bold" fill="#FFFFFF">MTN MoMo</text>
      <text x="776" y="396" font-family="DejaVu Sans" font-size="11" fill="#A8A29E">Validation instantanée</text>

      <rect x="964" y="348" width="268" height="64" rx="14" fill="#181513" stroke="#1DC3F2" stroke-width="1.2"/>
      ${wClip.el}
      <text x="1042" y="378" font-family="DejaVu Sans" font-size="14" font-weight="bold" fill="#FFFFFF">Wave Mobile</text>
      <text x="1042" y="396" font-family="DejaVu Sans" font-size="11" fill="#A8A29E">Validation instantanée</text>

      <rect x="432" y="432" width="800" height="154" rx="18" fill="#0D291E" stroke="#10B981" stroke-width="1.5"/>
      <text x="460" y="468" font-family="DejaVu Sans" font-size="18" font-weight="bold" fill="#34D399">MODE RADIO PY · ÉMISSIONS AUTOMATISÉES EN LIGNE</text>
      <text x="460" y="498" font-family="DejaVu Sans" font-size="14" fill="#FFFFFF">• Lundi au Vendredi (09h-12h &amp; 15h-20h) : Les sons les plus écoutés en sélection variée</text>
      <text x="460" y="524" font-family="DejaVu Sans" font-size="14" fill="#FBBF24">• Tous les Samedis : Spéciale Top Afrique · Top Amérique · Top Europe · Top Côte d'Ivoire</text>
      <text x="460" y="552" font-family="DejaVu Sans" font-size="13" fill="#A7F3D0">Flux continu sans pause, sans avance ni zap — accessible à tous les utilisateurs.</text>`;
  } else if (t < 53.0) {
    // SCENE 4 (41 -> 53s): 1 CLIC SUR "GALERIE PY" (10 GO HORS-LIGNE DRM AES-256 + LYRICS + REÇUS COMPACTS)
    const lt = t - 41.0; // 0 -> 12s
    progressLabel = '1 CLIC · GALERIE PY (10 GO HORS-LIGNE AES-256 · LYRICS & REÇUS)';

    const playArt = artists[1]; // Didi B
    const gCover = renderClipImage('s4i_cv', playArt.coverDataUri, 146, 186, 160, 160, 18, playArt.display, '#FF6600');
    const djLogo = renderClipImage('s4_dj', companies[3].logoDataUri, 456, 488, 38, 38, 8, 'Djamo', '#7C3AED');
    [gCover, djLogo].forEach((c) => {
      if (c.def) defs.push(c.def);
    });

    const lyricLine = Math.floor(lt / 2.0) % 3;
    const iphoneScreen = `
      <text x="226" y="178" font-family="DejaVu Sans" font-size="10.5" font-weight="bold" fill="#34D399" text-anchor="middle">COFFRE-FORT HORS-LIGNE AES-256</text>
      ${gCover.el}
      <text x="226" y="368" font-family="DejaVu Sans" font-size="14" font-weight="bold" fill="#FFFFFF" text-anchor="middle">${escXml(playArt.display)} — ${escXml(playArt.trackTitle)}</text>
      <text x="226" y="388" font-family="DejaVu Sans" font-size="10.5" fill="#A8A29E" text-anchor="middle">Lecture sans internet · Scellé DRM</text>

      <rect x="104" y="402" width="244" height="6" rx="3" fill="#292524"/>
      <rect x="104" y="402" width="${(60 + (lt / 12) * 160).toFixed(0)}" height="6" rx="3" fill="#FF6600"/>

      <rect x="92" y="422" width="268" height="114" rx="12" fill="#181513" stroke="#FF6600" stroke-width="1"/>
      <text x="226" y="444" font-family="DejaVu Sans" font-size="10" font-weight="bold" fill="#FF7900" text-anchor="middle">MODE LYRICS (AVEC FORFAIT)</text>
      <text x="226" y="468" font-family="DejaVu Sans" font-size="11" font-weight="bold" fill="${lyricLine === 0 ? '#FFFFFF' : '#78716C'}" text-anchor="middle">♪ Depuis Abidjan jusqu'au sommet,</text>
      <text x="226" y="490" font-family="DejaVu Sans" font-size="11" font-weight="bold" fill="${lyricLine === 1 ? '#FFFFFF' : '#78716C'}" text-anchor="middle">♪ Chaque achat soutient nos artistes,</text>
      <text x="226" y="512" font-family="DejaVu Sans" font-size="11" font-weight="bold" fill="${lyricLine === 2 ? '#FFFFFF' : '#78716C'}" text-anchor="middle">♪ Audio &amp; bas de clip synchronisés.</text>

      <rect x="92" y="544" width="268" height="28" rx="8" fill="#10B981" fill-opacity="0.2"/>
      <text x="226" y="562" font-family="DejaVu Sans" font-size="10" font-weight="bold" fill="#34D399" text-anchor="middle">Favoris · Catalogues suivis · Archivés</text>`;

    const phoneMarkup = renderIphoneFrame('galerie', iphoneScreen, 226, 602, lt < 1.3, (lt * 2) % 1);

    sceneContent = `
      ${phoneMarkup}
      <g transform="translate(432, 88)">
        <rect x="0" y="0" width="240" height="30" rx="8" fill="#10B981" fill-opacity="0.2" stroke="#10B981" stroke-width="1"/>
        <text x="120" y="20" font-family="DejaVu Sans" font-size="12" font-weight="bold" fill="#34D399" text-anchor="middle">1 CLIC · GALERIE PY DRM</text>
        <text x="0" y="66" font-family="DejaVu Sans" font-size="34" font-weight="bold" fill="#FFFFFF">Votre musique hors-ligne &amp; sécurisée</text>

        <rect x="0" y="92" width="800" height="114" rx="16" fill="#14110F" stroke="#10B981" stroke-width="1.5"/>
        <text x="28" y="132" font-family="DejaVu Sans" font-size="24" font-weight="bold" fill="#10B981">10 Go Offerts à l'inscription</text>
        <text x="28" y="162" font-family="DejaVu Sans" font-size="14" fill="#D6D3D1">Stockage chiffré AES-256 : écoutez vos Singles, Mixtapes, Albums et Clips sans connexion.</text>
        <text x="28" y="186" font-family="DejaVu Sans" font-size="13" fill="#A7F3D0">Extensions +50 Go, +100 Go, +500 Go via Carte Bancaire, Wave Carte ou Djamo.</text>

        <rect x="0" y="224" width="390" height="148" rx="16" fill="#181513" stroke="#292524" stroke-width="1.5"/>
        <text x="24" y="258" font-family="DejaVu Sans" font-size="16" font-weight="bold" fill="#FF7900">Mode Lyrics Synchronisé</text>
        <text x="24" y="286" font-family="DejaVu Sans" font-size="13" fill="#FFFFFF">• Lecture paroles pendant l'audio</text>
        <text x="24" y="310" font-family="DejaVu Sans" font-size="13" fill="#FFFFFF">• Sous-titres en bas des clips vidéo</text>
        <text x="24" y="334" font-family="DejaVu Sans" font-size="12" fill="#A8A29E">Activé dès qu'une connexion internet est présente.</text>

        <rect x="410" y="224" width="390" height="148" rx="16" fill="#181513" stroke="#292524" stroke-width="1.5"/>
        <text x="434" y="258" font-family="DejaVu Sans" font-size="16" font-weight="bold" fill="#38BDF8">Reçus &amp; Historique Compacts</text>
        <text x="434" y="286" font-family="DejaVu Sans" font-size="13" fill="#FFFFFF">✓ Reçu #PYR-PAY-94A2 · Wave 50 F</text>
        <text x="434" y="310" font-family="DejaVu Sans" font-size="13" fill="#FFFFFF">✓ Reçu #PYR-PAY-81C7 · OM 1 000 F</text>
        <text x="434" y="338" font-family="DejaVu Sans" font-size="12" fill="#34D399">Bouton « Afficher plus / moins » pour naviguer vite.</text>
      </g>
      <rect x="432" y="476" width="800" height="66" rx="14" fill="#1C1917" stroke="#7C3AED" stroke-width="1.2"/>
      ${djLogo.el}
      <text x="510" y="505" font-family="DejaVu Sans" font-size="14" font-weight="bold" fill="#FFFFFF">Extensions Cloud Sécurisées via Djamo · Wave Carte · Carte Bancaire</text>
      <text x="510" y="525" font-family="DejaVu Sans" font-size="12" fill="#A8A29E">Anti-copie &amp; filigrane numérique personnel sur chaque fichier scellé.</text>`;
  } else if (t < 68.0) {
    // SCENE 5 (53 -> 68s): 1 CLIC SUR "PAGES" — TOUS LES ARTISTES DU MONDE (0% COMMISSION) & ENTREPRISES (7 JOURS)
    const lt = t - 53.0; // 0 -> 15s
    progressLabel = '1 CLIC · PAGES ARTISTES DU MONDE (0% COMMISSION) & SOCIÉTÉS (7 JOURS)';

    const barAnim = easeOutCubic(lt / 1.5);
    const fanCertified = lt > 6.5;

    const pArtist = renderClipImage('s5_a', artists[6].portraitDataUri, 102, 188, 50, 50, 25, 'D', '#10B981');
    if (pArtist.def) defs.push(pArtist.def);

    const iphoneScreen = `
      <rect x="88" y="176" width="276" height="74" rx="12" fill="#181513" stroke="#10B981" stroke-width="1.2"/>
      ${pArtist.el}
      <text x="164" y="206" font-family="DejaVu Sans" font-size="13" font-weight="bold" fill="#FFFFFF">Ma Page Artiste Monde</text>
      <text x="164" y="226" font-family="DejaVu Sans" font-size="10" fill="#34D399">Certifié ✓ · Publiez partout</text>

      <rect x="88" y="262" width="276" height="96" rx="12" fill="#181513" stroke="#FF6600" stroke-width="1"/>
      <text x="102" y="284" font-family="DejaVu Sans" font-size="11" font-weight="bold" fill="#FF7900">0% COMMISSION PYRAMIDE</text>
      <rect x="102" y="296" width="248" height="24" rx="6" fill="#0C0A09"/>
      <rect x="102" y="296" width="${Math.round(74 * barAnim)}" height="24" rx="6" fill="#FF6600"/>
      <rect x="${102 + Math.round(74 * barAnim) + 2}" y="296" width="${Math.round(170 * barAnim)}" height="24" rx="6" fill="#C19A6B"/>
      <text x="108" y="312" font-family="DejaVu Sans" font-size="9.5" font-weight="bold" fill="#FFFFFF">30% Artiste</text>
      <text x="184" y="312" font-family="DejaVu Sans" font-size="9.5" font-weight="bold" fill="#14110F">69% Net Production (-1% Op.)</text>
      <text x="102" y="344" font-family="DejaVu Sans" font-size="9.5" fill="#D6D3D1">N° Unique Production · Revenus directs</text>

      <rect x="88" y="368" width="276" height="98" rx="12" fill="#181513" stroke="${fanCertified ? '#10B981' : '#F59E0B'}" stroke-width="1.2"/>
      <text x="102" y="392" font-family="DejaVu Sans" font-size="11.5" font-weight="bold" fill="#FBBF24">Certification Superfan ★</text>
      <text x="102" y="410" font-family="DejaVu Sans" font-size="9.5" fill="#D6D3D1">Fan fidèle (achats, likes, écoutes, partages)</text>
      <rect x="102" y="422" width="248" height="30" rx="8" fill="${fanCertified ? '#10B981' : '#FF6600'}"/>
      <text x="226" y="441" font-family="DejaVu Sans" font-size="10.5" font-weight="bold" fill="#FFFFFF" text-anchor="middle">${fanCertified ? '★ SUPERFAN CERTIFIÉ (-10% / 1 AN)' : 'Certifier Superfan ★ en 1 Clic'}</text>

      <rect x="88" y="476" width="276" height="92" rx="12" fill="#0F172A" stroke="#38BDF8" stroke-width="1"/>
      <text x="102" y="498" font-family="DejaVu Sans" font-size="11" font-weight="bold" fill="#38BDF8">Pages Organisateurs &amp; Sociétés</text>
      <text x="102" y="518" font-family="DejaVu Sans" font-size="9.5" fill="#FFFFFF">Diffusez vos concerts &amp; pubs 7 jours</text>
      <text x="102" y="536" font-family="DejaVu Sans" font-size="9.5" fill="#94A3B8">Images &amp; Vidéos 10s-10min dans le monde</text>`;

    const phoneMarkup = renderIphoneFrame('pages', iphoneScreen, lt < 1.2 ? 286 : 226, lt < 1.2 ? 602 : 437, lt < 1.2 || (lt > 5.8 && lt < 6.8), (lt * 2) % 1);

    const starStrip = [artists[0], artists[3], artists[8], artists[10], artists[13], artists[17]]
      .map((a, idx) => {
        const x = 448 + idx * 128;
        const c = renderClipImage(`s5_st_${idx}`, a.portraitDataUri, x, 198, 54, 54, 27, a.display, a.badgeColor);
        if (c.def) defs.push(c.def);
        return `
        <circle cx="${x + 27}" cy="225" r="29" fill="none" stroke="${a.badgeColor}" stroke-width="2"/>
        ${c.el}
        <text x="${x + 27}" y="270" font-family="DejaVu Sans" font-size="10" font-weight="bold" fill="#E7E5E4" text-anchor="middle">${escXml(a.country)}</text>`;
      })
      .join('');

    const coLogos = companies
      .map((co, idx) => {
        const x = 448 + idx * 154;
        const c = renderClipImage(`s5_co_${idx}`, co.logoDataUri, x + 8, 514, 30, 30, 7, co.name, co.accent);
        if (c.def) defs.push(c.def);
        return `
        <rect x="${x}" y="504" width="144" height="50" rx="10" fill="#1C1917" stroke="${co.accent}" stroke-width="1"/>
        ${c.el}
        <text x="${x + 44}" y="527" font-family="DejaVu Sans" font-size="11" font-weight="bold" fill="#FFFFFF">${escXml(truncateText(co.name, 12))}</text>
        <text x="${x + 44}" y="542" font-family="DejaVu Sans" font-size="9" fill="#94A3B8">Pub 7j · Monde</text>`;
      })
      .join('');

    sceneContent = `
      ${phoneMarkup}
      <g transform="translate(432, 88)">
        <rect x="0" y="0" width="290" height="30" rx="8" fill="#FF6600" fill-opacity="0.2" stroke="#FF6600" stroke-width="1"/>
        <text x="145" y="20" font-family="DejaVu Sans" font-size="12" font-weight="bold" fill="#FF7900" text-anchor="middle">1 CLIC · PAGES ARTISTES &amp; SOCIÉTÉS</text>
        <text x="0" y="64" font-family="DejaVu Sans" font-size="32" font-weight="bold" fill="#FFFFFF">Tous les artistes du monde · 0% Commission</text>
      </g>

      <rect x="432" y="178" width="800" height="106" rx="16" fill="#14110F" stroke="#292524" stroke-width="1.5"/>
      ${starStrip}

      <rect x="432" y="298" width="800" height="146" rx="16" fill="#181513" stroke="#FF6600" stroke-width="1.5"/>
      <text x="456" y="330" font-family="DejaVu Sans" font-size="16" font-weight="bold" fill="#FFFFFF">Publication Illimitée &amp; Répartition Directe (30% Artiste / 69% Net Production)</text>
      <text x="456" y="356" font-family="DejaVu Sans" font-size="13" fill="#D6D3D1">• Publiez Singles, Mixtapes, Albums, Clips, Stories 24h &amp; Fil Actu depuis tout pays</text>
      <text x="456" y="380" font-family="DejaVu Sans" font-size="13" fill="#FBBF24">• Certifiez vos Superfans (-10% / 1 an) · Abonnement dès 4 500 F / 3 mois (-5% si Certifié)</text>
      <text x="456" y="404" font-family="DejaVu Sans" font-size="13" fill="#34D399">• Classements par Pays et Mondial · Statistiques de ventes &amp; écoutes en temps réel</text>

      <rect x="432" y="458" width="800" height="114" rx="16" fill="#0F172A" stroke="#38BDF8" stroke-width="1.5"/>
      <text x="452" y="488" font-family="DejaVu Sans" font-size="15" font-weight="bold" fill="#38BDF8">ENTREPRISES, SOCIÉTÉS &amp; ORGANISATEURS D'ÉVÉNEMENTS</text>
      ${coLogos}`;
  } else if (t < 80.0) {
    // SCENE 6 (68 -> 80s): 1 CLIC SUR "COMPTE" & "PY bLOOd CYBER-SHIELD"
    const lt = t - 68.0; // 0 -> 12s
    const switched = lt > 3.2;
    progressLabel = '1 CLIC · COMPTE UTILISATEUR (2 COMPTES / APPAREIL · PASS 50F) & CYBER-SHIELD';

    const pulse = 1 + 0.03 * Math.sin(lt * 7);
    const iphoneScreen = `
      <rect x="88" y="178" width="276" height="92" rx="12" fill="#181513" stroke="#FF6600" stroke-width="1.2"/>
      <text x="226" y="200" font-family="DejaVu Sans" font-size="11" font-weight="bold" fill="#FFFFFF" text-anchor="middle">2 Comptes sur ce Même iPhone</text>
      <rect x="100" y="214" width="120" height="38" rx="9" fill="${!switched ? '#FF6600' : '#292524'}"/>
      <text x="160" y="237" font-family="DejaVu Sans" font-size="10" font-weight="bold" fill="#FFFFFF" text-anchor="middle">Compte Fan #1</text>
      <rect x="232" y="214" width="120" height="38" rx="9" fill="${switched ? '#FF6600' : '#292524'}"/>
      <text x="292" y="237" font-family="DejaVu Sans" font-size="10" font-weight="bold" fill="#FFFFFF" text-anchor="middle">Compte Artiste #2</text>

      <rect x="88" y="282" width="276" height="72" rx="12" fill="#181513"/>
      <text x="104" y="308" font-family="DejaVu Sans" font-size="11.5" font-weight="bold" fill="#FBBF24">★ Étoiles Superfan : ★★★★☆</text>
      <text x="104" y="330" font-family="DejaVu Sans" font-size="9.5" fill="#D6D3D1">1 étoile par artiste certifiant (-10% / 1 an)</text>

      <rect x="88" y="364" width="276" height="72" rx="12" fill="#181513"/>
      <text x="104" y="390" font-family="DejaVu Sans" font-size="11.5" font-weight="bold" fill="#34D399">Pass Sans Pub · 50 FCFA / sem</text>
      <text x="104" y="412" font-family="DejaVu Sans" font-size="9.5" fill="#D6D3D1">Lecture &amp; navigation 100% sans pub</text>

      <rect x="88" y="446" width="276" height="122" rx="12" fill="#0D291E" stroke="#10B981" stroke-width="1.2"/>
      <text x="226" y="472" font-family="DejaVu Sans" font-size="11.5" font-weight="bold" fill="#34D399" text-anchor="middle">PYRAMIDE CYBER-SHIELD ACTIF</text>
      <text x="104" y="496" font-family="DejaVu Sans" font-size="10" fill="#FFFFFF">✓ Assistant Pyramide &amp; Cahier de charges</text>
      <text x="104" y="518" font-family="DejaVu Sans" font-size="10" fill="#FFFFFF">✓ Protection Anti-Piratage AES-256</text>
      <text x="104" y="540" font-family="DejaVu Sans" font-size="10" fill="#FFFFFF">✓ Contrôle Maître PY bLOOd</text>`;

    const phoneMarkup = renderIphoneFrame('compte', iphoneScreen, lt < 1.2 ? 344 : 292, lt < 1.2 ? 602 : 233, lt < 1.2 || (lt > 2.8 && lt < 3.6), (lt * 2) % 1);

    sceneContent = `
      ${phoneMarkup}
      <g transform="translate(432, 88)">
        <rect x="0" y="0" width="320" height="30" rx="8" fill="#10B981" fill-opacity="0.2" stroke="#10B981" stroke-width="1"/>
        <text x="160" y="20" font-family="DejaVu Sans" font-size="12" font-weight="bold" fill="#34D399" text-anchor="middle">1 CLIC · COMPTE &amp; PY bLOOd CYBER-SHIELD</text>
        <text x="0" y="66" font-family="DejaVu Sans" font-size="34" font-weight="bold" fill="#FFFFFF">Compte Universel &amp; Cybersécurité Pro</text>

        <rect x="0" y="92" width="480" height="396" rx="18" fill="#14110F" stroke="#292524" stroke-width="1.5"/>
        <text x="24" y="130" font-family="DejaVu Sans" font-size="17" font-weight="bold" fill="#FF7900">Tout pour chaque Fan &amp; Utilisateur :</text>
        <text x="24" y="164" font-family="DejaVu Sans" font-size="14" fill="#FFFFFF">• Inscription ouverte dans le monde entier</text>
        <text x="24" y="194" font-family="DejaVu Sans" font-size="14" fill="#FFFFFF">• Bascule 1 clic entre 2 comptes sur 1 appareil</text>
        <text x="24" y="224" font-family="DejaVu Sans" font-size="14" fill="#FBBF24">• Cumul des Étoiles Superfan ★ sur votre profil</text>
        <text x="24" y="254" font-family="DejaVu Sans" font-size="14" fill="#34D399">• Pass Sans Pub à seulement 50 FCFA / semaine</text>
        <text x="24" y="284" font-family="DejaVu Sans" font-size="14" fill="#38BDF8">• Assistant intelligent, Cahier de charges &amp; Support</text>
        <text x="24" y="330" font-family="DejaVu Sans" font-size="17" font-weight="bold" fill="#FFFFFF">Administration PY bLOOd :</text>
        <text x="24" y="362" font-family="DejaVu Sans" font-size="13" fill="#D6D3D1">Design, logo, couleurs, textes et conditions</text>
        <text x="24" y="384" font-family="DejaVu Sans" font-size="13" fill="#D6D3D1">modifiables en temps réel sous scellement SHA-256.</text>
        <text x="24" y="422" font-family="DejaVu Sans" font-size="13" font-weight="bold" fill="#34D399">✓ Intégrité Paiements &amp; Anti-Piratage Pro</text>

        <g transform="translate(650, 286) scale(${pulse.toFixed(3)}) translate(-650, -286)">
          <circle cx="650" cy="240" r="108" fill="#10B981" fill-opacity="0.12" stroke="#10B981" stroke-width="2"/>
          <polygon points="650,156 720,188 720,254 650,320 580,254 580,188" fill="#14110F" stroke="#FF6600" stroke-width="4"/>
          <text x="650" y="248" font-family="DejaVu Sans" font-size="34" font-weight="bold" fill="#10B981" text-anchor="middle">DRM</text>
          <text x="650" y="384" font-family="DejaVu Sans" font-size="18" font-weight="bold" fill="#FFFFFF" text-anchor="middle">CYBER-SHIELD</text>
          <text x="650" y="410" font-family="DejaVu Sans" font-size="12" fill="#34D399" text-anchor="middle">AES-256 · SHA-256 · HMAC</text>
        </g>
      </g>`;
  } else {
    // SCENE 7 (80 -> 90s): GRAND FINAL — IPHONE + 19 STARS + ENTREPRISES + 15.01.2027 + PLAY STORE & APPLE STORE
    const lt = t - 80.0;
    const appear = easeOutCubic(lt / 0.8);
    progressLabel = '15.01.2027 · BIENTÔT DISPONIBLE SUR PLAY STORE & APPLE STORE · ABIDJAN';

    // Show 10 artist portraits inside iPhone mosaic + remaining 9 on right wall
    const phoneMosaic = artists.slice(0, 12).map((a, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const x = 98 + col * 92;
      const y = 186 + row * 84;
      const c = renderClipImage(`s7_i_${idx}`, a.portraitDataUri, x + 14, y, 52, 52, 26, a.display, a.badgeColor);
      if (c.def) defs.push(c.def);
      return `
        <circle cx="${x + 40}" cy="${y + 26}" r="28" fill="none" stroke="${a.badgeColor}" stroke-width="1.8"/>
        ${c.el}
        <text x="${x + 40}" y="${y + 68}" font-family="DejaVu Sans" font-size="9" font-weight="bold" fill="#E7E5E4" text-anchor="middle">${escXml(truncateText(a.display, 10))}</text>`;
    }).join('');

    const iphoneScreen = `
      <text x="226" y="176" font-family="DejaVu Sans" font-size="10.5" font-weight="bold" fill="#FF7900" text-anchor="middle">ARTISTES &amp; FANS DU MONDE ENTIER</text>
      ${phoneMosaic}
      <rect x="92" y="528" width="268" height="42" rx="10" fill="#FF6600"/>
      <text x="226" y="553" font-family="DejaVu Sans" font-size="13" font-weight="bold" fill="#FFFFFF" text-anchor="middle">SORTIE LE 15.01.2027</text>`;

    const phoneMarkup = renderIphoneFrame('accueil', iphoneScreen, 226, 549, lt > 2.5 && lt < 4.5, (lt * 2) % 1);

    const rightWall = artists.slice(12, 19).map((a, idx) => {
      const x = 432 + idx * 114;
      const c = renderClipImage(`s7_r_${idx}`, a.portraitDataUri, x + 16, 466, 56, 56, 28, a.display, a.badgeColor);
      if (c.def) defs.push(c.def);
      return `
        <circle cx="${x + 44}" cy="494" r="30" fill="none" stroke="${a.badgeColor}" stroke-width="2"/>
        ${c.el}
        <text x="${x + 44}" y="542" font-family="DejaVu Sans" font-size="10" font-weight="bold" fill="#F5F5F4" text-anchor="middle">${escXml(truncateText(a.display, 11))}</text>`;
    }).join('');

    const partnerLogos = companies.map((co, idx) => {
      const x = 432 + idx * 160;
      const c = renderClipImage(`s7_co_${idx}`, co.logoDataUri, x + 10, 574, 28, 28, 6, co.name, co.accent);
      if (c.def) defs.push(c.def);
      return `
        <rect x="${x}" y="564" width="148" height="48" rx="10" fill="#181513" stroke="#292524" stroke-width="1"/>
        ${c.el}
        <text x="${x + 44}" y="592" font-family="DejaVu Sans" font-size="11" font-weight="bold" fill="#FFFFFF">${escXml(truncateText(co.name, 12))}</text>`;
    }).join('');

    sceneContent = `
      ${renderAbidjanSkyline(0.65)}
      ${phoneMarkup}
      <g transform="translate(432, 92)" opacity="${appear.toFixed(2)}">
        <rect x="0" y="0" width="96" height="96" rx="22" fill="#181513" stroke="#FF6600" stroke-width="2.5"/>
        ${renderLogoSvg(48, 48, 76)}
        <text x="118" y="50" font-family="DejaVu Sans" font-size="50" font-weight="bold" fill="#FFFFFF">PYRAMIDE</text>
        <text x="118" y="84" font-family="DejaVu Sans" font-size="21" font-weight="bold" fill="#C19A6B">Soutenons aux max nos artistes.</text>

        <text x="0" y="138" font-family="DejaVu Sans" font-size="17" font-weight="bold" fill="#34D399">🌍 Tous les artistes du monde &amp; tous les fans en compte utilisateur</text>
        <text x="0" y="166" font-family="DejaVu Sans" font-size="14" fill="#D6D3D1">Abidjan, Côte d'Ivoire · Zéro commission · Coffre-fort hors-ligne DRM</text>

        <rect x="0" y="190" width="512" height="50" rx="14" fill="#FF6600"/>
        <text x="256" y="222" font-family="DejaVu Sans" font-size="22" font-weight="bold" fill="#FFFFFF" text-anchor="middle">DISPONIBLE LE 15.01.2027</text>

        ${renderStoreBadges(0, 260)}
        <text x="0" y="346" font-family="DejaVu Sans" font-size="12" font-weight="bold" fill="#A8A29E">TALENTS INTERNATIONAUX &amp; ENTREPRISES PARTENAIRES</text>
      </g>
      ${rightWall}
      ${partnerLogos}`;
  }

  const progressRatio = clamp01(t / DURATION_SEC);
  const progressBarW = Math.round(1192 * progressRatio);

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1280" height="720" viewBox="0 0 1280 720">
  <defs>
    ${defs.join('\n    ')}
  </defs>
  <rect width="1280" height="720" fill="#0C0A09"/>
  <g stroke="#FFFFFF" stroke-opacity="0.03" stroke-width="1">
    <line x1="0" y1="120" x2="1280" y2="120"/><line x1="0" y1="240" x2="1280" y2="240"/>
    <line x1="0" y1="360" x2="1280" y2="360"/><line x1="0" y1="480" x2="1280" y2="480"/>
    <line x1="0" y1="600" x2="1280" y2="600"/>
    <line x1="256" y1="0" x2="256" y2="720"/><line x1="512" y1="0" x2="512" y2="720"/>
    <line x1="768" y1="0" x2="768" y2="720"/><line x1="1024" y1="0" x2="1024" y2="720"/>
  </g>
  ${renderTopHeader(t, topRightBadge)}
  ${sceneContent}
  <rect x="44" y="674" width="1192" height="8" rx="4" fill="#292524"/>
  <rect x="44" y="674" width="${progressBarW}" height="8" rx="4" fill="#FF6600"/>
  <text x="44" y="662" font-family="DejaVu Sans" font-size="12" font-weight="bold" fill="#A8A29E">${escXml(progressLabel)}</text>
  <text x="1236" y="662" font-family="DejaVu Sans" font-size="12" font-weight="bold" fill="#FF7900" text-anchor="end">${t.toFixed(1)}s / 90.0s</text>
</svg>`;
}

async function main() {
  ensureDir(OUT_DIR);
  if (fs.existsSync(WORK_DIR)) {
    fs.rmSync(WORK_DIR, { recursive: true, force: true });
  }
  ensureDir(WORK_DIR);

  console.log('1/5 Chargement des portraits, pochettes et logos réels...');
  const { artists, companies } = await loadRealAssets();
  console.log(
    `Visuels chargés : ${artists.filter((a) => a.portraitDataUri).length}/${artists.length} artistes, ${companies.filter((c) => c.logoDataUri).length}/${companies.length} entreprises.`
  );

  console.log('2/5 Téléchargement musique de fond (Himra & AsapJo / Weezy)...');
  const musicLabels = await buildHimraAsapjoWeezyMusicBed(BEAT_WAV);
  console.log('Musique de fond prête :', musicLabels.join(' | '));

  console.log('3/5 Génération de la voix off féminine (sans citation des noms, ouverture mondiale)...');
  await generateFemaleVoiceover(VOICE_RAW_WAV);
  const voiceDuration = getAudioDurationSec(VOICE_RAW_WAV);
  console.log(`Voix off générée (${voiceDuration.toFixed(2)}s).`);

  // Normalize voice first, then duck low-volume background music cleanly beneath voiceover
  const tempoFactor = voiceDuration > 87.5 ? Math.min(1.35, voiceDuration / 86.0) : 1.0;
  const voicePreFilter =
    tempoFactor > 1.01
      ? `atempo=${tempoFactor.toFixed(3)},adelay=500|500,apad=whole_dur=${DURATION_SEC},loudnorm=I=-16:TP=-1.5:LRA=11`
      : `adelay=500|500,apad=whole_dur=${DURATION_SEC},loudnorm=I=-16:TP=-1.5:LRA=11`;

  execFileSync('ffmpeg', [
    '-y',
    '-i',
    VOICE_RAW_WAV,
    '-af',
    voicePreFilter,
    '-ar',
    '44100',
    '-ac',
    '2',
    '-t',
    String(DURATION_SEC),
    VOICE_NORM_WAV,
  ]);

  execFileSync('ffmpeg', [
    '-y',
    '-i',
    VOICE_NORM_WAV,
    '-i',
    BEAT_WAV,
    '-filter_complex',
    `[0:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,asplit=2[vmain][vkey];` +
      `[1:a]loudnorm=I=-18:TP=-2.0,lowpass=f=4500,volume=0.14,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[blow];` +
      `[blow][vkey]sidechaincompress=threshold=0.025:ratio=4:attack=30:release=350,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[bduck];` +
      `[vmain][bduck]amix=inputs=2:duration=first:normalize=0[out]`,
    '-map',
    '[out]',
    '-ar',
    '44100',
    '-ac',
    '2',
    '-t',
    String(DURATION_SEC),
    MIXED_AUDIO_WAV,
  ]);

  console.log(`4/5 Rendu des ${TOTAL_FRAMES} images HD iPhone (${FPS} fps · 90s)...`);
  for (let i = 0; i < TOTAL_FRAMES; i++) {
    const svg = renderFrameSvg(i, artists, companies);
    const filename = `frame_${String(i).padStart(4, '0')}.svg`;
    fs.writeFileSync(path.join(WORK_DIR, filename), svg);
  }

  console.log('5/5 Encodage vidéo HD MP4 (H.264 + AAC 1m30s)...');
  execFileSync('ffmpeg', [
    '-y',
    '-framerate',
    String(FPS),
    '-i',
    path.join(WORK_DIR, 'frame_%04d.svg'),
    '-i',
    MIXED_AUDIO_WAV,
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '21',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-shortest',
    '-t',
    String(DURATION_SEC),
    '-movflags',
    '+faststart',
    FINAL_MP4,
  ]);

  fs.rmSync(WORK_DIR, { recursive: true, force: true });
  fs.rmSync(VOICE_RAW_WAV, { force: true });
  fs.rmSync(VOICE_NORM_WAV, { force: true });
  fs.rmSync(BEAT_WAV, { force: true });
  fs.rmSync(MIXED_AUDIO_WAV, { force: true });

  const stat = fs.statSync(FINAL_MP4);
  const finalDur = getAudioDurationSec(FINAL_MP4);
  console.log(
    `Succès ! Vidéo iPhone 90s prête : ${FINAL_MP4} (${(stat.size / (1024 * 1024)).toFixed(2)} Mo · ${finalDur.toFixed(2)}s)`
  );
}

main().catch((err) => {
  console.error('Erreur génération vidéo :', err);
  process.exit(1);
});
