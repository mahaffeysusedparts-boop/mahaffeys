import { isForwardPhone, smsRecipient } from "../../src/utils/leadForwardText";

export interface SmsConfig {
  accountSid: string;
  authToken: string;
  fromNumber: string;
}

export function readSmsConfig(): SmsConfig | null {
  const accountSid = env("TWILIO_ACCOUNT_SID") || env("NITRO_TWILIO_ACCOUNT_SID");
  const authToken = env("TWILIO_AUTH_TOKEN") || env("NITRO_TWILIO_AUTH_TOKEN");
  const fromNumber = env("TWILIO_FROM_NUMBER") || env("NITRO_TWILIO_FROM_NUMBER");
  if (!accountSid || !authToken || !fromNumber) return null;
  return { accountSid, authToken, fromNumber };
}

export function smsConfigured() {
  return Boolean(readSmsConfig());
}

export async function sendLeadSms(toPhone: string, body: string) {
  const config = readSmsConfig();
  if (!config) return { sent: false as const, reason: "SMS is not configured" };
  if (!isForwardPhone(toPhone)) return { sent: false as const, reason: "Enter a valid phone number" };

  const to = smsRecipient(toPhone);
  const from = smsRecipient(config.fromNumber) || config.fromNumber;
  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Messages.json`;
  const payload = new URLSearchParams({ To: to, From: from, Body: body });
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: payload,
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    return { sent: false as const, reason: twilioError(detail) || "Could not send the text message" };
  }
  return { sent: true as const };
}

function env(name: string) {
  const value = process.env[name];
  return typeof value === "string" ? value.trim() : "";
}

function twilioError(detail: string) {
  try {
    const parsed = JSON.parse(detail) as { message?: string };
    return typeof parsed.message === "string" ? parsed.message.slice(0, 200) : "";
  } catch {
    return detail.trim().slice(0, 200);
  }
}
