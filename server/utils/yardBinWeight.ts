import type { PoolClient } from 'pg';
import { putState, stateValue } from './financialState';
import type { Ticket, YardMapItem } from '../../src/types/scrap';
import { planYardBinUpdate, type YardBinPosting } from '../../src/utils/yardBinWeight';

function asPosting(row: { line_id: string; ticket_id: string; document: unknown }): YardBinPosting {
  const document = typeof row.document === 'string' ? JSON.parse(row.document) as Partial<YardBinPosting> : (row.document ?? {}) as Partial<YardBinPosting>;
  return {
    lineId: row.line_id,
    ticketId: row.ticket_id,
    binId: document.binId ?? null,
    binLabel: document.binLabel ?? null,
    materialGradeId: document.materialGradeId ?? '',
    billableLbs: Number(document.billableLbs ?? 0),
  };
}

/**
 * Post or reverse billable pounds for lines confirmed after this feature shipped.
 * Existing lines with no posting row are left alone, and outbound shipments are not read here.
 */
export async function applyTicketYardBinWeight(client: PoolClient, ticket: Ticket, previousLineIds: ReadonlySet<string>, actorId: string | null): Promise<string[]> {
  const rows = await client.query<{ line_id: string; ticket_id: string; document: unknown }>(
    'SELECT line_id, ticket_id, document FROM yard_bin_weight_postings WHERE ticket_id=$1',
    [ticket.id],
  );
  const storedLayout = await stateValue<YardMapItem[]>(client, 'mahaffeys_yard_layout', []);
  const layout = Array.isArray(storedLayout) ? storedLayout : [];
  const plan = planYardBinUpdate({
    ticketId: ticket.id,
    previousLineIds,
    lines: (ticket.scrapLines ?? []).map((line) => ({ id: line.id, metalGradeId: line.metalGradeId, billableWeight: line.billableWeight })),
    voided: ticket.status === 'VOIDED' || ticket.buying?.stage === 'VOIDED',
    postings: rows.rows.map(asPosting),
    layout,
  });
  if (!plan.postingsChanged && !plan.layoutChanged) return [];
  if (plan.layoutChanged) await putState(client, 'mahaffeys_yard_layout', plan.layout, actorId);
  if (plan.postingsChanged) {
    await client.query('DELETE FROM yard_bin_weight_postings WHERE ticket_id=$1', [ticket.id]);
    for (const posting of plan.postings) {
      await client.query(
        'INSERT INTO yard_bin_weight_postings(line_id, ticket_id, document) VALUES($1,$2,$3::jsonb)',
        [posting.lineId, posting.ticketId, JSON.stringify(posting)],
      );
    }
  }
  return plan.notes;
}
