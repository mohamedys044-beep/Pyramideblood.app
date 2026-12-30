export type AudioAdStyleId = 'hip_hop' | 'drill' | 'rap';

export interface AudioAdSpotDefinition {
  id: AudioAdStyleId;
  styleLabel: string;
  badgeColor: string;
  title: string;
  durationSec: number;
  fileName: string;
  voiceName: 'Kore' | 'Zephyr';
  voiceStylePrompt: string;
  scriptText: string;
  instrumentalPrompt: string;
  bpmHint: number;
}

export interface AudioAdSpotStatus extends AudioAdSpotDefinition {
  ready: boolean;
  audioUrl: string;
  downloadUrl: string;
  sizeBytes: number;
  generatedAt: string | null;
  version: number;
}

export const AUDIO_AD_TRIGGER_INTERVAL = 3;
export const AUDIO_AD_DURATION_SEC = 20;

export const PYRAMIDE_AUDIO_AD_SPOTS: AudioAdSpotDefinition[] = [
  {
    id: 'hip_hop',
    styleLabel: 'Hip-Hop',
    badgeColor: '#FF6600',
    title: 'Spot Pyramide · Hip-Hop Urbain (20s)',
    durationSec: AUDIO_AD_DURATION_SEC,
    fileName: 'pyramide_pub_20s_hip_hop.mp3',
    voiceName: 'Kore',
    voiceStylePrompt:
      "Jeune femme ivoirienne urbaine d'Abidjan, voix chaleureuse, souriante et dynamique avec un accent ivoirien naturel authentique, débit rythmé radiophonique hip-hop, diction française très claire et assurée, durée environ 17 secondes.",
    scriptText:
      "Eh la famille ! Sur Pyramide, tes sons, mixtapes et clips jouent même sans connexion dans ta Galerie PY, avec deux giga offerts ! Tu soutiens directement tes vrais artistes. Tu veux couper les pubs ? Prends ton Pass PUB : 25 francs sept jours, 50 francs vingt jours ou 75 francs trente jours. C'est sur Pyramide qu'on voit les vrais fans !",
    instrumentalPrompt:
      'Purely instrumental modern West African Hip-Hop beat, warm punchy kick drum, crisp boom-bap snare, smooth soulful Rhodes chords, subtle Afrobeat percussion, warm deep sub-bass groove, 94 BPM, clean studio mix leaving space for a spoken voiceover, NO vocals, NO singing, NO rap, NO spoken words.',
    bpmHint: 94,
  },
  {
    id: 'drill',
    styleLabel: 'Drill',
    badgeColor: '#10B981',
    title: 'Spot Pyramide · Drill Abidjan (20s)',
    durationSec: AUDIO_AD_DURATION_SEC,
    fileName: 'pyramide_pub_20s_drill.mp3',
    voiceName: 'Zephyr',
    voiceStylePrompt:
      "Jeune femme ivoirienne stylée et percutante d'Abidjan, voix urbaine confiante avec accent ivoirien authentique, énergie street moderne posée sur un beat Drill, diction nette sur les prix et le nom Pyramide, durée environ 17 secondes.",
    scriptText:
      "Yo la mif ! Tu veux les nouveautés, clips HD et albums direct en Boutique, payés en sécurité et gardés hors-ligne dans ta Galerie PY ? C'est sur Pyramide ! Zéro prise de tête avec le Pass PUB : 25 francs pour sept jours, 50 francs vingt jours ou 75 francs trente jours. Pyramide, soutenons au max nos artistes !",
    instrumentalPrompt:
      'Purely instrumental hard UK/Abidjan Drill beat, sliding deep 808 bass glides, crisp syncopated hi-hats, dark cinematic piano stabs, tight punchy snare, 140 BPM, modern studio production with room in the midrange for a commercial voiceover, NO vocals, NO ad-libs, NO singing, NO spoken words.',
    bpmHint: 140,
  },
  {
    id: 'rap',
    styleLabel: 'Rap',
    badgeColor: '#A67B5B',
    title: 'Spot Pyramide · Rap Ivoire (20s)',
    durationSec: AUDIO_AD_DURATION_SEC,
    fileName: 'pyramide_pub_20s_rap.mp3',
    voiceName: 'Kore',
    voiceStylePrompt:
      "Jeune femme ivoirienne charismatique et enthousiaste d'Abidjan, accent ivoirien naturel urbain, ton rap commercial énergique et complice, articulant clairement Pyramide et les tarifs du Pass PUB, durée environ 17 secondes.",
    scriptText:
      "Djoula, Abidjan, partout en Afrique : télécharge tes hits sur Pyramide et écoute même sans wifi, écran éteint dans la poche ! Soutiens les vrais talents avec deux giga offerts. Envie de zéro pub ? Active ton Pass PUB dès 25 francs sept jours, 50 francs vingt jours ou 75 francs trente jours. C'est sur Pyramide qu'on voit les vrais fans !",
    instrumentalPrompt:
      'Purely instrumental energetic Afro-Rap trap beat, crisp rolling hi-hats, tight clapping snare, punchy 808 bass, catchy bright brassy synth riff, subtle African shaker rhythm, 118 BPM, radio-ready clean studio mix leaving headroom for voiceover, NO vocals, NO singing, NO rap, NO spoken words.',
    bpmHint: 118,
  },
];

export const AUDIO_AD_STYLE_MAP: Record<AudioAdStyleId, AudioAdSpotDefinition> = {
  hip_hop: PYRAMIDE_AUDIO_AD_SPOTS[0],
  drill: PYRAMIDE_AUDIO_AD_SPOTS[1],
  rap: PYRAMIDE_AUDIO_AD_SPOTS[2],
};

export function isValidAudioAdStyle(value: unknown): value is AudioAdStyleId {
  return value === 'hip_hop' || value === 'drill' || value === 'rap';
}
