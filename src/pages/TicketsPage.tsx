import React, { useState, useEffect } from 'react';
import { Ticket } from '@/types/scrap';
import { storageService } from '@/services/storageService';
import { Navbar } from '@/components/layout/Navbar';
import { ReceiptModal } from '@/components/receipts/ReceiptModal';
import { CheckPrintModal } from '@/components/receipts/CheckPrintModal';
import { VoidTicketDialog } from '@/components/tickets/VoidTicketDialog';
import { AdminEditTicketDialog } from '@/components/tickets/AdminEditTicketDialog';
import { TicketEditHistory } from '@/components/tickets/TicketEditHistory';
import { calculateComplianceScore } from '@/utils/complianceUtils';
import { paidTicket } from '@/utils/paidTickets';
import { displayPersonName } from '@/utils/displayName';
import { isAdminEditableSellerTicket, payoutDifferenceLabel } from '@/utils/ticketAmend';
import { useAuth } from '@/context/AuthContext';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Receipt,
  Search,
  Printer,
  Eye,
  Car,
  Scale,
  Download,
  Ban,
  ShieldCheck,
  Edit3,
  Hash,
  Landmark,
} from 'lucide-react';
import { toast } from 'sonner';
import { useLinkedSearch } from '@/hooks/useLinkedSearch';

export default function TicketsPage() {
  const { isAdmin } = useAuth();
  const [tickets, setTickets] = useState<Ticket[]>(storageService.getTickets());
  const [search, setSearch] = useLinkedSearch();
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'CAR_SALVAGE' | 'SCRAP_METAL'>('ALL');
  const [hideVoided, setHideVoided] = useState(false);
  const [voidTarget, setVoidTarget] = useState<Ticket | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [inspectionTicket, setInspectionTicket] = useState<Ticket | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [checkTicket, setCheckTicket] = useState<Ticket | null>(null);
  const [checkOpen, setCheckOpen] = useState(false);
  const [editTicket, setEditTicket] = useState<Ticket | null>(null);

  // Edit Receipt Number Modal
  const [editReceiptTicket, setEditReceiptTicket] = useState<Ticket | null>(null);
  const [newReceiptNumber, setNewReceiptNumber] = useState('');

  const refreshData = () => {
    setTickets(storageService.getTickets());
  };

  useEffect(() => {
    const onRemoteSync = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string }>).detail;
      if (detail?.key === 'mahaffeys_tickets') refreshData();
    };
    window.addEventListener('mahaffeys:remote-sync', onRemoteSync);
    return () => window.removeEventListener('mahaffeys:remote-sync', onRemoteSync);
  }, []);

  const handlePrint = (ticket: Ticket) => {
    setSelectedTicket(ticket);
    setReceiptOpen(true);
  };

  const handleOpenEditReceipt = (ticket: Ticket) => {
    setEditReceiptTicket(ticket);
    setNewReceiptNumber(ticket.id);
  };

  const handleSaveReceiptNumber = () => {
    if (!editReceiptTicket) return;
    const res = storageService.updateTicketId(editReceiptTicket.id, newReceiptNumber);
    if (!res.success) {
      toast.error(res.message || 'Could not update receipt number');
      return;
    }
    toast.success(`Receipt number updated from #${editReceiptTicket.id} to #${newReceiptNumber.trim()}!`);
    refreshData();
    setEditReceiptTicket(null);
  };

  const handleVoidTicket = (ticket: Ticket) => {
    setVoidTarget(ticket);
  };

  const handleExportCSV = () => {
    if (tickets.length === 0) return;
    const headers = ['Ticket ID', 'Type', 'Date', 'Customer', 'Plate / VIN', 'Compliance Score', 'Payout Method', 'Final Payout ($)', 'Status', 'Voided By', 'Void Reason'];
    const rows = tickets.map((t) => {
      const stats = calculateComplianceScore(t.complianceCaptures, t.ticketType);
      return [
        t.id,
        t.ticketType,
        new Date(t.createdAt).toLocaleString(),
        `"${t.customerName}"`,
        `"${t.vehicleLicensePlate || t.carRecord?.vin || 'N/A'}"`,
        `"${stats.score}%"`,
        t.payoutMethod,
        t.finalPayout.toFixed(2),
        t.status,
        `"${t.voidedBy || ''}"`,
        `"${t.voidReason || ''}"`,
      ];
    });

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Mahaffeys_Tickets_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    toast.success('Ticket ledger exported to CSV');
  };

  const filteredTickets = tickets.filter((t) => {
    const matchesSearch =
      t.id.toLowerCase().includes(search.toLowerCase()) ||
      t.customerName.toLowerCase().includes(search.toLowerCase()) ||
      (t.vehicleLicensePlate && t.vehicleLicensePlate.toLowerCase().includes(search.toLowerCase())) ||
      (t.carRecord?.vin && t.carRecord.vin.toLowerCase().includes(search.toLowerCase()));

    const matchesType =
      typeFilter === 'ALL' ? true : t.ticketType === typeFilter;

    const matchesVoidFilter = !hideVoided || t.status !== 'VOIDED';

    return matchesSearch && matchesType && matchesVoidFilter;
  }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const totalPayoutSum = filteredTickets.reduce((acc, ticket) => acc + (paidTicket(ticket)?.amount ?? 0), 0);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-xl">
          <div>
            <div className="flex items-center gap-2">
              <Receipt className="w-6 h-6 text-emerald-400" />
              <h1 className="text-2xl font-bold text-white tracking-tight">
                Ticket Ledger
              </h1>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Historical records for Pull-A-Part car salvage and scrap metal scale transactions with photo audit proof
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="bg-slate-950 px-3 py-1.5 rounded-lg border border-slate-800 text-xs">
              <span className="text-slate-400 block text-[10px]">TOTAL PERIOD PAYOUT:</span>
              <span className="text-lg font-mono font-bold text-emerald-400">
                ${totalPayoutSum.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <Button
              onClick={handleExportCSV}
              variant="outline"
              size="sm"
              className="bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700 text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5 mr-1.5 text-emerald-400" /> Export CSV
            </Button>
          </div>
        </div>

        <Card className="bg-slate-900 border-slate-800 text-white shadow-lg">
          <CardContent className="p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-500" />
              <Input
                placeholder="Search ticket #, seller name, plate or VIN..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="bg-slate-950 border-slate-800 text-white text-xs pl-9"
              />
            </div>

            <Tabs
              value={typeFilter}
              onValueChange={(val) => setTypeFilter(val as 'ALL' | 'CAR_SALVAGE' | 'SCRAP_METAL')}
              className="w-full sm:w-auto"
            >
              <TabsList className="bg-slate-950 border border-slate-800 text-xs">
                <TabsTrigger value="ALL" className="text-xs">All Tickets ({tickets.length})</TabsTrigger>
                <TabsTrigger value="CAR_SALVAGE" className="text-xs flex items-center gap-1">
                  <Car className="w-3 h-3 text-amber-400" /> Car Salvage
                </TabsTrigger>
                <TabsTrigger value="SCRAP_METAL" className="text-xs flex items-center gap-1">
                  <Scale className="w-3 h-3 text-emerald-400" /> Scrap Metal
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <Button
              size="sm"
              variant="outline"
              onClick={() => setHideVoided((v) => !v)}
              className={`h-9 gap-1.5 text-xs font-semibold ${
                hideVoided
                  ? 'border-slate-700 bg-slate-800 text-slate-300'
                  : 'border-red-500/40 bg-red-950/30 text-red-300 hover:bg-red-950/50'
              }`}
              title="Toggle voided tickets in the ledger"
            >
              <Ban className="w-3.5 h-3.5" />
              {hideVoided ? 'Show Voided' : 'Hide Voided'}
            </Button>

          </CardContent>
        </Card>

        <Card className="bg-slate-900 border-slate-800 text-white shadow-xl overflow-hidden">
          <CardContent className="overflow-x-auto p-0">
            {filteredTickets.length === 0 ? (
              <div className="p-12 text-center text-slate-500 text-sm">
                No intake tickets found matching your filter criteria.
              </div>
            ) : (
              <Table>
                <TableHeader className="bg-slate-950">
                  <TableRow className="border-slate-800 hover:bg-slate-950 text-xs">
                    <TableHead className="text-slate-400">Receipt / Ticket #</TableHead>
                    <TableHead className="text-slate-400">Type</TableHead>
                    <TableHead className="text-slate-400">Date & Time</TableHead>
                    <TableHead className="text-slate-400">Customer / Seller</TableHead>
                    <TableHead className="text-slate-400">Details / VIN</TableHead>
                    <TableHead className="text-slate-400">Compliance Audit</TableHead>
                    <TableHead className="text-slate-400 text-right">Method</TableHead>
                    <TableHead className="text-slate-400 text-right">Payout Total</TableHead>
                    <TableHead className="text-slate-400 text-center">Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {filteredTickets.map((t) => {
                    const caps = t.complianceCaptures || t.carRecord?.complianceCaptures;
                    const stats = calculateComplianceScore(caps, t.ticketType);

                    return (
                      <TableRow
                        key={t.id}
                        className={`border-slate-800 text-xs ${t.status === 'VOIDED' ? 'opacity-60 hover:bg-slate-800/50' : 'hover:bg-slate-800/50'}`}
                      >
                        
                        <TableCell className="font-mono font-bold text-amber-400">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="whitespace-nowrap">#{t.id}</span>
                            {t.adminEdited && <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black uppercase text-slate-950">Edited by admin</span>}
                            {isAdmin && isAdminEditableSellerTicket(t) && (
                              <button
                                type="button"
                                onClick={() => setEditTicket(t)}
                                className="rounded-lg bg-amber-500 px-2 py-1 text-[10px] font-black uppercase text-slate-950 lg:hidden"
                              >
                                Edit
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenEditReceipt(t)}
                              className="text-slate-500 hover:text-amber-300 p-0.5"
                              title="Edit Receipt Number"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                          </div>
                        </TableCell>

                        <TableCell>
                          {t.ticketType === 'CAR_SALVAGE' ? (
                            <Badge className="bg-amber-950 text-amber-300 border-amber-800 text-[10px]">
                              <Car className="w-3 h-3 mr-1" /> Auto Salvage
                            </Badge>
                          ) : (
                            <Badge className="bg-emerald-950 text-emerald-300 border-emerald-800 text-[10px]">
                              <Scale className="w-3 h-3 mr-1" /> Scrap Metal
                            </Badge>
                          )}
                        </TableCell>

                        <TableCell className="text-slate-300">
                          {new Date(t.createdAt).toLocaleDateString()} {new Date(t.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </TableCell>

                        <TableCell className="font-semibold text-white">
                          {displayPersonName(t.customerName)}
                          <span className="block text-[10px] text-slate-400 font-mono">{t.customerIdNumber || 'ID not recorded'}</span>
                        </TableCell>

                        <TableCell className="text-slate-300">
                          {t.ticketType === 'CAR_SALVAGE' && t.carRecord ? (
                            <div>
                              <span className="font-semibold">{t.carRecord.year} {t.carRecord.make} {t.carRecord.model}</span>
                              <span className="block text-[10px] text-slate-400 font-mono">VIN: {t.carRecord.vin}</span>
                            </div>
                          ) : (
                            <div>
                              <span>{t.scrapLines?.length || 0} Scrap Item(s)</span>
                              <span className="block text-[10px] text-slate-400 font-mono">
                                IN {t.scrapLines?.reduce((acc, l) => acc + l.grossWeight, 0).toLocaleString() || 0} / OUT {t.scrapLines?.reduce((acc, l) => acc + l.tareWeight, 0).toLocaleString() || 0} lb
                              </span>
                              <span className="block text-[10px] text-slate-300 font-mono">
                                {t.scrapLines?.reduce((acc, l) => acc + l.billableWeight, 0).toLocaleString() || 0} lb billable
                              </span>
                            </div>
                          )}
                        </TableCell>

                        <TableCell>
                          <Badge
                            onClick={() => setInspectionTicket(t)}
                            className="cursor-pointer hover:opacity-80 text-[10px] gap-1"
                            variant="outline"
                          >
                            <ShieldCheck className="w-3 h-3 text-blue-400" />
                            {stats.score}% Studio Audit
                          </Badge>
                        </TableCell>

                        <TableCell className="text-right text-slate-300 font-mono">
                          {t.buying ? t.buying.payment?.method ?? 'Unpaid' : t.payoutMethod}
                          {(t.buying?.payment?.checkReference ?? t.checkNumber) && <span className="block text-xs text-emerald-200">Check #{t.buying?.payment?.checkReference ?? t.checkNumber}</span>}
                        </TableCell>

                        <TableCell className="text-right font-mono font-extrabold text-emerald-400 text-sm">
                          ${t.finalPayout.toFixed(2)}
                          {payoutDifferenceLabel(t.payoutSettlement) && <span className="mt-1 block text-[10px] font-semibold text-amber-300">{payoutDifferenceLabel(t.payoutSettlement)}</span>}
                        </TableCell>

                        <TableCell className="text-center">
                          {t.status === 'COMPLETED' ? (
                            <Badge variant="outline" className="border-emerald-500/40 text-emerald-400 text-[10px]">
                              {t.buying ? t.buying.stage === 'PAID' ? 'PAID' : 'UNPAID' : t.ticketType === 'SCRAP_METAL' ? 'LEGACY · UNRECONCILED' : 'PAID'}
                            </Badge>
                          ) : t.status === 'PENDING' ? (
                            <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/30 text-[10px]">
                              PENDING
                            </Badge>
                          ) : t.status === 'DRAFT' ? (
                            <Badge className="bg-sky-500/20 text-sky-300 border-sky-500/30 text-[10px]">
                              ACTIVE LOAD
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="border-red-500/40 text-red-400 text-[10px]"
                              title={
                                t.voidedAt
                                  ? `Voided by ${t.voidedBy || 'unknown'} on ${new Date(t.voidedAt).toLocaleString()}${t.voidReason ? ` — ${t.voidReason}` : ''}`
                                  : undefined
                              }
                            >
                              VOIDED
                            </Badge>
                          )}
                        </TableCell>

                        <TableCell className="text-right">
                          <div className="flex flex-wrap justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenEditReceipt(t)}
                            className="h-7 px-2 text-amber-400 hover:text-amber-300 hover:bg-slate-800 text-xs"
                            title="Edit Receipt #"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setInspectionTicket(t)}
                            className="h-7 px-2 text-slate-400 hover:text-white hover:bg-slate-800 text-xs"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Button>

                          {isAdmin && isAdminEditableSellerTicket(t) && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditTicket(t)}
                              className="h-11 min-w-11 px-2 text-amber-300 hover:text-amber-200 hover:bg-slate-800 text-xs"
                              title="Edit finalized ticket"
                            >
                              <Edit3 className="w-3.5 h-3.5 mr-1" /> Edit
                            </Button>
                          )}

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handlePrint(t)}
                            className="h-7 px-2 text-slate-300 hover:text-white hover:bg-slate-800 text-xs"
                          >
                            <Printer className="w-3.5 h-3.5 mr-1 text-emerald-400" /> Receipt
                          </Button>

                          {t.payoutMethod === 'Check' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setCheckTicket(t);
                                setCheckOpen(true);
                              }}
                              disabled={t.status === 'VOIDED'}
                              className="h-7 px-2 text-sky-300 hover:text-sky-200 hover:bg-slate-800 text-xs"
                              title="Print voucher check"
                            >
                              <Landmark className="w-3.5 h-3.5 mr-1" /> Check
                            </Button>
                          )}

                          {t.status !== 'VOIDED' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleVoidTicket(t)}
                              className="h-7 px-2 text-slate-500 hover:text-red-400 hover:bg-slate-800 text-xs"
                              title={t.status === 'COMPLETED' ? 'Void paid ticket (supervisor)' : 'Void transaction'}
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </Button>
                          )}
                          </div>
                        </TableCell>

                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

      </main>

      <ReceiptModal
        ticket={selectedTicket}
        open={receiptOpen}
        onOpenChange={setReceiptOpen}
      />

      <CheckPrintModal
        ticket={checkTicket}
        open={checkOpen}
        onOpenChange={setCheckOpen}
      />

      <AdminEditTicketDialog
        ticket={editTicket}
        open={editTicket !== null}
        onOpenChange={(open) => { if (!open) setEditTicket(null); }}
        onSaved={() => refreshData()}
      />

      {/* VOID TRANSACTION — any stage, supervisor-gated for paid tickets */}
      <VoidTicketDialog
        ticket={voidTarget}
        open={voidTarget !== null}
        onOpenChange={(open) => { if (!open) setVoidTarget(null); }}
        onVoided={() => refreshData()}
      />

      {/* EDIT RECEIPT NUMBER MODAL */}
      {editReceiptTicket && (
        <Dialog open={!!editReceiptTicket} onOpenChange={() => setEditReceiptTicket(null)}>
          <DialogContent className="bg-slate-950 text-slate-100 border-slate-800 sm:max-w-[420px]">
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-white flex items-center gap-2">
                <Hash className="w-5 h-5 text-amber-400" /> Edit Receipt / Ticket Number
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-400">
                Change the receipt number for customer {editReceiptTicket.customerName}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2 text-xs font-mono">
              <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800 space-y-1">
                <div>Current Receipt #: <strong className="text-amber-300">{editReceiptTicket.id}</strong></div>
                <div>Customer: <strong className="text-white">{editReceiptTicket.customerName}</strong></div>
                <div>Payout: <strong className="text-emerald-400">${editReceiptTicket.finalPayout.toFixed(2)}</strong></div>
              </div>

              <div>
                <Label className="text-slate-300 font-sans">New Receipt / Ticket # *</Label>
                <Input
                  value={newReceiptNumber}
                  onChange={(e) => setNewReceiptNumber(e.target.value)}
                  placeholder="e.g. T-2025-1001 or INV-8821"
                  className="bg-slate-900 border-slate-800 text-amber-300 font-mono font-extrabold text-sm h-11 mt-1"
                />
              </div>
            </div>

            <DialogFooter className="pt-2 border-t border-slate-800">
              <Button variant="ghost" onClick={() => setEditReceiptTicket(null)} className="text-slate-400 text-xs">
                Cancel
              </Button>
              <Button onClick={handleSaveReceiptNumber} className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs">
                Update Receipt Number
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* INSPECTION MODAL */}
      {inspectionTicket && (
        <Dialog open={!!inspectionTicket} onOpenChange={() => setInspectionTicket(null)}>
          <DialogContent className="max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-2xl overflow-x-hidden overflow-y-auto bg-slate-950 text-slate-100 border-slate-800 p-6">
            <DialogHeader className="border-b border-slate-800 pb-3">
              <DialogTitle className="text-lg font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-blue-400" />
                Compliance Photo Proof Audit - Ticket #{inspectionTicket.id}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-400">
                Customer ID, Face Shot & License Plate Photo Audit
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-2 gap-3 bg-slate-900 p-3 rounded-lg border border-slate-800 text-xs font-mono">
                <div>Customer: <strong className="text-white">{inspectionTicket.customerName}</strong></div>
                <div>DL #: <strong className="text-amber-300">{inspectionTicket.customerIdNumber || 'N/A'}</strong></div>
                <div>Plate: <strong className="text-sky-300">{inspectionTicket.vehicleLicensePlate || 'N/A'}</strong></div>
                <div>Payout: <strong className="text-emerald-400">${inspectionTicket.finalPayout.toFixed(2)}</strong></div>
                <div>Payment: <strong className="text-emerald-200">{inspectionTicket.buying ? inspectionTicket.buying.payment?.method ?? 'Not paid' : inspectionTicket.payoutMethod}</strong></div>
                {inspectionTicket.status === 'VOIDED' && inspectionTicket.buying?.payment && <p className="col-span-2 text-amber-200">Original payment retained — voiding did not reverse the payout.</p>}
                {(inspectionTicket.buying?.payment?.checkReference ?? inspectionTicket.checkNumber) && <div>Check Number: <strong className="text-emerald-200">{inspectionTicket.buying?.payment?.checkReference ?? inspectionTicket.checkNumber}</strong></div>}
                {inspectionTicket.buying?.payment?.safeguardReview && <div className="col-span-2">Payment safeguards: <strong className="text-amber-200">{inspectionTicket.buying.payment.safeguardReview.enabled ? 'ON' : 'OFF · administrator override'} · revision {inspectionTicket.buying.payment.safeguardReview.revision}</strong>{!inspectionTicket.buying.payment.safeguardReview.enabled && <p className="mt-1 text-slate-200">{inspectionTicket.buying.payment.safeguardReview.updatedBy}: {inspectionTicket.buying.payment.safeguardReview.reason}</p>}</div>}
              </div>
              {isAdmin && isAdminEditableSellerTicket(inspectionTicket) && (
                <Button className="min-h-11 w-full rounded-xl bg-amber-500 font-bold text-slate-950 hover:bg-amber-400" onClick={() => { setEditTicket(inspectionTicket); setInspectionTicket(null); }}>
                  Edit finalized ticket
                </Button>
              )}
              {isAdmin && <TicketEditHistory ticket={inspectionTicket} />}

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(inspectionTicket.ticketType === 'CAR_SALVAGE' ? [
                  { label: "Seller Face", url: inspectionTicket.complianceCaptures?.personPhotoUrl || inspectionTicket.carRecord?.complianceCaptures?.personPhotoUrl },
                  { label: "Vehicle", url: inspectionTicket.complianceCaptures?.vehiclePhotoUrl || inspectionTicket.carRecord?.complianceCaptures?.vehiclePhotoUrl },
                  { label: "License Plate", url: inspectionTicket.complianceCaptures?.licensePlatePhotoUrl || inspectionTicket.carRecord?.complianceCaptures?.licensePlatePhotoUrl },
                  { label: "Cargo Load", url: inspectionTicket.complianceCaptures?.loadPhotoUrl || inspectionTicket.carRecord?.complianceCaptures?.loadPhotoUrl },
                  { label: "DL Scan", url: inspectionTicket.complianceCaptures?.idPhotoUrl || inspectionTicket.carRecord?.complianceCaptures?.idPhotoUrl },
                  { label: "Scrap Permit", url: inspectionTicket.complianceCaptures?.scrapPermitPhotoUrl || inspectionTicket.carRecord?.complianceCaptures?.scrapPermitPhotoUrl },
                ] : [
                  { label: "DL Scan", url: inspectionTicket.complianceCaptures?.idPhotoUrl },
                  { label: "Scrap Permit", url: inspectionTicket.complianceCaptures?.scrapPermitPhotoUrl },
                  { label: "Seller Face", url: inspectionTicket.complianceCaptures?.personPhotoUrl },
                  { label: "Vehicle", url: inspectionTicket.complianceCaptures?.vehiclePhotoUrl },
                  { label: "License Plate", url: inspectionTicket.complianceCaptures?.licensePlatePhotoUrl },
                  { label: "Cargo Load", url: inspectionTicket.complianceCaptures?.loadPhotoUrl },
                ]).map((item, idx) => (
                  <div key={idx} className="bg-slate-900 p-2 rounded-lg border border-slate-800 text-center">
                    <div className="aspect-video bg-slate-950 rounded overflow-hidden mb-1 flex items-center justify-center">
                      {item.url ? (
                        <img src={item.url} alt={item.label} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-[9px] text-slate-600">No Photo</span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-300 font-medium">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}