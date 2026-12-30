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
  updateDoc,
} from 'firebase/firestore';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileText,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Plus,
  Send,
  Square,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { db } from '../lib/firebase';
import {
  EXECUTIVE_VOICE_PROFILES,
  speakExecutiveText,
  stopExecutiveSpeech,
} from '../lib/executiveVoice';
import { ExecutiveAudioPlayer } from './ExecutiveAudioPlayer';
import { EXECUTIVE_CABINET } from '../shared/pyramideLogic';
import type {
  ExecutiveMeetingMessage,
  ExecutiveMeetingRecord,
  ExecutiveMeetingRequester,
  ExecutiveMeetingStatus,
  ExecutiveMemberId,
} from '../types/pyramide';

interface ExecutiveMeetingsPanelProps {
  memberAvatars: Partial<Record<ExecutiveMemberId, string>>;
  liveContext: Record<string, unknown>;
  defaultRequester?: ExecutiveMeetingRequester;
  compactPlanningOnly?: boolean;
  onOpenFullMeetings?: (meetingId?: string) => void;
}

const DIRECTORS = EXECUTIVE_CABINET.filter((m) => !m.isFounder);

const STATUS_META: Record<ExecutiveMeetingStatus, { label: string; cls: string }> = {
  planifiee: {
    label: 'Planifiée',
    cls: 'bg-sky-500/15 text-sky-700 border-sky-500/30 dark:text-sky-300',
  },
  en_cours: {
    label: 'En cours',
    cls: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300',
  },
  terminee: {
    label: 'Clôturée',
    cls: 'bg-neutral-500/15 text-neutral-600 border-neutral-500/30 dark:text-neutral-300',
  },
};

const REQUESTER_LABELS: Record<ExecutiveMeetingRequester, string> = {
  pdg: 'Mamadou SY (PDG)',
  assistante: 'Monguibi Roxane SY (Assistante)',
  sg: 'Ismaëla SY (Secrétariat Général)',
};

const LOCAL_MEETINGS_KEY = 'pyramide_exec_meetings_v1';
const LOCAL_MEETING_MSGS_PREFIX = 'pyramide_exec_meeting_msgs_v1_';

function readLocalMeetings(): ExecutiveMeetingRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_MEETINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ExecutiveMeetingRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalMeetings(list: ExecutiveMeetingRecord[]): void {
  try {
    localStorage.setItem(LOCAL_MEETINGS_KEY, JSON.stringify(list.slice(0, 40)));
  } catch {
    // ignore storage quota
  }
}

function readLocalMeetingMsgs(meetingId: string): ExecutiveMeetingMessage[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_MEETING_MSGS_PREFIX}${meetingId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ExecutiveMeetingMessage[]) : [];
  } catch {
    return [];
  }
}

function writeLocalMeetingMsgs(meetingId: string, list: ExecutiveMeetingMessage[]): void {
  try {
    localStorage.setItem(`${LOCAL_MEETING_MSGS_PREFIX}${meetingId}`, JSON.stringify(list.slice(-80)));
  } catch {
    // ignore storage quota
  }
}

function mergeById<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of secondary) map.set(item.id, item);
  for (const item of primary) map.set(item.id, item);
  return Array.from(map.values());
}

function defaultDateTimeLocal(): string {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const ExecutiveMeetingsPanel: React.FC<ExecutiveMeetingsPanelProps> = ({
  memberAvatars,
  liveContext,
  defaultRequester = 'pdg',
  compactPlanningOnly = false,
  onOpenFullMeetings,
}) => {
  const [meetings, setMeetings] = useState<ExecutiveMeetingRecord[]>(() => readLocalMeetings());
  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(null);
  const selectedMeetingIdRef = useRef<string | null>(null);
  const [messages, setMessages] = useState<ExecutiveMeetingMessage[]>([]);
  const [loading, setLoading] = useState(false);

  // Create form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState('');
  const [agenda, setAgenda] = useState('');
  const [scheduledAt, setScheduledAt] = useState(defaultDateTimeLocal);
  const [requestedBy, setRequestedBy] = useState<ExecutiveMeetingRequester>(defaultRequester);
  const [selectedIds, setSelectedIds] = useState<ExecutiveMemberId[]>(
    DIRECTORS.map((d) => d.id)
  );
  const [creating, setCreating] = useState(false);

  // Chat in meeting room
  const [targetMember, setTargetMember] = useState<'all' | ExecutiveMemberId>('all');
  const [chatInput, setChatInput] = useState('');
  const [sending, setSending] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [voiceSourceBadge, setVoiceSourceBadge] = useState<'neural' | 'browser' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [audioCallActive, setAudioCallActive] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [activeSpeakerId, setActiveSpeakerId] = useState<ExecutiveMemberId | null>(null);
  const audioCallActiveRef = useRef(false);

  useEffect(() => {
    audioCallActiveRef.current = audioCallActive;
  }, [audioCallActive]);

  useEffect(() => {
    if (!audioCallActive) {
      setCallSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [audioCallActive]);

  useEffect(() => {
    selectedMeetingIdRef.current = selectedMeetingId;
  }, [selectedMeetingId]);

  useEffect(() => {
    setRequestedBy(defaultRequester);
  }, [defaultRequester]);

  useEffect(() => {
    return () => {
      audioCallActiveRef.current = false;
      stopExecutiveSpeech();
    };
  }, []);

  const persistMeetings = useCallback((next: ExecutiveMeetingRecord[]) => {
    setMeetings(next);
    writeLocalMeetings(next);
  }, []);

  const loadMeetings = useCallback(async () => {
    setLoading(true);
    const localRows = readLocalMeetings();
    try {
      const q = query(
        collection(db, 'executiveMeetings'),
        orderBy('createdAt', 'desc'),
        limit(30)
      );
      const snap = await getDocs(q);
      const remoteRows = snap.docs.map((d) => ({
        ...(d.data() as Omit<ExecutiveMeetingRecord, 'id'>),
        id: d.id,
      }));
      const merged = mergeById(remoteRows, localRows);
      persistMeetings(merged);
      if (!selectedMeetingIdRef.current && merged.length > 0 && !compactPlanningOnly) {
        setSelectedMeetingId(merged[0].id);
      }
    } catch {
      // Fallback sans orderBy si index manquant
      try {
        const snap = await getDocs(query(collection(db, 'executiveMeetings'), limit(30)));
        const remoteRows = snap.docs
          .map((d) => ({ ...(d.data() as Omit<ExecutiveMeetingRecord, 'id'>), id: d.id }))
          .sort((a, b) => String(b.scheduledAt || '').localeCompare(String(a.scheduledAt || '')));
        const merged = mergeById(remoteRows, localRows);
        persistMeetings(merged);
        if (!selectedMeetingIdRef.current && merged.length > 0 && !compactPlanningOnly) {
          setSelectedMeetingId(merged[0].id);
        }
      } catch {
        // Ne jamais écraser les réunions locales existantes en cas de latence réseau
        if (localRows.length > 0) {
          setMeetings(localRows);
          if (!selectedMeetingIdRef.current && !compactPlanningOnly) {
            setSelectedMeetingId(localRows[0].id);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, [compactPlanningOnly, persistMeetings]);

  useEffect(() => {
    void loadMeetings();
  }, [loadMeetings]);

  const loadMessages = useCallback(async (meetingId: string) => {
    const localMsgs = readLocalMeetingMsgs(meetingId);
    if (localMsgs.length > 0) {
      setMessages(localMsgs);
    }
    try {
      const q = query(
        collection(db, 'executiveMeetings', meetingId, 'messages'),
        orderBy('createdAt', 'asc'),
        limit(80)
      );
      const snap = await getDocs(q);
      const remoteMsgs = snap.docs.map((d) => ({
        ...(d.data() as Omit<ExecutiveMeetingMessage, 'id'>),
        id: d.id,
      }));
      const merged = mergeById(remoteMsgs, localMsgs);
      setMessages(merged);
      writeLocalMeetingMsgs(meetingId, merged);
    } catch {
      try {
        const snap = await getDocs(
          query(collection(db, 'executiveMeetings', meetingId, 'messages'), limit(80))
        );
        const remoteMsgs = snap.docs.map((d) => ({
          ...(d.data() as Omit<ExecutiveMeetingMessage, 'id'>),
          id: d.id,
        }));
        const merged = mergeById(remoteMsgs, localMsgs);
        setMessages(merged);
        writeLocalMeetingMsgs(meetingId, merged);
      } catch {
        setMessages(localMsgs);
      }
    }
  }, []);

  useEffect(() => {
    if (selectedMeetingId && !compactPlanningOnly) {
      void loadMessages(selectedMeetingId);
    }
  }, [selectedMeetingId, compactPlanningOnly, loadMessages]);

  const activeMeeting = useMemo(
    () => meetings.find((m) => m.id === selectedMeetingId) ?? null,
    [meetings, selectedMeetingId]
  );

  const speakMessage = useCallback(
    async (id: string, text: string, memberId?: ExecutiveMemberId) => {
      const targetId: ExecutiveMemberId = memberId || 'assistante_ayra';
      setSpeakingId(id);
      await speakExecutiveText({
        memberId: targetId,
        text,
        onStart: (source) => {
          setSpeakingId(id);
          setVoiceSourceBadge(source);
        },
        onEnd: () => {
          setSpeakingId((cur) => (cur === id ? null : cur));
        },
      });
    },
    []
  );

  const stopSpeech = useCallback(() => {
    stopExecutiveSpeech();
    setSpeakingId(null);
    setActiveSpeakerId(null);
  }, []);

  const formatCallTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleToggleAudioCall = async () => {
    if (!activeMeeting) return;
    if (audioCallActive) {
      setAudioCallActive(false);
      audioCallActiveRef.current = false;
      stopSpeech();
      setNotice('Appel audio avec la Direction coupé.');
      return;
    }
    if (activeMeeting.status === 'planifiee') {
      await handleStatusChange(activeMeeting, 'en_cours');
    }
    setAudioCallActive(true);
    audioCallActiveRef.current = true;
    setAutoSpeak(true);
    setNotice('Appel audio ouvert avec les Administrateurs sélectionnés.');

    const firstId = activeMeeting.participantIds[0];
    if (firstId) {
      const vp = EXECUTIVE_VOICE_PROFILES[firstId];
      setActiveSpeakerId(firstId);
      await speakMessage(
        `call_join_${firstId}`,
        `Monsieur le Fondateur, ${vp ? EXECUTIVE_CABINET.find((x) => x.id === firstId)?.fullName : 'la Direction'} est en ligne pour la réunion ${activeMeeting.title}.`,
        firstId
      );
      setActiveSpeakerId(null);
    }
  };

  const handleAudioRoundtable = async () => {
    if (!activeMeeting || sending) return;
    if (!audioCallActive) {
      setAudioCallActive(true);
      audioCallActiveRef.current = true;
      setAutoSpeak(true);
    }
    setNotice('Tour de table audio en cours avec les Administrateurs...');
    for (const pid of activeMeeting.participantIds) {
      if (!audioCallActiveRef.current) break;
      const p = EXECUTIVE_CABINET.find((x) => x.id === pid);
      const vp = EXECUTIVE_VOICE_PROFILES[pid];
      if (!p || !vp) continue;
      setActiveSpeakerId(pid);
      await speakMessage(`round_${pid}`, vp.samplePhrase, pid);
    }
    setActiveSpeakerId(null);
  };

  const handleEndMeeting = async (meeting: ExecutiveMeetingRecord) => {
    setAudioCallActive(false);
    audioCallActiveRef.current = false;
    stopSpeech();
    setSending(false);
    await handleStatusChange(meeting, 'terminee');
    setNotice(`Fin de la réunion « ${meeting.title} ». L'appel audio est coupé.`);
  };

  const toggleParticipant = (id: ExecutiveMemberId) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setNotice('Veuillez renseigner l’objet de la réunion.');
      return;
    }
    if (selectedIds.length === 0) {
      setNotice('Sélectionnez au moins un administrateur (ou toute la Direction).');
      return;
    }
    setCreating(true);
    setNotice(null);

    const baseMeeting = {
      title: title.trim().slice(0, 140),
      agenda: agenda.trim().slice(0, 800),
      scheduledAt,
      requestedBy,
      participantIds: [...selectedIds],
      status: 'en_cours' as ExecutiveMeetingStatus,
    };

    try {
      const ref = await addDoc(collection(db, 'executiveMeetings'), {
        ...baseMeeting,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const created: ExecutiveMeetingRecord = {
        ...baseMeeting,
        id: ref.id,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const next = [created, ...meetings.filter((m) => m.id !== created.id)];
      persistMeetings(next);
      setSelectedMeetingId(ref.id);
      setMessages([]);
      writeLocalMeetingMsgs(ref.id, []);
      setTitle('');
      setAgenda('');
      setShowCreateForm(false);
      setNotice(`Réunion « ${created.title} » ouverte et enregistrée au planning.`);
    } catch {
      // Secours local immédiat pour tester sans aucune interruption
      const localId = `local_mtg_${Date.now()}`;
      const created: ExecutiveMeetingRecord = {
        ...baseMeeting,
        id: localId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const next = [created, ...meetings];
      persistMeetings(next);
      setSelectedMeetingId(localId);
      setMessages([]);
      writeLocalMeetingMsgs(localId, []);
      setTitle('');
      setAgenda('');
      setShowCreateForm(false);
      setNotice(
        `Réunion « ${created.title} » ouverte en mode test local (connexion base de données temporairement indisponible).`
      );
    } finally {
      setCreating(false);
    }
  };

  const handleStatusChange = async (meeting: ExecutiveMeetingRecord, status: ExecutiveMeetingStatus) => {
    const next = meetings.map((m) => (m.id === meeting.id ? { ...m, status } : m));
    persistMeetings(next);
    if (meeting.id.startsWith('local_mtg_')) return;
    try {
      await updateDoc(doc(db, 'executiveMeetings', meeting.id), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch {
      setNotice('Statut mis à jour localement (synchronisation cloud en attente).');
    }
  };

  const handleDeleteMeeting = async (meetingId: string) => {
    const next = meetings.filter((m) => m.id !== meetingId);
    persistMeetings(next);
    try {
      localStorage.removeItem(`${LOCAL_MEETING_MSGS_PREFIX}${meetingId}`);
    } catch {
      // ignore
    }
    if (selectedMeetingId === meetingId) {
      setSelectedMeetingId(null);
      setMessages([]);
    }
    if (!meetingId.startsWith('local_mtg_')) {
      try {
        await deleteDoc(doc(db, 'executiveMeetings', meetingId));
      } catch {
        // already removed locally
      }
    }
  };

  const handleSendGroupMessage = async (e?: React.FormEvent, preset?: string) => {
    e?.preventDefault();
    if (!activeMeeting || sending) return;
    const text = (preset ?? chatInput).trim();
    if (!text) return;

    setSending(true);
    setChatInput('');
    setNotice(null);

    const isLocalMeeting = activeMeeting.id.startsWith('local_mtg_');
    let nextMsgs = [...messages];

    try {
      const founderPayload = {
        meetingId: activeMeeting.id,
        senderRole: 'founder' as const,
        senderMemberId: 'pdg_mamadou_sy' as ExecutiveMemberId,
        senderName: 'Mamadou SY (PDG)',
        text,
      };
      let founderId = `local_msg_${Date.now()}_f`;
      if (!isLocalMeeting) {
        try {
          const fRef = await addDoc(
            collection(db, 'executiveMeetings', activeMeeting.id, 'messages'),
            { ...founderPayload, createdAt: serverTimestamp() }
          );
          founderId = fRef.id;
        } catch {
          // conserve l'ID local pour ne jamais couper la réunion
        }
      }
      const founderMsg: ExecutiveMeetingMessage = {
        ...founderPayload,
        id: founderId,
        createdAt: new Date().toISOString(),
      };
      nextMsgs = [...nextMsgs, founderMsg];
      setMessages(nextMsgs);
      writeLocalMeetingMsgs(activeMeeting.id, nextMsgs);

      const effectiveResponders =
        targetMember === 'all' ? activeMeeting.participantIds : [targetMember];

      for (const memberId of effectiveResponders) {
        const profile = EXECUTIVE_CABINET.find((m) => m.id === memberId);
        if (!profile) continue;
        let replyText = `Bien reçu Monsieur le Fondateur. ${profile.shortRole} prend en charge « ${text.slice(0, 120)} » selon la Charte Pyramide.`;
        try {
          const resp = await fetch('/api/ai/executive', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              memberId,
              channel: 'PY bLOOd',
              message: `[Réunion Direction : ${activeMeeting.title}${activeMeeting.agenda ? ` | Ordre du jour : ${activeMeeting.agenda}` : ''}] Intervention du Fondateur : ${text}`,
              history: nextMsgs.slice(-6).map((m) => ({
                role: m.senderRole === 'founder' ? 'user' : 'model',
                text: `${m.senderName}: ${m.text}`,
              })),
              context: liveContext,
            }),
          });
          if (resp.ok) {
            const data = (await resp.json()) as { reply?: string };
            if (typeof data.reply === 'string' && data.reply.trim()) {
              replyText = data.reply.trim();
            }
          }
        } catch {
          // garde la réponse locale courte
        }

        const dirPayload = {
          meetingId: activeMeeting.id,
          senderRole: 'director' as const,
          senderMemberId: memberId,
          senderName: `${profile.fullName} (${profile.shortRole})`,
          text: replyText,
        };
        let dirId = `local_msg_${Date.now()}_${memberId}`;
        if (!isLocalMeeting) {
          try {
            const dRef = await addDoc(
              collection(db, 'executiveMeetings', activeMeeting.id, 'messages'),
              { ...dirPayload, createdAt: serverTimestamp() }
            );
            dirId = dRef.id;
          } catch {
            // garde localement sans interruption
          }
        }
        const dirMsg: ExecutiveMeetingMessage = {
          ...dirPayload,
          id: dirId,
          createdAt: new Date().toISOString(),
        };
        nextMsgs = [...nextMsgs, dirMsg];
        setMessages(nextMsgs);
        writeLocalMeetingMsgs(activeMeeting.id, nextMsgs);

        if (autoSpeak) {
          // Attente séquentielle pour que chaque administrateur parle entièrement sans être coupé
          await speakMessage(dirId, replyText, memberId);
        }
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Erreur lors de l’envoi en réunion.');
    } finally {
      setSending(false);
    }
  };

  const handleGenerateMinutes = async () => {
    if (!activeMeeting) return;
    const participantNames = activeMeeting.participantIds
      .map((id) => EXECUTIVE_CABINET.find((m) => m.id === id)?.fullName || id)
      .join(', ');
    const founderNotes = messages
      .filter((m) => m.senderRole === 'founder')
      .map((m) => `• ${m.text}`)
      .slice(-8)
      .join('\n');
    const dirPoints = messages
      .filter((m) => m.senderRole === 'director')
      .map((m) => `• ${m.senderName} : ${m.text.replace(/\s+/g, ' ').slice(0, 180)}...`)
      .slice(-8)
      .join('\n');

    const nowIso = new Date().toISOString();
    const minutesSummary = [
      `PROCÈS-VERBAL DE RÉUNION — PYRAMIDE bL💿📀d`,
      `Objet : ${activeMeeting.title}`,
      `Date / Heure : ${activeMeeting.scheduledAt.replace('T', ' ')}`,
      `Demandée par : ${REQUESTER_LABELS[activeMeeting.requestedBy]}`,
      `Participants : Mamadou SY (PDG), ${participantNames}`,
      activeMeeting.agenda ? `Ordre du jour : ${activeMeeting.agenda}` : '',
      '',
      `CONSIGNES & POINTS SOULEVÉS PAR LE FONDATEUR :`,
      founderNotes || '• Aucun point enregistré.',
      '',
      `SYNTHÈSE DES INTERVENTIONS DE LA DIRECTION :`,
      dirPoints || '• Aucune intervention enregistrée.',
      '',
      `DÉCISIONS & SUIVI :`,
      `• Dossier archivé auprès de Monguibi Roxane SY (Assistante) et Ismaëla SY (Secrétariat Général).`,
      `• Les engagements majeurs restent soumis à l’approbation finale de Mamadou SY (027PYB0001).`,
    ]
      .filter(Boolean)
      .join('\n');

    const next = meetings.map((m) =>
      m.id === activeMeeting.id
        ? { ...m, minutesSummary, minutesGeneratedAt: nowIso, status: 'terminee' as ExecutiveMeetingStatus }
        : m
    );
    persistMeetings(next);

    if (activeMeeting.id.startsWith('local_mtg_')) {
      setNotice('Procès-verbal généré et archivé dans la réunion (mode test local).');
      return;
    }

    try {
      await updateDoc(doc(db, 'executiveMeetings', activeMeeting.id), {
        minutesSummary,
        minutesGeneratedAt: nowIso,
        status: 'terminee',
        updatedAt: serverTimestamp(),
      });
      setNotice('Procès-verbal généré et archivé dans la réunion.');
    } catch {
      setNotice('Procès-verbal sauvegardé localement (synchronisation cloud en attente).');
    }
  };

  const renderAvatar = (memberId?: ExecutiveMemberId, fallback = '👑', size = 'h-7 w-7') => {
    const src = memberId ? memberAvatars[memberId] : undefined;
    if (src) {
      return (
        <img
          src={src}
          alt={fallback}
          className={`${size} rounded-full object-cover border border-white/25 shrink-0`}
        />
      );
    }
    return (
      <span
        className={`${size} rounded-full bg-orange-500/20 text-xs flex items-center justify-center shrink-0`}
      >
        {fallback}
      </span>
    );
  };

  if (compactPlanningOnly) {
    return (
      <div className="rounded-2xl border border-orange-500/30 bg-orange-500/5 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-orange-500" />
            <h4 className="text-xs font-extrabold text-neutral-900 dark:text-white">
              Planning des réunions de Direction ({meetings.length})
            </h4>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl bg-orange-500 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-orange-600"
          >
            <Plus className="h-3.5 w-3.5" />
            {showCreateForm ? 'Fermer' : 'Planifier une réunion'}
          </button>
        </div>

        {showCreateForm && (
          <form onSubmit={(e) => void handleCreateMeeting(e)} className="space-y-2.5 rounded-xl border border-neutral-200 bg-white p-3 dark:border-white/10 dark:bg-black/30">
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Objet de la réunion *"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded-xl border border-neutral-300 bg-neutral-50 px-3 py-2 text-xs dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
              <input
                type="datetime-local"
                required
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="rounded-xl border border-neutral-300 bg-neutral-50 px-3 py-2 text-xs dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
            </div>
            <input
              type="text"
              placeholder="Ordre du jour succinct"
              value={agenda}
              onChange={(e) => setAgenda(e.target.value)}
              className="w-full rounded-xl border border-neutral-300 bg-neutral-50 px-3 py-2 text-xs dark:border-white/15 dark:bg-white/5 dark:text-white"
            />
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedIds(DIRECTORS.map((d) => d.id))}
                className="rounded-full border border-orange-500/40 bg-orange-500/10 px-2.5 py-1 text-[10px] font-bold text-orange-700 dark:text-orange-300"
              >
                Tous
              </button>
              {DIRECTORS.map((d) => {
                const active = selectedIds.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => toggleParticipant(d.id)}
                    className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold ${
                      active
                        ? 'border-orange-500 bg-orange-500 text-white'
                        : 'border-neutral-300 text-neutral-600 dark:border-white/15 dark:text-neutral-300'
                    }`}
                  >
                    {d.shortRole}
                  </button>
                );
              })}
            </div>
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-orange-500 px-4 py-1.5 text-xs font-bold text-white disabled:opacity-60"
            >
              {creating ? 'Création...' : 'Enregistrer au planning'}
            </button>
          </form>
        )}

        {meetings.length === 0 ? (
          <p className="text-[11px] text-neutral-500">Aucune réunion planifiée pour le moment.</p>
        ) : (
          <div className="space-y-2">
            {meetings.slice(0, 6).map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-black/25"
              >
                <div className="min-w-0">
                  <p className="font-bold truncate text-neutral-900 dark:text-white">{m.title}</p>
                  <p className="text-[10px] text-neutral-500">
                    {m.scheduledAt.replace('T', ' ')} · {m.participantIds.length} dir. · {REQUESTER_LABELS[m.requestedBy]}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${STATUS_META[m.status].cls}`}>
                    {STATUS_META[m.status].label}
                  </span>
                  {onOpenFullMeetings && (
                    <button
                      type="button"
                      onClick={() => onOpenFullMeetings(m.id)}
                      className="rounded-lg bg-orange-500/15 px-2 py-1 text-[10px] font-bold text-orange-700 dark:text-orange-300"
                    >
                      Rejoindre
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-4">
      {/* Header actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="min-w-0">
          <h4 className="text-sm font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">
            <Users className="h-4 w-4 shrink-0 text-orange-500" />
            <span className="truncate">Salle de Réunion Direction ({meetings.length})</span>
          </h4>
          <p className="text-[11px] text-neutral-500">
            Appel audio avec les Adm · Chat groupe · Synthèse vocale &amp; PV · Adapté à votre écran.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoSpeak((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-bold ${
              autoSpeak
                ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'border-neutral-300 text-neutral-600 dark:border-white/20 dark:text-neutral-300'
            }`}
          >
            {autoSpeak ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            Audio auto {autoSpeak ? 'ON' : 'OFF'}
          </button>
          {activeMeeting && activeMeeting.status !== 'terminee' && (
            <button
              type="button"
              onClick={() => void handleEndMeeting(activeMeeting)}
              className="inline-flex items-center gap-1 rounded-xl bg-red-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-red-700"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              Fin de la Réunion
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl bg-orange-500 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-orange-600"
          >
            <Plus className="h-3.5 w-3.5" />
            {showCreateForm ? 'Fermer' : 'Nouvelle réunion'}
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          {notice}
        </div>
      )}

      {showCreateForm && (
        <form
          onSubmit={(e) => void handleCreateMeeting(e)}
          className="rounded-2xl border border-orange-500/35 bg-orange-500/5 p-4 space-y-3"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              placeholder="Objet de la réunion *"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-black/30 dark:text-white"
            />
            <input
              type="datetime-local"
              required
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-black/30 dark:text-white"
            />
            <select
              value={requestedBy}
              onChange={(e) => setRequestedBy(e.target.value as ExecutiveMeetingRequester)}
              className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#1f1a16] dark:text-white"
            >
              <option value="pdg">Demandée par : Mamadou SY (PDG)</option>
              <option value="assistante">Planifiée par : Monguibi Roxane SY</option>
              <option value="sg">Planifiée par : Ismaëla SY (SG)</option>
            </select>
          </div>
          <textarea
            rows={2}
            placeholder="Ordre du jour, décisions attendues..."
            value={agenda}
            onChange={(e) => setAgenda(e.target.value)}
            className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-black/30 dark:text-white"
          />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-neutral-700 dark:text-neutral-200">
                Participants ({selectedIds.length} / {DIRECTORS.length}) :
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedIds(DIRECTORS.map((d) => d.id))}
                  className="font-bold text-orange-600 hover:underline dark:text-orange-300"
                >
                  Toute la Direction
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-neutral-500 hover:underline"
                >
                  Aucun
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {DIRECTORS.map((d) => {
                const selected = selectedIds.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => toggleParticipant(d.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      selected
                        ? 'border-orange-500 bg-orange-500 text-white'
                        : 'border-neutral-300 bg-white text-neutral-700 dark:border-white/15 dark:bg-white/5 dark:text-neutral-200'
                    }`}
                  >
                    {renderAvatar(d.id, d.badgeEmoji, 'h-5 w-5')}
                    <span>{d.fullName}</span>
                    <span className="opacity-75 text-[10px]">({d.shortRole})</span>
                  </button>
                );
              })}
            </div>
          </div>
          <button
            type="submit"
            disabled={creating}
            className="rounded-xl bg-orange-500 px-5 py-2 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-60"
          >
            {creating ? 'Ouverture...' : 'Convoquer & ouvrir la réunion'}
          </button>
        </form>
      )}

      {/* Split view: Planning sidebar + Active meeting room constrained to normal device width */}
      <div className="grid w-full min-w-0 gap-4 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-4 space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wide text-neutral-500">
            Planning des réunions
          </p>
          {loading && meetings.length === 0 ? (
            <p className="text-xs text-neutral-500">Chargement...</p>
          ) : meetings.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-neutral-300 p-5 text-center text-xs text-neutral-500 dark:border-white/15">
              Aucune réunion créée. Cliquez sur « Nouvelle réunion » pour convoquer la Direction.
            </div>
          ) : (
            <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
              {meetings.map((m) => {
                const active = m.id === activeMeeting?.id;
                const st = STATUS_META[m.status];
                return (
                  <div
                    key={m.id}
                    onClick={() => setSelectedMeetingId(m.id)}
                    className={`cursor-pointer rounded-2xl border p-3 space-y-1.5 transition ${
                      active
                        ? 'border-orange-500 bg-orange-500/10'
                        : 'border-neutral-200 bg-neutral-50 hover:border-orange-400/50 dark:border-white/10 dark:bg-white/5'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-extrabold text-neutral-900 dark:text-white line-clamp-1">
                        {m.title}
                      </p>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteMeeting(m.id);
                        }}
                        className="text-neutral-400 hover:text-red-500 shrink-0"
                        title="Supprimer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="text-[10px] text-neutral-500">
                      {m.scheduledAt.replace('T', ' ')} · {m.participantIds.length} participant(s)
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>
                        {st.label}
                      </span>
                      <span className="text-[10px] text-neutral-500 truncate">
                        {REQUESTER_LABELS[m.requestedBy]}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="min-w-0 lg:col-span-8">
          {!activeMeeting ? (
            <div className="rounded-2xl border border-dashed border-neutral-300 p-8 text-center text-xs text-neutral-500 dark:border-white/15">
              Sélectionnez ou créez une réunion pour démarrer la discussion de groupe et l’appel audio avec les Adm.
            </div>
          ) : (
            <div className="w-full min-w-0 rounded-2xl border border-neutral-200 bg-white p-3.5 sm:p-4 space-y-3 dark:border-white/10 dark:bg-black/25">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-neutral-200 pb-3 dark:border-white/10">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h5 className="text-sm font-extrabold text-neutral-900 dark:text-white break-words">
                      {activeMeeting.title}
                    </h5>
                    <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${STATUS_META[activeMeeting.status].cls}`}>
                      {STATUS_META[activeMeeting.status].label}
                    </span>
                  </div>
                  {activeMeeting.agenda && (
                    <p className="text-[11px] text-neutral-600 dark:text-neutral-300">
                      Ordre du jour : {activeMeeting.agenda}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {activeMeeting.participantIds.map((pid) => {
                      const p = EXECUTIVE_CABINET.find((x) => x.id === pid);
                      if (!p) return null;
                      const vp = EXECUTIVE_VOICE_PROFILES[pid];
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() =>
                            speakingId === `preview_${pid}`
                              ? stopSpeech()
                              : void speakMessage(`preview_${pid}`, vp.samplePhrase, pid)
                          }
                          title={`Tester la voix de ${p.fullName} (${vp.label})`}
                          className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold hover:border-orange-500 dark:border-white/10 dark:bg-white/10"
                        >
                          {renderAvatar(pid, p.badgeEmoji, 'h-4 w-4')}
                          <span>{p.fullName}</span>
                          {speakingId === `preview_${pid}` ? (
                            <Square className="h-2.5 w-2.5 text-orange-500" />
                          ) : (
                            <Volume2 className="h-2.5 w-2.5 text-orange-500" />
                          )}
                        </button>
                      );
                    })}
                    {voiceSourceBadge && (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {voiceSourceBadge === 'neural' ? 'Voix Studio IA active' : 'Voix système secours'}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleToggleAudioCall()}
                    className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-bold transition ${
                      audioCallActive
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'border border-emerald-500 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300'
                    }`}
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    {audioCallActive ? `Appel actif · ${formatCallTimer(callSeconds)}` : 'Appel audio Adm'}
                  </button>
                  {activeMeeting.status !== 'terminee' && (
                    <button
                      type="button"
                      onClick={() => void handleGenerateMinutes()}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Générer le PV
                    </button>
                  )}
                  {activeMeeting.status === 'planifiee' && (
                    <button
                      type="button"
                      onClick={() => void handleStatusChange(activeMeeting, 'en_cours')}
                      className="inline-flex items-center gap-1 rounded-xl border border-emerald-500 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Démarrer
                    </button>
                  )}
                  {activeMeeting.status !== 'terminee' && (
                    <button
                      type="button"
                      onClick={() => void handleEndMeeting(activeMeeting)}
                      className="inline-flex items-center gap-1 rounded-xl bg-red-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-red-700"
                    >
                      <PhoneOff className="h-3.5 w-3.5" />
                      Fin de la Réunion
                    </button>
                  )}
                </div>
              </div>

              {/* Mode Appel Audio avec les Administrateurs */}
              {audioCallActive && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/85 p-3 text-white space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span>Appel audio en cours avec les Adm</span>
                      <span className="font-mono text-[11px] text-emerald-300">
                        {formatCallTimer(callSeconds)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setMicMuted((v) => !v)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                          micMuted ? 'bg-amber-500 text-stone-950' : 'bg-white/15 text-white hover:bg-white/25'
                        }`}
                      >
                        {micMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                        {micMuted ? 'Micro coupé' : 'Micro actif'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleAudioRoundtable()}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/25"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        Tour de table
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleEndMeeting(activeMeeting)}
                        className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-700"
                      >
                        <PhoneOff className="h-3.5 w-3.5" />
                        Fin de la Réunion
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {activeMeeting.participantIds.map((pid) => {
                      const p = EXECUTIVE_CABINET.find((x) => x.id === pid);
                      if (!p) return null;
                      const isSpeaking = activeSpeakerId === pid || speakingId?.includes(pid);
                      return (
                        <div
                          key={pid}
                          className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[11px] min-w-0 ${
                            isSpeaking
                              ? 'border-emerald-400 bg-emerald-500/25'
                              : 'border-white/15 bg-white/5'
                          }`}
                        >
                          {renderAvatar(pid, p.badgeEmoji, 'h-6 w-6')}
                          <div className="min-w-0">
                            <p className="truncate font-bold">{p.fullName.split(' ')[0]}</p>
                            <p className="truncate text-[9px] text-emerald-200/80">
                              {isSpeaking ? 'Parle…' : p.shortRole}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Messages */}
              <div className="max-h-80 overflow-y-auto space-y-2.5 rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-white/10 dark:bg-black/30">
                {messages.length === 0 ? (
                  <p className="py-6 text-center text-xs text-neutral-500">
                    La salle est ouverte. Adressez un message à toute la Direction présente ou à un administrateur précis.
                  </p>
                ) : (
                  messages.map((m) => {
                    const isFounder = m.senderRole === 'founder';
                    const profile = m.senderMemberId
                      ? EXECUTIVE_CABINET.find((x) => x.id === m.senderMemberId)
                      : undefined;
                    return (
                      <div key={m.id} className={`flex gap-2 ${isFounder ? 'justify-end' : 'justify-start'}`}>
                        {!isFounder && renderAvatar(m.senderMemberId, profile?.badgeEmoji || '💼')}
                        <div
                          className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed space-y-2 ${
                            isFounder
                              ? 'bg-orange-500 text-white'
                              : 'border border-neutral-200 bg-white text-neutral-800 dark:border-white/10 dark:bg-[#221c17] dark:text-neutral-100'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] opacity-80">
                            <span className="font-bold">{m.senderName}</span>
                            {isFounder && (
                              <span className="text-[10px] opacity-85">Fondateur</span>
                            )}
                          </div>
                          <p className="whitespace-pre-wrap">{m.text}</p>
                          {!isFounder && m.senderMemberId && (
                            <ExecutiveAudioPlayer
                              memberId={m.senderMemberId}
                              text={m.text}
                              compact
                            />
                          )}
                        </div>
                        {isFounder && renderAvatar('pdg_mamadou_sy', '👑')}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Segmented Tous / 1 par 1 selector */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setTargetMember('all')}
                    className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                      targetMember === 'all'
                        ? 'border-orange-500 bg-orange-500 text-white'
                        : 'border-neutral-300 bg-white text-neutral-700 hover:border-orange-400 dark:border-white/15 dark:bg-white/5 dark:text-neutral-200'
                    }`}
                  >
                    Tous ensemble ({activeMeeting.participantIds.length})
                  </button>
                  {activeMeeting.participantIds.map((pid) => {
                    const p = EXECUTIVE_CABINET.find((x) => x.id === pid);
                    if (!p) return null;
                    const activeTarget = targetMember === pid;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => setTargetMember(pid)}
                        className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                          activeTarget
                            ? 'border-orange-500 bg-orange-500 text-white'
                            : 'border-neutral-300 bg-white text-neutral-700 hover:border-orange-400 dark:border-white/15 dark:bg-white/5 dark:text-neutral-200'
                        }`}
                      >
                        {renderAvatar(pid, p.badgeEmoji, 'h-4 w-4')}
                        <span>{p.fullName.split(' ')[0]}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Input bar */}
                <form onSubmit={(e) => void handleSendGroupMessage(e)} className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={
                      targetMember === 'all'
                        ? `Parler à toute la Direction (${activeMeeting.participantIds.length})...`
                        : `Parler en 1 à 1 à ${EXECUTIVE_CABINET.find((x) => x.id === targetMember)?.fullName || ''}...`
                    }
                    className="h-10 flex-1 rounded-xl border border-neutral-300 bg-white px-3 text-xs outline-none focus:border-orange-500 dark:border-white/15 dark:bg-white/5 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={sending}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-orange-500 px-4 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {sending ? 'Envoi...' : 'Envoyer'}
                  </button>
                </form>
              </div>

              {activeMeeting.minutesSummary && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      Procès-verbal officiel archivé
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(activeMeeting.minutesSummary || '');
                        setCopiedId(activeMeeting.id);
                        setTimeout(() => setCopiedId(null), 2000);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
                    >
                      {copiedId === activeMeeting.id ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <ClipboardCopy className="h-3.5 w-3.5" />
                      )}
                      {copiedId === activeMeeting.id ? 'Copié' : 'Copier PV'}
                    </button>
                  </div>
                  <pre className="whitespace-pre-wrap text-[11px] font-sans leading-relaxed text-neutral-700 dark:text-neutral-200">
                    {activeMeeting.minutesSummary}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
