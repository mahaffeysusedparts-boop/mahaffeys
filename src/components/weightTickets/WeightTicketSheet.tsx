import { useState } from 'react';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { NetworkPrintButton } from '@/components/settings/NetworkPrintButton';
import { storageService } from '@/services/storageService';
import { printBrowserDocument } from '@/utils/preparePrintDocument';
import { splitWeightText } from '@/utils/splitWeigh';
import type { WeightTicketDocument } from '@/utils/weightTicket';
import { toast } from 'sonner';

function CopyCard({ ticket, copy, reprint }: { ticket: WeightTicketDocument; copy: 'CUSTOMER COPY' | 'YARD COPY'; reprint: boolean }) {
  const settings = storageService.getSettings();
  const when = new Date(ticket.weighedAt).toLocaleString('en-US', { timeZone: 'America/New_York' });
  const parts = splitWeightText(ticket.stages);
  return (
    <article className={`printable-receipt-card space-y-3 rounded-xl border bg-white p-5 text-slate-950 ${copy === 'YARD COPY' ? 'print:break-before-page' : ''}`}>
      <p className="bg-slate-900 px-3 py-2 text-center text-sm font-black uppercase tracking-wide text-white">{copy}{reprint ? ' · REPRINT' : ''}</p>
      <header className="text-center">
        <h2 className="text-2xl font-black uppercase">{settings.yardName || "Mahaffey's Used Cars & Parts"}</h2>
        <p>{[settings.address, settings.cityStateZip].filter(Boolean).join(', ')}</p>
        {settings.phone && <p>Phone {settings.phone}</p>}
      </header>
      <h3 className="text-center text-xl font-black">WEIGHT TICKET</h3>
      <p className="text-center font-mono text-lg font-bold">{ticket.ticketNumber}</p>
      {reprint && <p className="text-center text-sm font-black uppercase">REPRINT</p>}
      <div className="grid gap-1 text-sm">
        <p><b>Date and time:</b> {when}</p>
        <p><b>Weighmaster:</b> {ticket.operatorName}</p>
        <p><b>Driver:</b> {ticket.driverName || '—'}</p>
        <p><b>Company / hauler:</b> {ticket.companyName || '—'}</p>
        <p><b>Truck:</b> {ticket.truckNumber || '—'}</p>
        <p><b>Trailer:</b> {ticket.trailerNumber || '—'}</p>
        <p><b>Material:</b> {ticket.material || '—'}</p>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center font-mono">
        <p className="rounded border p-2"><span className="block text-xs">GROSS</span><b>{ticket.grossLbs.toLocaleString()} {ticket.unit}</b></p>
        <p className="rounded border p-2"><span className="block text-xs">TARE</span><b>{ticket.tareLbs.toLocaleString()} {ticket.unit}</b></p>
        <p className="rounded border p-2"><span className="block text-xs">NET</span><b>{ticket.netLbs.toLocaleString()} {ticket.unit}</b></p>
      </div>
      {parts.length > 0 && <div className="text-sm">{parts.map((line) => <p key={line} className="font-semibold">{line}</p>)}</div>}
      <div className="grid grid-cols-2 gap-6 pt-6 text-sm">
        <p className="border-t border-slate-900 pt-2 font-bold">Weighmaster signature</p>
        <p className="border-t border-slate-900 pt-2 font-bold">Driver signature</p>
      </div>
      <p className="text-center text-xs">This ticket states weight only. The yard is not buying this load.</p>
    </article>
  );
}

export function WeightTicketDialog({ ticket, open, onOpenChange }: { ticket: WeightTicketDocument | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [preparing, setPreparing] = useState(false);
  if (!ticket) return null;
  const yardCopy = storageService.getSettings().printWeightTicketYardCopy !== false;
  const reprint = ticket.reprintCount > 0;
  const print = async () => {
    const root = document.querySelector('.weight-ticket-sheet');
    if (!(root instanceof HTMLElement)) return;
    setPreparing(true);
    try { await printBrowserDocument(root); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not print the weight ticket'); }
    finally { setPreparing(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto border-slate-800 bg-slate-950 text-slate-100 sm:max-w-3xl">
        <DialogHeader className="print:hidden">
          <DialogTitle className="font-mono text-white">Weight ticket {ticket.ticketNumber}</DialogTitle>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void print()} disabled={preparing} className="min-h-12 rounded-xl bg-emerald-600 font-bold text-white"><Printer className="mr-2 h-4 w-4" />{yardCopy ? 'Print customer and yard copies' : 'Print customer copy'}</Button>
            <NetworkPrintButton kind="standard" rootSelector=".weight-ticket-sheet" documentName={`weight-ticket-${ticket.ticketNumber}`} />
          </div>
          <p className="text-sm text-slate-300">{yardCopy ? 'Two copies print: one for the driver, one for the yard.' : 'The yard copy is turned off in Settings. The saved ticket stays in the app.'} {reprint ? 'This print is marked REPRINT.' : 'The first print is the original.'}</p>
        </DialogHeader>
        <div className="weight-ticket-sheet space-y-6">
          <CopyCard ticket={ticket} copy="CUSTOMER COPY" reprint={reprint} />
          {yardCopy && <CopyCard ticket={ticket} copy="YARD COPY" reprint={reprint} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
