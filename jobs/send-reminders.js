require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");
const { sendTemplate, normalizePhone } = require("../whatsapp");

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);

function todayPlus(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

async function alreadySent({ phone, registro_id, scheduled_for }) {
  const { data } = await supabase
    .from("whatsapp_message_logs")
    .select("id")
    .eq("phone", phone)
    .eq("registro_id", registro_id)
    .eq("message_type", "REMINDER_OIL")
    .eq("scheduled_for", scheduled_for)
    .limit(1);

  return (data && data.length > 0);
}

async function logSend({ phone, registro_id, scheduled_for, status, provider_message_id, error }) {
  await supabase.from("whatsapp_message_logs").insert([{
    phone, registro_id,
    message_type: "REMINDER_OIL",
    scheduled_for,
    status,
    provider_message_id: provider_message_id ?? null,
    error: error ?? null
  }]);
}

async function main() {
  const daysBefore = Number(process.env.REMINDER_DAYS_BEFORE ?? 1);
  const targetDate = todayPlus(daysBefore);

  // pega registros que vencem no targetDate
  const { data: registros, error: regErr } = await supabase
    .from("registros")
    .select("id, cliente, modelo, contato, proxima_manutencao")
    .eq("proxima_manutencao", targetDate);

  if (regErr) throw regErr;
  if (!registros?.length) {
    console.log("0 lembretes para", targetDate);
    return;
  }

  for (const r of registros) {
    const phone = normalizePhone(r.contato);

    // opt-in obrigatório
    const { data: opt } = await supabase
      .from("whatsapp_optins")
      .select("opted_in")
      .eq("phone", phone)
      .maybeSingle();

    if (!opt?.opted_in) {
      console.log("Sem opt-in:", phone, "registro:", r.id);
      continue;
    }

    if (await alreadySent({ phone, registro_id: r.id, scheduled_for: targetDate })) {
      console.log("Já enviado:", phone, "registro:", r.id);
      continue;
    }

    try {
      const templateName = process.env.WHATSAPP_TEMPLATE_NAME;
      const lang = process.env.WHATSAPP_TEMPLATE_LANG || "pt_BR";

      // Exemplo de variáveis do template (ajuste conforme seu template real)
      const resp = await sendTemplate({
        to: phone,
        templateName,
        lang,
        components: [{
          type: "body",
          parameters: [
            { type: "text", text: r.cliente },
            { type: "text", text: r.modelo },
            { type: "text", text: r.proxima_manutencao }
          ]
        }]
      });

      const msgId = resp?.messages?.[0]?.id;
      await logSend({ phone, registro_id: r.id, scheduled_for: targetDate, status: "SENT", provider_message_id: msgId });

      console.log("Enviado:", phone, "registro:", r.id, "msg:", msgId);
    } catch (e) {
      await logSend({ phone, registro_id: r.id, scheduled_for: targetDate, status: "FAILED", error: e.message });
      console.error("Falha:", phone, r.id, e.message);
    }
  }
}

main().catch(err => {
  console.error("Job failed:", err);
  process.exit(1);
});
