import { yardDate } from "../../src/utils/yardDates";

export interface DigestTicket {
  status?: string;
  createdAt?: string;
  finalPayout?: number;
  ticketType?: string;
}

export interface DigestEvent {
  detectedAt?: string;
  direction?: string;
  deltaLbs?: number;
}

const money = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

/** Short evening text for the owner's phone. No seller names or ID numbers. */
export function buildOwnerDigest(tickets: readonly DigestTicket[], events: readonly DigestEvent[], now = new Date()): { date: string; title: string; body: string } {
  const date = yardDate(now);
  const today = tickets.filter((ticket) => ticket.createdAt && yardDate(ticket.createdAt) === date);
  const paid = today.filter((ticket) => ticket.status === "COMPLETED");
  const voided = today.filter((ticket) => ticket.status === "VOIDED");
  const payoutCents = Math.round(paid.reduce((sum, ticket) => sum + (Number(ticket.finalPayout) || 0), 0) * 100);
  const crossings = events.filter((event) => event.detectedAt && yardDate(event.detectedAt) === date);
  const poundsOn = Math.round(crossings.filter((event) => event.direction === "ADDED").reduce((sum, event) => sum + (Number(event.deltaLbs) || 0), 0));
  const title = `Yard day ${date}`;
  const body = `${paid.length} paid ticket${paid.length === 1 ? "" : "s"}, ${money(payoutCents)} paid out, ${voided.length} voided. Scale: ${crossings.length} crossing${crossings.length === 1 ? "" : "s"}, ${poundsOn.toLocaleString("en-US")} lb on.`;
  return { date, title, body };
}

/** Milliseconds until the next 7:00pm America/New_York. */
export function msUntilOwnerDigest(from = new Date()): number {
  const formatter = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour12: false, hour: "2-digit", minute: "2-digit" });
  for (let step = 1; step <= 26 * 60; step += 1) {
    const at = new Date(from.getTime() + step * 60 * 1000);
    const parts = Object.fromEntries(formatter.formatToParts(at).map((part) => [part.type, part.value]));
    if (Number(parts.hour) % 24 === 19 && parts.minute === "00") return at.getTime() - from.getTime();
  }
  return 24 * 60 * 60 * 1000;
}
