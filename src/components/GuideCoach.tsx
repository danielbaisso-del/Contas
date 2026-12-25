import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { Mic, Sparkles, Square, X } from "lucide-react";
import { AnswerChart } from "@/components/Charts";
import { LaunchPreview } from "@/components/LaunchPreview";
import { useVoice, type VoiceClip } from "@/components/useVoice";
import { PlaceLink } from "@/components/PlaceLink";
import { useFinance } from "@/context/FinanceContext";
import { useToast } from "@/context/ToastContext";
import type { AssistantChart, AssistantPlace, AssistantPreview, InterviewState } from "@/domain/assistant";
import { previewAnswer, previewReady } from "@/domain/launchDraft";
import { simpleChips } from "@/domain/simpleEntry";
import { isSkip } from "@/domain/guide";
import { todayISO } from "@/lib/dates";
import { safeArea } from "@/lib/safeArea";
import { errorMessage } from "@/lib/utils";
import { askAssistant } from "@/services/ai";
import { loadAssistantMessages, saveAssistantMessage } from "@/services/data";
import { Button } from "@/components/ui";

/** Mantém o botão arrastado dentro da tela, fora do menu e das barras do celular. */
function keepBubbleInside(point: { x: number; y: number }) {
  const bars = safeArea();
  const bottom = window.innerHeight - bars.bottom - (window.innerWidth < 1024 ? 150 : 72);
  return {
    x: Math.max(bars.left + 8, Math.min(point.x, window.innerWidth - bars.right - 72)),
    y: Math.max(bars.top + 8, Math.min(point.y, bottom)),
  };
}

interface ChatItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  preview: AssistantPreview | null;
  chart: AssistantChart | null;
  place: AssistantPlace | null;
}

const GuideContext = createContext<{ openGuide: () => void; focusChart: AssistantChart | null } | null>(null);

export function useGuide() {
  const value = useContext(GuideContext);
  if (!value) throw new Error("O guia da IA só pode ser aberto dentro do aplicativo.");
  return value;
}

const WELCOME = "Oi! Me conte do seu jeito, falando ou escrevendo. Pode dizer várias coisas de uma vez.\n\n• gastei 80 no mercado e 30 de Uber ontem\n• recebi 3 mil de salário dia 5\n• quanto gastei este mês?\n\nEu mostro o que entendi e só salvo quando você confirmar.";
const GROUP_WELCOME = "Aqui eu vejo os gastos e recebimentos de quem aceitou o convite. Conte o que você gastou ou recebeu, do seu jeito, ou pergunte o que vocês lançaram.\n\nEu só salvo quando você confirmar.";

interface QuickAction {
  label: string;
  text: string;
}

const GROUP_ACTIONS: QuickAction[] = [
  { label: "Gasto", text: "lançar um gasto" },
  { label: "Recebido", text: "lançar um recebimento" },
  { label: "O que lançamos", text: "o que lançamos neste mês" },
  { label: "Quem gastou", text: "quem gastou neste mês" },
];

const ACTIONS: QuickAction[] = [
  { label: "Gasto", text: "lançar um gasto" },
  { label: "Recebido", text: "lançar um recebimento" },
  { label: "Parcelado", text: "lançar um gasto parcelado" },
  { label: "Como está o mês?", text: "como está o mês?" },
];

export function GuideProvider({ children }: { children: ReactNode }) {
  const { refresh } = useFinance();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [accountMode, setAccountMode] = useState(false);
  const [items, setItems] = useState<ChatItem[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [focusChart, setFocusChart] = useState<AssistantChart | null>(null);
  const [interview, setInterview] = useState<InterviewState | null>(null);
  const [bubble, setBubble] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = localStorage.getItem("contas-bubble");
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { x?: number; y?: number };
      if (typeof parsed.x === "number" && typeof parsed.y === "number") {
        return keepBubbleInside({ x: parsed.x, y: parsed.y });
      }
    } catch { /* a bolha começa no canto */ }
    return null;
  });
  const bubblePoint = useRef(bubble);
  bubblePoint.current = bubble;
  const drag = useRef<{ offsetX: number; offsetY: number; startX: number; startY: number; moved: boolean } | null>(null);
  const location = useLocation();
  const group = location.pathname.startsWith("/conjunto");
  const listRef = useRef<HTMLDivElement | null>(null);

  // Ao girar o aparelho, o botão arrastado volta para dentro da tela.
  useEffect(() => {
    const keepInside = () => setBubble((current) => current ? keepBubbleInside(current) : null);
    window.addEventListener("resize", keepInside);
    return () => window.removeEventListener("resize", keepInside);
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [items, notice, open, loading]);

  useEffect(() => {
    let cancel = false;
    void loadAssistantMessages().then((messages) => {
      if (cancel || !messages.length) return;
      const restored = messages.map((message, index) => {
        const payload = message.payload && typeof message.payload === "object" ? message.payload as { preview?: AssistantPreview | null; chart?: AssistantChart | null; place?: AssistantPlace | null; interview?: InterviewState | null } : {};
        return {
          id: message.id,
          role: message.role,
          content: message.content,
          // Só a última mensagem pode ter uma prévia ainda sem resposta.
          preview: index === messages.length - 1 && payload.preview && previewReady(payload.preview) ? payload.preview : null,
          chart: payload.chart ?? null,
          place: payload.place ?? null,
        };
      });
      setItems((current) => (current.some((item) => item.role === "user") ? current : restored));
    }).catch(() => undefined);
    return () => { cancel = true; };
  }, []);

  function openGuide() {
    const welcome = group ? GROUP_WELCOME : WELCOME;
    setItems((current) => current.length ? current : [{ id: crypto.randomUUID(), role: "assistant", content: welcome, preview: null, chart: null, place: null }]);
    setOpen(true);
  }

  function say(content: string) {
    setItems((current) => [...current, { id: crypto.randomUUID(), role: "assistant", content, preview: null, chart: null, place: null }]);
  }

  function stopEntry(content: string) {
    setInterview(null);
    setAccountMode(false);
    setItems((current) => [...current, { id: crypto.randomUUID(), role: "user", content, preview: null, chart: null, place: null }]);
    say(group ? "Parei esse lançamento. Diga o nome, o valor e a data, ou pergunte o que vocês lançaram." : "Parei esse lançamento. Diga o nome, o valor e a data.");
  }

  async function send(raw?: string, options?: { fresh?: boolean; audio?: VoiceClip }) {
    const audio = options?.audio ?? null;
    const content = audio ? "" : (raw ?? text).trim();
    if ((!content && !audio) || loading) return;
    setText("");
    setNotice(null);
    const last = items[items.length - 1];
    const waiting = !options?.fresh && last?.preview ? last : null;
    if (content && waiting?.preview) {
      const answer = previewAnswer(content);
      if (answer === "dismiss") {
        dismiss(waiting.id, waiting.preview, content);
        return;
      }
      if (answer === "confirm") {
        if (previewReady(waiting.preview)) void confirm(waiting.id, waiting.preview, content);
        else setNotice("Falta completar um item da prévia antes de salvar.");
        return;
      }
    }
    const currentInterview = options?.fresh ? null : interview;
    if ((accountMode || currentInterview) && content && isSkip(content)) {
      stopEntry(content);
      return;
    }
    const history = items.slice(-20).map((item) => ({ role: item.role, content: item.content }));
    const spokenId = crypto.randomUUID();
    setItems((current) => [...current, { id: spokenId, role: "user", content: content || "🎤 Áudio enviado", preview: null, chart: null, place: null }]);
    if (!group && content) void saveAssistantMessage("user", content).catch(() => undefined);
    setLoading(true);
    try {
      const response = await askAssistant({
        mode: "interpret",
        text: content,
        audio,
        history,
        interview: currentInterview,
        pending: waiting?.preview ?? null,
        household: group,
        today: todayISO(),
        now: new Date().toTimeString().slice(0, 5),
      });
      const heard = response.heard?.trim() || null;
      const spokenAnswer = heard && waiting?.preview ? previewAnswer(heard) : null;
      if (heard && spokenAnswer && waiting?.preview && (spokenAnswer === "dismiss" || previewReady(waiting.preview))) {
        setItems((current) => current.filter((item) => item.id !== spokenId));
        if (spokenAnswer === "dismiss") dismiss(waiting.id, waiting.preview, heard);
        else await confirm(waiting.id, waiting.preview, heard);
        return;
      }
      const preview = response.preview ?? null;
      if (response.chart) setFocusChart(response.chart);
      setInterview(response.interview ?? null);
      setItems((current) => current
        .map((item) => item.id === spokenId && heard ? { ...item, content: heard } : response.replaces && item.id === waiting?.id ? { ...item, preview: null } : item)
        .concat({ id: crypto.randomUUID(), role: "assistant", content: response.reply, preview, chart: response.chart ?? null, place: response.place ?? null }));
      if (!group) {
        void (async () => {
          if (heard) await saveAssistantMessage("user", heard);
          await saveAssistantMessage("assistant", response.reply, { preview, chart: response.chart ?? null, place: response.place ?? null, interview: response.interview ?? null });
        })().catch(() => undefined);
      }
    } catch (error) {
      toast(errorMessage(error), "error");
    } finally {
      setLoading(false);
    }
  }

  const voice = useVoice({
    onText: setText,
    onDone: (spoken) => void send(spoken),
    onAudio: (audio) => void send(undefined, { audio }),
    onNotice: setNotice,
  });
  const listening = voice.listening;

  function editPreview(itemId: string, preview: AssistantPreview) {
    setItems((current) => current.map((item) => item.id === itemId ? { ...item, preview } : item));
  }

  function closePreview(itemId: string, preview: AssistantPreview, said: string | null, reply: string, place: AssistantPlace | null) {
    const added: ChatItem[] = [{ id: crypto.randomUUID(), role: "assistant", content: reply, preview: null, chart: null, place }];
    if (said) added.unshift({ id: crypto.randomUUID(), role: "user", content: said, preview: null, chart: null, place: null });
    setItems((current) => current.map((item) => item.id === itemId ? { ...item, preview: null } : item).concat(added));
    if (preview.household) return;
    void (async () => {
      if (said) await saveAssistantMessage("user", said);
      await saveAssistantMessage("assistant", reply, { place });
    })().catch(() => undefined);
  }

  function dismiss(itemId: string, preview: AssistantPreview, said: string | null = null) {
    setNotice(null);
    closePreview(itemId, preview, said, "Descartei. Nada foi salvo.", null);
  }

  async function confirm(itemId: string, preview: AssistantPreview, said: string | null = null) {
    setLoading(true);
    setNotice(null);
    try {
      const response = await askAssistant({ mode: "confirm", kind: "preview", preview, today: todayISO() });
      closePreview(itemId, preview, said, response.reply, response.place ?? null);
      await refresh();
    } catch (error) {
      toast(errorMessage(error), "error");
    } finally {
      setLoading(false);
    }
  }

  const followUps = simpleChips(interview);

  return (
    <GuideContext.Provider value={{ openGuide, focusChart }}>
      {children}
      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-0 [--chat-bottom:var(--safe-bottom)] [--chat-top:var(--safe-top)] sm:items-center sm:px-4 sm:pb-[max(1rem,var(--safe-bottom))] sm:pt-[max(1rem,var(--safe-top))] sm:[--chat-bottom:0px] sm:[--chat-top:0px] [@media(max-height:500px)]:p-0 [@media(max-height:500px)]:[--chat-bottom:var(--safe-bottom)] [@media(max-height:500px)]:[--chat-top:var(--safe-top)]">
          <div className="sheet-up flex h-[100dvh] max-h-[100dvh] w-full flex-col border border-line bg-surface shadow-2xl sm:h-auto sm:max-h-full sm:max-w-lg sm:rounded-3xl [@media(max-height:500px)]:h-[100dvh] [@media(max-height:500px)]:max-h-[100dvh] [@media(max-height:500px)]:max-w-none [@media(max-height:500px)]:rounded-none" style={{ paddingTop: "var(--chat-top)", paddingBottom: "var(--chat-bottom)", paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}>
            <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4 [@media(max-height:500px)]:items-center [@media(max-height:500px)]:py-1">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-accent [@media(max-height:500px)]:hidden">Assistente</p>
                <h2 className="mt-1 text-lg font-semibold">Chat do Contas</h2>
              </div>
              <button className="press grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line" onClick={() => setOpen(false)} aria-label="Fechar"><X size={16} /></button>
            </div>
            <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 sm:min-h-64 sm:px-5 [@media(max-height:500px)]:min-h-0 py-4">
              {items.map((item) => (
                <div key={item.id} className={`rise ${item.preview ? "w-full" : "w-fit max-w-[85%]"} rounded-2xl px-4 py-3 text-sm leading-6 [overflow-wrap:anywhere] ${item.role === "user" ? "ml-auto bg-accent text-white" : "bg-surface-2"}`}>
                  <p className="whitespace-pre-line">{item.content}</p>
                  {item.chart ? <AnswerChart title={item.chart.title} kind={item.chart.kind} points={item.chart.points} /> : null}
                  {item.place ? <PlaceLink place={item.place} onGo={() => setOpen(false)} /> : null}
                  {item.preview ? <LaunchPreview preview={item.preview} disabled={loading} onChange={(preview) => editPreview(item.id, preview)} onConfirm={() => { if (item.preview) void confirm(item.id, item.preview); }} onDismiss={() => { if (item.preview) dismiss(item.id, item.preview); }} /> : null}
                </div>
              ))}
              {loading ? (
                <div className="flex w-fit items-center gap-1.5 rounded-2xl bg-surface-2 px-4 py-4" role="status" aria-label="Pensando">
                  {[0, 1, 2].map((dot) => <span key={dot} className="h-2 w-2 animate-bounce rounded-full bg-accent" style={{ animationDelay: `${dot * 140}ms` }} />)}
                </div>
              ) : null}
              {notice ? <p className="rounded-2xl bg-income-soft px-4 py-3 text-sm leading-6 text-income">{notice}</p> : null}
            </div>
            <div className="space-y-3 border-t border-line px-4 py-3 sm:px-5 sm:py-4 [@media(max-height:500px)]:flex [@media(max-height:500px)]:items-end [@media(max-height:500px)]:gap-2 [@media(max-height:500px)]:space-y-0 [@media(max-height:500px)]:py-2">
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [@media(max-height:500px)]:hidden">
                {(followUps.length ? followUps.map((label) => ({ label, text: label, fresh: false })) : (group ? GROUP_ACTIONS : ACTIONS).map((action) => ({ ...action, fresh: true }))).map((action) => (
                  <button key={action.label} className="press min-h-10 shrink-0 rounded-full border border-line bg-surface-2 px-3.5 text-sm font-medium" disabled={loading} type="button" onClick={() => { if (action.fresh) { setInterview(null); setAccountMode(false); } void send(action.text, { fresh: action.fresh }); }}>{action.label}</button>
                ))}
                {interview || accountMode ? <button className="press min-h-10 shrink-0 rounded-full border border-line px-3.5 text-sm text-muted" type="button" onClick={() => stopEntry("só isso")}>Cancelar</button> : null}
              </div>
              <textarea aria-label="Mensagem" className="block w-full [@media(max-height:500px)]:h-12 rounded-2xl border border-line bg-canvas px-3 py-3 text-sm text-ink outline-none focus:border-accent" rows={2} value={text} placeholder="Conte do seu jeito: gastei 80 no mercado e 30 de Uber" onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(); } }} />
              <div className="flex gap-2">
                <button className={`inline-flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold ${listening ? "animate-pulse bg-expense text-white" : "bg-accent text-white"}`} onClick={voice.toggle} disabled={loading} type="button">
                  {listening ? <Square size={16} /> : <Mic size={16} />}
                  {listening ? "Parar e enviar" : "Falar"}
                </button>
                <Button loading={loading} onClick={() => void send()}>Enviar</Button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <button
          className={`attention fixed z-40 grid h-14 w-14 touch-none place-items-center rounded-full bg-accent text-white shadow-2xl sm:h-16 sm:w-16 ${bubble ? "" : "bottom-[calc(5.75rem+var(--safe-bottom))] right-[calc(1rem+env(safe-area-inset-right))] lg:bottom-[calc(1.25rem+var(--safe-bottom))]"}`}
          style={bubble ? { left: bubble.x, top: bubble.y } : undefined}
          type="button"
          aria-label="Falar com a IA"
          onPointerDown={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            drag.current = { offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top, startX: event.clientX, startY: event.clientY, moved: false };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const current = drag.current;
            if (!current) return;
            if (Math.hypot(event.clientX - current.startX, event.clientY - current.startY) > 6) current.moved = true;
            setBubble(keepBubbleInside({ x: event.clientX - current.offsetX, y: event.clientY - current.offsetY }));
          }}
          onPointerUp={() => {
            const moved = drag.current?.moved ?? false;
            drag.current = null;
            if (bubblePoint.current) localStorage.setItem("contas-bubble", JSON.stringify(bubblePoint.current));
            if (!moved) openGuide();
          }}
        >
          <Sparkles size={22} />
        </button>
      )}
    </GuideContext.Provider>
  );
}
