import { describe, expect, it } from "vitest";
import { trashGroups } from "@/domain/trashGroups";
import { coveredOccurrences, movedOccurrence } from "@/finance/recurrence";
import { trashNotes } from "@/lib/trash";
import type { Recurrence, Transaction } from "@/types/models";
import { dataFor } from "../../server/household";

function transaction(partial: Partial<Transaction>): Transaction {
  return {
    id: "tx", description: "Mercado", amountCents: 1_000, type: "expense", categoryId: null, accountId: "acc", destinationAccountId: null,
    creditCardId: null, occurredOn: "2026-12-10", dueOn: "2026-12-10", status: "paid", paymentMethod: null, notes: trashNotes(null),
    recurrenceId: null, installmentGroupId: null, installmentNumber: null, installmentTotal: null, invoiceId: null, purchasedOn: null,
    externalId: null, createdAt: "", ...partial,
  };
}

function recurrence(status: Recurrence["status"]): Recurrence {
  return {
    id: "rec", description: "Internet", amountCents: 1_000, type: "expense", categoryId: null, accountId: "acc", creditCardId: null,
    frequency: "monthly", interval: 1, startOn: "2026-12-10", endOn: null, dayOfMonth: 10, paymentMethod: null, status, notes: null,
  };
}

describe("lixeira", () => {
  it("não mostra em Juntos o que foi apagado", () => {
    const row = (id: string, notes: string | null) => ({ id, user_id: "u1", description: id, amount_cents: 1_000, type: "expense", occurred_on: "2026-12-10", status: "paid", notes });
    const data = dataFor("u1", { accounts: [], categories: [], cards: [], recurrences: [], invoices: [], transactions: [row("visivel", "nota"), row("apagado", trashNotes("nota"))] });
    expect(data.transactions.map((item) => item.id)).toEqual(["visivel"]);
    expect(data.transactions[0]?.notes).toBeNull();
  });

  it("junta as parcelas da mesma compra", () => {
    const groups = trashGroups([
      transaction({ id: "b", description: "TV (2/2)", installmentGroupId: "g", dueOn: "2027-01-10" }),
      transaction({ id: "a", description: "TV (1/2)", installmentGroupId: "g" }),
      transaction({ id: "c" }),
    ], []);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ name: "TV", totalCents: 2_000, firstOn: "2026-12-10" });
  });

  it("só deixa apagar de vez o lançamento de conta fixa depois de encerrar a conta", () => {
    const items = [transaction({ id: "a", recurrenceId: "rec" }), transaction({ id: "b", recurrenceId: "rec", dueOn: "2027-01-10" })];
    expect(trashGroups(items, [recurrence("active")]).map((group) => group.recreates)).toEqual([true, true]);
    expect(trashGroups(items, [recurrence("cancelled")])).toMatchObject([{ recreates: false, totalCents: 2_000 }]);
  });
});

describe("contas fixas", () => {
  it("não recria o mês que foi pago em outro dia", () => {
    const covered = coveredOccurrences([transaction({ recurrenceId: "rec", occurredOn: "2026-12-15", dueOn: "2026-12-10" })]);
    expect(covered.has("rec|2026-12-10")).toBe(true);
  });

  it("não recria o dia original quando a data muda no calendário, nem na segunda mudança", () => {
    const original = transaction({ recurrenceId: "rec" });
    const moved = { ...original, occurredOn: "2026-12-20", dueOn: "2026-12-20", externalId: movedOccurrence(original, "2026-12-20") };
    expect(coveredOccurrences([moved]).has("rec|2026-12-10")).toBe(true);
    expect(movedOccurrence(moved, "2026-12-22")).toBeNull();
    expect(movedOccurrence(original, "2026-12-10")).toBeNull();
    expect(movedOccurrence(transaction({}), "2026-12-20")).toBeNull();
  });
});
