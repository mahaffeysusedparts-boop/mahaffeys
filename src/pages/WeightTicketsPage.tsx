import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Navbar } from '@/components/layout/Navbar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { WeightOnlyDesk } from '@/components/weightTickets/WeightOnlyDesk';
import { WeightTicketDialog } from '@/components/weightTickets/WeightTicketSheet';
import { weightTicketService } from '@/services/weightTicketService';
import type { WeightTicketDocument } from '@/utils/weightTicket';
import { yardDate } from '@/utils/yardDates';
import { toast } from 'sonner';

export default function WeightTicketsPage() {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<WeightTicketDocument | null>(null);
  const [editing, setEditing] = useState<WeightTicketDocument | null>(null);
  const [editFields, setEditFields] = useState({ driverName: '', companyName: '', truckNumber: '', trailerNumber: '', material: '' });
  const list = useQuery({ queryKey: ['weight-tickets', search], queryFn: () => weightTicketService.list(search) });

  const reprint = async (ticket: WeightTicketDocument) => {
    try {
      const printed = await weightTicketService.markPrinted(ticket.id);
      setOpen(printed);
      void list.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not mark the reprint');
    }
  };
  const saveEdit = async () => {
    if (!editing) return;
    try {
      const saved = await weightTicketService.edit(editing.id, editFields);
      setEditing(null);
      toast.success(saved.printed || saved.firstPrintedAt ? 'Change saved in the ticket log' : 'Ticket updated');
      void list.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The ticket was not changed');
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <Navbar />
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-6">
        <div>
          <h1 className="text-3xl font-extrabold">Weight Tickets</h1>
          <p className="mt-2 max-w-3xl text-slate-300">These tickets only state a truck’s weight so someone else can pay the driver. The yard keeps every ticket. Staff cannot delete one.</p>
        </div>
        <WeightOnlyDesk onSaved={(ticket) => { setOpen(ticket); void list.refetch(); }} />
        <section className="space-y-3 rounded-2xl border border-slate-700 bg-slate-900 p-4">
          <h2 className="text-xl font-extrabold">Find a saved ticket</h2>
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); setSearch(query.trim()); }}>
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ticket number, date, driver, company, or truck" aria-label="Search weight tickets" className="h-14 border-slate-600 bg-slate-950 text-base text-white" />
            <Button type="submit" className="h-14 rounded-xl bg-sky-600 px-6 text-base font-bold text-white">Search</Button>
          </form>
          {list.isError && <p className="text-amber-200">The ticket list did not load. Try the search again.</p>}
          {list.isPending && <p>Loading saved tickets…</p>}
          <ul className="space-y-2">
            {(list.data?.tickets ?? []).map((ticket) => (
              <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3">
                <div>
                  <p className="font-mono text-lg font-black text-white">{ticket.ticketNumber}{ticket.splitWeight ? ' · split weight' : ''}</p>
                  <p className="text-sm text-slate-300">{yardDate(ticket.weighedAt)} · {ticket.driverName || 'No driver'} · {ticket.companyName || 'No company'} · {ticket.truckNumber || 'No truck'}</p>
                  <p className="font-mono text-sm text-emerald-300">Gross {ticket.grossLbs.toLocaleString()} · Tare {ticket.tareLbs.toLocaleString()} · Net {ticket.netLbs.toLocaleString()} lb</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button className="min-h-12 rounded-xl bg-emerald-700 font-bold" onClick={() => void reprint(ticket)}>View / reprint</Button>
                  <Button variant="outline" className="min-h-12 rounded-xl border-slate-600 font-bold text-slate-100" onClick={() => { setEditing(ticket); setEditFields({ driverName: ticket.driverName, companyName: ticket.companyName, truckNumber: ticket.truckNumber, trailerNumber: ticket.trailerNumber, material: ticket.material }); }}>Correct names</Button>
                </div>
              </li>
            ))}
            {list.data && list.data.tickets.length === 0 && <li className="text-slate-300">No weight tickets match that search.</li>}
          </ul>
        </section>
        {editing && (
          <section className="space-y-3 rounded-2xl border border-amber-700 bg-amber-950 p-4">
            <h2 className="text-lg font-extrabold">Correct {editing.ticketNumber}</h2>
            <p className="text-sm text-amber-100">The weights stay as they were weighed. A change after printing is written in the ticket log. This does not delete the ticket.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {([['driverName', 'Driver'], ['companyName', 'Company'], ['truckNumber', 'Truck'], ['trailerNumber', 'Trailer'], ['material', 'Material']] as const).map(([key, label]) => (
                <label key={key} className="text-sm font-semibold">{label}
                  <Input value={editFields[key]} onChange={(event) => setEditFields((current) => ({ ...current, [key]: event.target.value }))} className="mt-1 h-12 border-amber-800 bg-slate-950 text-white" />
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              <Button onClick={() => void saveEdit()} className="min-h-12 bg-amber-600 font-bold text-slate-950">Save correction</Button>
              <Button variant="outline" onClick={() => setEditing(null)} className="min-h-12 border-amber-700 text-amber-100">Cancel</Button>
            </div>
          </section>
        )}
      </main>
      <WeightTicketDialog ticket={open} open={!!open} onOpenChange={(next) => { if (!next) setOpen(null); }} />
    </div>
  );
}
