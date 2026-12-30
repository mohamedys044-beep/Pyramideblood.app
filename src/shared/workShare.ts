import type { WorkType } from '../types/pyramide';

export interface ShareableWorkSummary {
  id: string;
  title: string;
  artistName: string;
  workType: WorkType;
  priceFcfa: number;
  projectName?: string;
}

const WORK_TYPE_LABELS: Record<WorkType, string> = {
  single: 'Single',
  mixtape: 'Mix Projet',
  album: 'Album',
  clip: 'Clip officiel',
};

export function getWorkTypeShareLabel(workType: WorkType): string {
  return WORK_TYPE_LABELS[workType] || 'Œuvre';
}

export function buildWorkShareUrl(origin: string, workId: string): string {
  const safeId = String(workId || '').trim();
  const rawOrigin = String(origin || '').trim() || 'https://pyramideblood.com';
  const cleanOrigin = rawOrigin.replace(/\/+$/, '');
  if (!safeId) return `${cleanOrigin}/#discotheque`;
  return `${cleanOrigin}/#discotheque?work=${encodeURIComponent(safeId)}`;
}

export function extractWorkIdFromHash(hash: string): string | null {
  const normalized = String(hash || '').replace(/^#/, '').trim();
  if (!normalized) return null;
  const [routePart, queryPart] = normalized.split('?');
  if (routePart !== 'discotheque' || !queryPart) return null;
  try {
    const params = new URLSearchParams(queryPart);
    const workId = params.get('work')?.trim() || '';
    if (!workId || workId.length > 128) return null;
    if (!/^[a-zA-Z0-9_\-]+$/.test(workId)) return null;
    return workId;
  } catch {
    return null;
  }
}

export function isBoutiqueHash(hash: string): boolean {
  const normalized = String(hash || '').replace(/^#/, '').trim();
  return normalized === 'discotheque' || normalized.startsWith('discotheque?');
}

export function buildWorkShareMessage(
  work: ShareableWorkSummary,
  formattedPrice: string,
  shareUrl: string,
  appName = 'Pyramide'
): string {
  const typeLabel = getWorkTypeShareLabel(work.workType);
  const projectSuffix =
    work.projectName && work.projectName !== work.title ? ` (${work.projectName})` : '';
  return [
    `Découvre « ${work.title} »${projectSuffix} de ${work.artistName}`,
    `${typeLabel} · ${formattedPrice} sur ${appName}`,
    `Écoute un extrait ou soutiens l’artiste ici : ${shareUrl}`,
  ].join('\n');
}

export function buildWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(String(message || '').trim())}`;
}
