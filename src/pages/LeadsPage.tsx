import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Navbar } from '@/components/layout/Navbar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useConfirm } from '@/hooks/useConfirm';
import { leadService, type Lead, type LeadCounts, type LeadForwardMethod, type LeadStatus, type YesNoUnknown } from '@/services/leadService';
import { formatLeadForwardText, isAppleMobile, isForwardPhone, smsHref } from '@/utils/leadForwardText';
import { ArrowLeft, Copy, Loader2, MessageSquare, PhoneCall, Plus, RefreshCw, Search, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

const PAGE_SIZE = 50;
const STATUSES: LeadStatus[] = ['NEW', 'CALLED', 'QUOTED', 'FORWARDED', 'BOUGHT', 'PASSED'];
const STATUS_LABEL: Record<LeadStatus, string> = {
  NEW: 'New',
  CALLED: 'Called',
  QUOTED: 'Quoted',
  FORWARDED: 'Forwarded',
  BOUGHT: 'Bought',
  PASSED: 'Passed',
};
const STATUS_CLASS: Record<LeadStatus, string> = {
  NEW: 'border-amber-500/50 bg-amber-500/15 text-amber-100',
  CALLED: 'border-sky-500/50 bg-sky-500/15 text-sky-100',
  QUOTED: 'border-violet-500/50 bg-violet-500/15 text-violet-100',
  FORWARDED: 'border-orange-500/50 bg-orange-500/15 text-orange-100',
  BOUGHT: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-100',
  PASSED: 'border-slate-600 bg-slate-800 text-slate-300',
};
const YES_NO_CLASS: Record<YesNoUnknown, string> = {
  Yes: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200',
  No: 'border-rose-500/40 bg-rose-500/10 text-rose-200',
  Unknown: 'border-slate-700 bg-slate-900 text-slate-400',
};
const EMPTY_COUNTS: LeadCounts = { NEW: 0, CALLED: 0, QUOTED: 0, FORWARDED: 0, BOUGHT: 0, PASSED: 0 };

const emptyForm = {
  sellerName: '',
  location: '',
  yearMakeModel: '',
  phone: '',
  otherInfo: '',
  runs: 'Unknown' as YesNoUnknown,
  hasTitle: 'Unknown' as YesNoUnknown,
  notes: '',
  quotedAmount: '',
};

function phoneHref(phone: string) {
  const compact = phone.trim().replace(/[^\d+]/g, '');
  return compact ? `tel:${compact}` : undefined;
}

function formatWhen(value: string) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return value;
  return new Date(time).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function leadTitle(lead: Lead) {
  return lead.sellerName.trim() || lead.yearMakeModel;
}

export default function LeadsPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [counts, setCounts] = useState<LeadCounts>(EMPTY_COUNTS);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState<LeadStatus | 'ALL'>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [webhookConfigured, setWebhookConfigured] = useState<boolean | null>(null);
  const [smsConfigured, setSmsConfigured] = useState(false);
  const [recentNumbers, setRecentNumbers] = useState<string[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, { notes?: string; quotedAmount?: string }>>({});
  const [revision, setRevision] = useState(0);
  const [forwardLead, setForwardLead] = useState<Lead | null>(null);
  const savingRef = useRef(false);
  const patchChain = useRef(new Map<string, Promise<void>>());
  const { confirm, ConfirmDialogComponent } = useConfirm({
    title: 'Remove lead',
    description: 'This takes the lead off the office list. It does not call the seller.',
    confirmLabel: 'Remove lead',
    destructive: true,
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadLeads = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const result = await leadService.list({ search: debouncedSearch, status, page, pageSize: PAGE_SIZE });
      setLeads(result.leads.map((lead) => ({ ...lead, forwards: lead.forwards ?? [] })));
      setCounts({ ...EMPTY_COUNTS, ...result.counts });
      setTotal(result.total);
      setTotalPages(result.totalPages);
      setWebhookConfigured(result.webhookConfigured);
      setSmsConfigured(Boolean(result.smsConfigured));
      setRecentNumbers(result.recentForwardNumbers ?? []);
      setError('');
    } catch (loadError) {
      if (!quiet) {
        setLeads([]);
        setError(loadError instanceof Error ? loadError.message : 'Unable to load leads');
      }
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [debouncedSearch, page, status]);

  useEffect(() => {
    void loadLeads();
  }, [loadLeads, revision]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const active = document.activeElement;
      if (savingRef.current) return;
      if (active instanceof HTMLElement && active.closest('[data-lead-editor]')) return;
      void loadLeads(true);
    }, 20000);
    return () => window.clearInterval(timer);
  }, [loadLeads]);

  const replaceLead = (next: Lead, patch: Parameters<typeof leadService.update>[1]) => {
    setLeads((current) => current.map((lead) => lead.id === next.id ? { ...next, forwards: next.forwards ?? lead.forwards } : lead));
    setDrafts((current) => {
      const draft = current[next.id];
      if (!draft) return current;
      const remaining = { ...draft };
      if ('notes' in patch) delete remaining.notes;
      if ('quotedAmount' in patch) delete remaining.quotedAmount;
      const nextDrafts = { ...current };
      if (remaining.notes === undefined && remaining.quotedAmount === undefined) delete nextDrafts[next.id];
      else nextDrafts[next.id] = remaining;
      return nextDrafts;
    });
  };

  const savePatch = (lead: Lead, patch: Parameters<typeof leadService.update>[1]) => {
    const previous = patchChain.current.get(lead.id) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(async () => {
      savingRef.current = true;
      try {
        replaceLead(await leadService.update(lead.id, patch), patch);
        const result = await leadService.list({ search: debouncedSearch, status, page, pageSize: PAGE_SIZE });
        setCounts({ ...EMPTY_COUNTS, ...result.counts });
        setTotal(result.total);
        setTotalPages(result.totalPages);
        if (status !== 'ALL' && patch.status && patch.status !== status) {
          setLeads((current) => current.filter((item) => item.id !== lead.id));
        }
      } catch (saveError) {
        toast.error(saveError instanceof Error ? saveError.message : 'Unable to update lead');
      } finally {
        savingRef.current = false;
      }
    });
    patchChain.current.set(lead.id, next);
    return next;
  };

  const removeLead = async (lead: Lead) => {
    if (!await confirm()) return;
    savingRef.current = true;
    try {
      await leadService.remove(lead.id);
      toast.success(`Removed ${leadTitle(lead)}`);
      await loadLeads(true);
    } catch (removeError) {
      toast.error(removeError instanceof Error ? removeError.message : 'Unable to remove lead');
    } finally {
      savingRef.current = false;
    }
  };

  const createLead = async () => {
    if (!form.yearMakeModel.trim() || !form.phone.trim()) {
      toast.error('Year, make, model, and phone number are required');
      return;
    }
    const quoted = form.quotedAmount.trim();
    const quotedAmount = quoted ? Number(quoted) : null;
    if (quoted && (!Number.isFinite(quotedAmount) || (quotedAmount ?? 0) < 0)) {
      toast.error('Quoted amount must be a dollar amount');
      return;
    }
    setSaving(true);
    savingRef.current = true;
    try {
      await leadService.create({
        sellerName: form.sellerName.trim(),
        location: form.location.trim(),
        yearMakeModel: form.yearMakeModel.trim(),
        phone: form.phone.trim(),
        otherInfo: form.otherInfo.trim() || null,
        runs: form.runs,
        hasTitle: form.hasTitle,
        notes: form.notes.trim() || null,
        quotedAmount,
        status: 'NEW',
      });
      toast.success('Lead added');
      setModalOpen(false);
      setForm(emptyForm);
      setPage(1);
      setStatus('ALL');
      setSearch('');
      setDebouncedSearch('');
      setRevision((current) => current + 1);
    } catch (createError) {
      toast.error(createError instanceof Error ? createError.message : 'Unable to add lead');
    } finally {
      setSaving(false);
      savingRef.current = false;
    }
  };

  const quoteValue = (lead: Lead) => drafts[lead.id]?.quotedAmount ?? (lead.quotedAmount == null ? '' : String(lead.quotedAmount));
  const notesValue = (lead: Lead) => drafts[lead.id]?.notes ?? lead.notes ?? '';

  const commitQuote = async (lead: Lead) => {
    const raw = quoteValue(lead).trim();
    const next = raw ? Number(raw) : null;
    const current = lead.quotedAmount;
    if (raw && (!Number.isFinite(next) || (next ?? 0) < 0)) {
      toast.error('Quoted amount must be a dollar amount');
      return;
    }
    if (next === current || (next == null && current == null)) return;
    await savePatch(lead, { quotedAmount: next });
  };

  const commitNotes = async (lead: Lead) => {
    const next = notesValue(lead).trim();
    if (next === (lead.notes ?? '')) return;
    await savePatch(lead, { notes: next || null });
  };

  const filters: Array<{ id: LeadStatus | 'ALL'; label: string; count?: number }> = [
    { id: 'ALL', label: 'All', count: Object.values(counts).reduce((sum, count) => sum + count, 0) },
    ...STATUSES.map((leadStatus) => ({ id: leadStatus, label: STATUS_LABEL[leadStatus], count: counts[leadStatus] })),
  ];

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 font-sans text-slate-100">
      <Navbar />
      <main className="mx-auto w-full max-w-7xl flex-1 space-y-4 px-3 py-4 pb-24 sm:px-6 sm:py-6 lg:px-8">
        <div className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <Link
              to="/"
              className="mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-1 text-xs font-semibold text-emerald-300 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Dashboard
            </Link>
            <div className="flex items-center gap-2">
              <PhoneCall className="h-6 w-6 text-amber-300" />
              <h1 className="text-2xl font-bold tracking-tight text-white">Car Leads</h1>
              {counts.NEW > 0 && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-extrabold text-slate-950">{counts.NEW} new</span>}
            </div>
            <p className="mt-1 text-xs text-slate-400">Sell Your Junk Car website leads. Forward any lead to a buyer or tow driver.</p>
          </div>
          <Button onClick={() => { setForm(emptyForm); setModalOpen(true); }} className="h-11 rounded-xl bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-500">
            <Plus className="mr-1.5 h-4 w-4" /> Add Lead
          </Button>
        </div>

        {webhookConfigured != null && (
          <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-xs text-slate-400">
            <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${webhookConfigured ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            <p>
              {webhookConfigured
                ? 'The office server is ready to receive Sell Your Junk Car submissions.'
                : 'Website form submissions are waiting on office setup. Phone-in leads can still be added here.'}
            </p>
          </div>
        )}

        <Card className="rounded-2xl border-slate-800 bg-slate-900 text-white shadow-lg">
          <CardContent className="space-y-3 p-3 sm:p-4">
            <div className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name, location, vehicle, or phone..."
                aria-label="Search leads by name, location, vehicle, or phone"
                className="h-11 rounded-xl border-slate-800 bg-slate-950 pl-9 text-sm text-white"
              />
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {filters.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => { setStatus(filter.id); setPage(1); }}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold ${status === filter.id ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-100' : 'border-slate-700 bg-slate-950 text-slate-300'}`}
                >
                  {filter.label} {filter.count ?? 0}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="overflow-hidden rounded-2xl border-slate-800 bg-slate-900 text-white shadow-xl">
          <CardContent className="p-0">
            {loading ? (
              <div className="flex items-center justify-center gap-2 p-16 text-sm text-slate-400"><Loader2 className="h-5 w-5 animate-spin text-emerald-400" /> Loading leads...</div>
            ) : error ? (
              <div className="flex flex-col items-center gap-3 p-12 text-center">
                <p className="text-sm font-semibold text-rose-300">{error}</p>
                <Button variant="outline" onClick={() => void loadLeads()} className="rounded-xl border-slate-700 bg-slate-800 text-white hover:bg-slate-700"><RefreshCw className="mr-2 h-4 w-4" /> Try again</Button>
              </div>
            ) : leads.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-400">{search.trim() || status !== 'ALL' ? 'No leads match this search.' : 'No leads yet. Add a phone-in, or wait for the website form.'}</div>
            ) : (
              <>
                <div className="space-y-3 p-3 lg:hidden">
                  {leads.map((lead) => (
                    <article key={lead.id} data-lead-editor className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h2 className="text-base font-bold text-white">{leadTitle(lead)}</h2>
                          <p className="mt-1 text-sm text-slate-300">{lead.yearMakeModel}</p>
                          <p className="mt-1 text-[11px] text-slate-400">{formatWhen(lead.submittedAt)} · {lead.source}{lead.location ? ` · ${lead.location}` : ''}</p>
                        </div>
                        <StatusSelect lead={lead} onChange={(next) => void savePatch(lead, { status: next })} />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <YesNoPill label="Runs" value={lead.runs} />
                        <YesNoPill label="Title" value={lead.hasTitle} />
                        <PhoneLink phone={lead.phone} />
                      </div>
                      {lead.otherInfo ? <p className="text-xs leading-relaxed text-slate-300">{lead.otherInfo}</p> : null}
                      <ForwardHistory lead={lead} />
                      <LeadFields
                        lead={lead}
                        quote={quoteValue(lead)}
                        notes={notesValue(lead)}
                        onQuote={(value) => setDrafts((current) => ({ ...current, [lead.id]: { ...current[lead.id], quotedAmount: value } }))}
                        onNotes={(value) => setDrafts((current) => ({ ...current, [lead.id]: { ...current[lead.id], notes: value } }))}
                        onQuoteBlur={() => void commitQuote(lead)}
                        onNotesBlur={() => void commitNotes(lead)}
                        onForward={() => setForwardLead(lead)}
                        onRemove={() => void removeLead(lead)}
                      />
                    </article>
                  ))}
                </div>
                <div className="hidden overflow-x-auto lg:block">
                  <Table>
                    <TableHeader className="bg-slate-950">
                      <TableRow className="border-slate-800 text-xs">
                        <TableHead className="text-slate-400">Seller</TableHead>
                        <TableHead className="text-slate-400">Vehicle</TableHead>
                        <TableHead className="text-slate-400">Runs</TableHead>
                        <TableHead className="text-slate-400">Title</TableHead>
                        <TableHead className="text-slate-400">Phone</TableHead>
                        <TableHead className="text-slate-400">Submitted</TableHead>
                        <TableHead className="text-slate-400">Status</TableHead>
                        <TableHead className="text-slate-400">Quote</TableHead>
                        <TableHead className="min-w-48 text-slate-400">Notes</TableHead>
                        <TableHead className="text-right text-slate-400"> </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {leads.map((lead) => (
                        <TableRow key={lead.id} data-lead-editor className="border-slate-800 align-top text-xs hover:bg-slate-800/40">
                          <TableCell className="font-bold text-white">
                            {lead.sellerName || 'No name'}
                            <span className="mt-1 block text-[10px] font-medium text-slate-500">{lead.location || lead.source}</span>
                          </TableCell>
                          <TableCell className="font-semibold text-slate-100">
                            {lead.yearMakeModel}
                            {lead.otherInfo ? <span className="mt-1 block max-w-48 text-[10px] font-medium text-slate-500">{lead.otherInfo}</span> : null}
                            <ForwardHistory lead={lead} />
                          </TableCell>
                          <TableCell><YesNoPill value={lead.runs} /></TableCell>
                          <TableCell><YesNoPill value={lead.hasTitle} /></TableCell>
                          <TableCell><PhoneLink phone={lead.phone} /></TableCell>
                          <TableCell className="whitespace-nowrap text-slate-300">{formatWhen(lead.submittedAt)}</TableCell>
                          <TableCell><StatusSelect lead={lead} onChange={(next) => void savePatch(lead, { status: next })} /></TableCell>
                          <TableCell className="min-w-28">
                            <Input
                              aria-label={`Quoted amount for ${leadTitle(lead)}`}
                              inputMode="decimal"
                              value={quoteValue(lead)}
                              placeholder="Quote"
                              onChange={(event) => setDrafts((current) => ({ ...current, [lead.id]: { ...current[lead.id], quotedAmount: event.target.value } }))}
                              onBlur={() => void commitQuote(lead)}
                              className="h-10 rounded-xl border-slate-700 bg-slate-950 text-sm text-white"
                            />
                          </TableCell>
                          <TableCell>
                            <Textarea
                              aria-label={`Notes for ${leadTitle(lead)}`}
                              value={notesValue(lead)}
                              rows={2}
                              placeholder="Notes"
                              onChange={(event) => setDrafts((current) => ({ ...current, [lead.id]: { ...current[lead.id], notes: event.target.value } }))}
                              onBlur={() => void commitNotes(lead)}
                              className="min-h-10 rounded-xl border-slate-700 bg-slate-950 text-sm text-white"
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-col items-end gap-1">
                              <Button onClick={() => setForwardLead(lead)} className="h-10 rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400">
                                <Send className="mr-1.5 h-3.5 w-3.5" /> Forward
                              </Button>
                              <Button variant="ghost" size="icon" aria-label={`Remove ${leadTitle(lead)}`} onClick={() => void removeLead(lead)} className="h-10 w-10 text-slate-400 hover:bg-rose-950 hover:text-rose-200">
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {!loading && !error && totalPages > 1 && (
          <div className="flex items-center justify-end gap-3">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} className="rounded-xl border-slate-700 bg-slate-900 text-white">Previous</Button>
            <span className="text-xs font-semibold text-slate-400">Page {page} of {totalPages} · {total.toLocaleString()} leads</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)} className="rounded-xl border-slate-700 bg-slate-900 text-white">Next</Button>
          </div>
        )}
      </main>

      <Dialog open={modalOpen} onOpenChange={(open) => !saving && setModalOpen(open)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl border-slate-800 bg-slate-900 text-slate-100 sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-white">Add Lead</DialogTitle>
            <DialogDescription className="text-slate-400">Add a phone-in junk car lead with the same fields as the website form.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-sm">
            <div>
              <Label className="text-slate-300">Name</Label>
              <Input value={form.sellerName} onChange={(event) => setForm((current) => ({ ...current, sellerName: event.target.value }))} placeholder="Seller name" className="mt-1 h-11 border-slate-800 bg-slate-950 text-white" />
            </div>
            <div>
              <Label className="text-slate-300">Location</Label>
              <Input value={form.location} onChange={(event) => setForm((current) => ({ ...current, location: event.target.value }))} placeholder="Lancaster, SC" className="mt-1 h-11 border-slate-800 bg-slate-950 text-white" />
            </div>
            <div>
              <Label className="text-slate-300">Year, Make & Model</Label>
              <Input value={form.yearMakeModel} onChange={(event) => setForm((current) => ({ ...current, yearMakeModel: event.target.value }))} placeholder="2004 Honda Civic" className="mt-1 h-11 border-slate-800 bg-slate-950 text-white" />
            </div>
            <div>
              <Label className="text-slate-300">Phone Number</Label>
              <Input type="tel" value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} placeholder="(864) 555-0199" className="mt-1 h-11 border-slate-800 bg-slate-950 text-white" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Choice label="Does it run?" value={form.runs} onChange={(runs) => setForm((current) => ({ ...current, runs }))} />
              <Choice label="Do you have the title?" value={form.hasTitle} onChange={(hasTitle) => setForm((current) => ({ ...current, hasTitle }))} />
            </div>
            <div>
              <Label className="text-slate-300">Other Info on the Car</Label>
              <Textarea value={form.otherInfo} onChange={(event) => setForm((current) => ({ ...current, otherInfo: event.target.value }))} placeholder="Optional" className="mt-1 border-slate-800 bg-slate-950 text-white" />
            </div>
            <div>
              <Label className="text-slate-300">Quoted Amount</Label>
              <Input inputMode="decimal" value={form.quotedAmount} onChange={(event) => setForm((current) => ({ ...current, quotedAmount: event.target.value }))} placeholder="Optional" className="mt-1 h-11 border-slate-800 bg-slate-950 text-white" />
            </div>
            <div>
              <Label className="text-slate-300">Notes</Label>
              <Textarea value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional" className="mt-1 border-slate-800 bg-slate-950 text-white" />
            </div>
          </div>
          <DialogFooter>
            <Button disabled={saving} onClick={() => void createLead()} className="h-11 rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-500">
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Save Lead
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ForwardDialog
        lead={forwardLead}
        smsConfigured={smsConfigured}
        recentNumbers={recentNumbers}
        onClose={() => setForwardLead(null)}
        onForwarded={async (next) => {
          setForwardLead(null);
          setLeads((current) => current.map((lead) => lead.id === next.id ? next : lead));
          await loadLeads(true);
        }}
      />
      <ConfirmDialogComponent />
    </div>
  );
}

function StatusSelect({ lead, onChange }: { lead: Lead; onChange: (status: LeadStatus) => void }) {
  return (
    <select
      aria-label={`Status for ${leadTitle(lead)}`}
      value={lead.status}
      onChange={(event) => onChange(event.target.value as LeadStatus)}
      className={`h-10 rounded-xl border px-2 text-xs font-bold ${STATUS_CLASS[lead.status]}`}
    >
      {STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABEL[status]}</option>)}
    </select>
  );
}

function YesNoPill({ label, value }: { label?: string; value: YesNoUnknown }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-bold ${YES_NO_CLASS[value]}`}>
      {label ? <span className="font-medium text-slate-400">{label}</span> : null}
      {value}
    </span>
  );
}

function PhoneLink({ phone }: { phone: string }) {
  const href = phoneHref(phone);
  if (!href) return <span className="text-slate-400">{phone}</span>;
  return <a href={href} className="font-semibold text-emerald-300 underline decoration-emerald-800 underline-offset-2">{phone}</a>;
}

function Choice({ label, value, onChange }: { label: string; value: YesNoUnknown; onChange: (value: YesNoUnknown) => void }) {
  return (
    <label className="block">
      <span className="text-xs text-slate-300">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as YesNoUnknown)} className="mt-1 h-11 w-full rounded-xl border border-slate-800 bg-slate-950 px-2 text-sm text-white">
        <option value="Unknown">Unknown</option>
        <option value="Yes">Yes</option>
        <option value="No">No</option>
      </select>
    </label>
  );
}

function ForwardHistory({ lead }: { lead: Lead }) {
  if (!lead.forwards?.length) return null;
  const latest = lead.forwards[0];
  return (
    <p className="mt-1 text-[10px] font-medium text-orange-200">
      Forwarded to {latest.phone} · {formatWhen(latest.forwardedAt)}
      {lead.forwards.length > 1 ? ` · ${lead.forwards.length} times` : ''}
    </p>
  );
}

function LeadFields({
  lead, quote, notes, onQuote, onNotes, onQuoteBlur, onNotesBlur, onForward, onRemove,
}: {
  lead: Lead;
  quote: string;
  notes: string;
  onQuote: (value: string) => void;
  onNotes: (value: string) => void;
  onQuoteBlur: () => void;
  onNotesBlur: () => void;
  onForward: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="space-y-2">
      <Input
        aria-label={`Quoted amount for ${leadTitle(lead)}`}
        inputMode="decimal"
        value={quote}
        placeholder="Quoted amount"
        onChange={(event) => onQuote(event.target.value)}
        onBlur={onQuoteBlur}
        className="h-11 rounded-xl border-slate-700 bg-slate-900 text-sm text-white"
      />
      <Textarea
        aria-label={`Notes for ${leadTitle(lead)}`}
        value={notes}
        rows={2}
        placeholder="Notes"
        onChange={(event) => onNotes(event.target.value)}
        onBlur={onNotesBlur}
        className="min-h-11 rounded-xl border-slate-700 bg-slate-900 text-sm text-white"
      />
      <div className="flex flex-wrap gap-2">
        <Button onClick={onForward} className="h-11 rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400">
          <Send className="mr-1.5 h-4 w-4" /> Forward to Phone
        </Button>
        <Button variant="ghost" onClick={onRemove} className="h-10 px-2 text-xs text-slate-400 hover:bg-rose-950 hover:text-rose-200">
          <Trash2 className="mr-1.5 h-4 w-4" /> Remove
        </Button>
      </div>
    </div>
  );
}

function ForwardDialog({
  lead, smsConfigured, recentNumbers, onClose, onForwarded,
}: {
  lead: Lead | null;
  smsConfigured: boolean;
  recentNumbers: string[];
  onClose: () => void;
  onForwarded: (lead: Lead) => Promise<void> | void;
}) {
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState<LeadForwardMethod | null>(null);
  const openedLeadId = useRef<string | null>(null);
  const message = lead ? formatLeadForwardText(lead) : '';
  const apple = typeof navigator !== 'undefined' && isAppleMobile(navigator.userAgent);
  const messagesHref = lead && isForwardPhone(phone) ? smsHref(phone, message, apple) : '';

  useEffect(() => {
    if (!lead) {
      openedLeadId.current = null;
      return;
    }
    if (openedLeadId.current === lead.id) return;
    openedLeadId.current = lead.id;
    setPhone(recentNumbers[0] ?? '');
    setBusy(null);
  }, [lead, recentNumbers]);

  const record = async (method: LeadForwardMethod) => {
    if (!lead) return false;
    if (!isForwardPhone(phone)) {
      toast.error('Enter a valid phone number');
      return false;
    }
    setBusy(method);
    try {
      const result = await leadService.forward(lead.id, phone.trim(), method);
      if (method === 'sms' && !result.smsSent) {
        toast.error(result.smsError || 'The text did not send. Open Messages or copy the lead text.');
        return false;
      }
      if (method === 'sms') toast.success(`Texted ${phone.trim()}`);
      else if (method === 'copy') toast.success('Lead text copied and forward recorded');
      else toast.success(`Ready to message ${phone.trim()}`);
      await onForwarded(result.lead);
      return true;
    } catch (forwardError) {
      toast.error(forwardError instanceof Error ? forwardError.message : 'Unable to forward this lead');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const copyLead = async () => {
    if (!lead) return;
    if (!isForwardPhone(phone)) {
      toast.error('Enter a valid phone number');
      return;
    }
    try {
      await navigator.clipboard.writeText(message);
    } catch {
      toast.error('Could not copy the lead text');
      return;
    }
    await record('copy');
  };

  const openMessages = async () => {
    if (!messagesHref) {
      toast.error('Enter a valid phone number');
      return;
    }
    if (await record('messages')) window.location.href = messagesHref;
  };

  return (
    <Dialog open={Boolean(lead)} onOpenChange={(open) => !busy && !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl border-slate-800 bg-slate-900 text-slate-100 sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-white">Forward to Phone</DialogTitle>
          <DialogDescription className="text-slate-400">Send this lead summary to a buyer or tow driver.</DialogDescription>
        </DialogHeader>
        {lead ? (
          <div className="space-y-3 py-2 text-sm">
            <p className="text-xs text-slate-400">{leadTitle(lead)} · {lead.yearMakeModel}</p>
            <div>
              <Label className="text-slate-300">Phone number</Label>
              <Input
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="Buyer or tow driver number"
                aria-label="Forward phone number"
                className="mt-1 h-11 border-slate-800 bg-slate-950 text-white"
              />
            </div>
            {recentNumbers.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {recentNumbers.map((number) => (
                  <button
                    key={number}
                    type="button"
                    onClick={() => setPhone(number)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-bold ${phone === number ? 'border-amber-500/50 bg-amber-500/15 text-amber-100' : 'border-slate-700 bg-slate-950 text-slate-300'}`}
                  >
                    {number}
                  </button>
                ))}
              </div>
            )}
            <div>
              <Label className="text-slate-300">Lead text</Label>
              <pre className="mt-1 whitespace-pre-wrap rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs leading-relaxed text-slate-200">{message}</pre>
            </div>
            {lead.forwards.length > 0 && (
              <div className="space-y-1 rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-400">
                <p className="font-bold text-slate-300">Forwarding history</p>
                {lead.forwards.map((forward) => (
                  <p key={forward.id}>{forward.phone} · {forward.method === 'sms' ? (forward.smsSent ? 'Text sent' : 'Text attempted') : forward.method === 'copy' ? 'Copied' : 'Messages'} · {formatWhen(forward.forwardedAt)}</p>
                ))}
              </div>
            )}
            {!smsConfigured && (
              <p className="text-xs leading-relaxed text-slate-400">Office texting is not set up. Open Messages, or copy the lead text into any messaging app.</p>
            )}
          </div>
        ) : null}
        <div className="flex flex-col gap-2">
          {smsConfigured && (
            <Button disabled={Boolean(busy)} onClick={() => void record('sms')} className="h-11 w-full rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-500">
              {busy === 'sms' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />} Send Text
            </Button>
          )}
          <Button disabled={Boolean(busy)} onClick={() => void openMessages()} className="h-11 w-full rounded-xl bg-amber-500 font-bold text-slate-950 hover:bg-amber-400">
            {busy === 'messages' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MessageSquare className="mr-2 h-4 w-4" />} Open in Messages
          </Button>
          <Button disabled={Boolean(busy)} variant="outline" onClick={() => void copyLead()} className="h-11 w-full rounded-xl border-slate-700 bg-slate-800 font-bold text-white hover:bg-slate-700">
            {busy === 'copy' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Copy className="mr-2 h-4 w-4" />} Copy Lead Text
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
