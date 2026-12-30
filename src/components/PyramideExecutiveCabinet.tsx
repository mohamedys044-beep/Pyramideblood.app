import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  BarChart3,
  Briefcase,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileCheck2,
  FileText,
  ExternalLink,
  Link2,
  Mail,
  MessageCircle,
  MessageSquare,
  Mic,
  MicOff,
  Pencil,
  Phone,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Trash2,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { db } from '../lib/firebase';
import {
  EXECUTIVE_VOICE_PROFILES,
  speakExecutiveText,
  stopExecutiveSpeech,
} from '../lib/executiveVoice';
import { ExecutiveAudioPlayer } from './ExecutiveAudioPlayer';
import { ExecutiveMeetingsPanel } from './ExecutiveMeetingsPanel';
import { MediaEditorModal, type MediaEditorResult } from './MediaEditorModal';
import type {
  ArtistPage,
  DiscCertificationRecord,
  ExecutiveContractCategory,
  ExecutiveContractRecord,
  ExecutiveContractStatus,
  ExecutiveMemberId,
  ExecutiveMessage,
  ExecutiveNote,
  ExecutivePlanItem,
  ExecutiveReportPeriod,
  ExecutiveStatement,
  OrganizerPage,
  StaffAgentRecord,
  SupportRequest,
  TransactionRecord,
  UserPublicProfile,
} from '../types/pyramide';
import {
  EXECUTIVE_ABSENCE_PROTOCOL,
  EXECUTIVE_CABINET,
  EXECUTIVE_CONTACT_CHANNELS,
  EXECUTIVE_STAFF_SLOTS_PER_DEPARTMENT,
  PYRAMIDE_UNIVERSAL_CHARTER,
  formatZoneAmount,
  type DisplayCurrencyCode,
} from '../shared/pyramideLogic';

interface PyramideExecutiveCabinetProps {
  users: UserPublicProfile[];
  artists: ArtistPage[];
  organizers: OrganizerPage[];
  transactions: TransactionRecord[];
  supportRequests: SupportRequest[];
  discCertifications: DiscCertificationRecord[];
  displayCurrency: DisplayCurrencyCode;
  founderEmail?: string;
}

type CabinetSubTab =
  | 'chat'
  | 'meetings'
  | 'dashboard'
  | 'dossier'
  | 'staff'
  | 'contracts'
  | 'planning'
  | 'notes'
  | 'statements';
type ContactChannel = (typeof EXECUTIVE_CONTACT_CHANNELS)[number];

const CONTRACT_CATEGORIES: { id: ExecutiveContractCategory; label: string }[] = [
  { id: 'direction_ia', label: 'Direction IA' },
  { id: 'professionnel', label: 'Professionnel' },
  { id: 'agent_personnel', label: 'Agents personnels' },
];

const CONTRACT_STATUS_LABELS: Record<ExecutiveContractStatus, { label: string; cls: string }> = {
  actif: { label: 'Actif', cls: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300' },
  en_revision: { label: 'En révision', cls: 'bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-300' },
  archive: { label: 'Archivé', cls: 'bg-neutral-500/15 text-neutral-600 border-neutral-500/30 dark:text-neutral-300' },
};

const REPORT_PERIODS: { id: ExecutiveReportPeriod; label: string; days: number }[] = [
  { id: 'hebdomadaire', label: 'Hebdomadaire (7j)', days: 7 },
  { id: 'mensuel', label: 'Mensuel (30j)', days: 30 },
  { id: 'trimestriel', label: 'Trimestriel (90j)', days: 90 },
  { id: 'semestriel', label: 'Semestriel (180j)', days: 180 },
  { id: 'annuel', label: 'Annuel (365j)', days: 365 },
];

function extractTimestampMs(val: unknown): number {
  if (!val) return Date.now();
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isNaN(ms) ? Date.now() : ms;
  }
  if (typeof val === 'object' && val !== null) {
    const rec = val as { toMillis?: () => number; seconds?: number };
    if (typeof rec.toMillis === 'function') return rec.toMillis();
    if (typeof rec.seconds === 'number') return rec.seconds * 1000;
  }
  return Date.now();
}

export const PyramideExecutiveCabinet: React.FC<PyramideExecutiveCabinetProps> = ({
  users,
  artists,
  organizers,
  transactions,
  supportRequests,
  discCertifications,
  displayCurrency,
  founderEmail = 'mohamedys044@gmail.com',
}) => {
  const [selectedMemberId, setSelectedMemberId] = useState<ExecutiveMemberId>('assistante_ayra');
  const [activeSubTab, setActiveSubTab] = useState<CabinetSubTab>('chat');
  const [activeChannel, setActiveChannel] = useState<ContactChannel>('PY bLOOd');
  const [showCharter, setShowCharter] = useState(false);
  const [showAbsenceProtocol, setShowAbsenceProtocol] = useState(false);

  const [messages, setMessages] = useState<ExecutiveMessage[]>([]);
  const [plans, setPlans] = useState<ExecutivePlanItem[]>([]);
  const [notes, setNotes] = useState<ExecutiveNote[]>([]);
  const [statements, setStatements] = useState<ExecutiveStatement[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [executiveProfiles, setExecutiveProfiles] = useState<
    Partial<
      Record<
        ExecutiveMemberId,
        {
          photoUrl?: string;
          coverUrl?: string;
          description?: string;
          telegram?: string;
          whatsapp?: string;
          gmail?: string;
        }
      >
    >
  >(() => {
    try {
      const raw = localStorage.getItem('pyramide_exec_profiles_v1');
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [editorTarget, setEditorTarget] = useState<{
    file: File;
    field: 'photoUrl' | 'coverUrl';
  } | null>(null);
  const [editingDescription, setEditingDescription] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState('');
  const [telegramDraft, setTelegramDraft] = useState('');
  const [whatsappDraft, setWhatsappDraft] = useState('');
  const [gmailDraft, setGmailDraft] = useState('');
  const [savingProfileMeta, setSavingProfileMeta] = useState(false);
  const memberAvatars = useMemo(() => {
    const out: Partial<Record<ExecutiveMemberId, string>> = {};
    (Object.keys(executiveProfiles) as ExecutiveMemberId[]).forEach((k) => {
      const url = executiveProfiles[k]?.photoUrl;
      if (url && url.trim()) out[k] = url;
    });
    return out;
  }, [executiveProfiles]);

  // Conversation editing
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgText, setEditingMsgText] = useState('');

  // Real Staff Agents (5 slots per non-Founder department)
  const [staffAgents, setStaffAgents] = useState<StaffAgentRecord[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null);
  const [agentSlot, setAgentSlot] = useState<number>(1);
  const [agentFullName, setAgentFullName] = useState('');
  const [agentPositionTitle, setAgentPositionTitle] = useState('');
  const [agentMatricule, setAgentMatricule] = useState('');
  const [agentProtocolNote, setAgentProtocolNote] = useState('');
  const [savingAgent, setSavingAgent] = useState(false);

  // Founder-only Contracts Vault
  const [contracts, setContracts] = useState<ExecutiveContractRecord[]>([]);
  const [loadingContracts, setLoadingContracts] = useState(false);
  const [contractFilter, setContractFilter] = useState<ExecutiveContractCategory | 'all'>('all');
  const [editingContractId, setEditingContractId] = useState<string | null>(null);
  const [contractCategory, setContractCategory] = useState<ExecutiveContractCategory>('direction_ia');
  const [contractTitle, setContractTitle] = useState('');
  const [contractCounterparty, setContractCounterparty] = useState('');
  const [contractDeptId, setContractDeptId] = useState<ExecutiveMemberId>('assistante_ayra');
  const [contractStartDate, setContractStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [contractEndDate, setContractEndDate] = useState(() =>
    new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10)
  );
  const [contractStatus, setContractStatus] = useState<ExecutiveContractStatus>('actif');
  const [contractClauses, setContractClauses] = useState('');
  const [contractDocUrl, setContractDocUrl] = useState('');
  const [savingContract, setSavingContract] = useState(false);

  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [isListeningVoice, setIsListeningVoice] = useState(false);
  const [autoSpeakReplies, setAutoSpeakReplies] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const [planTitle, setPlanTitle] = useState('');
  const [planDueDate, setPlanDueDate] = useState(() =>
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [planPriority, setPlanPriority] = useState<ExecutivePlanItem['priority']>('normale');

  const [noteInput, setNoteInput] = useState('');
  const [reportPeriod, setReportPeriod] = useState<ExecutiveReportPeriod>('hebdomadaire');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [channelNotice, setChannelNotice] = useState<string | null>(null);

  const member = useMemo(
    () => EXECUTIVE_CABINET.find((m) => m.id === selectedMemberId) ?? EXECUTIVE_CABINET[0],
    [selectedMemberId]
  );

  const loadStaffAgents = useCallback(async () => {
    setLoadingStaff(true);
    try {
      const snap = await getDocs(query(collection(db, 'staffAgents'), limit(100)));
      const rows = snap.docs
        .map((d) => ({ ...(d.data() as Omit<StaffAgentRecord, 'id'>), id: d.id }))
        .sort((a, b) => a.departmentId.localeCompare(b.departmentId) || a.slotNumber - b.slotNumber);
      setStaffAgents(rows);
    } catch {
      setStaffAgents([]);
    } finally {
      setLoadingStaff(false);
    }
  }, []);

  const loadContracts = useCallback(async () => {
    setLoadingContracts(true);
    try {
      const snap = await getDocs(query(collection(db, 'executiveContracts'), limit(100)));
      const rows = snap.docs
        .map((d) => ({ ...(d.data() as Omit<ExecutiveContractRecord, 'id'>), id: d.id }))
        .sort((a, b) => extractTimestampMs(b.updatedAt || b.createdAt) - extractTimestampMs(a.updatedAt || a.createdAt));
      setContracts(rows);
    } catch {
      setContracts([]);
    } finally {
      setLoadingContracts(false);
    }
  }, []);

  const persistProfilesLocal = useCallback(
    (
      next: Partial<
        Record<
          ExecutiveMemberId,
          {
            photoUrl?: string;
            coverUrl?: string;
            description?: string;
            telegram?: string;
            whatsapp?: string;
            gmail?: string;
          }
        >
      >
    ) => {
      setExecutiveProfiles(next);
      try {
        localStorage.setItem('pyramide_exec_profiles_v1', JSON.stringify(next));
      } catch {
        // ignore quota
      }
    },
    []
  );

  const loadMemberAvatars = useCallback(async () => {
    try {
      const snap = await getDocs(query(collection(db, 'executiveProfiles'), limit(20)));
      setExecutiveProfiles((prev) => {
        const merged = { ...prev };
        snap.docs.forEach((d) => {
          const data = d.data() as {
            photoUrl?: string;
            coverUrl?: string;
            description?: string;
            telegram?: string;
            whatsapp?: string;
            gmail?: string;
          };
          const id = d.id as ExecutiveMemberId;
          merged[id] = {
            photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : merged[id]?.photoUrl,
            coverUrl: typeof data.coverUrl === 'string' ? data.coverUrl : merged[id]?.coverUrl,
            description: typeof data.description === 'string' ? data.description : merged[id]?.description,
            telegram: typeof data.telegram === 'string' ? data.telegram : merged[id]?.telegram,
            whatsapp: typeof data.whatsapp === 'string' ? data.whatsapp : merged[id]?.whatsapp,
            gmail: typeof data.gmail === 'string' ? data.gmail : merged[id]?.gmail,
          };
        });
        try {
          localStorage.setItem('pyramide_exec_profiles_v1', JSON.stringify(merged));
        } catch {
          // ignore
        }
        return merged;
      });
    } catch {
      // keep local cache
    }
  }, []);

  useEffect(() => {
    void loadStaffAgents();
    void loadContracts();
    void loadMemberAvatars();
  }, [loadStaffAgents, loadContracts, loadMemberAvatars]);

  useEffect(() => {
    const p = executiveProfiles[member.id];
    setDescriptionDraft(p?.description || member.directorCharter);
    setTelegramDraft(p?.telegram || '');
    setWhatsappDraft(p?.whatsapp || '');
    setGmailDraft(p?.gmail || '');
    setEditingDescription(false);
  }, [member.id, member.directorCharter, executiveProfiles]);

  const fileToCompressedDataUrl = async (file: File, maxW: number, maxH: number): Promise<string> => {
    return new Promise<string>((resolve, reject) => {
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width, maxH / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas indisponible'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(objectUrl);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Image illisible'));
      };
      img.src = objectUrl;
    });
  };

  const handleSelectProfileImage = (e: React.ChangeEvent<HTMLInputElement>, field: 'photoUrl' | 'coverUrl') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    setEditorTarget({ file, field });
  };

  const handleApplyEditedProfileImage = async (result: MediaEditorResult) => {
    if (!editorTarget) return;
    const field = editorTarget.field;
    setEditorTarget(null);
    setUploadingAvatar(true);
    setChannelNotice(null);
    try {
      const dataUrl =
        field === 'photoUrl'
          ? await fileToCompressedDataUrl(result.file, 320, 320)
          : await fileToCompressedDataUrl(result.file, 1080, 420);
      const next = {
        ...executiveProfiles,
        [member.id]: { ...executiveProfiles[member.id], [field]: dataUrl },
      };
      persistProfilesLocal(next);
      try {
        await setDoc(
          doc(db, 'executiveProfiles', member.id),
          { memberId: member.id, [field]: dataUrl, updatedAt: serverTimestamp() },
          { merge: true }
        );
      } catch {
        // already persisted locally for uninterrupted testing
      }
      setChannelNotice(
        field === 'photoUrl'
          ? `Photo de profil retouchée et enregistrée pour ${member.fullName}.`
          : `Photo de couverture retouchée et enregistrée pour ${member.fullName}.`
      );
    } catch (err) {
      setChannelNotice(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde de l’image.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveProfileImage = async (field: 'photoUrl' | 'coverUrl') => {
    const next = {
      ...executiveProfiles,
      [member.id]: { ...executiveProfiles[member.id], [field]: '' },
    };
    persistProfilesLocal(next);
    try {
      await setDoc(
        doc(db, 'executiveProfiles', member.id),
        { memberId: member.id, [field]: '', updatedAt: serverTimestamp() },
        { merge: true }
      );
    } catch {
      // ignore
    }
    setChannelNotice(
      field === 'photoUrl'
        ? `Photo de profil retirée pour ${member.fullName}.`
        : `Photo de couverture retirée pour ${member.fullName}.`
    );
  };

  const handleSaveProfileMeta = async (fields: {
    description?: string;
    telegram?: string;
    whatsapp?: string;
    gmail?: string;
  }, noticeMsg: string) => {
    setSavingProfileMeta(true);
    setChannelNotice(null);
    const next = {
      ...executiveProfiles,
      [member.id]: { ...executiveProfiles[member.id], ...fields },
    };
    persistProfilesLocal(next);
    try {
      await setDoc(
        doc(db, 'executiveProfiles', member.id),
        { memberId: member.id, ...fields, updatedAt: serverTimestamp() },
        { merge: true }
      );
    } catch {
      // saved locally
    } finally {
      setSavingProfileMeta(false);
      setChannelNotice(noticeMsg);
    }
  };

  // Live metrics shared with AI executive backend & dashboard
  const liveMetrics = useMemo(() => {
    const totalGrossFcfa = transactions.reduce((s, t) => s + (t.grossAmountFcfa || 0), 0);
    const totalAppRevFcfa = transactions.reduce((s, t) => s + (t.appRevenueFcfa || 0), 0);
    const totalArtistShareFcfa = transactions.reduce((s, t) => s + (t.artistShareFcfa || 0), 0);
    const totalProdShareFcfa = transactions.reduce((s, t) => s + (t.productionShareFcfa || 0), 0);
    const totalFeesFcfa = transactions.reduce((s, t) => s + (t.operatorFeeFcfa || 0), 0);
    const totalStreams = artists.reduce((s, a) => s + (a.streamsCount || 0), 0);
    const totalAudience = artists.reduce((s, a) => s + (a.followersCount || 0), 0);
    const openComplaints = supportRequests.filter(
      (r) => r.status === 'open' || r.status === 'in_review'
    ).length;
    const pendingPages = artists.filter(
      (a) => a.eligibilityStatus === 'pending' || a.authenticityStatus === 'pending'
    ).length;
    const certifiedArtists = artists.filter((a) => a.isCertified).length;
    const eligibleForDisc = artists.filter(
      (a) => (a.streamsCount || 0) >= 10000 || (a.salesCount || 0) >= 500
    ).length;
    return {
      usersCount: users.length,
      artistsCount: artists.length,
      organizersCount: organizers.length,
      transactionsCount: transactions.length,
      totalGrossFcfa,
      totalAppRevFcfa,
      totalArtistShareFcfa,
      totalProdShareFcfa,
      totalFeesFcfa,
      totalStreams,
      totalAudience,
      openComplaints,
      totalComplaints: supportRequests.length,
      pendingPages,
      certifiedArtists,
      discsAwarded: discCertifications.length,
      eligibleForDisc,
    };
  }, [users, artists, organizers, transactions, supportRequests, discCertifications]);

  const loadWorkspace = useCallback(async (memberId: ExecutiveMemberId) => {
    setLoadingWorkspace(true);
    try {
      const base = `executiveWorkspaces/${memberId}`;
      const [msgSnap, planSnap, noteSnap, stmtSnap] = await Promise.all([
        getDocs(query(collection(db, `${base}/messages`), orderBy('createdAt', 'asc'), limit(60))),
        getDocs(query(collection(db, `${base}/plans`), limit(50))),
        getDocs(query(collection(db, `${base}/notes`), limit(50))),
        getDocs(query(collection(db, `${base}/statements`), limit(30))),
      ]);
      setMessages(
        msgSnap.docs.map((d) => ({ ...(d.data() as Omit<ExecutiveMessage, 'id'>), id: d.id }))
      );
      setPlans(
        planSnap.docs
          .map((d) => ({ ...(d.data() as Omit<ExecutivePlanItem, 'id'>), id: d.id }))
          .sort((a, b) => Number(a.done) - Number(b.done) || a.dueDate.localeCompare(b.dueDate))
      );
      setNotes(
        noteSnap.docs
          .map((d) => ({ ...(d.data() as Omit<ExecutiveNote, 'id'>), id: d.id }))
          .sort((a, b) => extractTimestampMs(b.createdAt) - extractTimestampMs(a.createdAt))
      );
      setStatements(
        stmtSnap.docs
          .map((d) => ({ ...(d.data() as Omit<ExecutiveStatement, 'id'>), id: d.id }))
          .sort((a, b) => extractTimestampMs(b.createdAt) - extractTimestampMs(a.createdAt))
      );
    } catch {
      setMessages([]);
      setPlans([]);
      setNotes([]);
      setStatements([]);
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace(selectedMemberId);
  }, [selectedMemberId, loadWorkspace]);

  const speakText = useCallback(
    (text: string, targetId?: ExecutiveMemberId) => {
      const mId = targetId ?? member.id;
      void speakExecutiveText({ memberId: mId, text });
    },
    [member.id]
  );

  const stopSpeaking = useCallback(() => {
    stopExecutiveSpeech();
  }, []);

  const toggleVoiceInput = () => {
    if (isListeningVoice) {
      recognitionRef.current?.stop();
      setIsListeningVoice(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) {
      setChannelNotice("La dictée vocale n'est pas prise en charge par ce navigateur. Utilisez la saisie texte.");
      return;
    }
    const rec = new Rec();
    rec.lang = 'fr-FR';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setChatInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setIsListeningVoice(false);
    rec.onend = () => setIsListeningVoice(false);
    recognitionRef.current = rec;
    setIsListeningVoice(true);
    rec.start();
  };

  const handleSendMessage = async (e?: React.FormEvent, overrideText?: string) => {
    e?.preventDefault();
    const text = (overrideText ?? chatInput).trim();
    if (!text || sendingChat) return;

    setSendingChat(true);
    setChatInput('');
    const base = `executiveWorkspaces/${selectedMemberId}/messages`;

    const tempId = `local_f_${Date.now()}`;
    const optimisticFounder: ExecutiveMessage = {
      id: tempId,
      memberId: selectedMemberId,
      role: 'founder',
      text,
      channel: activeChannel,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticFounder]);

    try {
      const ref = await addDoc(collection(db, base), {
        memberId: selectedMemberId,
        role: 'founder',
        text,
        channel: activeChannel,
        createdAt: serverTimestamp(),
      });
      setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, id: ref.id } : m)));
    } catch {
      // continue to AI reply
    }

    try {
      const resp = await fetch('/api/ai/executive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: selectedMemberId,
          channel: activeChannel,
          message: text,
          history: messages.slice(-6).map((m) => ({
            role: m.role === 'founder' ? 'user' : 'model',
            text: m.text,
          })),
          context: liveMetrics,
        }),
      });
      const data = await resp.json();
      const replyText =
        typeof data?.reply === 'string' && data.reply.trim()
          ? data.reply.trim()
          : `Bien reçu Monsieur le Fondateur. Dossier pris en charge conformément à nos priorités.`;

      const tempAiId = `local_a_${Date.now()}`;
      const optimisticAi: ExecutiveMessage = {
        id: tempAiId,
        memberId: selectedMemberId,
        role: 'ai',
        text: replyText,
        channel: activeChannel,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticAi]);

      if (autoSpeakReplies) speakText(replyText);

      try {
        const ref = await addDoc(collection(db, base), {
          memberId: selectedMemberId,
          role: 'ai',
          text: replyText,
          channel: activeChannel,
          createdAt: serverTimestamp(),
        });
        setMessages((prev) => prev.map((m) => (m.id === tempAiId ? { ...m, id: ref.id } : m)));
      } catch {
        // ignore persistence error
      }
    } catch {
      const fallback = `Message bien noté. Vous pouvez consulter les relevés et le tableau de bord en direct.`;
      setMessages((prev) => [
        ...prev,
        {
          id: `local_e_${Date.now()}`,
          memberId: selectedMemberId,
          role: 'ai',
          text: fallback,
          channel: activeChannel,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setSendingChat(false);
    }
  };

  const handleStartEditMessage = (msg: ExecutiveMessage) => {
    setEditingMsgId(msg.id);
    setEditingMsgText(msg.text);
  };

  const handleSaveEditMessage = async (msgId: string) => {
    const clean = editingMsgText.trim();
    if (!clean) return;
    const editedAt = new Date().toISOString();
    setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, text: clean, editedAt } : m)));
    setEditingMsgId(null);
    setEditingMsgText('');
    if (!msgId.startsWith('local_')) {
      try {
        await updateDoc(doc(db, `executiveWorkspaces/${selectedMemberId}/messages`, msgId), {
          text: clean,
          editedAt,
        });
      } catch {
        setChannelNotice('Modification enregistrée localement uniquement (synchronisation impossible).');
      }
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
    if (editingMsgId === msgId) {
      setEditingMsgId(null);
      setEditingMsgText('');
    }
    if (!msgId.startsWith('local_')) {
      try {
        await deleteDoc(doc(db, `executiveWorkspaces/${selectedMemberId}/messages`, msgId));
      } catch {
        // ignore
      }
    }
  };

  const handleClearConversation = async () => {
    const snapshot = [...messages];
    setMessages([]);
    setEditingMsgId(null);
    setEditingMsgText('');
    for (const m of snapshot) {
      if (!m.id.startsWith('local_')) {
        try {
          await deleteDoc(doc(db, `executiveWorkspaces/${selectedMemberId}/messages`, m.id));
        } catch {
          // continue
        }
      }
    }
    setChannelNotice(`Conversation avec ${member.fullName} effacée.`);
  };

  const resetAgentForm = (slot = 1) => {
    setEditingAgentId(null);
    setAgentSlot(slot);
    setAgentFullName('');
    setAgentPositionTitle('');
    setAgentMatricule('');
    setAgentProtocolNote('');
  };

  const handleSaveStaffAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (member.isFounder) return;
    if (!agentFullName.trim() || !agentPositionTitle.trim()) return;
    setSavingAgent(true);
    setChannelNotice(null);
    const deptId = member.id as Exclude<ExecutiveMemberId, 'pdg_mamadou_sy'>;
    const generatedMatricule =
      agentMatricule.trim() || `027PYB-${member.shortRole.toUpperCase().slice(0, 3)}-0${agentSlot}`;
    try {
      if (editingAgentId) {
        const updatePayload = {
          departmentId: deptId,
          departmentName: member.roleTitle,
          slotNumber: agentSlot,
          positionTitle: agentPositionTitle.trim(),
          fullName: agentFullName.trim(),
          matricule: generatedMatricule,
          protocolNote: agentProtocolNote.trim(),
          updatedAt: serverTimestamp(),
        };
        await updateDoc(doc(db, 'staffAgents', editingAgentId), updatePayload);
        setStaffAgents((prev) =>
          prev.map((a) => (a.id === editingAgentId ? { ...a, ...updatePayload } : a))
        );
        setChannelNotice(`Poste ${agentSlot}/5 mis à jour pour ${agentFullName.trim()}.`);
      } else {
        const createPayload = {
          departmentId: deptId,
          departmentName: member.roleTitle,
          slotNumber: agentSlot,
          positionTitle: agentPositionTitle.trim(),
          fullName: agentFullName.trim(),
          matricule: generatedMatricule,
          protocolNote: agentProtocolNote.trim(),
          active: true,
          gmail: '',
          whatsapp: '',
          telegram: '',
          phone: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        const ref = await addDoc(collection(db, 'staffAgents'), createPayload);
        setStaffAgents((prev) => [
          ...prev,
          { ...createPayload, id: ref.id, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
        ]);
        setChannelNotice(`Agent réel ajouté au Poste ${agentSlot}/5 de ${member.shortRole}. Copiez son lien de service isolé ci-dessous.`);
      }
      resetAgentForm(Math.min(EXECUTIVE_STAFF_SLOTS_PER_DEPARTMENT, agentSlot + 1));
    } catch {
      setChannelNotice("Impossible d'enregistrer cet agent. Vérifiez que les règles Firebase sont déployées.");
    } finally {
      setSavingAgent(false);
    }
  };

  const handleToggleAgentActive = async (agent: StaffAgentRecord) => {
    const next = !agent.active;
    setStaffAgents((prev) => prev.map((a) => (a.id === agent.id ? { ...a, active: next } : a)));
    try {
      await updateDoc(doc(db, 'staffAgents', agent.id), {
        active: next,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // ignore
    }
  };

  const handleDeleteAgent = async (agentId: string) => {
    setStaffAgents((prev) => prev.filter((a) => a.id !== agentId));
    try {
      await deleteDoc(doc(db, 'staffAgents', agentId));
    } catch {
      // ignore
    }
  };

  const resetContractForm = () => {
    setEditingContractId(null);
    setContractCategory('direction_ia');
    setContractTitle('');
    setContractCounterparty('');
    setContractDeptId(selectedMemberId);
    setContractStartDate(new Date().toISOString().slice(0, 10));
    setContractEndDate(new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10));
    setContractStatus('actif');
    setContractClauses('');
    setContractDocUrl('');
  };

  const handleSaveContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contractTitle.trim() || !contractCounterparty.trim()) return;
    setSavingContract(true);
    setChannelNotice(null);
    try {
      const payload = {
        category: contractCategory,
        title: contractTitle.trim(),
        counterpartyName: contractCounterparty.trim(),
        departmentId: contractDeptId,
        startDate: contractStartDate,
        endDate: contractEndDate,
        status: contractStatus,
        clausesSummary: contractClauses.trim(),
        documentUrl: contractDocUrl.trim(),
        updatedAt: serverTimestamp(),
      };
      if (editingContractId) {
        await updateDoc(doc(db, 'executiveContracts', editingContractId), payload);
        setContracts((prev) =>
          prev.map((c) => (c.id === editingContractId ? { ...c, ...payload, updatedAt: new Date().toISOString() } : c))
        );
        setChannelNotice(`Contrat « ${contractTitle.trim()} » mis à jour.`);
      } else {
        const ref = await addDoc(collection(db, 'executiveContracts'), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        setContracts((prev) => [
          { ...payload, id: ref.id, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
          ...prev,
        ]);
        setChannelNotice(`Contrat « ${contractTitle.trim()} » archivé dans votre coffre Fondateur.`);
      }
      resetContractForm();
    } catch {
      setChannelNotice("Impossible d'enregistrer le contrat. Vérifiez les règles Firebase.");
    } finally {
      setSavingContract(false);
    }
  };

  const handleDeleteContract = async (contractId: string) => {
    setContracts((prev) => prev.filter((c) => c.id !== contractId));
    try {
      await deleteDoc(doc(db, 'executiveContracts', contractId));
    } catch {
      // ignore
    }
  };

  const handleAddPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planTitle.trim()) return;
    const base = `executiveWorkspaces/${selectedMemberId}/plans`;
    const payload = {
      memberId: selectedMemberId,
      title: planTitle.trim(),
      dueDate: planDueDate,
      priority: planPriority,
      done: false,
      createdAt: serverTimestamp(),
    };
    try {
      const ref = await addDoc(collection(db, base), payload);
      setPlans((prev) => [
        { ...payload, id: ref.id, createdAt: new Date().toISOString() },
        ...prev,
      ]);
      setPlanTitle('');
    } catch {
      setChannelNotice('Impossible d’enregistrer cette tâche pour le moment.');
    }
  };

  const handleSeedDefaultPlans = async () => {
    const base = `executiveWorkspaces/${selectedMemberId}/plans`;
    const todayPlus = (d: number) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
    const created: ExecutivePlanItem[] = [];
    for (let i = 0; i < member.defaultPlanning.length; i += 1) {
      const title = member.defaultPlanning[i];
      const payload = {
        memberId: selectedMemberId,
        title,
        dueDate: todayPlus(3 + i * 4),
        priority: i === 0 ? ('haute' as const) : ('normale' as const),
        done: false,
        createdAt: serverTimestamp(),
      };
      try {
        const ref = await addDoc(collection(db, base), payload);
        created.push({ ...payload, id: ref.id, createdAt: new Date().toISOString() });
      } catch {
        // ignore single fail
      }
    }
    if (created.length > 0) setPlans((prev) => [...created, ...prev]);
  };

  const handleTogglePlan = async (item: ExecutivePlanItem) => {
    const nextDone = !item.done;
    setPlans((prev) => prev.map((p) => (p.id === item.id ? { ...p, done: nextDone } : p)));
    try {
      await updateDoc(doc(db, `executiveWorkspaces/${selectedMemberId}/plans`, item.id), {
        done: nextDone,
      });
    } catch {
      // ignore
    }
  };

  const handleDeletePlan = async (id: string) => {
    setPlans((prev) => prev.filter((p) => p.id !== id));
    try {
      await deleteDoc(doc(db, `executiveWorkspaces/${selectedMemberId}/plans`, id));
    } catch {
      // ignore
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    const base = `executiveWorkspaces/${selectedMemberId}/notes`;
    const payload = {
      memberId: selectedMemberId,
      content: noteInput.trim(),
      author: 'Mamadou SY (027PYB0001)',
      createdAt: serverTimestamp(),
    };
    try {
      const ref = await addDoc(collection(db, base), payload);
      setNotes((prev) => [
        { ...payload, id: ref.id, createdAt: new Date().toISOString() },
        ...prev,
      ]);
      setNoteInput('');
    } catch {
      setChannelNotice('Impossible d’ajouter la remarque pour le moment.');
    }
  };

  const handleDeleteNote = async (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
    try {
      await deleteDoc(doc(db, `executiveWorkspaces/${selectedMemberId}/notes`, id));
    } catch {
      // ignore
    }
  };

  const buildAutomatedReport = (period: ExecutiveReportPeriod) => {
    const meta = REPORT_PERIODS.find((p) => p.id === period) ?? REPORT_PERIODS[0];
    const cutoff = Date.now() - meta.days * 86400000;
    const periodTx = transactions.filter((t) => extractTimestampMs(t.createdAt) >= cutoff);
    const periodComplaints = supportRequests.filter(
      (r) => extractTimestampMs(r.createdAt) >= cutoff
    );
    const gross = periodTx.reduce((s, t) => s + (t.grossAmountFcfa || 0), 0);
    const appRev = periodTx.reduce((s, t) => s + (t.appRevenueFcfa || 0), 0);
    const artistShare = periodTx.reduce((s, t) => s + (t.artistShareFcfa || 0), 0);
    const prodShare = periodTx.reduce((s, t) => s + (t.productionShareFcfa || 0), 0);
    const fees = periodTx.reduce((s, t) => s + (t.operatorFeeFcfa || 0), 0);
    const resolvedCount = periodComplaints.filter(
      (r) => r.status === 'resolved' || r.status === 'closed'
    ).length;
    const pendingAuth = artists.filter((a) => a.authenticityStatus === 'pending').length;
    const dateLabel = new Date().toLocaleDateString('fr-FR');

    const title = `Rapport ${meta.label} — ${member.shortRole} · ${dateLabel}`;
    const body = [
      `ADMINISTRATION PYRAMIDE bL💿📀d — RAPPORT ${meta.label.toUpperCase()}`,
      `Émis par : ${member.fullName} (${member.roleTitle} · Matricule ${member.matricule})`,
      `À l'attention de : Mamadou SY — Fondateur & PDG (027PYB0001)`,
      `Date : ${dateLabel} · Référence : ${meta.days} derniers jours`,
      '',
      `1. GESTION & CROISSANCE`,
      `• Comptes inscrits : ${users.length} | Pages Artistes : ${artists.length} (${liveMetrics.certifiedArtists} certifiées) | Organisateurs/Sociétés : ${organizers.length}`,
      `• Audience cumulée : ${liveMetrics.totalAudience.toLocaleString('fr-FR')} abonnés | Streams : ${liveMetrics.totalStreams.toLocaleString('fr-FR')}`,
      `• Dossiers d'authenticité en attente : ${pendingAuth} | Pages en attente d'approbation : ${liveMetrics.pendingPages}`,
      '',
      `2. COMPTABILITÉ & FINANCE (FCFA)`,
      `• Transactions sur la période : ${periodTx.length} (total plateforme : ${transactions.length})`,
      `• Volume brut période : ${formatZoneAmount(gross, displayCurrency)}`,
      `• Revenus plateforme (abonnements, Pass PUB, Pass Go) : ${formatZoneAmount(appRev, displayCurrency)}`,
      `• Reversements Artistes : ${formatZoneAmount(artistShare, displayCurrency)}`,
      `• Reversements Productions & ayants droit : ${formatZoneAmount(prodShare, displayCurrency)}`,
      `• Frais d'agrégation (-1,5% chez la production) : ${formatZoneAmount(fees, displayCurrency)}`,
      '',
      `3. PLAINTES, RÉCLAMATIONS & RELATION UTILISATEURS`,
      `• Demandes reçues sur la période : ${periodComplaints.length} | Résolues/Clôturées : ${resolvedCount}`,
      `• Total dossiers encore ouverts sur la plateforme : ${liveMetrics.openComplaints}`,
      '',
      `4. AFFAIRES JURIDIQUES, CONFORMITÉ & DISCS`,
      `• Contrats PyramideRightsDeclaration actifs : ${artists.length} (Label 25/40/10/5/5/15 · Indépendant 40/10/20/10/20 · -1,5% frais d'agrégation prod · 0% commission plateforme)`,
      `• Discs officiels attribués : ${discCertifications.length} | Artistes éligibles à étudier : ${liveMetrics.eligibleForDisc}`,
      `• Conformité Charte Pyramide : Active (toutes décisions engageantes soumises au PDG)`,
      '',
      `5. SUGGESTIONS INNOVATION & CONSTANCE`,
      `• Innovation : Activer des défis hebdomadaires autour du Mode Écoute en ligne et valoriser les artistes qui dépassent 10 000 streams avec une cérémonie Disc d'Or.`,
      `• Constance : Traiter les vérifications CNI/selfie 30s et réclamations sous 48h maximum pour renforcer la confiance des créateurs.`,
      `• Trésorerie : Provisionner un suivi fiscal trimestriel basé sur les revenus plateforme nets (${formatZoneAmount(appRev, displayCurrency)} sur cette période).`,
    ].join('\n');
    return { title, body };
  };

  const handleGenerateStatement = async () => {
    const { title, body } = buildAutomatedReport(reportPeriod);
    const base = `executiveWorkspaces/${selectedMemberId}/statements`;
    const payload = {
      memberId: selectedMemberId,
      period: reportPeriod,
      title,
      body,
      createdAt: serverTimestamp(),
    };
    try {
      const ref = await addDoc(collection(db, base), payload);
      setStatements((prev) => [
        { ...payload, id: ref.id, createdAt: new Date().toISOString() },
        ...prev,
      ]);
    } catch {
      setStatements((prev) => [
        { ...payload, id: `local_s_${Date.now()}`, createdAt: new Date().toISOString() },
        ...prev,
      ]);
    }
  };

  const handleDeleteStatement = async (id: string) => {
    setStatements((prev) => prev.filter((s) => s.id !== id));
    if (id.startsWith('local_')) return;
    try {
      await deleteDoc(doc(db, `executiveWorkspaces/${selectedMemberId}/statements`, id));
    } catch {
      // ignore
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setChannelNotice('Copie impossible automatiquement — sélectionnez le texte manuellement.');
    }
  };

  const latestAiText = useMemo(() => {
    const aiMsgs = messages.filter((m) => m.role === 'ai');
    return (
      aiMsgs[aiMsgs.length - 1]?.text ||
      statements[0]?.body ||
      `Rapport express ${member.fullName} (${member.matricule}) : ${artists.length} artistes, ${liveMetrics.totalStreams.toLocaleString('fr-FR')} streams, ${liveMetrics.openComplaints} réclamations ouvertes, volume brut ${formatZoneAmount(liveMetrics.totalGrossFcfa, displayCurrency)}.`
    );
  }, [messages, statements, member, artists.length, liveMetrics, displayCurrency]);

  const handleOpenChannelDraft = async (channel: ContactChannel) => {
    setActiveChannel(channel);
    if (channel === 'PY bLOOd') {
      setChannelNotice(null);
      return;
    }
    const subject = `[PY bLOOd · ${member.matricule}] Message de ${member.fullName}`;
    const fullText = `${subject}\n\n${latestAiText}`;
    await copyText(`ch_${channel}`, fullText);

    if (channel === 'Mail') {
      setChannelNotice(`Brouillon copié. Pour envoyer via votre messagerie, cliquez sur « Ouvrir Mail » (${founderEmail}).`);
    } else if (channel === 'WhatsApp') {
      setChannelNotice('Message préparé et copié. Ouvrez WhatsApp pour l’envoyer depuis votre compte connecté.');
    } else {
      setChannelNotice(`Message préparé et copié pour ${channel}. Collez-le dans votre compte ${channel} connecté (aucun envoi automatique externe sans clé dédiée).`);
    }
  };

  const channelLink = useMemo(() => {
    const subject = encodeURIComponent(`[PY bLOOd · ${member.matricule}] ${member.fullName}`);
    const body = encodeURIComponent(latestAiText.slice(0, 1200));
    if (activeChannel === 'Mail') return `mailto:${founderEmail}?subject=${subject}&body=${body}`;
    if (activeChannel === 'WhatsApp') return `https://wa.me/?text=${body}`;
    if (activeChannel === 'Telegram') return `https://t.me/share/url?url=${encodeURIComponent('https://pyramide-blood.app')}&text=${body}`;
    return null;
  }, [activeChannel, founderEmail, latestAiText, member]);

  const memberKpis = useMemo(() => {
    switch (member.id) {
      case 'pdg_mamadou_sy':
        return [
          { label: 'Volume brut', value: formatZoneAmount(liveMetrics.totalGrossFcfa, displayCurrency) },
          { label: 'Artistes', value: `${liveMetrics.artistsCount} (${liveMetrics.certifiedArtists} cert.)` },
          { label: 'Audience', value: liveMetrics.totalAudience.toLocaleString('fr-FR') },
          { label: 'Streams', value: liveMetrics.totalStreams.toLocaleString('fr-FR') },
        ];
      case 'assistante_ayra':
        return [
          { label: 'Dossiers ouverts', value: String(liveMetrics.openComplaints) },
          { label: 'Total demandes', value: String(liveMetrics.totalComplaints) },
          { label: 'Pages à vérifier', value: String(liveMetrics.pendingPages) },
          { label: 'Utilisateurs', value: String(liveMetrics.usersCount) },
        ];
      case 'sg_veronique':
        return [
          { label: 'Membres Cabinet', value: String(EXECUTIVE_CABINET.length) },
          { label: 'Pages actives', value: String(liveMetrics.artistsCount + liveMetrics.organizersCount) },
          { label: 'Tâches planifiées', value: String(plans.length) },
          { label: 'Relevés archivés', value: String(statements.length) },
        ];
      case 'dgf_marcel':
        return [
          { label: 'Volume brut', value: formatZoneAmount(liveMetrics.totalGrossFcfa, displayCurrency) },
          { label: 'Revenus app', value: formatZoneAmount(liveMetrics.totalAppRevFcfa, displayCurrency) },
          { label: 'Part Artistes', value: formatZoneAmount(liveMetrics.totalArtistShareFcfa, displayCurrency) },
          { label: 'Frais agrég. (-1,5%)', value: formatZoneAmount(liveMetrics.totalFeesFcfa, displayCurrency) },
        ];
      case 'dd_samira':
        return [
          { label: 'Pages Artistes', value: String(liveMetrics.artistsCount) },
          { label: 'Organisateurs', value: String(liveMetrics.organizersCount) },
          { label: 'Transactions', value: String(liveMetrics.transactionsCount) },
          { label: 'Audience totale', value: liveMetrics.totalAudience.toLocaleString('fr-FR') },
        ];
      case 'drc_jacques':
        return [
          { label: 'Discs attribués', value: String(liveMetrics.discsAwarded) },
          { label: 'Éligibles Disc', value: String(liveMetrics.eligibleForDisc) },
          { label: 'Streams globaux', value: liveMetrics.totalStreams.toLocaleString('fr-FR') },
          { label: 'Dossiers plaintes', value: String(liveMetrics.openComplaints) },
        ];
      case 'rh_mickael':
        return [
          { label: 'Postes pourvus', value: `${staffAgents.length} / ${7 * EXECUTIVE_STAFF_SLOTS_PER_DEPARTMENT}` },
          { label: 'Agents actifs', value: String(staffAgents.filter((a) => a.active).length) },
          { label: 'Contrats actifs', value: String(contracts.filter((c) => c.status === 'actif').length) },
          { label: 'Membres Cabinet', value: String(EXECUTIVE_CABINET.length) },
        ];
      case 'dds_fabrice':
      default:
        return [
          { label: 'Comptes actifs', value: String(liveMetrics.usersCount) },
          { label: 'Auth. en attente', value: String(liveMetrics.pendingPages) },
          { label: 'Stockage Cloud', value: 'Hybride actif' },
          { label: 'Charte sécurité', value: 'Verrouillée' },
        ];
    }
  }, [member.id, liveMetrics, displayCurrency, plans.length, statements.length, staffAgents, contracts]);

  return (
    <div className="space-y-4">
      {/* Bandeau Cabinet */}
      <div className="rounded-3xl border border-orange-500/30 bg-gradient-to-br from-[#2b1a12] via-[#1c130e] to-[#121620] p-5 text-white shadow-xl">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
              ADMINISTRATION Pyramide bL💿📀d
            </p>
            <h2 className="mt-1 text-xl font-extrabold">Cabinet Exécutif IA — 8 Membres & 7 Directions</h2>
            <p className="mt-1 text-xs text-white/75">
              Chaque directeur dispose de son Dossier IA, sa charte, 5 postes réels dédiés (lien isolé sans accès à PY bLOOd), chat texte/audio modifiable, tableau de bord, planning, remarques, relevés et coffre des contrats.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 self-start">
            <button
              type="button"
              onClick={() => setActiveSubTab('meetings')}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-orange-400/60 bg-orange-500/20 px-3.5 py-2 text-xs font-bold text-orange-100 transition hover:bg-orange-500/35"
            >
              <Users className="h-4 w-4" />
              Mode réunion Direction
            </button>
            <button
              type="button"
              onClick={() => setShowAbsenceProtocol((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-sky-400/50 bg-sky-500/15 px-3.5 py-2 text-xs font-bold text-sky-200 transition hover:bg-sky-500/25"
            >
              <ShieldAlert className="h-4 w-4" />
              {showAbsenceProtocol ? 'Masquer Protocole 1h' : 'Protocole absence 1h'}
            </button>
            <button
              type="button"
              onClick={() => setShowCharter((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
            >
              <ShieldCheck className="h-4 w-4" />
              {showCharter ? 'Masquer Charte' : 'Charte Pyramide'}
            </button>
          </div>
        </div>

        {showCharter && (
          <div className="mt-4 rounded-2xl border border-amber-400/30 bg-black/35 p-4 text-xs leading-relaxed text-amber-50">
            <p className="font-bold text-amber-300">Charte Universelle & Standard Éthique</p>
            <p className="mt-1">{PYRAMIDE_UNIVERSAL_CHARTER}</p>
          </div>
        )}

        {showAbsenceProtocol && (
          <div className="mt-3 rounded-2xl border border-sky-400/30 bg-sky-950/40 p-4 text-xs leading-relaxed text-sky-50">
            <p className="font-bold text-sky-300">Continuité de la Direction en l&apos;absence du Fondateur</p>
            <p className="mt-1">{EXECUTIVE_ABSENCE_PROTOCOL}</p>
          </div>
        )}

        {/* Sélecteur des 8 membres */}
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
          {EXECUTIVE_CABINET.map((m) => {
            const active = m.id === selectedMemberId;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setSelectedMemberId(m.id);
                  setChannelNotice(null);
                  setEditingMsgId(null);
                  setContractDeptId(m.id);
                  resetAgentForm(1);
                }}
                className={`flex flex-col items-start rounded-2xl border p-2.5 text-left transition ${
                  active
                    ? 'border-orange-400 bg-orange-500/20 shadow-md ring-1 ring-orange-400/60'
                    : 'border-white/15 bg-white/5 hover:border-white/30 hover:bg-white/10'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  {memberAvatars[m.id] ? (
                    <img
                      src={memberAvatars[m.id]}
                      alt={m.fullName}
                      className="h-7 w-7 rounded-full object-cover border border-white/30"
                    />
                  ) : (
                    <span className="text-base">{m.badgeEmoji}</span>
                  )}
                  <span className="text-xs" title={m.nationality}>{m.flagEmoji}</span>
                  <span className="rounded bg-black/40 px-1 py-0.5 font-mono text-[8px] font-bold text-amber-200">
                    {m.matricule.slice(-4)}
                  </span>
                </div>
                <p className="mt-1.5 line-clamp-1 text-[11px] font-extrabold text-white">{m.fullName}</p>
                <p className="line-clamp-1 text-[9px] text-white/70">
                  {m.shortRole} · {m.age} ans
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Fiche du membre sélectionné */}
      <div className="overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#171310]">
        {/* Bannière photo de couverture retouchable */}
        <div
          className="relative h-28 sm:h-36 w-full overflow-hidden"
          style={
            executiveProfiles[member.id]?.coverUrl
              ? undefined
              : {
                  background: `linear-gradient(125deg, ${member.accentColor}66 0%, #2a1810 60%, #12100e 100%)`,
                }
          }
        >
          {executiveProfiles[member.id]?.coverUrl && (
            <img
              src={executiveProfiles[member.id]?.coverUrl}
              alt={`Couverture ${member.fullName}`}
              className="h-full w-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
          <div className="absolute right-3 top-3 flex items-center gap-1.5">
            <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-white/30 bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm hover:bg-black/75">
              <Camera className="h-3.5 w-3.5" />
              <span>{uploadingAvatar ? 'Traitement…' : 'Retoucher couverture'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleSelectProfileImage(e, 'coverUrl')}
                className="hidden"
                disabled={uploadingAvatar}
              />
            </label>
            {executiveProfiles[member.id]?.coverUrl && (
              <button
                type="button"
                onClick={() => void handleRemoveProfileImage('coverUrl')}
                className="rounded-lg border border-red-400/50 bg-black/55 p-1 text-red-300 backdrop-blur-sm hover:bg-red-500/30"
                title="Retirer la couverture"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="p-5 pt-0">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between -mt-8 relative z-10">
            <div className="flex items-start gap-3">
              <div className="flex flex-col items-center gap-1.5 shrink-0">
                {memberAvatars[member.id] ? (
                  <img
                    src={memberAvatars[member.id]}
                    alt={member.fullName}
                    className="h-16 w-16 rounded-2xl object-cover shadow-md border-2 border-white dark:border-[#171310]"
                  />
                ) : (
                  <div
                    className="flex h-16 w-16 items-center justify-center rounded-2xl text-2xl shadow-md border-2 border-white dark:border-[#171310]"
                    style={{ backgroundColor: `${member.accentColor}` }}
                  >
                    {member.badgeEmoji}
                  </div>
                )}
                <div className="flex items-center gap-1">
                  <label className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-neutral-300 dark:border-white/20 px-2 py-0.5 text-[10px] font-semibold text-neutral-700 dark:text-neutral-200 hover:border-orange-500">
                    <Camera className="h-3 w-3" />
                    <span>{uploadingAvatar ? '...' : 'Retoucher'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleSelectProfileImage(e, 'photoUrl')}
                      className="hidden"
                      disabled={uploadingAvatar}
                    />
                  </label>
                  {memberAvatars[member.id] && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveProfileImage('photoUrl')}
                      className="rounded-lg border border-red-300/60 px-1.5 py-0.5 text-[10px] text-red-500 hover:bg-red-500/10"
                      title="Retirer la photo"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
              <div className="pt-9">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-extrabold text-neutral-900 dark:text-white">
                    {member.fullName}
                  </h3>
                  <span className="rounded-full bg-orange-500/15 px-2.5 py-0.5 text-[10px] font-bold text-orange-700 dark:text-orange-300">
                    {member.roleTitle}
                  </span>
                  <span className="rounded-full border border-neutral-300 px-2 py-0.5 font-mono text-[10px] font-bold text-neutral-600 dark:border-white/20 dark:text-neutral-300">
                    N° {member.matricule}
                  </span>
                  <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                    {member.flagEmoji} {member.nationality} · {member.age} ans · {member.gender === 'female' ? 'Voix Femme' : 'Voix Homme'}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {member.missions.map((mission) => (
                    <span
                      key={mission}
                      className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[10px] font-semibold text-neutral-700 dark:bg-white/10 dark:text-neutral-200"
                    >
                      {mission}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:pt-9 w-full lg:max-w-xs space-y-2">
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-900 dark:text-emerald-100">
                <p className="font-bold">Écouter la voix ({member.gender === 'female' ? 'Femme' : 'Homme'})</p>
                <div className="mt-1.5">
                  <ExecutiveAudioPlayer
                    memberId={member.id}
                    text={EXECUTIVE_VOICE_PROFILES[member.id].samplePhrase}
                    compact
                    label="Tester"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Description modifiable avant validation */}
          <div className="mt-3 rounded-2xl border border-neutral-200/80 bg-neutral-50 p-3 text-xs dark:border-white/10 dark:bg-white/5">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-neutral-900 dark:text-white">Description officielle de la Direction</p>
              {!editingDescription && (
                <button
                  type="button"
                  onClick={() => {
                    setDescriptionDraft(executiveProfiles[member.id]?.description || member.directorCharter);
                    setEditingDescription(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 px-2 py-0.5 text-[10px] font-bold text-neutral-700 hover:border-orange-500 dark:border-white/20 dark:text-neutral-200"
                >
                  <Pencil className="h-3 w-3" />
                  Modifier
                </button>
              )}
            </div>
            {editingDescription ? (
              <div className="mt-2 space-y-2">
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={descriptionDraft}
                  onChange={(e) => setDescriptionDraft(e.target.value)}
                  className="w-full rounded-xl border border-neutral-300 bg-white p-2.5 text-xs text-neutral-900 outline-none focus:border-orange-500 dark:border-white/20 dark:bg-black/35 dark:text-white"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingDescription(false)}
                    className="rounded-lg border border-neutral-300 px-2.5 py-1 text-[11px] font-bold text-neutral-700 dark:border-white/20 dark:text-neutral-200"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    disabled={savingProfileMeta}
                    onClick={() => {
                      void handleSaveProfileMeta(
                        { description: descriptionDraft.trim() },
                        `Description validée et enregistrée pour ${member.fullName}.`
                      );
                      setEditingDescription(false);
                    }}
                    className="rounded-lg bg-orange-500 px-3 py-1 text-[11px] font-bold text-white hover:bg-orange-600"
                  >
                    Valider la description
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-1 text-neutral-600 dark:text-neutral-300">
                {executiveProfiles[member.id]?.description || member.directorCharter}
              </p>
            )}
          </div>

          {/* 1 compte Telegram, 1 WhatsApp, 1 Gmail par Direction */}
          <div className="mt-3 rounded-2xl border border-orange-500/25 bg-orange-500/5 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-neutral-900 dark:text-white">
                Comptes connectés (1 Telegram · 1 WhatsApp · 1 Gmail)
              </p>
              <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
                Propres à {member.shortRole}
              </span>
            </div>
            <div className="grid gap-2 md:grid-cols-3">
              {/* Telegram */}
              <div className="rounded-xl border border-neutral-200 bg-white p-2.5 space-y-1.5 dark:border-white/10 dark:bg-black/30">
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-sky-600 dark:text-sky-400">
                  <Send className="h-3 w-3" />
                  <span>Telegram (1 compte)</span>
                </label>
                <input
                  type="text"
                  value={telegramDraft}
                  onChange={(e) => setTelegramDraft(e.target.value)}
                  placeholder="@identifiant_telegram"
                  className="w-full rounded-lg border border-neutral-300 bg-neutral-50 px-2.5 py-1.5 text-[11px] outline-none focus:border-sky-500 dark:border-white/15 dark:bg-white/5 dark:text-white"
                />
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      void handleSaveProfileMeta(
                        { telegram: telegramDraft.trim().replace(/^@/, '') },
                        telegramDraft.trim()
                          ? `Telegram connecté pour ${member.shortRole}.`
                          : `Telegram déconnecté pour ${member.shortRole}.`
                      )
                    }
                    className="rounded-md bg-sky-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-sky-700"
                  >
                    Enregistrer
                  </button>
                  {executiveProfiles[member.id]?.telegram && (
                    <a
                      href={`https://t.me/${encodeURIComponent(executiveProfiles[member.id]?.telegram || '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-600 hover:underline dark:text-sky-300"
                    >
                      Ouvrir <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  )}
                </div>
              </div>

              {/* WhatsApp */}
              <div className="rounded-xl border border-neutral-200 bg-white p-2.5 space-y-1.5 dark:border-white/10 dark:bg-black/30">
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  <MessageCircle className="h-3 w-3" />
                  <span>WhatsApp (1 compte)</span>
                </label>
                <input
                  type="text"
                  value={whatsappDraft}
                  onChange={(e) => setWhatsappDraft(e.target.value)}
                  placeholder="+225 07 00 00 00 00"
                  className="w-full rounded-lg border border-neutral-300 bg-neutral-50 px-2.5 py-1.5 text-[11px] outline-none focus:border-emerald-500 dark:border-white/15 dark:bg-white/5 dark:text-white"
                />
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      void handleSaveProfileMeta(
                        { whatsapp: whatsappDraft.trim() },
                        whatsappDraft.trim()
                          ? `WhatsApp connecté pour ${member.shortRole}.`
                          : `WhatsApp déconnecté pour ${member.shortRole}.`
                      )
                    }
                    className="rounded-md bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                  >
                    Enregistrer
                  </button>
                  {executiveProfiles[member.id]?.whatsapp && (
                    <a
                      href={`https://wa.me/${(executiveProfiles[member.id]?.whatsapp || '').replace(/[^0-9]/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 hover:underline dark:text-emerald-300"
                    >
                      Ouvrir <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  )}
                </div>
              </div>

              {/* Gmail */}
              <div className="rounded-xl border border-neutral-200 bg-white p-2.5 space-y-1.5 dark:border-white/10 dark:bg-black/30">
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-orange-600 dark:text-orange-400">
                  <Mail className="h-3 w-3" />
                  <span>Gmail (1 compte)</span>
                </label>
                <input
                  type="email"
                  value={gmailDraft}
                  onChange={(e) => setGmailDraft(e.target.value)}
                  placeholder="direction@gmail.com"
                  className="w-full rounded-lg border border-neutral-300 bg-neutral-50 px-2.5 py-1.5 text-[11px] outline-none focus:border-orange-500 dark:border-white/15 dark:bg-white/5 dark:text-white"
                />
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      void handleSaveProfileMeta(
                        { gmail: gmailDraft.trim() },
                        gmailDraft.trim()
                          ? `Gmail connecté pour ${member.shortRole}.`
                          : `Gmail déconnecté pour ${member.shortRole}.`
                      )
                    }
                    className="rounded-md bg-orange-500 px-2 py-1 text-[10px] font-bold text-white hover:bg-orange-600"
                  >
                    Enregistrer
                  </button>
                  {executiveProfiles[member.id]?.gmail && (
                    <a
                      href={`mailto:${encodeURIComponent(executiveProfiles[member.id]?.gmail || '')}`}
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-orange-600 hover:underline dark:text-orange-300"
                    >
                      Ouvrir <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-3 grid gap-2.5 md:grid-cols-2">
            <div className="rounded-2xl border border-neutral-200/80 bg-neutral-50 p-3 text-xs dark:border-white/10 dark:bg-white/5">
              <p className="font-bold text-neutral-900 dark:text-white">Autorisation certifiée par le Fondateur</p>
              <p className="mt-1 text-neutral-600 dark:text-neutral-300">{member.approvalScope}</p>
            </div>
            <div className="rounded-2xl border border-neutral-200/80 bg-neutral-50 p-3 text-xs dark:border-white/10 dark:bg-white/5">
              <p className="font-bold text-neutral-900 dark:text-white">Standard éthique</p>
              <p className="mt-1 text-neutral-600 dark:text-neutral-300">{member.ethicalStandard}</p>
            </div>
          </div>

          {/* Canaux de communication vers le Fondateur */}
          <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-neutral-200 pt-3 dark:border-white/10">
            <span className="mr-1 text-[11px] font-bold text-neutral-500 dark:text-neutral-400">
              Canal d&apos;envoi :
            </span>
            {EXECUTIVE_CONTACT_CHANNELS.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => void handleOpenChannelDraft(ch)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                  activeChannel === ch
                    ? 'border-orange-500 bg-orange-500 text-white'
                    : 'border-neutral-300 bg-white text-neutral-700 hover:border-orange-400 dark:border-white/15 dark:bg-white/5 dark:text-neutral-200'
                }`}
              >
                {ch}
              </button>
            ))}
            {channelLink && (
              <a
                href={channelLink}
                target={activeChannel === 'Mail' ? undefined : '_blank'}
                rel="noopener noreferrer"
                className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
              >
                <ExternalLink className="h-3 w-3" />
                Ouvrir {activeChannel}
              </a>
            )}
          </div>
          {channelNotice && (
            <p className="mt-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
              {channelNotice}
            </p>
          )}

        {/* Sous-onglets de l'espace */}
        <div className="mt-4 flex flex-wrap gap-2 border-b border-neutral-200 pb-3 dark:border-white/10">
          {(
            [
              { id: 'chat', label: 'Chat & Audio', icon: MessageSquare },
              { id: 'meetings', label: 'Réunions Direction', icon: Users },
              { id: 'dashboard', label: 'Tableau de bord', icon: BarChart3 },
              { id: 'dossier', label: 'Dossier IA', icon: Briefcase },
              {
                id: 'staff',
                label: `Équipe (${staffAgents.filter((a) => a.departmentId === member.id).length}/${EXECUTIVE_STAFF_SLOTS_PER_DEPARTMENT})`,
                icon: Users,
              },
              { id: 'contracts', label: `Coffre Contrats (${contracts.length})`, icon: FileCheck2 },
              { id: 'planning', label: `Planning (${plans.length})`, icon: CalendarDays },
              { id: 'notes', label: `Remarques (${notes.length})`, icon: StickyNote },
              { id: 'statements', label: `Relevés (${statements.length})`, icon: FileText },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  isActive
                    ? 'bg-orange-500 text-white shadow-sm'
                    : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-white/10 dark:text-neutral-200 dark:hover:bg-white/15'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Contenu de l'onglet */}
        <div className="mt-4">
          {loadingWorkspace && (
            <p className="mb-3 text-xs text-neutral-500 dark:text-neutral-400">
              Synchronisation de l’espace de {member.fullName}…
            </p>
          )}

          {activeSubTab === 'meetings' && (
            <ExecutiveMeetingsPanel
              memberAvatars={memberAvatars}
              liveContext={liveMetrics as unknown as Record<string, unknown>}
              defaultRequester={
                member.id === 'assistante_ayra'
                  ? 'assistante'
                  : member.id === 'sg_veronique'
                    ? 'sg'
                    : 'pdg'
              }
            />
          )}

          {activeSubTab === 'chat' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Fais-moi un point express sur la situation actuelle.',
                    'Quelles sont tes 3 priorités immédiates ?',
                    'Propose un plan d’action et d’innovation.',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void handleSendMessage(undefined, prompt)}
                      className="rounded-full border border-orange-500/30 bg-orange-500/10 px-2.5 py-1 text-[11px] font-semibold text-orange-700 hover:bg-orange-500/20 dark:text-orange-300"
                    >
                      <Sparkles className="mr-1 inline h-3 w-3" />
                      {prompt}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAutoSpeakReplies((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                      autoSpeakReplies
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-neutral-300 text-neutral-600 dark:border-white/20 dark:text-neutral-300'
                    }`}
                  >
                    {autoSpeakReplies ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                    Lecture vocale {autoSpeakReplies ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={stopSpeaking}
                    className="rounded-full border border-neutral-300 px-2 py-1 text-[11px] text-neutral-600 hover:bg-neutral-100 dark:border-white/20 dark:text-neutral-300 dark:hover:bg-white/10"
                  >
                    Stop audio
                  </button>
                  {messages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleClearConversation()}
                      className="inline-flex items-center gap-1 rounded-full border border-red-400/40 bg-red-500/10 px-2.5 py-1 text-[11px] font-bold text-red-600 hover:bg-red-500/20 dark:text-red-300"
                    >
                      <Trash2 className="h-3 w-3" />
                      Effacer tout
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-96 space-y-2.5 overflow-y-auto rounded-2xl border border-neutral-200 bg-neutral-50 p-3 dark:border-white/10 dark:bg-black/30">
                {messages.length === 0 ? (
                  <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    Démarrez la discussion instantanée (texte ou vocale) avec <strong>{member.fullName}</strong>.
                  </div>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex ${m.role === 'founder' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-sm ${
                          m.role === 'founder'
                            ? 'bg-orange-500 text-white'
                            : 'border border-neutral-200 bg-white text-neutral-800 dark:border-white/10 dark:bg-[#221c17] dark:text-neutral-100'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between gap-3 text-[10px] opacity-80">
                          <span className="font-bold">
                            {m.role === 'founder' ? 'Mamadou SY (PDG)' : member.fullName}
                            {m.channel ? ` · ${m.channel}` : ''}
                            {m.editedAt ? ' · modifié' : ''}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {m.role === 'ai' && (
                              <button
                                type="button"
                                onClick={() => speakText(m.text)}
                                title="Écouter ce message"
                                className="inline-flex items-center hover:opacity-100"
                              >
                                <Volume2 className="h-3 w-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleStartEditMessage(m)}
                              title="Modifier ce message"
                              className="inline-flex items-center hover:opacity-100"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteMessage(m.id)}
                              title="Supprimer ce message"
                              className="inline-flex items-center hover:opacity-100"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        {editingMsgId === m.id ? (
                          <div className="space-y-2 pt-1 min-w-[220px]">
                            <textarea
                              value={editingMsgText}
                              onChange={(e) => setEditingMsgText(e.target.value)}
                              rows={3}
                              className="w-full rounded-xl border border-neutral-300 bg-white p-2 text-xs text-neutral-900 outline-none dark:border-white/20 dark:bg-black/40 dark:text-white"
                            />
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMsgId(null);
                                  setEditingMsgText('');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-neutral-200 px-2 py-1 text-[10px] font-bold text-neutral-800 dark:bg-white/15 dark:text-white"
                              >
                                <X className="h-3 w-3" />
                                Annuler
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveEditMessage(m.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white"
                              >
                                <Check className="h-3 w-3" />
                                Enregistrer
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <p className="whitespace-pre-wrap">{m.text}</p>
                            {m.role === 'ai' && (
                              <ExecutiveAudioPlayer
                                memberId={member.id}
                                text={m.text}
                                compact
                              />
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={(e) => void handleSendMessage(e)} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  title={isListeningVoice ? 'Arrêter la dictée vocale' : 'Chat audio (dictée vocale)'}
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                    isListeningVoice
                      ? 'animate-pulse border-red-500 bg-red-500 text-white'
                      : 'border-neutral-300 bg-white text-neutral-700 hover:border-orange-400 dark:border-white/15 dark:bg-white/5 dark:text-neutral-200'
                  }`}
                >
                  {isListeningVoice ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={`Écrire ou dicter à ${member.fullName} (${activeChannel})…`}
                  className="h-10 flex-1 rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 outline-none focus:border-orange-500 dark:border-white/15 dark:bg-white/5 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={sendingChat || !chatInput.trim()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-orange-500 px-4 text-xs font-bold text-white transition hover:bg-orange-600 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sendingChat ? 'Envoi…' : 'Envoyer'}
                </button>
              </form>
            </div>
          )}

          {activeSubTab === 'dashboard' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {memberKpis.map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-white/5"
                  >
                    <p className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                      {kpi.label}
                    </p>
                    <p className="mt-1 text-lg font-extrabold text-neutral-900 dark:text-white">
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>
              <div className="rounded-2xl border border-orange-500/25 bg-orange-500/5 p-4 text-xs text-neutral-700 dark:text-neutral-200">
                <p className="font-bold text-orange-700 dark:text-orange-300">
                  Priorités stratégiques de {member.fullName}
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  {member.defaultPlanning.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {activeSubTab === 'dossier' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-orange-500/25 bg-gradient-to-br from-orange-500/10 to-amber-900/10 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                      Dossier IA & Références de Performance
                    </p>
                    <h4 className="mt-0.5 text-base font-extrabold text-neutral-900 dark:text-white">
                      {member.flagEmoji} {member.fullName} — {member.nationality}, {member.age} ans
                    </h4>
                  </div>
                  <span className="rounded-full bg-black/10 px-3 py-1 text-xs font-bold text-neutral-800 dark:bg-white/10 dark:text-amber-200">
                    {member.aiDossier.experienceYears} ans d&apos;expertise
                  </span>
                </div>
                <p className="mt-2 text-xs font-semibold text-neutral-800 dark:text-neutral-100">
                  Moteur IA principal : <span className="text-orange-600 dark:text-orange-300">{member.aiDossier.primaryAiModel}</span>
                </p>
                <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-300">
                  {member.aiDossier.benchmarkNote}
                </p>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-white/5">
                  <p className="text-xs font-bold text-neutral-900 dark:text-white">Compétences clés</p>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-neutral-700 dark:text-neutral-200">
                    {member.aiDossier.competencies.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-white/5 space-y-3">
                  <div>
                    <p className="text-xs font-bold text-neutral-900 dark:text-white">Références IA sélectionnées</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {member.aiDossier.secondaryReferences.map((r) => (
                        <span
                          key={r}
                          className="rounded-full border border-orange-500/30 bg-orange-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-orange-800 dark:text-orange-200"
                        >
                          {r}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-neutral-900 dark:text-white">Langues de travail</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {member.aiDossier.languages.map((lang) => (
                        <span
                          key={lang}
                          className="rounded-full border border-neutral-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-neutral-700 dark:border-white/15 dark:bg-white/10 dark:text-neutral-200"
                        >
                          {lang}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeSubTab === 'staff' && (
            <div className="space-y-4">
              {member.isFounder ? (
                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-xs text-amber-900 dark:text-amber-100">
                  <p className="font-bold text-sm">Supervision globale des {7 * EXECUTIVE_STAFF_SLOTS_PER_DEPARTMENT} postes réels</p>
                  <p className="mt-1">
                    En tant que Fondateur & PDG, sélectionnez l&apos;une des 7 Directions (Assistante, SG, DGF, DD, DRC, DDS, RH) pour créer ou gérer ses 5 postes d&apos;agents réels. Actuellement : <strong>{staffAgents.length}</strong> agent(s) créé(s), dont <strong>{staffAgents.filter((a) => a.active).length}</strong> actif(s).
                  </p>
                </div>
              ) : (
                <>
                  <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-3.5 text-xs text-sky-900 dark:text-sky-100">
                    <p className="font-bold">
                      {EXECUTIVE_STAFF_SLOTS_PER_DEPARTMENT} postes d&apos;agents réels — Direction {member.shortRole} ({member.fullName})
                    </p>
                    <p className="mt-0.5 opacity-90">
                      Chaque agent reçoit un lien unique isolé qui ouvre uniquement sa page de service Pyramide (SANS accès à PY bLOOd) pour connecter son Gmail, WhatsApp, Telegram et téléphone.
                    </p>
                  </div>

                  <form
                    onSubmit={(e) => void handleSaveStaffAgent(e)}
                    className="grid gap-2.5 rounded-2xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-white/5 sm:grid-cols-2 lg:grid-cols-5"
                  >
                    <select
                      value={agentSlot}
                      onChange={(e) => setAgentSlot(Number(e.target.value))}
                      className="h-10 rounded-xl border border-neutral-300 bg-white px-2.5 text-xs font-bold text-neutral-900 dark:border-white/15 dark:bg-[#1f1a16] dark:text-white"
                    >
                      {[1, 2, 3, 4, 5].map((s) => (
                        <option key={s} value={s}>
                          Poste {s} / {EXECUTIVE_STAFF_SLOTS_PER_DEPARTMENT}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={agentFullName}
                      onChange={(e) => setAgentFullName(e.target.value)}
                      placeholder="Nom complet de l'agent…"
                      className="h-10 rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 outline-none focus:border-orange-500 dark:border-white/15 dark:bg-white/5 dark:text-white"
                    />
                    <input
                      type="text"
                      value={agentPositionTitle}
                      onChange={(e) => setAgentPositionTitle(e.target.value)}
                      placeholder="Intitulé du poste…"
                      className="h-10 rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 outline-none focus:border-orange-500 dark:border-white/15 dark:bg-white/5 dark:text-white"
                    />
                    <input
                      type="text"
                      value={agentMatricule}
                      onChange={(e) => setAgentMatricule(e.target.value)}
                      placeholder="Matricule (auto si vide)"
                      className="h-10 rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 outline-none focus:border-orange-500 dark:border-white/15 dark:bg-white/5 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={savingAgent || !agentFullName.trim() || !agentPositionTitle.trim()}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-orange-500 px-3.5 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {editingAgentId ? 'Mettre à jour' : 'Créer le poste'}
                    </button>
                    <input
                      type="text"
                      value={agentProtocolNote}
                      onChange={(e) => setAgentProtocolNote(e.target.value)}
                      placeholder="Consigne / mission spécifique de l'agent (facultatif)…"
                      className="h-10 rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 outline-none focus:border-orange-500 dark:border-white/15 dark:bg-white/5 dark:text-white sm:col-span-2 lg:col-span-4"
                    />
                    {editingAgentId && (
                      <button
                        type="button"
                        onClick={() => resetAgentForm(1)}
                        className="h-10 rounded-xl border border-neutral-300 px-3 text-xs font-bold text-neutral-700 hover:bg-neutral-100 dark:border-white/20 dark:text-neutral-200"
                      >
                        Annuler
                      </button>
                    )}
                  </form>

                  {loadingStaff ? (
                    <p className="text-xs text-neutral-500">Chargement des agents…</p>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                      {[1, 2, 3, 4, 5].map((slot) => {
                        const agent = staffAgents.find(
                          (a) => a.departmentId === member.id && a.slotNumber === slot
                        );
                        if (!agent) {
                          return (
                            <div
                              key={slot}
                              className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-neutral-300 p-4 text-center text-xs text-neutral-500 dark:border-white/15 dark:text-neutral-400"
                            >
                              <UserCheck className="h-5 w-5 opacity-50" />
                              <span className="font-bold">Poste {slot} / 5 libre</span>
                              <button
                                type="button"
                                onClick={() => resetAgentForm(slot)}
                                className="rounded-full bg-orange-500/15 px-3 py-1 text-[11px] font-bold text-orange-700 hover:bg-orange-500/25 dark:text-orange-300"
                              >
                                Assigner un agent
                              </button>
                            </div>
                          );
                        }
                        const serviceUrl = `${window.location.origin}/#service-agent/${encodeURIComponent(agent.id)}`;
                        return (
                          <div
                            key={agent.id}
                            className="space-y-2.5 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#1e1814]"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-[10px] font-bold uppercase text-orange-600 dark:text-orange-300">
                                  Poste {agent.slotNumber} / 5 · {agent.matricule}
                                </span>
                                <h5 className="truncate text-sm font-extrabold text-neutral-900 dark:text-white">
                                  {agent.fullName}
                                </h5>
                                <p className="truncate text-xs text-neutral-600 dark:text-neutral-300">
                                  {agent.positionTitle}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleToggleAgentActive(agent)}
                                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  agent.active
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-red-500/15 text-red-700 dark:text-red-300'
                                }`}
                              >
                                {agent.active ? 'Actif' : 'Suspendu'}
                              </button>
                            </div>

                            <div className="space-y-1 rounded-xl bg-neutral-50 p-2.5 text-[11px] dark:bg-black/30">
                              <p className="flex items-center gap-1.5 truncate text-neutral-700 dark:text-neutral-200">
                                <Mail className="h-3 w-3 text-orange-500 shrink-0" />
                                {agent.gmail || 'Gmail non connecté'}
                              </p>
                              <p className="flex items-center gap-1.5 truncate text-neutral-700 dark:text-neutral-200">
                                <MessageCircle className="h-3 w-3 text-emerald-500 shrink-0" />
                                {agent.whatsapp || 'WhatsApp non connecté'}
                              </p>
                              <p className="flex items-center gap-1.5 truncate text-neutral-700 dark:text-neutral-200">
                                <Send className="h-3 w-3 text-sky-500 shrink-0" />
                                {agent.telegram || 'Telegram non connecté'}
                              </p>
                              <p className="flex items-center gap-1.5 truncate text-neutral-700 dark:text-neutral-200">
                                <Phone className="h-3 w-3 text-amber-500 shrink-0" />
                                {agent.phone || 'Téléphone non renseigné'}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void copyText(`ag_${agent.id}`, serviceUrl)}
                                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-orange-500/15 px-2.5 py-1.5 text-[10px] font-bold text-orange-700 hover:bg-orange-500/25 dark:text-orange-300"
                              >
                                <Link2 className="h-3 w-3" />
                                {copiedKey === `ag_${agent.id}` ? 'Lien copié !' : 'Copier lien service'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAgentId(agent.id);
                                  setAgentSlot(agent.slotNumber);
                                  setAgentFullName(agent.fullName);
                                  setAgentPositionTitle(agent.positionTitle);
                                  setAgentMatricule(agent.matricule);
                                  setAgentProtocolNote(agent.protocolNote || '');
                                }}
                                title="Modifier cet agent"
                                className="rounded-lg border border-neutral-300 p-1.5 text-neutral-600 hover:bg-neutral-100 dark:border-white/15 dark:text-neutral-300"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteAgent(agent.id)}
                                title="Supprimer cet agent"
                                className="rounded-lg border border-red-400/30 p-1.5 text-red-500 hover:bg-red-500/10"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {activeSubTab === 'contracts' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-100">
                <p className="font-bold">Coffre de gestion des contrats — Accès exclusif Fondateur</p>
                <p className="mt-0.5 opacity-90">
                  Centralisez vos contrats Direction IA, Professionnels et Agents personnels. Ce coffre est strictement invisible des utilisateurs, artistes et agents.
                </p>
              </div>

              <form
                onSubmit={(e) => void handleSaveContract(e)}
                className="space-y-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-white/5"
              >
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <select
                    value={contractCategory}
                    onChange={(e) => setContractCategory(e.target.value as ExecutiveContractCategory)}
                    className="h-10 rounded-xl border border-neutral-300 bg-white px-2.5 text-xs font-bold text-neutral-900 dark:border-white/15 dark:bg-[#1f1a16] dark:text-white"
                  >
                    {CONTRACT_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={contractTitle}
                    onChange={(e) => setContractTitle(e.target.value)}
                    placeholder="Titre du contrat…"
                    className="h-10 rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
                  />
                  <input
                    type="text"
                    value={contractCounterparty}
                    onChange={(e) => setContractCounterparty(e.target.value)}
                    placeholder="Signataire / Partenaire / Agent…"
                    className="h-10 rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
                  />
                  <select
                    value={contractDeptId}
                    onChange={(e) => setContractDeptId(e.target.value as ExecutiveMemberId)}
                    className="h-10 rounded-xl border border-neutral-300 bg-white px-2.5 text-xs font-bold text-neutral-900 dark:border-white/15 dark:bg-[#1f1a16] dark:text-white"
                  >
                    {EXECUTIVE_CABINET.map((m) => (
                      <option key={m.id} value={m.id}>{m.shortRole} — {m.fullName}</option>
                    ))}
                  </select>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <input
                    type="date"
                    value={contractStartDate}
                    onChange={(e) => setContractStartDate(e.target.value)}
                    className="h-10 rounded-xl border border-neutral-300 bg-white px-2.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
                  />
                  <input
                    type="date"
                    value={contractEndDate}
                    onChange={(e) => setContractEndDate(e.target.value)}
                    className="h-10 rounded-xl border border-neutral-300 bg-white px-2.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
                  />
                  <select
                    value={contractStatus}
                    onChange={(e) => setContractStatus(e.target.value as ExecutiveContractStatus)}
                    className="h-10 rounded-xl border border-neutral-300 bg-white px-2.5 text-xs font-bold text-neutral-900 dark:border-white/15 dark:bg-[#1f1a16] dark:text-white"
                  >
                    <option value="actif">Actif</option>
                    <option value="en_revision">En révision</option>
                    <option value="archive">Archivé</option>
                  </select>
                  <input
                    type="url"
                    value={contractDocUrl}
                    onChange={(e) => setContractDocUrl(e.target.value)}
                    placeholder="Lien PDF/Drive (facultatif)"
                    className="h-10 rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
                  />
                </div>

                <textarea
                  value={contractClauses}
                  onChange={(e) => setContractClauses(e.target.value)}
                  rows={2}
                  placeholder="Résumé des clauses essentielles, obligations, durée et confidentialité…"
                  className="w-full rounded-xl border border-neutral-300 bg-white p-3 text-xs text-neutral-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
                />

                <div className="flex flex-wrap justify-end gap-2">
                  {editingContractId && (
                    <button
                      type="button"
                      onClick={resetContractForm}
                      className="rounded-xl border border-neutral-300 px-3.5 py-2 text-xs font-bold text-neutral-700 dark:border-white/20 dark:text-neutral-200"
                    >
                      Annuler
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingContract || !contractTitle.trim() || !contractCounterparty.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {editingContractId ? 'Mettre à jour le contrat' : 'Ajouter au coffre'}
                  </button>
                </div>
              </form>

              <div className="flex flex-wrap gap-1.5">
                {([{ id: 'all', label: `Tous (${contracts.length})` }, ...CONTRACT_CATEGORIES.map((c) => ({
                  id: c.id,
                  label: `${c.label} (${contracts.filter((x) => x.category === c.id).length})`,
                }))] as const).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setContractFilter(f.id as ExecutiveContractCategory | 'all')}
                    className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                      contractFilter === f.id
                        ? 'bg-orange-500 text-white'
                        : 'border border-neutral-300 text-neutral-700 hover:bg-neutral-100 dark:border-white/15 dark:text-neutral-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {loadingContracts ? (
                <p className="text-xs text-neutral-500">Chargement du coffre des contrats…</p>
              ) : (
                <div className="space-y-2.5">
                  {contracts
                    .filter((c) => contractFilter === 'all' || c.category === contractFilter)
                    .map((c) => {
                      const catLabel = CONTRACT_CATEGORIES.find((x) => x.id === c.category)?.label || c.category;
                      const statusMeta = CONTRACT_STATUS_LABELS[c.status];
                      const dept = EXECUTIVE_CABINET.find((m) => m.id === c.departmentId);
                      return (
                        <article
                          key={c.id}
                          className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#1e1814]"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] font-bold text-orange-700 dark:text-orange-300">
                                  {catLabel}
                                </span>
                                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.cls}`}>
                                  {statusMeta.label}
                                </span>
                                {dept && (
                                  <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
                                    · {dept.shortRole}
                                  </span>
                                )}
                              </div>
                              <h5 className="mt-1 text-sm font-extrabold text-neutral-900 dark:text-white">
                                {c.title}
                              </h5>
                              <p className="text-xs text-neutral-600 dark:text-neutral-300">
                                Signataire : <strong>{c.counterpartyName}</strong> · Du {c.startDate} au {c.endDate}
                              </p>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  void copyText(
                                    `ct_${c.id}`,
                                    `${c.title} (${catLabel})\nSignataire: ${c.counterpartyName}\nPériode: ${c.startDate} -> ${c.endDate}\nStatut: ${statusMeta.label}\n\n${c.clausesSummary}`
                                  )
                                }
                                className="rounded-lg border border-neutral-300 px-2 py-1 text-[10px] font-bold text-neutral-700 dark:border-white/15 dark:text-neutral-200"
                              >
                                {copiedKey === `ct_${c.id}` ? 'Copié' : 'Copier'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingContractId(c.id);
                                  setContractCategory(c.category);
                                  setContractTitle(c.title);
                                  setContractCounterparty(c.counterpartyName);
                                  setContractDeptId(c.departmentId);
                                  setContractStartDate(c.startDate);
                                  setContractEndDate(c.endDate);
                                  setContractStatus(c.status);
                                  setContractClauses(c.clausesSummary);
                                  setContractDocUrl(c.documentUrl || '');
                                }}
                                className="rounded-lg border border-neutral-300 p-1.5 text-neutral-600 dark:border-white/15 dark:text-neutral-300"
                                title="Modifier"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteContract(c.id)}
                                className="rounded-lg border border-red-400/30 p-1.5 text-red-500 hover:bg-red-500/10"
                                title="Supprimer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                          {c.clausesSummary && (
                            <p className="mt-2 whitespace-pre-wrap rounded-xl bg-neutral-50 p-2.5 text-xs text-neutral-700 dark:bg-black/30 dark:text-neutral-200">
                              {c.clausesSummary}
                            </p>
                          )}
                          {c.documentUrl && (
                            <a
                              href={c.documentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 hover:underline dark:text-orange-300"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Ouvrir la pièce jointe
                            </a>
                          )}
                        </article>
                      );
                    })}
                  {contracts.filter((c) => contractFilter === 'all' || c.category === contractFilter).length === 0 && (
                    <p className="rounded-2xl border border-dashed border-neutral-300 p-5 text-center text-xs text-neutral-500 dark:border-white/15 dark:text-neutral-400">
                      Aucun contrat enregistré dans cette catégorie.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {activeSubTab === 'planning' && (
            <div className="space-y-3">
              {(member.id === 'assistante_ayra' ||
                member.id === 'sg_veronique' ||
                member.id === 'pdg_mamadou_sy') && (
                <ExecutiveMeetingsPanel
                  memberAvatars={memberAvatars}
                  liveContext={liveMetrics as unknown as Record<string, unknown>}
                  defaultRequester={
                    member.id === 'assistante_ayra'
                      ? 'assistante'
                      : member.id === 'sg_veronique'
                        ? 'sg'
                        : 'pdg'
                  }
                  compactPlanningOnly
                  onOpenFullMeetings={() => setActiveSubTab('meetings')}
                />
              )}
              <form onSubmit={(e) => void handleAddPlan(e)} className="grid gap-2 sm:grid-cols-[1fr_140px_130px_auto]">
                <input
                  type="text"
                  value={planTitle}
                  onChange={(e) => setPlanTitle(e.target.value)}
                  placeholder="Nouvelle tâche ou action planifiée…"
                  className="h-10 rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 outline-none focus:border-orange-500 dark:border-white/15 dark:bg-white/5 dark:text-white"
                />
                <input
                  type="date"
                  value={planDueDate}
                  onChange={(e) => setPlanDueDate(e.target.value)}
                  className="h-10 rounded-xl border border-neutral-300 bg-white px-2.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
                />
                <select
                  value={planPriority}
                  onChange={(e) => setPlanPriority(e.target.value as ExecutivePlanItem['priority'])}
                  className="h-10 rounded-xl border border-neutral-300 bg-white px-2.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-[#1f1a16] dark:text-white"
                >
                  <option value="normale">Normale</option>
                  <option value="haute">Haute</option>
                  <option value="urgente">Urgente</option>
                </select>
                <button
                  type="submit"
                  className="inline-flex h-10 items-center justify-center gap-1 rounded-xl bg-orange-500 px-3.5 text-xs font-bold text-white hover:bg-orange-600"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter
                </button>
              </form>

              {plans.length === 0 && (
                <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-neutral-300 p-5 text-center text-xs text-neutral-500 dark:border-white/15 dark:text-neutral-400">
                  <span>Aucun programme enregistré pour {member.fullName}.</span>
                  <button
                    type="button"
                    onClick={() => void handleSeedDefaultPlans()}
                    className="rounded-full bg-orange-500/15 px-3 py-1.5 font-bold text-orange-700 hover:bg-orange-500/25 dark:text-orange-300"
                  >
                    Charger le planning initial recommandé
                  </button>
                </div>
              )}

              <div className="space-y-2">
                {plans.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-3 dark:border-white/10 dark:bg-white/5"
                  >
                    <button
                      type="button"
                      onClick={() => void handleTogglePlan(item)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          item.done ? 'text-emerald-500' : 'text-neutral-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <p
                          className={`truncate text-xs font-bold ${
                            item.done
                              ? 'text-neutral-400 line-through'
                              : 'text-neutral-900 dark:text-white'
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="text-[10px] text-neutral-500 dark:text-neutral-400">
                          Échéance : {item.dueDate} · Priorité : {item.priority}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeletePlan(item.id)}
                      className="rounded-lg p-1.5 text-neutral-400 hover:bg-red-500/10 hover:text-red-500"
                      title="Supprimer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSubTab === 'notes' && (
            <div className="space-y-3">
              <form onSubmit={(e) => void handleAddNote(e)} className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder={`Ajouter une remarque ou directive pour ${member.fullName}…`}
                  className="h-10 flex-1 rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 outline-none focus:border-orange-500 dark:border-white/15 dark:bg-white/5 dark:text-white"
                />
                <button
                  type="submit"
                  className="inline-flex h-10 items-center justify-center gap-1 rounded-xl bg-orange-500 px-4 text-xs font-bold text-white hover:bg-orange-600"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Noter
                </button>
              </form>
              <div className="space-y-2">
                {notes.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-neutral-300 p-5 text-center text-xs text-neutral-500 dark:border-white/15 dark:text-neutral-400">
                    Aucune remarque enregistrée pour cette Direction.
                  </p>
                ) : (
                  notes.map((n) => (
                    <div
                      key={n.id}
                      className="flex items-start justify-between gap-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-3 dark:border-white/10 dark:bg-white/5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs text-neutral-800 dark:text-neutral-100">{n.content}</p>
                        <p className="mt-1 text-[10px] font-semibold text-neutral-500 dark:text-neutral-400">
                          {n.author}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteNote(n.id)}
                        className="rounded-lg p-1.5 text-neutral-400 hover:bg-red-500/10 hover:text-red-500"
                        title="Supprimer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeSubTab === 'statements' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-orange-500/25 bg-orange-500/5 p-3">
                <select
                  value={reportPeriod}
                  onChange={(e) => setReportPeriod(e.target.value as ExecutiveReportPeriod)}
                  className="h-9 rounded-xl border border-neutral-300 bg-white px-3 text-xs font-bold text-neutral-900 dark:border-white/15 dark:bg-[#1f1a16] dark:text-white"
                >
                  {REPORT_PERIODS.map((p) => (
                    <option key={p.id} value={p.id}>
                      Rapport {p.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void handleGenerateStatement()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-orange-500 px-4 text-xs font-bold text-white hover:bg-orange-600"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Générer le rapport automatisé
                </button>
                <span className="text-[11px] text-neutral-600 dark:text-neutral-300">
                  Gestion · Comptabilité · Plaintes · Finance · Affaires juridiques · Innovation & Constance
                </span>
              </div>

              {statements.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-neutral-300 p-5 text-center text-xs text-neutral-500 dark:border-white/15 dark:text-neutral-400">
                  Cliquez sur « Générer le rapport automatisé » pour archiver un relevé officiel basé sur les données en direct.
                </p>
              ) : (
                <div className="space-y-3">
                  {statements.map((st) => (
                    <article
                      key={st.id}
                      className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-black/25"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-extrabold text-neutral-900 dark:text-white">
                          {st.title}
                        </h4>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void copyText(st.id, `${st.title}\n\n${st.body}`)}
                            className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-[10px] font-bold text-neutral-700 hover:bg-neutral-100 dark:border-white/15 dark:bg-white/10 dark:text-neutral-200"
                          >
                            <ClipboardCopy className="h-3 w-3" />
                            {copiedKey === st.id ? 'Copié !' : 'Copier'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteStatement(st.id)}
                            className="rounded-lg p-1.5 text-neutral-400 hover:bg-red-500/10 hover:text-red-500"
                            title="Supprimer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-relaxed text-neutral-700 dark:text-neutral-200">
                        {st.body}
                      </pre>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        </div>
      </div>

      {editorTarget && (
        <MediaEditorModal
          file={editorTarget.file}
          mode={editorTarget.field === 'photoUrl' ? 'cover' : 'post'}
          onCancel={() => setEditorTarget(null)}
          onApply={(res) => void handleApplyEditedProfileImage(res)}
        />
      )}
    </div>
  );
};
