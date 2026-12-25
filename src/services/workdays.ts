import { DEFAULT_WORK_SETTINGS, type PunchField, type WorkDay, type WorkKind, type WorkSettings } from "@/domain/workday";
import { friendlyDbError } from "@/lib/utils";
import { requireUserId } from "@/services/session";
import { supabase } from "@/services/supabase";

const BUCKET = "ponto";
const PAGE = 1000;
const MAX_SIDE = 1800;

type Row = Record<string, unknown>;

/** Diferença digitada em cada mês ("AAAA-MM"), em centavos. */
export type WorkAdjustments = Record<string, number>;

export interface WorkPhoto {
  id: string;
  workOn: string;
  path: string;
}

export interface WorkData {
  days: WorkDay[];
  photos: WorkPhoto[];
  adjustments: WorkAdjustments;
  /** null enquanto a pessoa ainda não contou a jornada dela. */
  settings: WorkSettings | null;
}

export type WorkDayPatch = Partial<Record<PunchField, string | null>> & { kind?: WorkKind; worked?: boolean; paidOff?: boolean; notes?: string | null };

const COLUMNS: Record<PunchField, string> = {
  clockIn: "clock_in",
  breakStart: "break_start",
  breakEnd: "break_end",
  clockOut: "clock_out",
};

function workError(error: { message: string }): Error {
  if (/paid_off|work_days\.paid_off/i.test(error.message)) {
    return new Error("Falta atualizar o banco para receber folga. Abra o SQL Editor do Supabase e execute o arquivo supabase/migrations/005_ponto_receber_folga.sql.");
  }
  if (/work_month_adjustments|'worked' column|work_days\.worked/i.test(error.message)) {
    return new Error("Falta atualizar o banco para a escala 5x2. Abra o SQL Editor do Supabase e execute o arquivo supabase/migrations/004_ponto_5x2.sql.");
  }
  if (/relation .* does not exist|schema cache|bucket not found|could not find the function/i.test(error.message)) {
    return new Error("Falta preparar o banco para o ponto. Abra o SQL Editor do Supabase e execute os arquivos supabase/migrations/003_ponto.sql e 004_ponto_5x2.sql, nesta ordem.");
  }
  return new Error(friendlyDbError(error));
}

function mapDay(row: Row): WorkDay {
  const time = (value: unknown) => (value == null ? null : String(value).slice(0, 5));
  return {
    workOn: String(row.work_on),
    kind: row.kind as WorkKind,
    clockIn: time(row.clock_in),
    breakStart: time(row.break_start),
    breakEnd: time(row.break_end),
    clockOut: time(row.clock_out),
    worked: row.worked === true,
    paidOff: row.paid_off === true,
    expectedMinutes: Number(row.expected_minutes),
    notes: row.notes == null ? null : String(row.notes),
  };
}

function mapPhoto(row: Row): WorkPhoto {
  return { id: String(row.id), workOn: String(row.work_on), path: String(row.path) };
}

async function readAll(table: string, order: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const { data, error } = await supabase.from(table).select("*").order(order).order("id").range(rows.length, rows.length + PAGE - 1);
    if (error) throw workError(error);
    rows.push(...(data as Row[]));
    if (data.length < PAGE) return rows;
  }
}

export async function loadWork(): Promise<WorkData> {
  const [days, photos, settings, adjustments] = await Promise.all([
    readAll("work_days", "work_on"),
    readAll("work_photos", "work_on"),
    supabase.from("work_settings").select("*").maybeSingle(),
    supabase.from("work_month_adjustments").select("month, amount_cents"),
  ]);
  if (settings.error) throw workError(settings.error);
  if (adjustments.error) throw workError(adjustments.error);
  const row = settings.data as Row | null;
  return {
    days: days.map(mapDay),
    photos: photos.map(mapPhoto),
    adjustments: Object.fromEntries((adjustments.data as Row[]).map((item) => [String(item.month).slice(0, 7), Number(item.amount_cents)])),
    settings: row
      ? {
          dailyMinutes: (row.weekday_minutes as number[])[0] ?? DEFAULT_WORK_SETTINGS.dailyMinutes,
          breakMinutes: Number(row.break_minutes),
          toleranceMinutes: Number(row.tolerance_minutes),
        }
      : null,
  };
}

/** Grava só o que veio em patch. O que não veio continua como estava. */
export async function saveWorkDay(workOn: string, patch: WorkDayPatch): Promise<WorkDay> {
  const userId = await requireUserId();
  const row: Row = { user_id: userId, work_on: workOn };
  for (const [field, column] of Object.entries(COLUMNS)) {
    const value = patch[field as PunchField];
    if (value !== undefined) row[column] = value || null;
  }
  if (patch.kind) row.kind = patch.kind;
  if (patch.worked !== undefined) row.worked = patch.worked;
  if (patch.paidOff !== undefined) row.paid_off = patch.paidOff;
  if (patch.notes !== undefined) row.notes = patch.notes?.trim() || null;
  const { data, error } = await supabase.from("work_days").upsert(row, { onConflict: "user_id,work_on" }).select("*").single();
  if (error) throw workError(error);
  return mapDay(data as Row);
}

/** Marca vários dias de uma vez, sem mexer nos horários. "work" sem worked tira a marcação. */
export async function markWorkDays(dates: string[], mark: { kind: WorkKind; worked: boolean }): Promise<WorkDay[]> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from("work_days")
    .upsert(dates.map((date) => ({ user_id: userId, work_on: date, ...mark, ...(mark.worked ? {} : { paid_off: false }) })), { onConflict: "user_id,work_on" })
    .select("*");
  if (error) throw workError(error);
  return (data as Row[]).map(mapDay);
}

export async function saveWorkAdjustment(month: string, amountCents: number): Promise<void> {
  const userId = await requireUserId();
  const { error } = await supabase
    .from("work_month_adjustments")
    .upsert({ user_id: userId, month: `${month}-01`, amount_cents: amountCents }, { onConflict: "user_id,month" });
  if (error) throw workError(error);
}

export async function deleteWorkDay(workOn: string): Promise<void> {
  const userId = await requireUserId();
  const { error } = await supabase.from("work_days").delete().eq("user_id", userId).eq("work_on", workOn);
  if (error) throw workError(error);
}

export async function saveWorkSchedule(settings: WorkSettings, from: string): Promise<void> {
  await requireUserId();
  const { error } = await supabase.rpc("save_work_schedule", {
    p_weekday_minutes: Array<number>(7).fill(settings.dailyMinutes),
    p_break_minutes: settings.breakMinutes,
    p_tolerance_minutes: settings.toleranceMinutes,
    p_from: from,
  });
  if (error) throw workError(error);
}

/** Reduz a foto para caber no plano gratuito e abrir rápido no celular, sem perder a leitura. */
async function shrinkPhoto(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob) throw new Error("jpeg");
    return blob;
  } catch {
    throw new Error("Não consegui abrir essa imagem. Tente outra foto, em JPG ou PNG.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function addWorkPhoto(workOn: string, file: File): Promise<WorkPhoto> {
  const userId = await requireUserId();
  const blob = await shrinkPhoto(file);
  const path = `${userId}/${workOn}/${crypto.randomUUID()}.jpg`;
  const upload = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg" });
  if (upload.error) throw workError(upload.error);
  const { data, error } = await supabase.from("work_photos").insert({ user_id: userId, work_on: workOn, path }).select("*").single();
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw workError(error);
  }
  return mapPhoto(data as Row);
}

export async function deleteWorkPhoto(photo: WorkPhoto): Promise<void> {
  await requireUserId();
  const removed = await supabase.storage.from(BUCKET).remove([photo.path]);
  if (removed.error) throw workError(removed.error);
  const { error } = await supabase.from("work_photos").delete().eq("id", photo.id);
  if (error) throw workError(error);
}

/** Endereços temporários: as fotos são privadas e não têm link público. */
export async function photoUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
  if (error) throw workError(error);
  const urls: Record<string, string> = {};
  for (const item of data) {
    if (item.path && item.signedUrl) urls[item.path] = item.signedUrl;
  }
  return urls;
}
