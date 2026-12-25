import type { CSSProperties, ReactNode } from "react";
import { ArrowRight, Bell, Check, Mail, Mic, Trash2, Undo2 } from "lucide-react";
import { cx } from "@/lib/utils";

/** Atraso da peça dentro da cena, e de onde ela vem quando se move. */
function at(seconds: number, extra: Record<string, string | number> = {}): CSSProperties {
  return { "--d": `${seconds}s`, ...extra } as CSSProperties;
}

function Stage({ children }: { children: ReactNode }) {
  return <div aria-hidden="true" className="relative grid h-40 w-full place-items-center overflow-hidden rounded-2xl bg-accent/10 px-4">{children}</div>;
}

function Tap({ delay, className }: { delay: number; className?: string }) {
  return <span className={cx("scene-tap pointer-events-none absolute h-10 w-10 rounded-full bg-accent", className)} style={at(delay)} />;
}

function Chip({ children, tone, delay, className }: { children: ReactNode; tone: "in" | "out"; delay: number; className?: string }) {
  return <span className={cx("scene-pop inline-block whitespace-nowrap rounded-lg px-2 py-0.5 text-xs font-semibold tabular-nums", tone === "in" ? "bg-income-soft text-income" : "bg-expense-soft text-expense", className)} style={at(delay)}>{children}</span>;
}

const card = "rounded-xl border border-line bg-surface";

export function DayScene() {
  return (
    <Stage>
      <div className="grid w-full max-w-[17rem] grid-cols-4 gap-2">
        {[9, 10, 11, 12, 16, 17, 18, 19].map((day) => (
          <div key={day} className={cx(card, "relative h-14 p-1.5 text-xs", day === 11 && "border-accent")}>
            <span className="block">{day}</span>
            {day === 11 ? <><Tap delay={0.5} className="left-2 top-2" /><Chip tone="out" delay={1.1} className="mt-1 !px-1">−80</Chip></> : null}
            {day === 17 ? <Chip tone="in" delay={1.7} className="mt-1 !px-1">+900</Chip> : null}
          </div>
        ))}
      </div>
    </Stage>
  );
}

export function FormScene() {
  return (
    <Stage>
      <div className={cx(card, "relative w-full max-w-[15rem] space-y-2 p-3 text-xs")}>
        <div className="rounded-lg border border-line px-2 py-1.5"><span className="scene-type inline-block" style={at(0.3)}>Mercado</span></div>
        <div className="rounded-lg border border-line px-2 py-1.5"><span className="scene-type inline-block font-semibold" style={at(1.1)}>R$ 80,00</span></div>
        <div className="relative rounded-lg bg-accent py-1.5 text-center font-medium text-white">Salvar<Tap delay={2} className="left-1/2 top-0 -ml-5 bg-white" /></div>
        <span className="scene-pop absolute -right-3 -top-3 grid h-8 w-8 place-items-center rounded-full bg-income text-surface" style={at(2.5)}><Check size={16} strokeWidth={3} /></span>
      </div>
    </Stage>
  );
}

export function BalanceScene() {
  return (
    <Stage>
      <div className="w-full max-w-[17rem] space-y-2.5 text-xs font-semibold">
        <div className="flex items-center gap-2"><span className="w-12 shrink-0">Entrou</span><span className="scene-grow h-6 flex-1 rounded-lg bg-income" style={at(0.2)} /></div>
        <div className="flex items-center gap-2"><span className="w-12 shrink-0">Saiu</span><span className="flex-1"><span className="scene-grow block h-6 w-3/5 rounded-lg bg-expense" style={at(0.9)} /></span></div>
        <div className="flex items-center gap-2"><span className="w-12 shrink-0">Sobrou</span><span className="flex flex-1 justify-end"><span className="scene-grow block h-6 w-2/5 rounded-lg bg-accent" style={at(1.6)} /></span></div>
      </div>
    </Stage>
  );
}

export function VoiceScene() {
  return (
    <Stage>
      <div className="flex w-full max-w-[17rem] items-center gap-3">
        <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent text-white"><Mic size={20} /><Tap delay={0.2} className="left-1 top-1" /></span>
        <div className="min-w-0 space-y-2">
          <p className={cx(card, "scene-type px-3 py-2 text-xs")} style={at(0.7)}>gastei 80 de mercado hoje</p>
          <Chip tone="out" delay={1.8}>Mercado −R$ 80,00</Chip>
        </div>
      </div>
    </Stage>
  );
}

export function RepeatScene() {
  return (
    <Stage>
      <div className="flex w-full max-w-[17rem] items-center justify-between gap-1">
        {["Jan", "Fev", "Mar"].map((month, index) => (
          <div key={month} className="contents">
            {index ? <ArrowRight size={14} className="scene-in shrink-0 text-muted" style={at(index * 0.6)} /> : null}
            <div className={cx(card, "scene-in w-[4.6rem] overflow-hidden text-center text-xs")} style={at(index * 0.6)}>
              <p className="bg-accent py-1 font-medium text-white">{month}</p>
              <p className="pt-2 text-base font-semibold">10</p>
              <p className="pb-2"><Chip tone="out" delay={0.3 + index * 0.6}>−120</Chip></p>
            </div>
          </div>
        ))}
      </div>
    </Stage>
  );
}

export function PaidScene() {
  return (
    <Stage>
      <div className={cx(card, "flex w-full max-w-[17rem] items-center justify-between gap-3 p-3 text-xs")}>
        <div><p className="font-semibold">Internet</p><p className="text-muted">É hoje</p></div>
        <div className="relative rounded-lg border border-line px-3 py-1.5 font-medium">Paguei<Tap delay={0.6} className="left-4 top-0" />
          <span className="scene-pop absolute inset-0 grid place-items-center rounded-lg bg-income text-surface" style={at(1.2)}><Check size={16} strokeWidth={3} /></span>
        </div>
      </div>
    </Stage>
  );
}

export function BellScene() {
  return (
    <Stage>
      <div className={cx(card, "scene-in flex items-center gap-3 p-3 text-xs")} style={at(0.2)}>
        <span className="grid h-10 w-10 place-items-center rounded-full bg-accent text-white"><Bell size={18} className="scene-ring" style={at(0.7)} /></span>
        <div><p className="font-semibold">Conta de hoje</p><p className="text-muted">Internet: R$ 120,00</p></div>
      </div>
    </Stage>
  );
}

function Person({ letter }: { letter: string }) {
  return <span className="grid h-11 w-11 place-items-center rounded-full bg-accent font-semibold text-white">{letter}</span>;
}

export function InviteScene() {
  return (
    <Stage>
      <div className="flex w-full max-w-[16rem] items-center justify-between">
        <Person letter="V" />
        <span className="scene-move text-accent" style={at(0.4, { "--x": "-80px" })}><Mail size={30} /></span>
        <span className="relative"><Person letter="A" /><span className="scene-pop absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-income text-surface" style={at(1.4)}><Check size={12} strokeWidth={3} /></span></span>
      </div>
    </Stage>
  );
}

export function TogetherScene() {
  return (
    <Stage>
      <div className="flex w-full max-w-[17rem] items-center justify-between gap-2">
        <Person letter="V" />
        <div className={cx(card, "flex-1 space-y-1.5 p-3 text-center")}>
          <span className="scene-move block" style={at(0.3, { "--x": "-70px", "--s": 0.6 })}><span className="rounded-lg bg-expense-soft px-2 py-0.5 text-xs font-semibold text-expense">Mercado −80</span></span>
          <span className="scene-move block" style={at(1, { "--x": "70px", "--s": 0.6 })}><span className="rounded-lg bg-income-soft px-2 py-0.5 text-xs font-semibold text-income">Salário +900</span></span>
        </div>
        <Person letter="A" />
      </div>
    </Stage>
  );
}

const ROUND = 2 * Math.PI * 42;

export function SliceScene() {
  const slices = [{ part: 0.4, color: "var(--accent)" }, { part: 0.25, color: "var(--expense)" }, { part: 0.35, color: "var(--income)" }];
  let start = 0;
  return (
    <Stage>
      <svg viewBox="0 0 120 120" className="h-32 w-32 -rotate-90">
        {slices.map((slice, index) => {
          const length = ROUND * slice.part - 3;
          const angle = start * 360;
          start += slice.part;
          return <circle key={slice.color} cx="60" cy="60" r="42" fill="none" stroke={slice.color} strokeWidth="20" strokeDasharray={`${length} ${ROUND}`} transform={`rotate(${angle} 60 60)`} className="scene-slice" style={at(0.2 + index * 0.6, { "--len": length })} />;
        })}
      </svg>
    </Stage>
  );
}

export function PeriodScene() {
  return (
    <Stage>
      <div className="w-full max-w-[17rem] text-xs font-medium">
        <div className="mb-2 flex justify-between"><span className="scene-in" style={at(0.2)}>1º de outubro</span><span className="scene-in" style={at(1)}>31 de dezembro</span></div>
        <div className="h-3 rounded-full bg-line"><div className="scene-grow h-3 rounded-full bg-accent" style={at(0.4)} /></div>
        <div className="mt-3 flex justify-between"><Chip tone="in" delay={0.6}>+900</Chip><Chip tone="out" delay={0.8}>−80</Chip><Chip tone="out" delay={1}>−120</Chip></div>
      </div>
    </Stage>
  );
}

export function TrashScene() {
  return (
    <Stage>
      <div className="flex flex-col items-center gap-3">
        <span className={cx(card, "scene-move px-3 py-2 text-xs font-medium")} style={at(0.3, { "--y": "-50px" })}>Cinema −R$ 60,00</span>
        <Trash2 size={40} className="scene-ring text-accent" style={at(1)} />
      </div>
    </Stage>
  );
}

export function RestoreScene() {
  return (
    <Stage>
      <div className="flex items-center gap-4">
        <Trash2 size={36} className="text-muted" />
        <Undo2 size={22} className="scene-ring text-accent" style={at(0.3)} />
        <span className={cx(card, "scene-move px-3 py-2 text-xs font-medium")} style={at(0.7, { "--x": "-90px", "--s": 0.4 })}>Cinema −R$ 60,00</span>
      </div>
    </Stage>
  );
}
