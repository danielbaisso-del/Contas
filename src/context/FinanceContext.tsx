import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { todayISO } from "@/lib/dates";
import { errorMessage } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { invoiceTotal, settleDue } from "@/finance/engine";
import { formatBRL } from "@/lib/money";
import { notifyDueToday } from "@/lib/dueNotice";
import { loadWorkspace } from "@/services/data";
import { syncRecurrences } from "@/services/sync";
import type { Account, FinanceData, Profile, Transaction } from "@/types/models";

const empty: FinanceData = { accounts: [], categories: [], cards: [], transactions: [], recurrences: [], invoices: [], goals: [], contributions: [] };
const emptyTrash = { accounts: [] as Account[], transactions: [] as Transaction[] };

interface FinanceValue {
  loading: boolean;
  error: string | null;
  data: FinanceData;
  trash: { accounts: Account[]; transactions: Transaction[] };
  profile: Profile | null;
  refresh: () => Promise<void>;
  today: string;
}

const FinanceContext = createContext<FinanceValue>({
  loading: true,
  error: null,
  data: empty,
  trash: emptyTrash,
  profile: null,
  refresh: async () => undefined,
  today: todayISO(),
});

export function FinanceProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<FinanceData>(empty);
  const [trash, setTrash] = useState(emptyTrash);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  const today = todayISO();

  const refresh = useCallback(async () => {
    if (!session?.user.id) return;
    if (!ready) setLoading(true);
    try {
      let workspace = await loadWorkspace(session.user.id);
      try {
        const created = await syncRecurrences({ ...workspace.data, transactions: [...workspace.data.transactions, ...workspace.trash.transactions] }, today);
        if (created > 0) {
          workspace = await loadWorkspace(session.user.id);
          toast(`${created} lançamento(s) recorrente(s) foram preparados até os próximos 12 meses.`);
        }
      } catch (syncError) {
        toast(errorMessage(syncError, "Não consegui atualizar as recorrências."), "error");
      }
      setData(workspace.data);
      setTrash(workspace.trash);
      setProfile(workspace.profile);
      const due = [
        ...workspace.data.transactions
          .filter((item) => item.type === "expense" && !item.creditCardId && item.status !== "paid" && (item.dueOn || item.occurredOn) === today)
          .map((item) => ({ id: item.id, title: item.description, amount: formatBRL(item.amountCents) })),
        ...workspace.data.invoices
          .filter((invoice) => invoice.status !== "paid" && invoice.dueOn === today)
          .map((invoice) => ({ id: invoice.id, title: "Fatura do cartão", cents: invoiceTotal(invoice.id, workspace.data.transactions) }))
          .filter((invoice) => invoice.cents > 0)
          .map((invoice) => ({ id: invoice.id, title: invoice.title, amount: formatBRL(invoice.cents) })),
      ];
      void notifyDueToday(due, today);
      setError(null);
      setReady(true);
    } catch (loadError) {
      const message = errorMessage(loadError);
      if (!ready) setError(message);
      else toast(message, "error");
    } finally {
      setLoading(false);
    }
  }, [ready, session?.user.id, today, toast]);

  useEffect(() => {
    void refresh();
  }, [session?.user.id]);

  const settled = useMemo(() => ({ ...data, transactions: settleDue(data.transactions, today) }), [data, today]);
  const value = useMemo(() => ({ loading: loading && !ready, error, data: settled, trash, profile, refresh, today }), [loading, ready, error, settled, trash, profile, refresh, today]);
  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

export function useFinance() {
  return useContext(FinanceContext);
}
