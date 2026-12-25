import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CategoryChart } from "@/components/Charts";
import { LaunchForm } from "@/components/LaunchForm";
import { DayPanel, MonthStatement, PeriodSummary } from "@/components/LaunchViews";
import { MonthCalendar } from "@/components/MonthCalendar";
import { Skeleton } from "@/components/motion";
import { PageIntro } from "@/components/PageIntro";
import { InviteScene, SliceScene, TogetherScene } from "@/components/scenes";
import { Button, Field, Input, useConfirm } from "@/components/ui";
import { useFinance } from "@/context/FinanceContext";
import { useToast } from "@/context/ToastContext";
import { receivedWhen } from "@/domain/explain";
import { launchItems, plainName, type LaunchItem } from "@/domain/launches";
import { formatMonthLabel, monthKey } from "@/lib/dates";
import { COLORS } from "@/lib/labels";
import { errorMessage } from "@/lib/utils";
import { deleteInstallmentGroup, moveToTrash } from "@/services/data";
import { invitePartner, leaveHousehold, loadHousehold, loadHouseholdFinance, respondInvite, type HouseholdFinance, type HouseholdSummary } from "@/services/household";

const INTRO = [
  { title: "Chame quem divide as contas", text: "Escreva o e-mail da pessoa. Ela precisa já ter cadastro no Contas, e o convite aparece quando ela entra.", scene: <InviteScene /> },
  { title: "Um calendário para os dois", text: "Cada um marca o próprio gasto ou recebimento. Aqui tudo aparece junto, com o nome de quem marcou.", scene: <TogetherScene /> },
  { title: "Vejam para onde vai o dinheiro", text: "O gráfico soma os gastos de todos no mês. Você só altera o que é seu.", scene: <SliceScene /> },
];

interface GroupLaunch extends LaunchItem {
  person: string;
  mine: boolean;
}

export function HouseholdPage() {
  const { data, today, refresh } = useFinance();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [params] = useSearchParams();
  const requestedDay = params.get("dia");
  const [summary, setSummary] = useState<HouseholdSummary | null>(null);
  const [finance, setFinance] = useState<HouseholdFinance | null>(null);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [month, setMonth] = useState(monthKey(requestedDay && /^\d{4}-\d{2}-\d{2}$/.test(requestedDay) ? requestedDay : today));
  const [selected, setSelected] = useState(requestedDay && /^\d{4}-\d{2}-\d{2}$/.test(requestedDay) ? requestedDay : today);
  const [form, setForm] = useState<{ kind: "income" | "expense"; item?: LaunchItem } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);

  async function reload(quiet = false) {
    if (!quiet) setLoading(true);
    setError("");
    try {
      const next = await loadHousehold();
      setSummary(next);
      setFinance(next.household ? await loadHouseholdFinance() : null);
    } catch (caught) {
      setError(errorMessage(caught));
      setSummary(null);
      setFinance(null);
    } finally {
      if (!quiet) setLoading(false);
    }
  }

  useEffect(() => { void reload(); }, []);

  useEffect(() => {
    const day = params.get("dia");
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
      setSelected(day);
      setMonth(monthKey(day));
    }
  }, [params]);

  const ownIds = useMemo(() => new Set(launchItems(data).map((item) => item.id)), [data]);
  const items = useMemo(() => {
    if (!finance) return [] as GroupLaunch[];
    return finance.parts.flatMap((part) => launchItems(part.data).map((item) => ({
      ...item,
      person: part.you || ownIds.has(item.id) ? "Você" : part.name,
      mine: part.you === true || ownIds.has(item.id),
    }))).sort((a, b) => a.date.localeCompare(b.date) || a.person.localeCompare(b.person) || a.name.localeCompare(b.name));
  }, [finance, ownIds]);
  const dayItems = items.filter((item) => item.date === selected);
  const monthItems = items.filter((item) => item.date.startsWith(month));
  const received = monthItems.filter((item) => item.kind === "income").reduce((sum, item) => sum + item.amountCents, 0);
  const slices = useMemo(() => {
    const totals = new Map<string, { total: number; date: string }>();
    for (const item of monthItems) {
      if (item.kind !== "expense") continue;
      const label = plainName(item.name);
      const current = totals.get(label);
      totals.set(label, { total: (current?.total ?? 0) + item.amountCents, date: current && current.date < item.date ? current.date : item.date });
    }
    return [...totals.entries()].map(([label, value], index) => ({ name: label, totalCents: value.total, date: value.date, color: COLORS[index % COLORS.length] })).sort((a, b) => b.totalCents - a.totalCents);
  }, [monthItems]);

  async function invite() {
    setSending(true);
    try {
      await invitePartner(email);
      setEmail("");
      toast("Convite enviado. A outra pessoa vê o pedido ao entrar.");
      await reload();
    } catch (caught) {
      toast(errorMessage(caught), "error");
    } finally {
      setSending(false);
    }
  }

  async function respond(id: string, action: "accept" | "decline") {
    setSending(true);
    try {
      await respondInvite(id, action);
      toast(action === "accept" ? "Grupo aceito. Os lançamentos de vocês aparecem juntos." : "Convite recusado.");
      await reload();
    } catch (caught) {
      toast(errorMessage(caught), "error");
    } finally {
      setSending(false);
    }
  }

  async function leave() {
    if (!(await confirm("Sair do grupo? Seus lançamentos continuam na sua conta, mas vocês deixam de ver os do outro."))) return;
    setSending(true);
    try {
      await leaveHousehold();
      toast("Você saiu do grupo. Seus lançamentos continuam na sua conta.");
      await reload();
    } catch (caught) {
      toast(errorMessage(caught), "error");
    } finally {
      setSending(false);
    }
  }

  async function afterSave(date: string) {
    setSelected(date);
    setMonth(monthKey(date));
    await refresh();
    await reload(true);
    setSaved(date);
    window.setTimeout(() => setSaved(null), 1000);
  }

  async function remove(item: LaunchItem) {
    if (item.synthetic) return;
    if (!(await confirm(item.groupId ? `Apagar todas as parcelas de ${item.name}? Elas vão para a lixeira.` : `Apagar ${item.name}? Vai para a lixeira e dá para trazer de volta.`))) return;
    try {
      if (item.groupId) await deleteInstallmentGroup(item.groupId);
      else await moveToTrash(item.id, data.transactions.find((entry) => entry.id === item.id)?.notes ?? null);
      setLeaving(item.id);
      toast("Foi para a lixeira. Dá para reativar por lá.");
      await refresh();
      await reload(true);
    } catch (caught) {
      toast(errorMessage(caught), "error");
    } finally {
      setLeaving(null);
    }
  }

  if (loading) return <Skeleton />;
  if (error) return <article className="rounded-3xl border border-line bg-surface p-6 text-sm leading-6">{error}</article>;

  const pending = summary?.members.filter((member) => member.status === "pending") ?? [];
  const accepted = summary?.members.filter((member) => member.status === "accepted") ?? [];
  const inviteCard = (
    <article className="rounded-3xl border border-line bg-surface p-5">
      <h2 className="font-semibold">Chamar outra pessoa</h2>
      <p className="mt-1 text-sm leading-6 text-muted">Ela precisa já ter cadastro. O pedido aparece quando ela entra.</p>
      <form className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(event) => { event.preventDefault(); void invite(); }}>
        <div className="flex-1"><Field label="E-mail"><Input type="email" value={email} placeholder="parceiro@email.com" onChange={(event) => setEmail(event.target.value)} /></Field></div>
        <Button loading={sending} type="submit">Enviar convite</Button>
      </form>
      {pending.length ? <p className="mt-3 text-sm text-muted">Esperando {pending.map((member) => member.name || member.email).join(", ")} aceitar.</p> : null}
      {accepted.length ? <p className="mt-3 text-sm">No grupo: {accepted.map((member) => member.you ? "você" : member.name).join(", ")}.</p> : null}
      {summary?.household ? <Button variant="ghost" className="-ml-4 mt-2 text-expense" disabled={sending} onClick={() => void leave()}>Sair do grupo</Button> : null}
    </article>
  );

  return (
    <div>
      <PageIntro id="juntos" title="Juntos" description="Os lançamentos de quem divide as contas, no mesmo calendário." steps={INTRO} />
      <div className="space-y-4">
        {summary?.invites.map((invite) => (
          <article key={invite.id} className="rise rounded-3xl border border-accent bg-surface p-5">
            <h2 className="text-lg font-semibold">{invite.fromName} quer ver os lançamentos com você</h2>
            <p className="mt-2 text-sm leading-6 text-muted">Se aceitar, os gastos e recebimentos de vocês aparecem neste calendário. A sua conta pessoal continua igual.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button disabled={sending} onClick={() => void respond(invite.id, "accept")}>Aceitar</Button>
              <Button variant="secondary" disabled={sending} onClick={() => void respond(invite.id, "decline")}>Recusar</Button>
            </div>
          </article>
        ))}
        {finance ? (
          <>
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] xl:items-start">
              <MonthCalendar month={month} onMonth={setMonth} selected={selected} onSelect={setSelected} today={today} items={items} highlight={saved} />
              <div className="space-y-4">
                <DayPanel day={selected} today={today} items={dayItems} leaving={leaving} onStart={(kind) => setForm({ kind })} onEdit={(item) => setForm({ kind: item.kind, item })} onRemove={(item) => void remove(item)} />
                <PeriodSummary items={monthItems} note="Soma o que todos do grupo marcaram neste mês." />
              </div>
            </div>
            <article className="rounded-3xl border border-line bg-surface p-4 sm:p-5">
              <h2 className="font-semibold">Para onde foi o dinheiro</h2>
              <p className="mb-4 mt-1 text-sm leading-6 text-muted">{formatMonthLabel(month)}. No centro, o que entrou. Cada fatia é um gasto de vocês.</p>
              <CategoryChart receivedCents={received} receivedOn={receivedWhen(monthItems)} slices={slices} />
            </article>
            <MonthStatement month={month} items={monthItems} onEdit={(item) => setForm({ kind: item.kind, item })} />
          </>
        ) : null}
        {inviteCard}
      </div>
      {form ? <LaunchForm key={form.item?.id ?? form.kind} kind={form.kind} item={form.item} date={selected} items={items.filter((item) => item.mine)} onClose={() => setForm(null)} onSaved={afterSave} /> : null}
      {dialog}
    </div>
  );
}
