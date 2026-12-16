/**
 * Money that actually left, on the day it left.
 * A finalized scrap ticket is not paid until payment is recorded.
 * A void after payment stays in the total because the cash or check was not returned.
 * A car purchase is counted on the day it was saved. Cars do not go through the buying payment step.
 */

export interface PaidTicketSource {
  status?: string;
  ticketType?: string;
  createdAt?: string;
  finalPayout?: number;
  payoutMethod?: string;
  buying?: { stage?: string; payment?: { paidAt?: string; method?: string } };
}

export interface PaidTicketFact {
  amount: number;
  at: string;
  method: string;
  voided: boolean;
}

function instant(value: string | undefined): string | null {
  if (!value || Number.isNaN(Date.parse(value))) return null;
  return value;
}

export function paidTicket(ticket: PaidTicketSource): PaidTicketFact | null {
  const amount = Number(ticket.finalPayout);
  if (!Number.isFinite(amount)) return null;
  if (ticket.buying) {
    const stage = ticket.buying.stage;
    const payment = ticket.buying.payment;
    if (!payment && stage !== "PAID") return null;
    const at = instant(payment?.paidAt) ?? instant(ticket.createdAt);
    if (!at) return null;
    return {
      amount,
      at,
      method: payment?.method || ticket.payoutMethod || "Other",
      voided: ticket.status === "VOIDED" || stage === "VOIDED",
    };
  }
  if (ticket.status === "VOIDED") return null;
  if (ticket.status !== "COMPLETED" && ticket.ticketType !== "CAR_SALVAGE") return null;
  const at = instant(ticket.createdAt);
  if (!at) return null;
  return { amount, at, method: ticket.payoutMethod || "Other", voided: false };
}
