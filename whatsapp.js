import "dotenv/config";

const GRAPH_URL = "https://graph.facebook.com/v22.0";

export function normalizePhone(phone) {
  return String(phone || "").replace(/\D/g, "");
}

export async function sendTextMessage(to, body) {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!token) throw new Error("WHATSAPP_TOKEN ausente");
  if (!phoneNumberId) throw new Error("WHATSAPP_PHONE_NUMBER_ID ausente");

  const response = await fetch(`${GRAPH_URL}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: normalizePhone(to),
      type: "text",
      text: { body },
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data?.error?.message || JSON.stringify(data));
  }

  return data;
}
