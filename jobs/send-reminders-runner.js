import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { sendTextMessage, normalizePhone } from "../whatsapp.js";

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

function tomorrowISO() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

function buildMessage(r) {
  const nome = r.cliente || "Olá!";
  const modelo = r.modelo ? ` (${r.modelo})` : "";
  const data = r.proxima_manutencao;
  return `Olá ${nome}${modelo}! 🚀\n\nSua moto está programada para troca de óleo em ${data}.\nManutenção em dia evita desgaste do motor.\n\nQuer agendar pra hoje ou amanhã?`;
}

async function alreadySent(registroId, dueDate) {
  const { data, error } = await supabase
    .from("whatsapp_reminder_logs")
    .select("id")
    .eq("registro_id", registroId)
    .eq("due_date", dueDate)
    .limit(1);

  if (error) throw error;
  return (data?.length || 0) > 0;
}

async function logSent({ registroId, phone, dueDate, messageId }) {
  const { error } = await supabase.from("whatsapp_reminder_logs").insert([
    {
      registro_id: registroId,
      phone,
      due_date: dueDate,
      status: "sent",
      provider_message_id: messageId || null,
    },
  ]);
  if (error && !String(error.message || "").includes("duplicate")) throw error;
}

export default async function sendReminders() {
  const dueDate = tomorrowISO();

  const { data: registros, error } = await supabase
    .from("registros")
    .select("id, cliente, modelo, contato, proxima_manutencao")
    .eq("proxima_manutencao", dueDate);

  if (error) throw error;

  let sent = 0;
  let skipped = 0;

  for (const r of registros || []) {
    const phone = normalizePhone(r.contato);
    if (!phone) { skipped++; continue; }

    if (await alreadySent(r.id, dueDate)) { skipped++; continue; }

    const msg = buildMessage(r);
    const resp = await sendTextMessage(phone, msg);
    const messageId = resp?.messages?.[0]?.id;

    await logSent({ registroId: r.id, phone, dueDate, messageId });
    sent++;
  }

  return { ok: true, dueDate, total: registros?.length || 0, sent, skipped };
}