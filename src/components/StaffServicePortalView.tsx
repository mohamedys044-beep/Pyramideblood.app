import React, { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  Mail,
  MessageCircle,
  Phone,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  ArrowLeft,
  Save,
  Building2,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { StaffAgentRecord } from '../types/pyramide';
import { EXECUTIVE_ABSENCE_PROTOCOL, EXECUTIVE_CABINET } from '../shared/pyramideLogic';

interface StaffServicePortalViewProps {
  agentId: string;
  onBackHome: () => void;
}

export const StaffServicePortalView: React.FC<StaffServicePortalViewProps> = ({
  agentId,
  onBackHome,
}) => {
  const [agent, setAgent] = useState<StaffAgentRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const [gmail, setGmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [telegram, setTelegram] = useState('');
  const [phone, setPhone] = useState('');

  useEffect(() => {
    let active = true;
    const loadAgent = async () => {
      setLoading(true);
      setError(null);
      try {
        const snap = await getDoc(doc(db, 'staffAgents', agentId));
        if (!active) return;
        if (!snap.exists()) {
          setError("Ce lien de service Pyramide est introuvable ou a été révoqué par le Fondateur.");
          setAgent(null);
        } else {
          const data = { id: snap.id, ...(snap.data() as Omit<StaffAgentRecord, 'id'>) };
          if (!data.active) {
            setError("Ce poste de service est actuellement suspendu par la Direction.");
          }
          setAgent(data);
          setGmail(data.gmail || '');
          setWhatsapp(data.whatsapp || '');
          setTelegram(data.telegram || '');
          setPhone(data.phone || '');
        }
      } catch (err) {
        if (!active) return;
        console.error('StaffServicePortal load error:', err);
        setError("Impossible de charger cette fiche de service pour le moment. Vérifiez votre lien.");
      } finally {
        if (active) setLoading(false);
      }
    };
    loadAgent();
    return () => {
      active = false;
    };
  }, [agentId]);

  const department = agent
    ? EXECUTIVE_CABINET.find((m) => m.id === agent.departmentId)
    : undefined;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agent || !agent.active) return;
    setSaving(true);
    setSavedMessage(null);
    setError(null);
    try {
      const cleanGmail = gmail.trim().slice(0, 120);
      const cleanWhatsapp = whatsapp.trim().slice(0, 60);
      const cleanTelegram = telegram.trim().slice(0, 80);
      const cleanPhone = phone.trim().slice(0, 40);
      const nowIso = new Date().toISOString();

      await updateDoc(doc(db, 'staffAgents', agent.id), {
        gmail: cleanGmail,
        whatsapp: cleanWhatsapp,
        telegram: cleanTelegram,
        phone: cleanPhone,
        connectedAt: nowIso,
        updatedAt: serverTimestamp(),
      });

      setAgent((prev) =>
        prev
          ? {
              ...prev,
              gmail: cleanGmail,
              whatsapp: cleanWhatsapp,
              telegram: cleanTelegram,
              phone: cleanPhone,
              connectedAt: nowIso,
            }
          : prev
      );
      setSavedMessage('Vos coordonnées de service ont bien été enregistrées et transmises à votre Direction.');
    } catch (err) {
      console.error('StaffServicePortal save error:', err);
      setError("Enregistrement impossible. Vérifiez le format de vos coordonnées puis réessayez.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0c0806] text-stone-100 flex flex-col justify-between p-4 sm:p-6">
      <div className="max-w-2xl w-full mx-auto space-y-5 my-4">
        <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-[#21140d] via-[#150f0b] to-[#0e0a07] p-5 sm:p-6 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-orange-500 to-amber-700 flex items-center justify-center shadow-lg">
                <Building2 className="w-6 h-6 text-white" />
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-amber-400 font-semibold">
                  Service Pyramide bLOOd
                </p>
                <h1 className="text-xl sm:text-2xl font-bold text-white leading-tight">
                  Portail Agent Isolé
                </h1>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs font-medium">
              <ShieldAlert className="w-3.5 h-3.5" />
              Aucun accès à PY bLOOd
            </span>
          </div>

          <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
            Cette page unique de service vous permet de relier vos canaux professionnels à votre département sans accéder aux rubriques, comptes ou données internes de l&apos;application PY bLOOd.
          </p>
        </div>

        {loading && (
          <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-8 text-center text-sm text-stone-300">
            Chargement de votre fiche de service...
          </div>
        )}

        {!loading && error && !agent && (
          <div className="rounded-2xl border border-red-500/30 bg-red-950/30 p-6 space-y-3 text-center">
            <ShieldAlert className="w-8 h-8 text-red-400 mx-auto" />
            <p className="text-sm text-red-200">{error}</p>
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-white text-xs font-medium transition"
            >
              <ArrowLeft className="w-4 h-4" />
              Quitter la page de service
            </button>
          </div>
        )}

        {!loading && agent && (
          <>
            <div className="rounded-2xl border border-stone-800 bg-[#140e0a] p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-amber-300 font-semibold">
                    <UserCheck className="w-4 h-4" />
                    <span>Poste {agent.slotNumber} / 5</span>
                    {department && (
                      <>
                        <span>•</span>
                        <span>
                          {department.flagEmoji} {department.shortRole}
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="text-lg font-bold text-white">{agent.fullName}</h2>
                  <p className="text-sm text-orange-300">{agent.positionTitle}</p>
                </div>
                <div className="text-right space-y-1">
                  <p className="text-[11px] uppercase tracking-wider text-stone-400">Matricule</p>
                  <p className="text-xs font-mono text-amber-200 bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded-lg">
                    {agent.matricule}
                  </p>
                  <span
                    className={`inline-block text-[11px] px-2 py-0.5 rounded-full font-medium ${
                      agent.active
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : 'bg-red-500/15 text-red-300 border border-red-500/30'
                    }`}
                  >
                    {agent.active ? 'Poste actif' : 'Poste suspendu'}
                  </span>
                </div>
              </div>

              {department && (
                <div className="rounded-xl bg-black/40 border border-stone-800 p-3.5 text-xs text-stone-300 space-y-1">
                  <p className="font-semibold text-amber-200">
                    Direction rattachée : {department.roleTitle}
                  </p>
                  <p>
                    Responsable IA : {department.fullName} ({department.matricule})
                  </p>
                  <p className="text-stone-400">
                    {EXECUTIVE_ABSENCE_PROTOCOL}
                  </p>
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-200">
                  {error}
                </div>
              )}

              {savedMessage && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-3 text-xs text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{savedMessage}</span>
                </div>
              )}

              <form onSubmit={handleSave} className="space-y-4 pt-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                  Connecter mes comptes professionnels
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="space-y-1.5 block">
                    <span className="text-xs text-stone-300 flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-orange-400" />
                      Compte Gmail
                    </span>
                    <input
                      type="email"
                      value={gmail}
                      onChange={(e) => setGmail(e.target.value)}
                      disabled={!agent.active || saving}
                      placeholder="nom.prenom@gmail.com"
                      maxLength={120}
                      className="w-full rounded-xl bg-stone-950 border border-stone-700 focus:border-orange-500 px-3 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                    />
                  </label>

                  <label className="space-y-1.5 block">
                    <span className="text-xs text-stone-300 flex items-center gap-1.5">
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                      WhatsApp
                    </span>
                    <input
                      type="text"
                      value={whatsapp}
                      onChange={(e) => setWhatsapp(e.target.value)}
                      disabled={!agent.active || saving}
                      placeholder="+225 07 00 00 00 00"
                      maxLength={60}
                      className="w-full rounded-xl bg-stone-950 border border-stone-700 focus:border-orange-500 px-3 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                    />
                  </label>

                  <label className="space-y-1.5 block">
                    <span className="text-xs text-stone-300 flex items-center gap-1.5">
                      <Send className="w-3.5 h-3.5 text-sky-400" />
                      Telegram
                    </span>
                    <input
                      type="text"
                      value={telegram}
                      onChange={(e) => setTelegram(e.target.value)}
                      disabled={!agent.active || saving}
                      placeholder="@identifiant_telegram"
                      maxLength={80}
                      className="w-full rounded-xl bg-stone-950 border border-stone-700 focus:border-orange-500 px-3 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                    />
                  </label>

                  <label className="space-y-1.5 block">
                    <span className="text-xs text-stone-300 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-amber-400" />
                      Numéro de téléphone
                    </span>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      disabled={!agent.active || saving}
                      placeholder="+225 01 00 00 00 00"
                      maxLength={40}
                      className="w-full rounded-xl bg-stone-950 border border-stone-700 focus:border-orange-500 px-3 py-2.5 text-sm text-white outline-none disabled:opacity-60"
                    />
                  </label>
                </div>

                {agent.connectedAt && (
                  <p className="text-[11px] text-stone-400">
                    Dernière mise à jour des canaux :{' '}
                    {new Date(agent.connectedAt).toLocaleString('fr-FR')}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className="flex items-center gap-1.5 text-[11px] text-stone-400">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Transmission sécurisée vers le Cabinet du Fondateur
                  </div>
                  <button
                    type="submit"
                    disabled={!agent.active || saving}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-700 hover:from-orange-400 hover:to-amber-600 text-white text-sm font-semibold shadow-lg transition disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    {saving ? 'Enregistrement...' : 'Enregistrer mes comptes'}
                  </button>
                </div>
              </form>
            </div>

            <div className="rounded-xl border border-stone-800/80 bg-stone-950/60 p-4 text-[11px] text-stone-400 leading-relaxed">
              <p className="font-semibold text-stone-200 mb-1">
                Engagement de confidentialité & légalité
              </p>
              <p>
                Vos coordonnées de service sont exclusivement utilisées pour la coordination interne avec votre Direction. Cet accès ne donne aucun droit sur les rubriques, finances, contenus ou comptes utilisateurs de PY bLOOd.
              </p>
            </div>
          </>
        )}
      </div>

      <footer className="text-center text-[11px] text-stone-500 py-3">
        Fondation Pyramide bLOOd — Espace de service externe réservé aux agents mandatés
      </footer>
    </div>
  );
};
