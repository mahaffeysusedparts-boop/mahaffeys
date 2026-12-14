import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { weightTicketService } from '@/services/weightTicketService';
import type { ScrapTicketLine, Ticket } from '@/types/scrap';
import type { SplitWeightRecord } from '@/utils/splitWeigh';
import type { WeightTicketDocument } from '@/utils/weightTicket';
import { WeightTicketDialog } from './WeightTicketSheet';
import { toast } from 'sonner';

export function IssueWeightTicketButton({ ticket, line, gross, tare, weighedAt, weighKey, stages }: {
  ticket: Ticket;
  line?: ScrapTicketLine;
  gross: number;
  tare: number;
  weighedAt: string;
  weighKey?: string;
  stages?: SplitWeightRecord | null;
}) {
  const [openForm, setOpenForm] = useState(false);
  const [printed, setPrinted] = useState<WeightTicketDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState({ driverName: ticket.customerName || '', companyName: '', truckNumber: ticket.vehicleLicensePlate || '', trailerNumber: '', material: line?.metalName || '' });
  const save = async () => {
    setBusy(true);
    try {
      const created = await weightTicketService.create({
        ...fields, grossLbs: line?.grossWeight ?? gross, tareLbs: line?.tareWeight ?? tare, weighedAt, source: 'PURCHASE',
        sourceTicketId: ticket.id, sourceLineId: line?.id, weighKey, stages: stages ?? line?.splitWeight,
      });
      const marked = await weightTicketService.markPrinted(created.id);
      setPrinted(marked);
      setOpenForm(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The weight ticket was not saved');
    } finally { setBusy(false); }
  };
  return (
    <>
      <Button type="button" onClick={() => setOpenForm(true)} className="min-h-12 rounded-xl bg-sky-700 font-bold text-white hover:bg-sky-600">Weight ticket</Button>
      {openForm && (
        <div className="mt-3 space-y-2 rounded-xl border border-sky-800 bg-slate-950 p-3">
          <p className="text-sm font-bold text-sky-100">Weight ticket — no prices. It is saved, then printed for the driver and the yard.</p>
          {([['driverName', 'Driver'], ['companyName', 'Company or hauler'], ['truckNumber', 'Truck'], ['trailerNumber', 'Trailer'], ['material', 'Material']] as const).map(([key, label]) => (
            <label key={key} className="block text-xs font-semibold text-slate-200">{label}
              <Input value={fields[key]} onChange={(event) => setFields((current) => ({ ...current, [key]: event.target.value }))} className="mt-1 h-11 border-slate-600 bg-slate-900 text-white" />
            </label>
          ))}
          <p className="font-mono text-sm text-emerald-300">Gross {(line?.grossWeight ?? gross).toLocaleString()} · Tare {(line?.tareWeight ?? tare).toLocaleString()} · Net {((line?.grossWeight ?? gross) - (line?.tareWeight ?? tare)).toLocaleString()} lb{(stages ?? line?.splitWeight) ? ' · split weight' : ''}</p>
          <Button type="button" disabled={busy} onClick={() => void save()} className="h-12 w-full bg-emerald-600 font-bold text-white">Save and print</Button>
        </div>
      )}
      <WeightTicketDialog ticket={printed} open={!!printed} onOpenChange={(next) => { if (!next) setPrinted(null); }} />
    </>
  );
}
