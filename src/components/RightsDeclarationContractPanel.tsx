import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSignature,
  FileUp,
  Paperclip,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import { db, formatShortDate, handleFirestoreError, OperationType } from '../lib/firebase';
import { uploadLocalMediaFile, type UploadStage } from '../lib/mediaUpload';
import {
  INDEPENDENT_SPLIT_RULES,
  LABEL_SPLIT_RULES,
  computeArtistRegimeSplits,
} from '../shared/pyramideLogic';
import {
  BENEFICIARY_ROLE_LABELS,
  MANDATORY_GUARANTEE_KEYS,
  buildDefaultRightsDeclaration,
  generateBeneficiariesForRegime,
  validateRightsDeclaration,
} from '../shared/rightsDeclarationSchema';
import type {
  ArtistDistributionRegime,
  ArtistPage,
  MandatoryGuaranteeKey,
  PyramideRightsDeclaration,
  RightsDeclarationBeneficiary,
  RightsDeclarationRecord,
  RightsDeclarationStatus,
} from '../types/pyramide';

interface RightsDeclarationContractPanelProps {
  artist: ArtistPage;
  ownerUid: string;
  isAdmin?: boolean;
  onArtistRegimeSaved?: () => Promise<void> | void;
  forceOpen?: boolean;
  requiredMode?: boolean;
  submitLabel?: string;
  embedded?: boolean;
  controlledDraft?: PyramideRightsDeclaration;
  onControlledDraftChange?: React.Dispatch<React.SetStateAction<PyramideRightsDeclaration>>;
}

const ContractFormContainer: React.FC<{
  embedded: boolean;
  onSubmit: (e: React.FormEvent) => void;
  children: React.ReactNode;
}> = ({ embedded, onSubmit, children }) =>
  embedded ? (
    <div className="space-y-6">{children}</div>
  ) : (
    <form onSubmit={onSubmit} className="space-y-6">
      {children}
    </form>
  );

const STATUS_META: Record<
  RightsDeclarationStatus,
  { label: string; badgeClass: string }
> = {
  pending_review: {
    label: 'En attente de revue',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  approved: {
    label: 'Approuvé',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  suspended_dispute: {
    label: 'Suspendu (litige · fonds gelés)',
    badgeClass: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
  },
  rejected: {
    label: 'Rejeté',
    badgeClass: 'bg-stone-500/15 text-stone-700 dark:text-stone-300 border-stone-500/30',
  },
};

const GUARANTEE_LABELS: Array<{
  key: MandatoryGuaranteeKey | 'sample_licenses_attached';
  label: string;
  optional?: boolean;
}> = [
  { key: 'master_rights_verified', label: 'Droits master (enregistrement) vérifiés et détenus.' },
  { key: 'composition_rights_verified', label: 'Droits de composition (paroles & musique) vérifiés.' },
  { key: 'no_unauthorized_samples', label: 'Aucun sample non autorisé présent dans les œuvres.' },
  { key: 'sample_licenses_attached', label: 'Licences de samples jointes (si applicable).', optional: true },
  { key: 'no_conflicting_exclusivity', label: 'Aucune exclusivité contradictoire en cours.' },
  { key: 'visuals_and_likeness_cleared', label: 'Visuels, pochettes et droits à l’image autorisés.' },
  { key: 'no_illegal_content', label: 'Aucun contenu illégal, diffamatoire ou haineux.' },
];

const DISTRIBUTION_MODES: Array<{
  id: PyramideRightsDeclaration['distribution_license']['modes'][number];
  label: string;
}> = [
  { id: 'unit_sale', label: 'Vente unitaire' },
  { id: 'subscription_streaming', label: 'Écoute / streaming' },
  { id: 'encrypted_offline_galerie_py', label: 'Hors-ligne chiffré Galerie PY' },
];

export const RightsDeclarationContractPanel: React.FC<RightsDeclarationContractPanelProps> = ({
  artist,
  ownerUid,
  isAdmin = false,
  onArtistRegimeSaved,
  forceOpen = false,
  requiredMode = false,
  submitLabel,
  embedded = false,
  controlledDraft,
  onControlledDraftChange,
}) => {
  const [open, setOpen] = useState(true);
  const isExpanded = Boolean(forceOpen || embedded || open);
  const [internalDraft, setInternalDraft] = useState<PyramideRightsDeclaration>(() =>
    buildDefaultRightsDeclaration(artist, artist.artistRegime || 'label')
  );
  const draft = controlledDraft ?? internalDraft;
  const setDraft = onControlledDraftChange ?? setInternalDraft;
  const [records, setRecords] = useState<RightsDeclarationRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // 1 fichier obligatoire (PDF ou image) par garantie (6 obligatoires)
  const [proofUploadingMap, setProofUploadingMap] = useState<Partial<Record<MandatoryGuaranteeKey, boolean>>>({});
  const [proofProgressMap, setProofProgressMap] = useState<Partial<Record<MandatoryGuaranteeKey, number>>>({});
  const [proofStageMap, setProofStageMap] = useState<Partial<Record<MandatoryGuaranteeKey, UploadStage | undefined>>>({});

  // Boîte d'envoi direct vers PY bLOOd (preuves de répartition Featuring)
  const [featProofs, setFeatProofs] = useState<Array<{
    id: string;
    projectTitle: string;
    featuredArtistName: string;
    note?: string;
    fileName: string;
    fileUrl: string;
    mimeType: string;
    sizeBytes: number;
    status: 'pending' | 'verified' | 'rejected';
    createdAt?: unknown;
  }>>([]);
  const [featProjectTitle, setFeatProjectTitle] = useState('');
  const [featArtistName, setFeatArtistName] = useState('');
  const [featNote, setFeatNote] = useState('');
  const [featFile, setFeatFile] = useState<File | null>(null);
  const [featUploading, setFeatUploading] = useState(false);
  const [featProgress, setFeatProgress] = useState(0);
  const [featStage, setFeatStage] = useState<UploadStage | undefined>(undefined);
  const [featFeedback, setFeatFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadDeclarations = useCallback(async () => {
    if (embedded || !artist.id) return;
    setLoading(true);
    try {
      const q = query(
        collection(db, 'artistPages', artist.id, 'rightsDeclarations'),
        limit(25)
      );
      const snap = await getDocs(q);
      const list = snap.docs
        .map((d) => ({ ...(d.data() as RightsDeclarationRecord), id: d.id }))
        .sort((a, b) => String(b.submitted_at || '').localeCompare(String(a.submitted_at || '')));
      setRecords(list);
      const proofSnap = await getDocs(
        query(collection(db, 'artistPages', artist.id, 'featuringProofs'), limit(20))
      ).catch(() => null);
      if (proofSnap) {
        setFeatProofs(
          proofSnap.docs.map((d) => ({
            ...(d.data() as {
              projectTitle: string;
              featuredArtistName: string;
              note?: string;
              fileName: string;
              fileUrl: string;
              mimeType: string;
              sizeBytes: number;
              status: 'pending' | 'verified' | 'rejected';
              createdAt?: unknown;
            }),
            id: d.id,
          }))
        );
      }
    } catch {
      // Silencieux tant que la page n'a pas encore de contrat
    } finally {
      setLoading(false);
    }
  }, [artist.id, embedded]);

  useEffect(() => {
    if (isExpanded && !embedded) {
      loadDeclarations();
    }
  }, [isExpanded, embedded, loadDeclarations]);

  const handleGuaranteeProofUpload = async (key: MandatoryGuaranteeKey, file: File | null) => {
    if (!file) return;
    const isValidType =
      file.type === 'application/pdf' ||
      file.type.startsWith('image/') ||
      /\.(pdf|png|jpe?g|webp|gif)$/i.test(file.name);
    if (!isValidType) {
      setFeedback({ type: 'err', text: 'Veuillez sélectionner un fichier PDF ou une image (PNG, JPG, WebP).' });
      return;
    }
    setProofUploadingMap((prev) => ({ ...prev, [key]: true }));
    setProofProgressMap((prev) => ({ ...prev, [key]: 1 }));
    setProofStageMap((prev) => ({ ...prev, [key]: 'uploading' }));
    setFeedback(null);
    try {
      const uploaded = await uploadLocalMediaFile(file, {
        fastUpload: true,
        onProgress: (pct, stage) => {
          setProofProgressMap((prev) => ({ ...prev, [key]: pct }));
          setProofStageMap((prev) => ({ ...prev, [key]: stage }));
        },
      });
      setDraft((prev) => ({
        ...prev,
        rights_guarantees: {
          ...prev.rights_guarantees,
          guarantee_proof_files: {
            ...(prev.rights_guarantees.guarantee_proof_files || {}),
            [key]: {
              name: file.name,
              url: uploaded.mediaUrl,
              mimeType: uploaded.mimeType || file.type || 'application/octet-stream',
              sizeBytes: uploaded.sizeBytes || file.size,
            },
          },
        },
      }));
      setFeedback({ type: 'ok', text: `Justificatif « ${file.name} » joint à la garantie.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Échec de l’importation du justificatif.',
      });
    } finally {
      setProofUploadingMap((prev) => ({ ...prev, [key]: false }));
      setProofStageMap((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const handleRemoveGuaranteeProof = (key: MandatoryGuaranteeKey) => {
    setDraft((prev) => {
      const nextFiles = { ...(prev.rights_guarantees.guarantee_proof_files || {}) };
      delete nextFiles[key];
      return {
        ...prev,
        rights_guarantees: {
          ...prev.rights_guarantees,
          guarantee_proof_files: nextFiles,
        },
      };
    });
  };

  const attachedGuaranteeFilesCount = useMemo(
    () =>
      MANDATORY_GUARANTEE_KEYS.filter(
        (key) => Boolean(draft.rights_guarantees.guarantee_proof_files?.[key]?.url)
      ).length,
    [draft.rights_guarantees.guarantee_proof_files]
  );

  const handleSendFeaturingProof = async () => {
    setFeatFeedback(null);
    if (!artist.id) return;
    if (!featProjectTitle.trim() || !featArtistName.trim()) {
      setFeatFeedback({
        type: 'err',
        text: 'Renseignez le titre du projet/titre et le nom de l’artiste en featuring.',
      });
      return;
    }
    if (!featFile) {
      setFeatFeedback({
        type: 'err',
        text: 'Joignez un justificatif (reçu Mobile Money, quittance ou PDF/image).',
      });
      return;
    }
    const isValidType =
      featFile.type === 'application/pdf' ||
      featFile.type.startsWith('image/') ||
      /\.(pdf|png|jpe?g|webp|gif)$/i.test(featFile.name);
    if (!isValidType) {
      setFeatFeedback({
        type: 'err',
        text: 'Format accepté uniquement : PDF ou image (PNG, JPG, WebP).',
      });
      return;
    }

    setFeatUploading(true);
    setFeatProgress(1);
    setFeatStage('uploading');
    try {
      const uploaded = await uploadLocalMediaFile(featFile, {
        fastUpload: true,
        onProgress: (pct, stage) => {
          setFeatProgress(pct);
          setFeatStage(stage);
        },
      });
      const proofId = `proof_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const payload = {
        id: proofId,
        artistId: artist.id,
        ownerId: ownerUid,
        artistName: (artist.stageName || 'Artiste').slice(0, 120),
        dossierRef: (draft.dossier_ref || artist.rightsDeclarationRef || '').slice(0, 80),
        projectTitle: featProjectTitle.trim().slice(0, 160),
        featuredArtistName: featArtistName.trim().slice(0, 160),
        note: featNote.trim().slice(0, 1000),
        fileName: featFile.name.slice(0, 200),
        fileUrl: uploaded.mediaUrl.slice(0, 1000),
        mimeType: (uploaded.mimeType || featFile.type || 'application/octet-stream').slice(0, 100),
        sizeBytes: uploaded.sizeBytes || featFile.size,
        status: 'pending' as const,
        createdAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'artistPages', artist.id, 'featuringProofs', proofId), payload);
      setFeatProofs((prev) => [{ ...payload, createdAt: new Date().toISOString() }, ...prev]);
      setFeatProjectTitle('');
      setFeatArtistName('');
      setFeatNote('');
      setFeatFile(null);
      setFeatFeedback({
        type: 'ok',
        text: 'Justificatif envoyé directement à la Direction PY bLOOd.',
      });
    } catch (err) {
      setFeatFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erreur lors de l’envoi vers PY bLOOd.',
      });
    } finally {
      setFeatUploading(false);
      setFeatStage(undefined);
    }
  };

  const splitSummary = useMemo(
    () =>
      computeArtistRegimeSplits({
        regime: draft.artist_regime,
        hasManager: draft.splits.has_manager,
        hasPublisher: draft.splits.has_publisher,
        hasFeaturing: draft.splits.has_featuring,
      }),
    [draft.artist_regime, draft.splits.has_manager, draft.splits.has_publisher, draft.splits.has_featuring]
  );

  const totalPct = useMemo(
    () =>
      draft.splits.beneficiaries.reduce((sum, b) => sum + (Number(b.share_pct) || 0), 0),
    [draft.splits.beneficiaries]
  );

  const syncBeneficiaries = (
    regime: ArtistDistributionRegime,
    hasManager: boolean,
    hasPublisher: boolean,
    hasFeaturing: boolean
  ) => {
    setDraft((prev) => ({
      ...prev,
      artist_regime: regime,
      declarant: {
        ...prev.declarant,
        role:
          regime === 'label'
            ? prev.declarant.role === 'independent_artist'
              ? 'producer_label'
              : prev.declarant.role
            : prev.declarant.role === 'producer_label'
              ? 'independent_artist'
              : prev.declarant.role,
      },
      splits: {
        ...prev.splits,
        artist_regime: regime,
        has_manager: hasManager,
        has_publisher: hasPublisher,
        has_featuring: hasFeaturing,
        aggregation_fee_pct: 1.5,
        aggregation_fee_bearer: 'production',
        beneficiaries: generateBeneficiariesForRegime({
          regime,
          hasManager,
          hasPublisher,
          hasFeaturing,
          artistName: artist.stageName,
          artistPayout: artist.artistTransactionNumber,
          productionName: artist.productionName,
          productionPayout: artist.productionTransactionNumber,
          existing: prev.splits.beneficiaries,
        }),
      },
    }));
  };

  const updateBeneficiary = (
    idx: number,
    patch: Partial<RightsDeclarationBeneficiary>
  ) => {
    setDraft((prev) => {
      const next = [...prev.splits.beneficiaries];
      next[idx] = { ...next[idx], ...patch };
      return {
        ...prev,
        splits: { ...prev.splits, beneficiaries: next },
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const nowIso = new Date().toISOString();
    const toValidate: PyramideRightsDeclaration = {
      ...draft,
      submitted_at: nowIso,
      status: isAdmin ? draft.status : 'pending_review',
      work: {
        ...draft.work,
        title: draft.work.title?.trim() || artist.stageName || 'Catalogue artiste',
      },
      signatures: {
        ...draft.signatures,
        declarant_certified: true,
        declarant_signed_at: nowIso,
      },
    };
    const errs = validateRightsDeclaration(toValidate);
    if (errs.length > 0) {
      setFeedback({ type: 'err', text: errs.join(' ') });
      return;
    }

    setSaving(true);
    try {
      const docId = toValidate.dossier_ref;
      await setDoc(doc(db, 'artistPages', artist.id, 'rightsDeclarations', docId), {
        ...toValidate,
        artistId: artist.id,
        ownerId: ownerUid,
        artistName: artist.stageName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const compatArtistShare = splitSummary.artistPct;
      const compatProdShare = Math.max(0, 100 - compatArtistShare);
      await updateDoc(doc(db, 'artistPages', artist.id), {
        artistRegime: toValidate.artist_regime,
        hasManager: toValidate.splits.has_manager,
        hasPublisher: toValidate.splits.has_publisher,
        hasFeaturing: toValidate.splits.has_featuring,
        splitBreakdown: splitSummary,
        artistSharePercent: compatArtistShare,
        productionSharePercent: compatProdShare,
        rightsDeclarationCompleted: true,
        rightsDeclarationRef: docId,
        copyrightContractAccepted: true,
        copyrightContractAcceptedAt: nowIso,
        copyrightContractSignature: toValidate.declarant.legal_name.trim(),
        copyrightIdType: toValidate.declarant.id_type,
        copyrightIdNumber: toValidate.declarant.id_number.trim(),
        updatedAt: serverTimestamp(),
      });

      setDraft(toValidate);
      setFeedback({
        type: 'ok',
        text: `Contrat d’adhésion ${docId} enregistré avec succès (${toValidate.artist_regime === 'label' ? 'Artiste de Label' : 'Artiste Indépendant'}).`,
      });
      await loadDeclarations();
      if (onArtistRegimeSaved) {
        await onArtistRegimeSaved();
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : "Erreur lors de l'enregistrement du contrat.",
      });
      handleFirestoreError(err, OperationType.WRITE, `artistPages/${artist.id}/rightsDeclarations`);
    } finally {
      setSaving(false);
    }
  };

  const toggleMode = (mode: PyramideRightsDeclaration['distribution_license']['modes'][number]) => {
    setDraft((prev) => {
      const exists = prev.distribution_license.modes.includes(mode);
      const next = exists
        ? prev.distribution_license.modes.filter((m) => m !== mode)
        : [...prev.distribution_license.modes, mode];
      if (next.length === 0) return prev;
      return {
        ...prev,
        distribution_license: { ...prev.distribution_license, modes: next },
      };
    });
  };

  const handleLoadRecord = (rec: RightsDeclarationRecord) => {
    const { id: _id, artistId: _aid, ownerId: _oid, artistName: _an, createdAt: _c, updatedAt: _u, ...decl } = rec;
    setDraft(decl as PyramideRightsDeclaration);
    setFeedback({ type: 'ok', text: `Dossier ${rec.dossier_ref} chargé.` });
  };

  return (
    <div
      className={`rounded-2xl border bg-white dark:bg-stone-900 overflow-hidden ${
        requiredMode
          ? 'border-amber-500/50 ring-1 ring-amber-500/20'
          : 'border-[#FF6600]/35'
      }`}
    >
      {forceOpen || embedded ? (
        <div className="w-full px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-left bg-amber-500/10 dark:bg-stone-950/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#FF6600]/15 text-[#FF6600] flex items-center justify-center shrink-0">
              <FileSignature className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                  Contrat d’adhésion et de droits d’auteur
                </h3>
                <span className="inline-flex items-center rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                  Obligatoire avant accès à la page
                </span>
              </div>
              <p className="text-[11px] text-stone-600 dark:text-stone-400 mt-0.5">
                Renseignez vos droits d’auteur, la répartition et les conditions juridiques pour rendre votre page éligible sur Pyramide.
              </p>
            </div>
          </div>
          {!embedded && (
            <button
              type="button"
              onClick={() => {
                setDraft(buildDefaultRightsDeclaration(artist, draft.artist_regime));
                setFeedback(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 dark:border-stone-700 px-3 py-1.5 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Réinitialiser</span>
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="w-full px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-left bg-orange-50/60 dark:bg-stone-950/60 hover:bg-orange-50 dark:hover:bg-stone-950 transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#FF6600]/15 text-[#FF6600] flex items-center justify-center shrink-0">
              <FileSignature className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Contrat d’adhésion et de droits d’auteur
              </h3>
              <p className="text-[11px] text-stone-600 dark:text-stone-400">
                Régime actuel :{' '}
                <strong className="text-[#FF6600]">
                  {(artist.artistRegime || 'label') === 'label' ? 'Artiste de Label' : 'Artiste Indépendant'}
                </strong>{' '}
                · Frais d’agrégation -1,5% chez la production
                {artist.rightsDeclarationRef ? ` · Réf. : ${artist.rightsDeclarationRef}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-lg border border-stone-300 dark:border-stone-700 px-3 py-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200">
              {isExpanded ? 'Masquer' : 'Ouvrir le contrat'}
            </span>
          </div>
        </button>
      )}

      {isExpanded && (
        <div className="p-5 sm:p-6 space-y-6 border-t border-stone-200 dark:border-stone-800">
          <ContractFormContainer embedded={embedded} onSubmit={handleSubmit}>
            {/* Identification du déclarant & régime */}
            <div className="rounded-xl border border-[#FF6600]/30 bg-orange-50/40 dark:bg-stone-950 p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Référence dossier *
                  </label>
                  <input
                    type="text"
                    required
                    value={draft.dossier_ref}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        dossier_ref: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''),
                      }))
                    }
                    placeholder="PY-2026-001"
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Régime de répartition des fonds *
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        syncBeneficiaries(
                          'label',
                          draft.splits.has_manager,
                          draft.splits.has_publisher,
                          draft.splits.has_featuring
                        )
                      }
                      className={`px-3 py-2 rounded-xl border text-left text-xs transition-colors ${
                        draft.artist_regime === 'label'
                          ? 'border-[#FF6600] bg-[#FF6600]/15 text-[#FF6600] font-bold'
                          : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200'
                      }`}
                    >
                      <div>Artiste de Label</div>
                      <div className="text-[10px] font-normal opacity-80">
                        Art. {LABEL_SPLIT_RULES.artistPct}% · Prod {LABEL_SPLIT_RULES.productionPct}% · Beat {LABEL_SPLIT_RULES.beatmakerPct}% · Mgr {LABEL_SPLIT_RULES.managerPct}% · Éd. {LABEL_SPLIT_RULES.publisherPct}% · Feat {LABEL_SPLIT_RULES.featuredPct}%
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        syncBeneficiaries(
                          'independent',
                          draft.splits.has_manager,
                          draft.splits.has_publisher,
                          draft.splits.has_featuring
                        )
                      }
                      className={`px-3 py-2 rounded-xl border text-left text-xs transition-colors ${
                        draft.artist_regime === 'independent'
                          ? 'border-[#FF6600] bg-[#FF6600]/15 text-[#FF6600] font-bold'
                          : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200'
                      }`}
                    >
                      <div>Artiste Indépendant</div>
                      <div className="text-[10px] font-normal opacity-80">
                        Art. {INDEPENDENT_SPLIT_RULES.artistPct}% · Mgr {INDEPENDENT_SPLIT_RULES.managerPct}% · Beat {INDEPENDENT_SPLIT_RULES.beatmakerPct}% · Éd. {INDEPENDENT_SPLIT_RULES.publisherPct}% · Feat {INDEPENDENT_SPLIT_RULES.featuredPct}%
                      </div>
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.splits.has_manager}
                    onChange={(e) =>
                      syncBeneficiaries(
                        draft.artist_regime,
                        e.target.checked,
                        draft.splits.has_publisher,
                        draft.splits.has_featuring
                      )
                    }
                    className="accent-[#FF6600]"
                  />
                  <span>Manager ({draft.artist_regime === 'label' ? '5%' : '10% si oui'})</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.splits.has_publisher}
                    onChange={(e) =>
                      syncBeneficiaries(
                        draft.artist_regime,
                        draft.splits.has_manager,
                        e.target.checked,
                        draft.splits.has_featuring
                      )
                    }
                    className="accent-[#FF6600]"
                  />
                  <span>Éditeur / compositeur ({draft.artist_regime === 'label' ? '5% si oui' : '10% si oui'})</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.splits.has_featuring}
                    onChange={(e) =>
                      syncBeneficiaries(
                        draft.artist_regime,
                        draft.splits.has_manager,
                        draft.splits.has_publisher,
                        e.target.checked
                      )
                    }
                    className="accent-[#FF6600]"
                  />
                  <span>Featuring artiste ({draft.artist_regime === 'label' ? '15% si oui' : '20% si oui'})</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-stone-200/70 dark:border-stone-800">
                <input
                  type="text"
                  required
                  placeholder="Nom légal complet *"
                  value={draft.declarant.legal_name}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, declarant: { ...p.declarant, legal_name: e.target.value } }))
                  }
                  className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                />
                <select
                  value={draft.declarant.id_type}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      declarant: {
                        ...p.declarant,
                        id_type: e.target.value as PyramideRightsDeclaration['declarant']['id_type'],
                      },
                    }))
                  }
                  className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                >
                  <option value="CNI">CNI</option>
                  <option value="PASSPORT">Passeport</option>
                  <option value="RCCM">RCCM</option>
                  <option value="OTHER">Autre pièce</option>
                </select>
                <input
                  type="text"
                  required
                  placeholder="N° de pièce d'identité *"
                  value={draft.declarant.id_number}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, declarant: { ...p.declarant, id_number: e.target.value } }))
                  }
                  className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs font-mono"
                />
                <input
                  type="tel"
                  required
                  placeholder="Téléphone *"
                  value={draft.declarant.phone}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, declarant: { ...p.declarant, phone: e.target.value } }))
                  }
                  className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                />
                <select
                  value={draft.declarant.payout_account.method}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      declarant: {
                        ...p.declarant,
                        payout_account: {
                          ...p.declarant.payout_account,
                          method: e.target.value as PyramideRightsDeclaration['declarant']['payout_account']['method'],
                        },
                      },
                    }))
                  }
                  className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                >
                  <option value="orange_money">Orange Money</option>
                  <option value="mtn_momo">MTN MoMo</option>
                  <option value="wave">Wave</option>
                  <option value="bank_transfer">Virement bancaire</option>
                  <option value="aggregator">Agrégateur</option>
                </select>
                <input
                  type="text"
                  required
                  placeholder="Identifiant compte de versement *"
                  value={draft.declarant.payout_account.identifier}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      declarant: {
                        ...p.declarant,
                        payout_account: { ...p.declarant.payout_account, identifier: e.target.value },
                      },
                    }))
                  }
                  className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>

            {/* 1. Droits d'auteur */}
            <div className="space-y-2.5 pt-2 border-t border-stone-200 dark:border-stone-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wide text-[#A67B5B]">
                  1. Droits d’auteur &amp; garanties (6 obligatoires)
                </h4>
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                    attachedGuaranteeFilesCount === 6
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <Paperclip className="w-3 h-3" />
                  {attachedGuaranteeFilesCount} / 6 fichiers joints
                </span>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Cochez chaque garantie obligatoire et joignez <strong>1 fichier justificatif (PDF ou image)</strong> pour chacun des 6 dossiers.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {GUARANTEE_LABELS.map((item) => {
                  const mandatoryKey = item.optional ? null : (item.key as MandatoryGuaranteeKey);
                  const proofFile = mandatoryKey
                    ? draft.rights_guarantees.guarantee_proof_files?.[mandatoryKey]
                    : undefined;
                  const isUploading = mandatoryKey ? Boolean(proofUploadingMap[mandatoryKey]) : false;
                  const progress = mandatoryKey ? proofProgressMap[mandatoryKey] || 0 : 0;
                  const stage = mandatoryKey ? proofStageMap[mandatoryKey] : undefined;

                  return (
                    <div
                      key={item.key}
                      className={`rounded-xl border px-3 py-2.5 text-xs space-y-2 ${
                        item.optional
                          ? 'border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950'
                          : proofFile?.url
                            ? 'border-emerald-500/35 bg-emerald-500/5 dark:bg-stone-950'
                            : 'border-amber-500/35 bg-stone-50 dark:bg-stone-950'
                      }`}
                    >
                      <label className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(draft.rights_guarantees[item.key])}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              rights_guarantees: {
                                ...p.rights_guarantees,
                                [item.key]: e.target.checked,
                              },
                            }))
                          }
                          className="accent-[#FF6600] mt-0.5 shrink-0"
                        />
                        <span className="leading-snug">
                          {item.label} {!item.optional && <strong className="text-[#FF6600]">*</strong>}
                        </span>
                      </label>

                      {mandatoryKey && (
                        proofFile?.url ? (
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px]">
                            <a
                              href={proofFile.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300 truncate min-w-0"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span className="truncate">{proofFile.name}</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => handleRemoveGuaranteeProof(mandatoryKey)}
                              className="inline-flex items-center gap-1 shrink-0 text-[10px] font-semibold text-red-600 hover:underline"
                            >
                              <Trash2 className="w-3 h-3" />
                              Retirer
                            </button>
                          </div>
                        ) : (
                          <label className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-amber-500/50 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-[11px] cursor-pointer hover:border-[#FF6600]">
                            <span className="inline-flex items-center gap-1.5 text-stone-600 dark:text-stone-300 truncate min-w-0">
                              <FileUp className="w-3.5 h-3.5 text-[#FF6600] shrink-0" />
                              <span className="truncate">
                                {isUploading
                                  ? stage === 'offline_wait'
                                    ? 'Attente réseau 4G...'
                                    : stage === 'retrying'
                                      ? `Reconnexion (${progress}%)...`
                                      : `Envoi (${progress}%)...`
                                  : '1 fichier PDF ou image *'}
                              </span>
                            </span>
                            <input
                              type="file"
                              accept="application/pdf,image/*"
                              disabled={isUploading}
                              onChange={(e) => {
                                void handleGuaranteeProofUpload(mandatoryKey, e.target.files?.[0] || null);
                                e.target.value = '';
                              }}
                              className="sr-only"
                            />
                            <span className="inline-flex shrink-0 items-center justify-center rounded-md bg-[#FF6600] px-2 py-0.5 text-[10px] font-bold text-white">
                              Choisir
                            </span>
                          </label>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2. Répartition */}
            <div className="space-y-3 pt-4 border-t border-stone-200 dark:border-stone-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wide text-[#A67B5B]">
                  2. Répartition des revenus
                </h4>
                <span
                  className={`text-xs font-mono font-bold ${
                    Math.abs(totalPct - 100) < 0.01
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  Total : {totalPct.toFixed(1)}% {Math.abs(totalPct - 100) < 0.01 ? '✓' : '(doit être 100%)'}
                </span>
              </div>
              <p className="text-[11px] text-stone-600 dark:text-stone-400">
                Frais d’agrégation <strong>-1,5%</strong> déduits chez la production.
                {draft.artist_regime === 'label'
                  ? ` Part Production brute ${splitSummary.productionPct}% → ${splitSummary.productionNetPct}% net.`
                  : ' En l’absence de Manager, Éditeur ou Featuring, la part non attribuée revient à l’Artiste principal.'}
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-stone-800 text-stone-500">
                      <th className="py-2 pr-3">Rôle</th>
                      <th className="py-2 pr-3">Nom légal</th>
                      <th className="py-2 pr-3">N° / Identifiant paiement</th>
                      <th className="py-2 pr-3 text-right">Part %</th>
                      <th className="py-2 text-center">Accord écrit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {draft.splits.beneficiaries.map((b, idx) => (
                      <tr key={b.role}>
                        <td className="py-2 pr-3 font-semibold whitespace-nowrap">
                          {BENEFICIARY_ROLE_LABELS[b.role]}
                          {b.fee_bearer && (
                            <span className="ml-1.5 text-[10px] font-normal text-[#FF6600]">
                              (-1,5% agrég.)
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-3">
                          <input
                            type="text"
                            placeholder="Nom légal"
                            value={b.legal_name}
                            onChange={(e) => updateBeneficiary(idx, { legal_name: e.target.value })}
                            className="w-full min-w-[140px] rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="py-2 pr-3">
                          <input
                            type="text"
                            placeholder="Compte Mobile Money / RIB"
                            value={b.payout_identifier}
                            onChange={(e) => updateBeneficiary(idx, { payout_identifier: e.target.value })}
                            className="w-full min-w-[140px] rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2 py-1 text-xs font-mono"
                          />
                        </td>
                        <td className="py-2 pr-3 text-right font-mono font-bold text-[#FF6600] whitespace-nowrap">
                          {b.share_pct}%
                        </td>
                        <td className="py-2 text-center">
                          <input
                            type="checkbox"
                            checked={b.written_consent}
                            onChange={(e) => updateBeneficiary(idx, { written_consent: e.target.checked })}
                            className="accent-[#FF6600]"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 3. Juridique */}
            <div className="space-y-4 pt-4 border-t border-stone-200 dark:border-stone-800">
              <h4 className="text-xs font-bold uppercase tracking-wide text-[#A67B5B]">
                3. Juridique, licence &amp; litiges
              </h4>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {DISTRIBUTION_MODES.map((m) => {
                      const active = draft.distribution_license.modes.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => toggleMode(m.id)}
                          className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold ${
                            active
                              ? 'border-[#FF6600] bg-[#FF6600]/15 text-[#FF6600]'
                              : 'border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-1">Durée (mois)</label>
                      <input
                        type="number"
                        min={1}
                        value={draft.distribution_license.term_months}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            distribution_license: {
                              ...p.distribution_license,
                              term_months: Math.max(1, Number(e.target.value) || 12),
                            },
                          }))
                        }
                        className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-1">Préavis (j)</label>
                      <input
                        type="number"
                        min={0}
                        value={draft.distribution_license.notice_days}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            distribution_license: {
                              ...p.distribution_license,
                              notice_days: Math.max(0, Number(e.target.value) || 30),
                            },
                          }))
                        }
                        className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-500 mb-1">Territoires</label>
                      <input
                        type="text"
                        value={draft.distribution_license.territories.join(', ')}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            distribution_license: {
                              ...p.distribution_license,
                              territories: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            },
                          }))
                        }
                        className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.distribution_license.exclusive}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            distribution_license: { ...p.distribution_license, exclusive: e.target.checked },
                          }))
                        }
                        className="accent-[#FF6600]"
                      />
                      <span>Exclusivité</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.distribution_license.auto_renew)}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            distribution_license: { ...p.distribution_license, auto_renew: e.target.checked },
                          }))
                        }
                        className="accent-[#FF6600]"
                      />
                      <span>Renouvellement auto</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer font-semibold">
                      <input
                        type="checkbox"
                        checked={draft.distribution_license.anti_fraud_accepted}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            distribution_license: {
                              ...p.distribution_license,
                              anti_fraud_accepted: e.target.checked,
                            },
                          }))
                        }
                        className="accent-[#FF6600]"
                      />
                      <span>Clause anti-fraude acceptée *</span>
                    </label>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-3 text-[11px] space-y-1 text-stone-600 dark:text-stone-300">
                    <p>
                      Droit applicable : <strong>{draft.dispute_protocol.governing_law}</strong> · Juridiction :{' '}
                      <strong>{draft.dispute_protocol.jurisdiction}</strong>
                    </p>
                    <p>
                      Retrait sur réclamation : <strong>{draft.dispute_protocol.takedown_response_business_days} jours ouvrés</strong> · Résolution amiable :{' '}
                      <strong>{draft.dispute_protocol.amicable_resolution_days} jours</strong>
                    </p>
                    <p>Gel automatique des reversements en cas de litige interne avéré.</p>
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Observations juridiques ou mention de litige (optionnel)"
                    value={draft.dispute_protocol.claim_notes || ''}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        dispute_protocol: { ...p.dispute_protocol, claim_notes: e.target.value },
                      }))
                    }
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            {feedback && (
              <div
                className={`rounded-xl px-4 py-3 text-xs flex items-start gap-2 ${
                  feedback.type === 'ok'
                    ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                }`}
              >
                {feedback.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            {!embedded && (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-[#FF6600] hover:bg-[#e55c00] text-white text-xs font-bold disabled:opacity-60"
                >
                  {saving
                    ? 'Enregistrement...'
                    : submitLabel || 'Valider et enregistrer le contrat d’adhésion'}
                </button>
                <span className="text-[11px] text-stone-500">
                  La validation met à jour votre régime de répartition et votre éligibilité sur la plateforme.
                </span>
              </div>
            )}
          </ContractFormContainer>

          {/* Boîte d'envoi direct vers PY bLOOd : Preuves de répartition avec les artistes en featuring */}
          {!embedded && (
            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/5 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-extrabold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                    <Send className="w-4 h-4 text-emerald-600" />
                    Boîte d’envoi direct vers PY bLOOd (Preuves Featuring)
                  </h4>
                  <p className="text-[11px] text-stone-600 dark:text-stone-300 mt-0.5">
                    Direction directe avec PY bLOOd : transmettez vos justificatifs (PDF ou image) prouvant que les artistes en featuring perçoivent bien leur part de répartition.
                  </p>
                </div>
                <span className="rounded-md bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                  {featProofs.length} envoyé{featProofs.length > 1 ? 's' : ''}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  placeholder="Titre du morceau / projet en featuring *"
                  value={featProjectTitle}
                  onChange={(e) => setFeatProjectTitle(e.target.value)}
                  className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  placeholder="Nom de l’artiste en featuring payé *"
                  value={featArtistName}
                  onChange={(e) => setFeatArtistName(e.target.value)}
                  className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                />
              </div>

              <textarea
                rows={2}
                placeholder="Note / référence du paiement (Wave, OM, MTN MoMo, Moov, virement...)"
                value={featNote}
                onChange={(e) => setFeatNote(e.target.value)}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
              />

              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <label className="flex-1 inline-flex items-center justify-between gap-2 rounded-xl border border-dashed border-emerald-500/50 bg-white dark:bg-stone-900 px-3 py-2 text-xs cursor-pointer">
                  <span className="inline-flex items-center gap-2 truncate text-stone-600 dark:text-stone-300">
                    <FileUp className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="truncate">
                      {featFile ? featFile.name : 'Choisir un fichier PDF ou image de preuve'}
                    </span>
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,image/*"
                    disabled={featUploading}
                    onChange={(e) => setFeatFile(e.target.files?.[0] || null)}
                    className="sr-only"
                  />
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                    Parcourir
                  </span>
                </label>
                <button
                  type="button"
                  disabled={featUploading}
                  onClick={() => void handleSendFeaturingProof()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-60 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {featUploading
                      ? featStage === 'offline_wait'
                        ? 'Attente 4G...'
                        : `Envoi ${featProgress}%...`
                      : 'Envoyer à PY bLOOd'}
                  </span>
                </button>
              </div>

              {featFeedback && (
                <div
                  className={`rounded-xl px-3 py-2 text-xs ${
                    featFeedback.type === 'ok'
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/35'
                      : 'bg-red-500/10 text-red-700 dark:text-red-300 border border-red-500/35'
                  }`}
                >
                  {featFeedback.text}
                </div>
              )}

              {featProofs.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-emerald-500/20">
                  {featProofs.map((fp) => (
                    <div
                      key={fp.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold truncate">
                          {fp.projectTitle} · Featuring {fp.featuredArtistName}
                        </p>
                        <p className="text-[10px] text-stone-500 truncate">{fp.fileName}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            fp.status === 'verified'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : fp.status === 'rejected'
                                ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {fp.status === 'verified'
                            ? 'Vérifié'
                            : fp.status === 'rejected'
                              ? 'Refusé'
                              : 'Reçu PY bLOOd'}
                        </span>
                        <a
                          href={fp.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF6600] hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Voir
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {!embedded && (
            <div className="space-y-2.5 pt-4 border-t border-stone-200 dark:border-stone-800">
              <h4 className="text-xs font-bold text-stone-700 dark:text-stone-300">
                Contrats enregistrés ({records.length})
              </h4>
              {loading ? (
                <p className="text-xs text-stone-500">Chargement des contrats...</p>
              ) : records.length === 0 ? (
                <p className="text-xs text-stone-500">Aucun contrat soumis pour le moment.</p>
              ) : (
                <div className="space-y-2">
                  {records.map((rec) => {
                    const meta = STATUS_META[rec.status] || STATUS_META.pending_review;
                    return (
                      <div
                        key={rec.id}
                        className="rounded-xl border border-stone-200 dark:border-stone-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold">{rec.dossier_ref}</span>
                            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${meta.badgeClass}`}>
                              {meta.label}
                            </span>
                            <span className="text-[11px] text-stone-500">
                              {rec.artist_regime === 'label' ? 'Label' : 'Indépendant'}
                            </span>
                          </div>
                          <p className="text-[11px] text-stone-500">
                            {rec.declarant?.legal_name} · Soumis le {formatShortDate(rec.submitted_at)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleLoadRecord(rec)}
                          className="px-2.5 py-1 rounded-lg border border-stone-300 dark:border-stone-700 text-[11px] font-semibold"
                        >
                          Consulter
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
