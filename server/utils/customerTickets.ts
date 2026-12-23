import type { Ticket } from "../../src/types/scrap";
import { query } from "./db";

export interface CustomerTicketSummary {
  id: string;
  createdAt: string;
  ticketType: Ticket["ticketType"];
  status: Ticket["status"];
  items: Array<{ name: string; weightLbs?: number; amount?: number }>;
  payoutTotal: number;
  paymentMethod: Ticket["payoutMethod"] | "";
}

function summarizeTicket(ticket: Ticket): CustomerTicketSummary {
  const scrapItems = (ticket.scrapLines ?? []).map((line) => ({
    name: line.metalName,
    weightLbs: line.netWeight,
    amount: line.lineTotal,
  }));
  const vehicle = ticket.carRecord
    ? [{ name: `${ticket.carRecord.year} ${ticket.carRecord.make} ${ticket.carRecord.model}`.trim(), amount: ticket.finalPayout }]
    : [];
  return {
    id: ticket.id,
    createdAt: ticket.createdAt,
    ticketType: ticket.ticketType,
    status: ticket.status,
    items: scrapItems.length ? scrapItems : vehicle,
    payoutTotal: Number(ticket.finalPayout || 0),
    paymentMethod: ticket.payoutMethod || "",
  };
}

export async function listCustomerTickets(customerId: string) {
  const result = await query<{ document: Ticket }>(`
    WITH all_tickets AS (
      SELECT document, 1 AS priority FROM scrap_buying_tickets WHERE document->>'customerId' = $1
      UNION ALL
      SELECT item, 0 AS priority FROM app_state,
        jsonb_array_elements(CASE WHEN jsonb_typeof(value) = 'array' THEN value ELSE '[]'::jsonb END) item
      WHERE key = 'mahaffeys_tickets' AND item->>'customerId' = $1
    ), unique_tickets AS (
      SELECT DISTINCT ON (document->>'id') document FROM all_tickets
      ORDER BY document->>'id', priority DESC
    )
    SELECT document FROM unique_tickets
    WHERE document->>'status' != 'VOIDED'
    ORDER BY document->>'createdAt' DESC
    LIMIT 100
  `, [customerId]);
  return result.rows.map((row) => summarizeTicket(row.document));
}
