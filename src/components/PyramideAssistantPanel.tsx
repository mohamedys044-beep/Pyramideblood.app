import React, { useState } from 'react';
import { Bot, Check, Pencil, RotateCcw, Send, Trash2, X } from 'lucide-react';
import type { AiAssistantMessage, AiAssistantMode } from '../types/pyramide';

interface PyramideAssistantPanelProps {
  mode: AiAssistantMode;
  title: string;
  subtitle: string;
  context?: Record<string, unknown>;
  quickPrompts: string[];
}

export const PyramideAssistantPanel: React.FC<PyramideAssistantPanelProps> = ({
  mode,
  title,
  subtitle,
  context,
  quickPrompts,
}) => {
  const [messages, setMessages] = useState<AiAssistantMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');

  const handleStartEdit = (idx: number, text: string) => {
    setEditingIndex(idx);
    setEditingText(text);
  };

  const handleSaveEdit = (idx: number) => {
    const clean = editingText.trim();
    if (!clean) return;
    setMessages((prev) =>
      prev.map((m, i) => (i === idx ? { ...m, text: clean } : m))
    );
    setEditingIndex(null);
    setEditingText('');
  };

  const handleDeleteMessage = (idx: number) => {
    setMessages((prev) => prev.filter((_, i) => i !== idx));
    if (editingIndex === idx) {
      setEditingIndex(null);
      setEditingText('');
    }
  };

  const sendMessage = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (clean.length < 2 || loading) return;

    setErrorMsg(null);
    const userMsg: AiAssistantMessage = {
      role: 'user',
      text: clean,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          message: clean,
          history: messages.map((m) => ({ role: m.role, text: m.text })),
          context,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Impossible de joindre l'assistant Pyramide.");
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text: String(data.reply || ''),
          timestamp: String(data.timestamp || new Date().toISOString()),
        },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur lors de l'échange avec l'assistant.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  return (
    <section className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 dark:border-stone-800 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FF6600]/10 text-[#FF6600] flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">{title}</h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">{subtitle}</p>
          </div>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setErrorMsg(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Nouvelle discussion</span>
          </button>
        )}
      </div>

      {/* Quick Prompt Suggestions */}
      <div className="flex flex-wrap gap-2">
        {quickPrompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={loading}
            onClick={() => sendMessage(prompt)}
            className="px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 text-xs font-medium text-stone-700 dark:text-stone-300 hover:border-[#FF6600] hover:text-[#FF6600] transition-colors text-left"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Conversation Thread */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-4 min-h-[220px] max-h-[380px] overflow-y-auto space-y-3">
        {messages.length === 0 ? (
          <div className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed py-6 text-center max-w-lg mx-auto">
            {mode === 'user'
              ? 'Posez gratuitement toutes vos questions sur la Boutique, le Mode Écoute en ligne, les notes d’audience, les réductions panier, le Pass Publicité ou votre Galerie PY hors-ligne — réponse instantanée sans paiement ni jeton.'
              : 'Posez gratuitement toutes vos questions sur vos transactions, votre abonnement, la publication rapide d’albums / Mix Projet, les thèmes Jour/Nuit ou vos demandes à PY bLOOd — réponse instantanée.'}
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div
              key={`${msg.timestamp}_${idx}`}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`group max-w-[85%] rounded-xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-line ${
                  msg.role === 'user'
                    ? 'bg-[#FF6600] text-white'
                    : 'bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-800 dark:text-stone-200'
                }`}
              >
                {editingIndex === idx ? (
                  <div className="space-y-2 min-w-[220px]">
                    <textarea
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      rows={3}
                      className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 px-2.5 py-1.5 text-xs outline-none"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingIndex(null);
                          setEditingText('');
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-200 dark:bg-stone-800 text-stone-800 dark:text-stone-200 text-[11px] font-medium"
                      >
                        <X className="w-3 h-3" />
                        Annuler
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(idx)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold"
                      >
                        <Check className="w-3 h-3" />
                        Valider
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>{msg.text}</div>
                    <div
                      className={`mt-1.5 flex items-center justify-end gap-2 text-[10px] ${
                        msg.role === 'user' ? 'text-white/80' : 'text-stone-400'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleStartEdit(idx, msg.text)}
                        title="Modifier ce message"
                        className="inline-flex items-center gap-0.5 hover:opacity-100 opacity-80"
                      >
                        <Pencil className="w-3 h-3" />
                        Modifier
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMessage(idx)}
                        title="Supprimer ce message"
                        className="inline-flex items-center gap-0.5 hover:opacity-100 opacity-80"
                      >
                        <Trash2 className="w-3 h-3" />
                        Supprimer
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          ))
        )}
        {loading && (
          <div className="text-xs text-[#A67B5B] font-medium">
            Rédaction de la réponse en cours...
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            mode === 'user'
              ? 'Ex: Comment fonctionne la réduction panier avec 1,5% de frais ?'
              : 'Ex: Rédige une demande de certification à PY bLOOd...'
          }
          className="flex-1 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3.5 py-2.5 text-sm"
        />
        <button
          type="submit"
          disabled={loading || input.trim().length < 2}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Send className="w-4 h-4" />
          <span>Envoyer</span>
        </button>
      </form>
    </section>
  );
};
