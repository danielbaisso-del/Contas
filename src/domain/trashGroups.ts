import { plainName } from "@/domain/launches";
import type { Recurrence, Transaction, TransactionType } from "@/types/models";

export interface TrashGroup {
  key: string;
  name: string;
  type: TransactionType;
  firstOn: string;
  totalCents: number;
  items: Transaction[];
  /** A conta fixa ainda está ativa: apagar de vez faria o lançamento ser criado de novo. */
  recreates: boolean;
}

/** Junta as parcelas de uma compra, e os lançamentos de uma conta fixa encerrada, em uma linha só. */
export function trashGroups(transactions: Transaction[], recurrences: Recurrence[]): TrashGroup[] {
  const ongoing = new Set(recurrences.filter((item) => item.status !== "cancelled").map((item) => item.id));
  const map = new Map<string, Transaction[]>();
  for (const item of transactions) {
    const key = item.installmentGroupId
      ? `parcelas:${item.installmentGroupId}`
      : item.recurrenceId && !ongoing.has(item.recurrenceId) ? `fixa:${item.recurrenceId}` : item.id;
    map.set(key, [...(map.get(key) ?? []), item]);
  }
  return [...map.entries()].flatMap(([key, items]) => {
    const sorted = [...items].sort((a, b) => (a.dueOn || a.occurredOn).localeCompare(b.dueOn || b.occurredOn));
    const first = sorted[0];
    if (!first) return [];
    return [{
      key,
      name: sorted.length > 1 ? plainName(first.description) : first.description,
      type: first.type,
      firstOn: first.dueOn || first.occurredOn,
      totalCents: sorted.reduce((sum, item) => sum + item.amountCents, 0),
      items: sorted,
      recreates: Boolean(first.recurrenceId && ongoing.has(first.recurrenceId)),
    }];
  }).sort((a, b) => b.firstOn.localeCompare(a.firstOn));
}
