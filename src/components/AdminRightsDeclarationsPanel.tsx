import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { Check, Copy, Download, ExternalLink, FileCode2, Paperclip, RefreshCw, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { db, formatShortDate } from '../lib/firebase';
import {
  MANDATORY_GUARANTEE_KEYS,
  MANDATORY_GUARANTEE_LABELS,
  PYRAMIDE_RIGHTS_DECLARATION_SCHEMA,
} from '../shared/rightsDeclarationSchema';
import type { ArtistPage, RightsDeclarationRecord, RightsDeclarationStatus } from '../types/pyramide';

interface AdminRightsDeclarationsPanelProps {
  artists: ArtistPage[];
}

const STATUS_STYLE: Record<RightsDeclarationStatus, { label: string; cls: string }> = {
  pending_review: {
    label: 'En attente',
    cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  approved: {
    label: 'Approuvé',
    cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  suspended_dispute: {
    label: 'Litige · Fonds gelés',
    cls: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
  },
  rejected: {
    label: 'Rejeté',
    cls: 'bg-stone-500/15 text-stone-600 dark:text-stone-300 border-stone-500/30',
  },
};

export const AdminRightsDeclarationsPanel: React.FC<AdminRightsDeclarationsPanelProps> = ({
  artists,
}) => {
  const [items, setItems] = useState<RightsDeclarationRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [featProofs, setFeatProofs] = useState<Array<{
    id: string;
    artistId: string;
    artistName: string;
    projectTitle: string;
    featuredArtistName: string;
    note?: string;
    fileName: string;
    fileUrl: string;
    status: 'pending' | 'verified' | 'rejected';
  }>>([]);

  const loadAll = useCallback(async () => {
    if (artists.length === 0) {
      setItems([]);
      return;
    }
    setLoading(true);
    try {
      const targetArtists = artists.slice(0, 30);
      const snaps = await Promise.all(
        targetArtists.map((a) =>
          getDocs(query(collection(db, 'artistPages', a.id, 'rightsDeclarations'), limit(10)))
            .then((s) =>
              s.docs.map((d) => ({
                ...(d.data() as RightsDeclarationRecord),
                id: d.id,
                artistId: a.id,
                artistName: a.stageName,
              }))
            )
            .catch(() => [] as RightsDeclarationRecord[])
        )
      );
      const flat = snaps
        .flat()
        .sort((a, b) => String(b.submitted_at || '').localeCompare(String(a.submitted_at || '')));
      setItems(flat);
      const proofSnaps = await Promise.all(
        targetArtists.map((a) =>
          getDocs(query(collection(db, 'artistPages', a.id, 'featuringProofs'), limit(10)))
            .then((s) =>
              s.docs.map((d) => ({
                ...(d.data() as {
                  projectTitle: string;
                  featuredArtistName: string;
                  note?: string;
                  fileName: string;
                  fileUrl: string;
                  status: 'pending' | 'verified' | 'rejected';
                }),
                id: d.id,
                artistId: a.id,
                artistName: a.stageName,
              }))
            )
            .catch(() => [])
        )
      );
      setFeatProofs(proofSnaps.flat());
    } finally {
      setLoading(false);
    }
  }, [artists]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleDecision = async (
    rec: RightsDeclarationRecord,
    nextStatus: RightsDeclarationStatus
  ) => {
    setBusyId(rec.id);
    setNotice(null);
    try {
      const nowIso = new Date().toISOString();
      await updateDoc(doc(db, 'artistPages', rec.artistId, 'rightsDeclarations', rec.id), {
        status: nextStatus,
        'signatures.reviewer_name': 'Mamadou SY',
        'signatures.reviewer_role': 'Fondateur — PDG (027PYB0001)',
        'signatures.reviewer_approved_at': nowIso,
        'dispute_protocol.funds_frozen': nextStatus === 'suspended_dispute',
        'dispute_protocol.active_claim': nextStatus === 'suspended_dispute',
        updatedAt: serverTimestamp(),
      });
      setItems((prev) =>
        prev.map((x) =>
          x.id === rec.id && x.artistId === rec.artistId
            ? {
                ...x,
                status: nextStatus,
                dispute_protocol: {
                  ...x.dispute_protocol,
                  funds_frozen: nextStatus === 'suspended_dispute',
                  active_claim: nextStatus === 'suspended_dispute',
                },
                signatures: {
                  ...x.signatures,
                  reviewer_name: 'Mamadou SY',
                  reviewer_role: 'Fondateur — PDG (027PYB0001)',
                  reviewer_approved_at: nowIso,
                },
              }
            : x
        )
      );
      setNotice(`Dossier ${rec.dossier_ref} mis à jour : ${STATUS_STYLE[nextStatus].label}.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Erreur lors de la mise à jour du dossier.');
    } finally {
      setBusyId(null);
    }
  };

  const copyJson = async (key: string, data: unknown) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setNotice('Impossible de copier automatiquement.');
    }
  };

  const downloadSchema = () => {
    const blob = new Blob([JSON.stringify(PYRAMIDE_RIGHTS_DECLARATION_SCHEMA, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'PyramideRightsDeclaration.schema.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-2xl border border-[#FF6600]/35 bg-white dark:bg-stone-900 p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#FF6600]/15 text-[#FF6600] flex items-center justify-center">
            <FileCode2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold">
              Déclarations de droits artistes (JSON · {items.length})
            </h3>
            <p className="text-[11px] text-stone-500">
              Label (25/40/10/5/5/15) & Indépendant (40/10/20/10/20) · Frais d’agrégation -1,5% chez la production.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={downloadSchema}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#A67B5B]/40 text-[#A67B5B] px-3 py-1.5 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Schéma 2020-12</span>
          </button>
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 dark:border-stone-700 px-3 py-1.5 text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {loading && items.length === 0 ? (
        <p className="text-xs text-stone-500">Chargement des déclarations...</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-stone-500">
          Aucune déclaration de droits JSON soumise par les artistes pour le moment.
        </p>
      ) : (
        <div className="space-y-3">
          {items.map((rec) => {
            const st = STATUS_STYLE[rec.status] || STATUS_STYLE.pending_review;
            const busy = busyId === rec.id;
            return (
              <div
                key={`${rec.artistId}_${rec.id}`}
                className="rounded-xl border border-stone-200 dark:border-stone-800 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-xs">{rec.dossier_ref}</span>
                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${st.cls}`}>
                      {st.label}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#FF6600]/10 text-[#FF6600] text-[10px] font-bold">
                      {rec.artist_regime === 'label' ? 'Artiste de Label' : 'Artiste Indépendant'}
                    </span>
                  </div>
                  <span className="text-[11px] text-stone-500">
                    {formatShortDate(rec.submitted_at)}
                  </span>
                </div>
                <div className="text-xs text-stone-600 dark:text-stone-300 space-y-0.5">
                  <p>
                    <strong>{rec.artistName || rec.declarant?.stage_or_company_name}</strong> ·{' '}
                    Œuvre : <strong>{rec.work?.title}</strong> ({rec.work?.format}) · Prix :{' '}
                    <span className="font-mono">{rec.splits?.unit_price_xof ?? 0} FCFA</span>
                  </p>
                  <p className="text-[11px] text-stone-500">
                    Déclarant : {rec.declarant?.legal_name} ({rec.declarant?.id_type}: {rec.declarant?.id_number}) ·
                    Versement : {rec.declarant?.payout_account?.method} / {rec.declarant?.payout_account?.identifier}
                  </p>
                  <p className="text-[11px] font-mono text-stone-500">
                    Parts :{' '}
                    {(rec.splits?.beneficiaries || [])
                      .map((b) => `${b.role}:${b.share_pct}%`)
                      .join(' · ')}{' '}
                    · Agrég. -{rec.splits?.aggregation_fee_pct ?? 1.5}% (prod)
                  </p>
                  {(() => {
                    const filesMap = rec.rights_guarantees?.guarantee_proof_files;
                    const attached = filesMap
                      ? MANDATORY_GUARANTEE_KEYS.map((key) => ({ key, file: filesMap[key] })).filter(
                          (entry) => Boolean(entry.file?.url)
                        )
                      : [];
                    if (attached.length > 0) {
                      return (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-[10px] font-bold text-stone-500">
                            Justificatifs ({attached.length}/6) :
                          </span>
                          {attached.map(({ key, file }) => (
                            <a
                              key={key}
                              href={file!.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline"
                            >
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                              <span>{MANDATORY_GUARANTEE_LABELS[key]}</span>
                            </a>
                          ))}
                        </div>
                      );
                    }
                    if (rec.rights_guarantees?.guarantees_proof_file?.url) {
                      return (
                        <div className="pt-1">
                          <a
                            href={rec.rights_guarantees.guarantees_proof_file.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>{rec.rights_guarantees.guarantees_proof_file.name}</span>
                          </a>
                        </div>
                      );
                    }
                    return null;
                  })()}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDecision(rec, 'approved')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-50"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Approuver</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDecision(rec, 'suspended_dispute')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold disabled:opacity-50"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Geler (litige)</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDecision(rec, 'rejected')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 text-[11px] font-semibold disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Rejeter</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => copyJson(`${rec.artistId}_${rec.id}`, rec)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-[11px] font-semibold"
                  >
                    {copiedId === `${rec.artistId}_${rec.id}` ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copier JSON</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Preuves de répartition Featuring reçues en direct */}
      <div className="pt-4 border-t border-stone-200 dark:border-stone-800 space-y-2.5">
        <div className="flex items-center gap-2">
          <Paperclip className="w-4 h-4 text-emerald-600" />
          <h4 className="text-sm font-bold">
            Preuves de répartition Featuring reçues ({featProofs.length})
          </h4>
        </div>
        {featProofs.length === 0 ? (
          <p className="text-xs text-stone-500">Aucun justificatif de featuring envoyé pour le moment.</p>
        ) : (
          <div className="space-y-2">
            {featProofs.map((fp) => (
              <div
                key={`${fp.artistId}_${fp.id}`}
                className="rounded-xl border border-stone-200 dark:border-stone-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold">
                    {fp.artistName} → Featuring {fp.featuredArtistName} · {fp.projectTitle}
                  </p>
                  {fp.note && <p className="text-[11px] text-stone-500">{fp.note}</p>}
                  <a
                    href={fp.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF6600] hover:underline mt-0.5"
                  >
                    <ExternalLink className="w-3 h-3" />
                    {fp.fileName}
                  </a>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await updateDoc(doc(db, 'artistPages', fp.artistId, 'featuringProofs', fp.id), {
                        status: 'verified',
                      });
                      setFeatProofs((prev) =>
                        prev.map((x) => (x.id === fp.id ? { ...x, status: 'verified' } : x))
                      );
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                      fp.status === 'verified'
                        ? 'bg-emerald-600 text-white'
                        : 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    Vérifié
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await updateDoc(doc(db, 'artistPages', fp.artistId, 'featuringProofs', fp.id), {
                        status: 'rejected',
                      });
                      setFeatProofs((prev) =>
                        prev.map((x) => (x.id === fp.id ? { ...x, status: 'rejected' } : x))
                      );
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                      fp.status === 'rejected'
                        ? 'bg-red-600 text-white'
                        : 'border border-red-400/40 text-red-600 dark:text-red-300'
                    }`}
                  >
                    Refuser
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
