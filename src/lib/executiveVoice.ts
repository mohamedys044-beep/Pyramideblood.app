import type { ExecutiveMemberId } from '../types/pyramide';

export interface ExecutiveVoiceMeta {
  memberId: ExecutiveMemberId;
  label: string;
  accentLabel: string;
  gender: 'male' | 'female';
  fallbackPitch: number;
  fallbackRate: number;
  samplePhrase: string;
}

export const EXECUTIVE_VOICE_PROFILES: Record<ExecutiveMemberId, ExecutiveVoiceMeta> = {
  pdg_mamadou_sy: {
    memberId: 'pdg_mamadou_sy',
    label: 'Baryton exécutif · Posé & leader',
    accentLabel: 'Homme · Français accent ivoirien',
    gender: 'male',
    fallbackPitch: 0.9,
    fallbackRate: 0.98,
    samplePhrase:
      "Tout est prêt pour démarrer cette réunion. Faisons un point clair et rapide sur nos priorités de la semaine.",
  },
  assistante_ayra: {
    memberId: 'assistante_ayra',
    label: 'Voix jeune féminine · Claire & polie',
    accentLabel: 'Femme · Français accent ivoirien',
    gender: 'female',
    fallbackPitch: 1.18,
    fallbackRate: 1.02,
    samplePhrase:
      "Bonjour Monsieur le Fondateur. L'ordre du jour est préparé et j'ai regroupé les dossiers urgents en attente.",
  },
  sg_veronique: {
    memberId: 'sg_veronique',
    label: 'Voix masculine posée · Institutionnelle',
    accentLabel: 'Homme · Français accent ivoirien',
    gender: 'male',
    fallbackPitch: 0.88,
    fallbackRate: 0.96,
    samplePhrase:
      "Bonjour à toute l'équipe. Je note chaque décision pour établir un procès-verbal clair et précis dès la fin de séance.",
  },
  dgf_marcel: {
    memberId: 'dgf_marcel',
    label: 'Voix masculine calme · Sérieuse & précise',
    accentLabel: 'Homme · Français accent ivoirien',
    gender: 'male',
    fallbackPitch: 0.84,
    fallbackRate: 0.95,
    samplePhrase:
      "Les comptes sont équilibrés et la répartition des ventes Boutique est à jour, frais d'agrégation bien déduits.",
  },
  dd_samira: {
    memberId: 'dd_samira',
    label: 'Jeune voix masculine · Dynamique & vive',
    accentLabel: 'Homme · Français accent ivoirien',
    gender: 'male',
    fallbackPitch: 1.0,
    fallbackRate: 1.04,
    samplePhrase:
      "Les indicateurs de croissance progressent bien cette semaine, et nos campagnes d'ouverture sont prêtes à partir.",
  },
  drc_jacques: {
    memberId: 'drc_jacques',
    label: 'Voix féminine élégante · Médias & PR',
    accentLabel: 'Femme · Français de France',
    gender: 'female',
    fallbackPitch: 1.04,
    fallbackRate: 0.99,
    samplePhrase:
      "Bonjour à tous. La grille Radio PY et nos visuels d'ouverture sont calés pour offrir une très belle présentation.",
  },
  dds_fabrice: {
    memberId: 'dds_fabrice',
    label: 'Voix masculine nette · Analytique & posée',
    accentLabel: 'Homme · Français accent américain léger',
    gender: 'male',
    fallbackPitch: 0.92,
    fallbackRate: 1.0,
    samplePhrase:
      "Tous les services sont stables, les sauvegardes tournent normalement et les accès restent bien sécurisés.",
  },
  rh_mickael: {
    memberId: 'rh_mickael',
    label: 'Voix masculine chaleureuse · DRH posé',
    accentLabel: 'Homme · Français accent malien',
    gender: 'male',
    fallbackPitch: 0.82,
    fallbackRate: 0.94,
    samplePhrase:
      "Bonjour à chacun. Les équipes sont bien coordonnées et le suivi des postes et contrats avance dans le calme.",
  },
};

const audioCache = new Map<string, string>();
const inFlightCache = new Map<string, Promise<{ url: string; source: 'neural' } | null>>();
let activeAudioEl: HTMLAudioElement | null = null;
let activeUtteranceRef: SpeechSynthesisUtterance | null = null;
let activeSpeechToken = 0;

export function pickDistinctBrowserVoice(memberId: ExecutiveMemberId): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const frVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('fr'));
  if (frVoices.length === 0) return null;

  const meta = EXECUTIVE_VOICE_PROFILES[memberId];
  const femaleHints = [
    'female',
    'femme',
    'amelie',
    'amélie',
    'audrey',
    'aurelie',
    'aurélie',
    'celine',
    'céline',
    'claire',
    'denise',
    'hortense',
    'julie',
    'marie',
    'sylvie',
    'virginie',
    'lea',
    'léa',
    'vivienne',
    'coralie',
  ];
  const maleHints = [
    'male',
    'homme',
    'alain',
    'bernard',
    'claude',
    'daniel',
    'guillaume',
    'henri',
    'jacques',
    'louis',
    'mathieu',
    'nicolas',
    'paul',
    'pierre',
    'thomas',
    'remy',
    'rémy',
    'antoine',
  ];

  const matchList = frVoices.filter((v) => {
    const n = v.name.toLowerCase();
    return meta.gender === 'female'
      ? femaleHints.some((h) => n.includes(h))
      : maleHints.some((h) => n.includes(h));
  });

  const pool = matchList.length > 0 ? matchList : frVoices;
  const order: ExecutiveMemberId[] = [
    'pdg_mamadou_sy',
    'assistante_ayra',
    'sg_veronique',
    'dgf_marcel',
    'dd_samira',
    'drc_jacques',
    'dds_fabrice',
    'rh_mickael',
  ];
  const idx = Math.max(0, order.indexOf(memberId));
  return pool[idx % pool.length];
}

export function cleanSpeechText(text: string): string {
  return text
    .replace(/[•*#`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 780);
}

export async function fetchExecutiveVoiceUrl(
  memberId: ExecutiveMemberId,
  text: string
): Promise<{ url: string; source: 'neural' } | null> {
  const cleanText = cleanSpeechText(text);
  if (!cleanText) return null;
  const cacheKey = `${memberId}::${cleanText}`;

  const cached = audioCache.get(cacheKey);
  if (cached) return { url: cached, source: 'neural' };

  const existing = inFlightCache.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<{ url: string; source: 'neural' } | null> => {
    try {
      const resp = await fetch('/api/ai/executive-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId, text: cleanText }),
      });
      if (!resp.ok) return null;
      const data = (await resp.json()) as { audioBase64?: string | null; mimeType?: string | null };
      if (!data.audioBase64) return null;
      const mime = data.mimeType || 'audio/wav';
      const dataUrl = `data:${mime};base64,${data.audioBase64}`;
      if (audioCache.size > 50) {
        const firstKey = audioCache.keys().next().value;
        if (firstKey) audioCache.delete(firstKey);
      }
      audioCache.set(cacheKey, dataUrl);
      return { url: dataUrl, source: 'neural' };
    } catch {
      return null;
    } finally {
      inFlightCache.delete(cacheKey);
    }
  })();

  inFlightCache.set(cacheKey, task);
  return task;
}

export function registerActiveExecutiveAudio(audio: HTMLAudioElement | null): void {
  if (activeAudioEl && activeAudioEl !== audio) {
    try {
      activeAudioEl.pause();
    } catch {
      // ignore
    }
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  activeUtteranceRef = null;
  activeAudioEl = audio;
}

export function stopExecutiveSpeech(): void {
  activeSpeechToken += 1;
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }
  activeUtteranceRef = null;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export async function speakExecutiveText(options: {
  memberId: ExecutiveMemberId;
  text: string;
  onStart?: (source: 'neural' | 'browser') => void;
  onEnd?: () => void;
}): Promise<void> {
  const { memberId, text, onStart, onEnd } = options;
  const cleanText = cleanSpeechText(text);
  if (!cleanText) {
    onEnd?.();
    return;
  }

  stopExecutiveSpeech();
  const token = activeSpeechToken;

  const playDataUrl = (dataUrl: string) =>
    new Promise<boolean>((resolve) => {
      if (token !== activeSpeechToken) {
        resolve(true);
        return;
      }
      const audio = new Audio(dataUrl);
      activeAudioEl = audio;
      audio.onplay = () => {
        if (token === activeSpeechToken) onStart?.('neural');
      };
      audio.onended = () => {
        if (activeAudioEl === audio) activeAudioEl = null;
        resolve(true);
      };
      audio.onerror = () => {
        if (activeAudioEl === audio) activeAudioEl = null;
        resolve(false);
      };
      audio.play().catch(() => {
        if (activeAudioEl === audio) activeAudioEl = null;
        resolve(false);
      });
    });

  const voiceData = await fetchExecutiveVoiceUrl(memberId, cleanText);
  if (voiceData && token === activeSpeechToken) {
    const ok = await playDataUrl(voiceData.url);
    if (ok) {
      if (token === activeSpeechToken) onEnd?.();
      return;
    }
  }

  if (token !== activeSpeechToken) return;

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      const meta = EXECUTIVE_VOICE_PROFILES[memberId];
      const utter = new SpeechSynthesisUtterance(cleanText);
      activeUtteranceRef = utter;
      utter.lang = 'fr-FR';
      const voice = pickDistinctBrowserVoice(memberId);
      if (voice) utter.voice = voice;
      utter.pitch = meta.fallbackPitch;
      utter.rate = meta.fallbackRate;
      onStart?.('browser');
      await new Promise<void>((resolve) => {
        utter.onend = () => {
          if (activeUtteranceRef === utter) activeUtteranceRef = null;
          resolve();
        };
        utter.onerror = () => {
          if (activeUtteranceRef === utter) activeUtteranceRef = null;
          resolve();
        };
        window.speechSynthesis.speak(utter);
      });
      if (token === activeSpeechToken) onEnd?.();
      return;
    } catch {
      activeUtteranceRef = null;
    }
  }

  if (token === activeSpeechToken) onEnd?.();
}
