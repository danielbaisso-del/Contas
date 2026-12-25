import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, CircleHelp, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui";
import { cx } from "@/lib/utils";

export interface IntroStep {
  title: string;
  text: string;
  scene: ReactNode;
}

function seenKey(id: string) {
  return `contas-explicado-${id}`;
}

function alreadySeen(id: string): boolean {
  try {
    return localStorage.getItem(seenKey(id)) === "1";
  } catch {
    return false;
  }
}

/** Título da tela com a explicação animada. Abre sozinha na primeira visita e depois pelo botão "Como funciona". */
export function PageIntro({ id, title, description, steps, action }: { id: string; title: string; description?: string; steps: IntroStep[]; action?: ReactNode }) {
  const [open, setOpen] = useState(() => !alreadySeen(id));
  const [index, setIndex] = useState(0);
  const [run, setRun] = useState(0);
  const step = steps[index];
  const last = index === steps.length - 1;

  function close() {
    setOpen(false);
    try {
      localStorage.setItem(seenKey(id), "1");
    } catch { /* sem armazenamento, a explicação volta na próxima visita */ }
  }

  return (
    <header className="mb-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        <div className="flex items-center gap-2">
          {action}
          <button type="button" aria-expanded={open} className="press inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-sm font-medium text-accent" onClick={() => { if (open) close(); else { setIndex(0); setOpen(true); } }}>
            <CircleHelp size={16} /> Como funciona
          </button>
        </div>
      </div>
      {description ? <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">{description}</p> : null}
      {open && step ? (
        <section aria-label={`Como funciona: ${title}`} className="rise mt-3 max-w-2xl rounded-3xl border border-line bg-surface p-4">
          <div key={`${index}-${run}`} className="fade-in gap-5 sm:flex sm:items-center">
            <div className="sm:w-1/2">{step.scene}</div>
            <div className="mt-3 sm:mt-0 sm:w-1/2" aria-live="polite">
              <h2 className="font-semibold">{step.title}</h2>
              <p className="mt-1 text-sm leading-6 text-muted">{step.text}</p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button type="button" className="press grid h-10 w-10 place-items-center rounded-xl text-muted" onClick={close} aria-label="Fechar explicação"><X size={18} /></button>
              <button type="button" className="press grid h-10 w-10 place-items-center rounded-xl text-muted" onClick={() => setRun((value) => value + 1)} aria-label="Ver a animação de novo"><RotateCcw size={16} /></button>
            </div>
            <div className="flex gap-1.5" role="img" aria-label={`Parte ${index + 1} de ${steps.length}`}>
              {steps.map((item, position) => <span key={item.title} className={cx("h-2 rounded-full transition-all duration-300", position === index ? "w-6 bg-accent" : "w-2 bg-line")} />)}
            </div>
            <div className="flex items-center gap-1">
              {index ? <button type="button" className="press grid h-10 w-10 place-items-center rounded-xl text-muted" onClick={() => setIndex(index - 1)} aria-label="Voltar"><ChevronLeft size={18} /></button> : null}
              <Button onClick={() => (last ? close() : setIndex(index + 1))}>{last ? "Entendi" : <>Próximo <ChevronRight size={16} /></>}</Button>
            </div>
          </div>
        </section>
      ) : null}
    </header>
  );
}
