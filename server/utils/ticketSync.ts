import type { PoolClient } from "pg";

export interface TicketChange {
  id: string;
  document: unknown;
  removed: boolean;
  updatedAt: string;
}

/** Keep one row per ticket so other screens can fetch the ticket that changed. */
export async function rememberTicket(client: PoolClient, ticket: { id: string } & Record<string, unknown>) {
  await client.query(
    `INSERT INTO ticket_sync(ticket_id, document, removed, updated_at)
     VALUES ($1, $2::jsonb, FALSE, NOW())
     ON CONFLICT (ticket_id) DO UPDATE
       SET document = EXCLUDED.document, removed = FALSE, updated_at = NOW()
     WHERE ticket_sync.removed OR ticket_sync.document IS DISTINCT FROM EXCLUDED.document`,
    [ticket.id, JSON.stringify(ticket)],
  );
}

/** After a full ticket-list write, record only the rows that actually changed. */
export async function rememberTicketList(client: PoolClient, tickets: unknown) {
  const list = Array.isArray(tickets) ? tickets : [];
  const payload = JSON.stringify(list);
  await client.query(
    `INSERT INTO ticket_sync(ticket_id, document, removed, updated_at)
     SELECT elem->>'id', elem, FALSE, NOW()
     FROM jsonb_array_elements($1::jsonb) elem
     WHERE COALESCE(elem->>'id', '') <> ''
     ON CONFLICT (ticket_id) DO UPDATE
       SET document = EXCLUDED.document, removed = FALSE, updated_at = NOW()
     WHERE ticket_sync.removed OR ticket_sync.document IS DISTINCT FROM EXCLUDED.document`,
    [payload],
  );
  await client.query(
    `UPDATE ticket_sync
     SET removed = TRUE, document = NULL, updated_at = NOW()
     WHERE removed = FALSE
       AND NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements($1::jsonb) elem WHERE elem->>'id' = ticket_sync.ticket_id
       )`,
    [payload],
  );
}

/**
 * Replace one ticket inside the shared list without loading that list into Node.
 * Other tickets stay where they are. A new id is appended.
 */
export async function projectOneTicket(client: PoolClient, ticket: { id: string } & Record<string, unknown>, userId: string | null) {
  const document = JSON.stringify(ticket);
  await client.query(
    `INSERT INTO app_state(key, value, updated_at, updated_by)
     VALUES ('mahaffeys_tickets', jsonb_build_array($1::jsonb), NOW(), $2)
     ON CONFLICT (key) DO UPDATE SET
       value = (
         SELECT COALESCE(jsonb_agg(piece ORDER BY ord), '[]'::jsonb)
         FROM (
           SELECT CASE WHEN elem->>'id' = $3 THEN $1::jsonb ELSE elem END AS piece, ord
           FROM jsonb_array_elements(
             CASE WHEN jsonb_typeof(app_state.value) = 'array' THEN app_state.value ELSE '[]'::jsonb END
           ) WITH ORDINALITY AS rows(elem, ord)
           UNION ALL
           SELECT $1::jsonb, 2147483647
           WHERE NOT EXISTS (
             SELECT 1
             FROM jsonb_array_elements(
               CASE WHEN jsonb_typeof(app_state.value) = 'array' THEN app_state.value ELSE '[]'::jsonb END
             ) AS existing
             WHERE existing->>'id' = $3
           )
         ) parts
       ),
       updated_at = NOW(),
       updated_by = $2`,
    [document, userId, ticket.id],
  );
  await rememberTicket(client, ticket);
}

export async function ticketChanges(client: PoolClient, since: Date, afterId: string, limit: number): Promise<TicketChange[]> {
  const result = await client.query<{ ticket_id: string; document: unknown; removed: boolean; updated_at: Date }>(
    `SELECT ticket_id, document, removed, updated_at
     FROM ticket_sync
     WHERE (updated_at, ticket_id) > ($1::timestamptz, $2)
     ORDER BY updated_at, ticket_id
     LIMIT $3`,
    [since.toISOString(), afterId, limit],
  );
  return result.rows.map((row) => ({
    id: row.ticket_id,
    document: row.removed ? null : row.document,
    removed: row.removed,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  }));
}
