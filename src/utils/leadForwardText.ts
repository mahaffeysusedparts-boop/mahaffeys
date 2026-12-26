export type LeadForwardFields = {
  sellerName?: string | null;
  phone: string;
  location?: string | null;
  yearMakeModel: string;
  runs: string;
  hasTitle: string;
  otherInfo?: string | null;
};

export function formatLeadForwardText(lead: LeadForwardFields) {
  const lines = [
    "Mahaffey's junk car lead",
    `Name: ${display(lead.sellerName)}`,
    `Phone: ${display(lead.phone)}`,
    `Location: ${display(lead.location)}`,
    `Vehicle: ${display(lead.yearMakeModel)}`,
    `Runs: ${display(lead.runs)}`,
    `Title: ${display(lead.hasTitle)}`,
    `Other Info: ${display(lead.otherInfo)}`,
  ];
  return lines.join("\n");
}

export function phoneDigits(phone: string) {
  return phone.replace(/[^\d+]/g, "");
}

export function smsRecipient(phone: string) {
  const compact = phoneDigits(phone);
  const digits = compact.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (compact.startsWith("+") && digits.length >= 10) return `+${digits}`;
  return digits;
}

export function isForwardPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

/** iPad/iOS Messages uses `&body=`; most other clients accept `?body=`. */
export function smsHref(phone: string, body: string, apple = false) {
  const recipient = smsRecipient(phone);
  if (!recipient) return "";
  const encoded = encodeURIComponent(body);
  return apple ? `sms:${recipient}&body=${encoded}` : `sms:${recipient}?body=${encoded}`;
}

export function isAppleMobile(userAgent = "") {
  return /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && /Mobile/.test(userAgent));
}

function display(value: string | null | undefined) {
  const text = value?.trim();
  return text || "—";
}
