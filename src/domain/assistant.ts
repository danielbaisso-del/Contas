import { z } from "zod";

export const paymentMethodSchema = z.enum(["pix", "debit", "credit", "cash", "boleto", "transfer", "other"]);

export const transactionDraftSchema = z.object({
  description: z.string().trim().min(2).max(140),
  amount_cents: z.number().int().positive().max(100_000_000_00),
  type: z.enum(["income", "expense"]),
  occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  due_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  status: z.enum(["planned", "pending", "paid", "received"]),
  category_id: z.string().uuid().nullable().optional(),
  account_id: z.string().uuid().nullable().optional(),
  card_id: z.string().uuid().nullable().optional(),
  payment_method: paymentMethodSchema.nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
  installments: z.number().int().min(1).max(48).optional(),
});

export const accountDraftSchema = z.object({
  name: z.string().trim().min(2).max(80),
  institution: z.string().trim().max(80),
  type: z.enum(["checking", "savings", "cash", "digital", "other"]),
  initial_balance_cents: z.number().int().min(0).max(100_000_000_00),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

export const transferDraftSchema = z.object({
  description: z.string().trim().min(2).max(140),
  amount_cents: z.number().int().positive().max(100_000_000_00),
  occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  from_account_id: z.string().uuid(),
  to_account_id: z.string().uuid(),
});

export const launchDraftSchema = z.object({
  request_id: z.string().uuid(),
  description: z.string().trim().min(2).max(80),
  amount_cents: z.number().int().positive().max(100_000_000_00),
  type: z.enum(["income", "expense"]),
  occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  installments: z.number().int().min(1).max(48),
  monthly: z.boolean().default(false),
});

const clockSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().default(null);

export const workDraftSchema = z.object({
  work_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  kind: z.enum(["work", "off", "holiday", "vacation", "sick"]).nullable().default(null),
  clock_in: clockSchema,
  break_start: clockSchema,
  break_end: clockSchema,
  clock_out: clockSchema,
}).refine((day) => day.kind || day.clock_in || day.break_start || day.break_end || day.clock_out);

export const changeDraftSchema = z.object({
  target_id: z.string().uuid(),
  action: z.enum(["update", "delete", "settle"]),
  title: z.string().max(200),
  detail: z.string().max(300),
  patch: z.object({
    description: z.string().trim().min(2).max(80).optional(),
    amount_cents: z.number().int().positive().max(100_000_000_00).optional(),
    occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }),
});

export const previewSchema = z.object({
  launches: z.array(launchDraftSchema).max(20),
  work: z.array(workDraftSchema).max(31),
  change: changeDraftSchema.nullable(),
  household: z.boolean(),
}).refine((preview) => preview.launches.length || preview.work.length || preview.change);

export const intentSchema = z.object({
  action: z.enum(["chat", "clarify", "create_transaction", "create_transfer", "query"]),
  message: z.string().optional().nullable(),
  missing: z.array(z.string()).optional().nullable(),
  draft: z
    .object({
      description: z.string().optional().nullable(),
      amount_cents: z.number().optional().nullable(),
      type: z.enum(["income", "expense"]).optional().nullable(),
      occurred_on: z.string().optional().nullable(),
      due_on: z.string().optional().nullable(),
      category_name: z.string().optional().nullable(),
      account_name: z.string().optional().nullable(),
      card_name: z.string().optional().nullable(),
      payment_method: paymentMethodSchema.optional().nullable(),
      notes: z.string().optional().nullable(),
      status: z.enum(["planned", "pending", "paid", "received"]).optional().nullable(),
      installments: z.number().optional().nullable(),
    })
    .optional()
    .nullable(),
  transfer: z
    .object({
      description: z.string().optional().nullable(),
      amount_cents: z.number().optional().nullable(),
      occurred_on: z.string().optional().nullable(),
      from_account_name: z.string().optional().nullable(),
      to_account_name: z.string().optional().nullable(),
    })
    .optional()
    .nullable(),
  query: z
    .object({
      metric: z.enum(["available_balance", "month_overview", "forecast", "category_total", "upcoming", "can_afford", "account_balance", "debt", "open_items", "cards"]).optional().nullable(),
      category_name: z.string().optional().nullable(),
      account_name: z.string().optional().nullable(),
      month: z.string().optional().nullable(),
      months: z.number().optional().nullable(),
      days: z.number().optional().nullable(),
      amount_cents: z.number().optional().nullable(),
      installments: z.number().optional().nullable(),
      payment: z.enum(["cash", "credit"]).optional().nullable(),
      starting_on: z.string().optional().nullable(),
    })
    .optional()
    .nullable(),
});

export type TransactionDraft = z.infer<typeof transactionDraftSchema>;
export type TransferDraft = z.infer<typeof transferDraftSchema>;
export type AccountDraft = z.infer<typeof accountDraftSchema>;
export type LaunchDraft = z.infer<typeof launchDraftSchema>;
export type WorkDraft = z.infer<typeof workDraftSchema>;
export type ChangeDraft = z.infer<typeof changeDraftSchema>;
export type AssistantPreview = z.infer<typeof previewSchema>;
export type Intent = z.infer<typeof intentSchema>;

export type Confirmation =
  | { kind: "transaction" | "card_purchase" | "bank_installments"; title: string; lines: string[]; draft: TransactionDraft }
  | { kind: "transfer"; title: string; lines: string[]; draft: TransferDraft }
  | { kind: "account"; title: string; lines: string[]; draft: AccountDraft };

export interface AssistantChart {
  title: string;
  kind: "pie" | "bars";
  points: Array<{ name: string; totalCents: number }>;
}

export interface AssistantPlace {
  label: string;
  to: string;
}

export interface InterviewState {
  kind: "income" | "paid" | "upcoming" | "unset";
  amountCents: number | null;
  occurredOn: string | null;
  description: string | null;
  accountId: string | null;
  installments?: number | null;
  fixed?: boolean;
  pendingAccountName?: string | null;
  perInstallment?: boolean;
  askInstallments?: boolean;
}

export interface AssistantResponse {
  reply: string;
  confirmation: Confirmation | null;
  chart?: AssistantChart | null;
  place?: AssistantPlace | null;
  interview?: InterviewState | null;
  preview?: AssistantPreview | null;
  /** A prévia nova corrige a que estava esperando. */
  replaces?: boolean;
  /** O que a IA ouviu, quando a pessoa mandou áudio. */
  heard?: string | null;
}
