import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { Mic, Sparkles, Square, X } from "lucide-react";
import { AnswerChart } from "@/components/Charts";
import { LaunchPreview } from "@/components/LaunchPreview";
import { PlaceLink } from "@/components/PlaceLink";
import { useFinance } from "@/context/FinanceContext";
import { useToast } from "@/context/ToastContext";
import type { AssistantChart, AssistantPlace, InterviewState, LaunchConfirmation, LaunchDraft } from "@/domain/assistant";
import { launchReady, previewAnswer } from "@/domain/launchDraft";
import { simpleChips } from "@/domain/simpleEntry";
import { isSkip } from "@/domain/guide";
import { errorMessage } from "@/lib/utils";
import { askAssistant } from "@/services/ai";
import { loadAssistantMessages, saveAssistantMessage } from "@/services/data";
import { Button } from "@/components/ui";

interface ChatItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  launch: LaunchConfirmation | null;
  chart: AssistantChart | null;
  place: AssistantPlace | null;
}

const GuideContext = createContext<{ openGuide: () => void; focusChart: AssistantChart | null } | null>(null);

export function useGuide() {
  const value = useContext(GuideContext);
  if (!value) throw new Error("O guia da IA só pode ser aberto dentro do aplicativo.");
  return value;
}

const WELCOME = "Diga o nome, o valor e a data. Exemplo: gastei 80 de mercado hoje. Se for parcelado, diga em quantas vezes.";
const GROUP_WELCOME = "Aqui eu vejo os gastos e recebimentos de quem aceitou. Posso lançar o seu, com nome, valor e data. Também digo o que vocês lançaram.";

const GROUP_ACTIONS: Array<{ label: string; text: string; kind: "entry" | "ask" }> = [
  { label: "Gasto", text: "lançar um gasto", kind: "entry" },
  { label: "Recebido", text: "lançar um recebimento", kind: "entry" },
  { label: "Parcelado", text: "lançar um gasto parcelado", kind: "entry" },
  { label: "O que lançamos", text: "o que lançamos neste mês", kind: "ask" },
  { label: "Quem gastou", text: "quem gastou neste mês", kind: "ask" },
];

const ACTIONS: Array<{ label: string; text: string; kind: "entry" }> = [
  { label: "Gasto", text: "lançar um gasto", kind: "entry" },
  { label: "Recebido", text: "lançar um recebimento", kind: "entry" },
  { label: "Parcelado", text: "lançar um gasto parcelado", kind: "entry" },
];

function speechRecognizer() {
  const ctor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!ctor) return null;
  const recognition = new ctor();
  recognition.lang = "pt-BR";
  recognition.interimResults = true;
  recognition.continuous = false;
  return recognition;
}

export function GuideProvider({ children }: { children: ReactNode }) {
  const { refresh } = useFinance();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [accountMode, setAccountMode] = useState(false);
  const [items, setItems] = useState<ChatItem[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [focusChart, setFocusChart] = useState<AssistantChart | null>(null);
  const [interview, setInterview] = useState<InterviewState | null>(null);
  const [bubble, setBubble] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = localStorage.getItem("contas-bubble");
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { x?: number; y?: number };
      if (typeof parsed.x === "number" && typeof parsed.y === "number") {
        const maxY = window.innerWidth < 1024 ? window.innerHeight - 150 : window.innerHeight - 72;
        return { x: Math.min(parsed.x, window.innerWidth - 72), y: Math.min(parsed.y, maxY) };
      }
    } catch { /* a bolha começa no canto */ }
    return null;
  });
  const bubblePoint = useRef(bubble);
  bubblePoint.current = bubble;
  const drag = useRef<{ offsetX: number; offsetY: number; startX: number; startY: number; moved: boolean } | null>(null);
  const location = useLocation();
  const group = location.pathname.startsWith("/conjunto");
  const recognition = useRef<SpeechRecognition | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [items, notice, open]);

  useEffect(() => () => recognition.current?.stop(), []);

  useEffect(() => {
    let cancel = false;
    void loadAssistantMessages().then((messages) => {
      if (cancel || !messages.length) return;
      const restored = messages.map((message, index) => {
        const payload = message.payload && typeof message.payload === "object" ? message.payload as { launch?: LaunchConfirmation | null; chart?: AssistantChart | null; place?: AssistantPlace | null; interview?: InterviewState | null } : {};
        return {
          id: message.id,
          role: message.role,
          content: message.content,
          // Só a última mensagem pode ter uma prévia ainda sem resposta.
          launch: index === messages.length - 1 ? payload.launch ?? null : null,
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
    setItems((current) => current.length ? current : [{ id: crypto.randomUUID(), role: "assistant", content: welcome, launch: null, chart: null, place: null }]);
    setOpen(true);
  }

  function say(content: string) {
    setItems((current) => [...current, { id: crypto.randomUUID(), role: "assistant", content, launch: null, chart: null, place: null }]);
  }

  function stopEntry(content: string) {
    setInterview(null);
    setAccountMode(false);
    setItems((current) => [...current, { id: crypto.randomUUID(), role: "user", content, launch: null, chart: null, place: null }]);
    say(group ? "Parei esse lançamento. Diga o nome, o valor e a data, ou pergunte o que vocês lançaram." : "Parei esse lançamento. Diga o nome, o valor e a data.");
  }

  async function send(raw?: string, options?: { guide?: "account" | null; interview?: InterviewState | null }) {
    const content = (raw ?? text).trim();
    if (!content || loading) return;
    setText("");
    setNotice(null);
    const waiting = items[items.length - 1];
    if (waiting?.launch) {
      const answer = previewAnswer(content);
      if (answer) {
        answerPreview(waiting, waiting.launch, content, answer);
        return;
      }
    }
    const guide = options?.guide === null ? undefined : options?.guide ?? (accountMode ? "account" as const : undefined);
    const currentInterview = options && "interview" in options ? options.interview ?? null : interview;
    if ((guide === "account" || currentInterview) && isSkip(content)) {
      stopEntry(content);
      return;
    }
    const history = items.slice(-20).map((item) => ({ role: item.role, content: item.content }));
    setItems((current) => [...current, { id: crypto.randomUUID(), role: "user", content, launch: null, chart: null, place: null }]);
    if (!group) void saveAssistantMessage("user", content).catch(() => undefined);
    setLoading(true);
    try {
      const response = await askAssistant({ mode: "interpret", text: content, history, guide: group ? undefined : guide, interview: currentInterview, household: group });
      if (response.chart) setFocusChart(response.chart);
      setInterview(response.interview ?? null);
      setItems((current) => [...current, { id: crypto.randomUUID(), role: "assistant", content: response.reply, launch: response.launch ?? null, chart: response.chart ?? null, place: response.place ?? null }]);
      if (!group) void saveAssistantMessage("assistant", response.reply, { launch: response.launch ?? null, chart: response.chart ?? null, place: response.place ?? null, interview: response.interview ?? null }).catch(() => undefined);
    } catch (error) {
      toast(errorMessage(error), "error");
    } finally {
      setLoading(false);
    }
  }

  function listen() {
    if (listening) {
      recognition.current?.stop();
      setListening(false);
      return;
    }
    const engine = speechRecognizer();
    if (!engine) {
      setNotice("Este navegador não ouve áudio. Escreva a resposta no campo abaixo. O Chrome e o Edge costumam ouvir.");
      return;
    }
    recognition.current = engine;
    let finalText = "";
    engine.onresult = (event) => {
      let spoken = "";
      for (let index = 0; index < event.results.length; index += 1) spoken += event.results[index]?.[0]?.transcript ?? "";
      finalText = spoken.trim();
      setText(finalText);
    };
    engine.onerror = () => setNotice("Não consegui usar o microfone. Permita o acesso ou escreva a resposta.");
    engine.onend = () => {
      setListening(false);
      if (finalText) void send(finalText);
    };
    setListening(true);
    setNotice("Estou ouvindo. Fale a resposta e faça uma pausa.");
    engine.start();
  }

  function answerPreview(item: ChatItem, launch: LaunchConfirmation, content: string, answer: "confirm" | "dismiss" | "edit") {
    if (answer === "edit" || (answer === "confirm" && !launchReady(launch.draft))) {
      setNotice("Corrija direto nos campos da prévia e toque em Salvar. Nada foi salvo ainda.");
      return;
    }
    if (answer === "confirm") void confirm(item.id, launch, content);
    else dismiss(item.id, launch, content);
  }

  function editPreview(itemId: string, draft: LaunchDraft) {
    setItems((current) => current.map((item) => item.id === itemId ? { ...item, launch: { kind: "launch", draft } } : item));
  }

  function closePreview(itemId: string, launch: LaunchConfirmation, said: string | null, reply: string, place: AssistantPlace | null) {
    const added: ChatItem[] = [{ id: crypto.randomUUID(), role: "assistant", content: reply, launch: null, chart: null, place }];
    if (said) added.unshift({ id: crypto.randomUUID(), role: "user", content: said, launch: null, chart: null, place: null });
    setItems((current) => current.map((item) => item.id === itemId ? { ...item, launch: null } : item).concat(added));
    if (launch.draft.household) return;
    void (async () => {
      if (said) await saveAssistantMessage("user", said);
      await saveAssistantMessage("assistant", reply, { place });
    })().catch(() => undefined);
  }

  function dismiss(itemId: string, launch: LaunchConfirmation, said: string | null = null) {
    setNotice(null);
    closePreview(itemId, launch, said, "Descartei. Nada foi salvo.", null);
  }

  async function confirm(itemId: string, launch: LaunchConfirmation, said: string | null = null) {
    setLoading(true);
    setNotice(null);
    try {
      const response = await askAssistant({ mode: "confirm", kind: launch.kind, draft: launch.draft });
      closePreview(itemId, launch, said, response.reply, response.place ?? null);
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
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-0 sm:items-center sm:p-4">
          <div className="flex h-[100dvh] max-h-[100dvh] w-full flex-col border border-line bg-surface shadow-2xl sm:h-auto sm:max-h-[92vh] sm:max-w-lg sm:rounded-3xl" style={{ paddingTop: "env(safe-area-inset-top)" }}>
            <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-accent">Assistente</p>
                <h2 className="mt-1 text-lg font-semibold">Chat do Contas</h2>
              </div>
              <button className="rounded-xl border border-line p-2" onClick={() => setOpen(false)} aria-label="Fechar"><X size={16} /></button>
            </div>
            <div ref={listRef} className="min-h-64 flex-1 space-y-3 overflow-y-auto px-5 py-4">
              {items.map((item) => (
                <div key={item.id} className={`${item.launch ? "w-full" : "w-fit max-w-[85%]"} rounded-2xl px-4 py-3 text-sm leading-6 ${item.role === "user" ? "ml-auto bg-accent text-white" : "bg-surface-2"}`}>
                  <p className="whitespace-pre-line">{item.content}</p>
                  {item.chart ? <AnswerChart title={item.chart.title} kind={item.chart.kind} points={item.chart.points} /> : null}
                  {item.place ? <PlaceLink place={item.place} onGo={() => setOpen(false)} /> : null}
                  {item.launch ? <LaunchPreview draft={item.launch.draft} disabled={loading} onChange={(draft) => editPreview(item.id, draft)} onConfirm={() => { if (item.launch) void confirm(item.id, item.launch); }} onDismiss={() => { if (item.launch) dismiss(item.id, item.launch); }} /> : null}
                </div>
              ))}
              {notice ? <p className="rounded-2xl bg-income-soft px-4 py-3 text-sm leading-6 text-income">{notice}</p> : null}
            </div>
            <div className="space-y-3 border-t border-line px-4 py-3 sm:px-5 sm:py-4" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
              <div className="flex flex-wrap gap-2">
                {(followUps.length ? followUps.map((label) => ({ label, text: label, fresh: false })) : (group ? GROUP_ACTIONS : ACTIONS).map((action) => ({ ...action, fresh: true }))).map((action) => (
                  <button key={action.label} className="rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs font-medium" disabled={loading} type="button" onClick={() => { if (action.fresh) { setInterview(null); setAccountMode(false); } void send(action.text, action.fresh ? { guide: null, interview: null } : undefined); }}>{action.label}</button>
                ))}
                {interview || accountMode ? <button className="rounded-full border border-line px-3 py-1.5 text-xs text-muted" type="button" onClick={() => stopEntry("só isso")}>Cancelar</button> : null}
              </div>
              <textarea className="w-full rounded-2xl border border-line bg-canvas px-3 py-3 text-sm text-ink outline-none focus:border-accent" rows={2} value={text} placeholder="Exemplo: gastei 80 de mercado hoje" onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(); } }} />
              <div className="flex gap-2">
                <button className={`inline-flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold ${listening ? "bg-expense text-white" : "bg-accent text-white"}`} onClick={listen} type="button">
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
          className={`attention fixed z-40 grid h-14 w-14 touch-none place-items-center rounded-full bg-accent text-white shadow-2xl sm:h-16 sm:w-16 ${bubble ? "" : "bottom-[calc(5.75rem+env(safe-area-inset-bottom))] right-4 lg:bottom-5"}`}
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
            const bottomLimit = window.innerWidth < 1024 ? 150 : 72;
            const x = Math.min(window.innerWidth - 64, Math.max(8, event.clientX - current.offsetX));
            const y = Math.min(window.innerHeight - bottomLimit, Math.max(8, event.clientY - current.offsetY));
            setBubble({ x, y });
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
