import { useState } from "react";
import { order } from "@/components/motion";
import { PageIntro } from "@/components/PageIntro";
import { RestoreScene, TrashScene } from "@/components/scenes";
import { Button, EmptyState, MoneyText, useConfirm } from "@/components/ui";
import { useFinance } from "@/context/FinanceContext";
import { useToast } from "@/context/ToastContext";
import { trashGroups, type TrashGroup } from "@/domain/trashGroups";
import { formatDateBR } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { visibleAccountName } from "@/lib/trash";
import { errorMessage } from "@/lib/utils";
import { deleteTransaction, restoreAccount, restoreTransaction } from "@/services/data";

const INTRO = [
  { title: "Apagou? Vem para cá", text: "O que você apaga sai do calendário, do saldo e do gráfico, mas fica guardado aqui.", scene: <TrashScene /> },
  { title: "Mudou de ideia? Reative", text: "Reativar devolve o lançamento para o mesmo dia. Apagar de vez não tem volta.", scene: <RestoreScene /> },
];

export function TrashPage() {
  const { data, trash, refresh } = useFinance();
  const toast = useToast();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const groups = trashGroups(trash.transactions, data.recurrences);

  async function run(work: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      await work();
      toast(done);
    } catch (error) {
      toast(errorMessage(error), "error");
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  async function restoreGroup(group: TrashGroup) {
    await run(async () => {
      for (const item of group.items) await restoreTransaction(item.id, item.notes);
    }, "Reativado. Volta para o calendário, o saldo e o gráfico.");
  }

  async function purgeGroup(group: TrashGroup) {
    if (!(await confirm(`Apagar ${group.name} de vez? Não dá para recuperar depois.`))) return;
    await run(async () => {
      for (const item of group.items) await deleteTransaction(item.id);
    }, "Apagado de vez.");
  }

  return (
    <div>
      <PageIntro id="lixeira" title="Lixeira" steps={INTRO} />
      {!groups.length && !trash.accounts.length ? <EmptyState title="Lixeira vazia" text="Ao apagar um gasto, um recebimento ou uma parcela, ele aparece aqui." /> : (
        <div className="space-y-3">
          {trash.accounts.map((account, index) => (
            <article key={account.id} style={order(index)} className="row-in flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-line bg-surface p-4">
              <div>
                <p className="font-medium">{visibleAccountName(account.name)}</p>
                <p className="text-xs text-muted">Conta · saldo inicial {formatBRL(account.initialBalanceCents)}</p>
              </div>
              <Button variant="secondary" disabled={busy} onClick={() => void run(() => restoreAccount(account.id, account.name), "Conta reativada.")}>Reativar</Button>
            </article>
          ))}
          {groups.map((group, index) => (
            <article key={group.key} style={order(trash.accounts.length + index)} className="row-in flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-line bg-surface p-4">
              <div>
                <p className="font-medium [overflow-wrap:anywhere]">{group.name}</p>
                <p className="text-xs text-muted">
                  {group.type === "income" ? "Entrada" : group.type === "expense" ? "Saída" : "Movimento"} · {group.items.length > 1 ? `${group.items.length} lançamentos a partir de ` : ""}{formatDateBR(group.firstOn)} · <MoneyText cents={group.totalCents} />
                </p>
                {group.recreates ? <p className="mt-1 text-xs text-muted">É de uma conta fixa ativa. Encerre a conta fixa para apagar de vez.</p> : null}
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" disabled={busy} onClick={() => void restoreGroup(group)}>Reativar</Button>
                {group.recreates ? null : <Button variant="ghost" disabled={busy} onClick={() => void purgeGroup(group)}>Apagar de vez</Button>}
              </div>
            </article>
          ))}
        </div>
      )}
      {dialog}
    </div>
  );
}
