import { useEffect, useMemo, useState } from 'react';
import type { CarIntakeRecord, MetalGrade, Ticket } from '@/types/scrap';
import { storageService } from '@/services/storageService';
import { ticketAmendService } from '@/services/ticketAmendService';
import { ticketAmendRevision, payoutDifferenceLabel, type TicketAmendLineInput } from '@/utils/ticketAmend';
import { TicketEditHistory } from './TicketEditHistory';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';

interface Props {
  ticket: Ticket | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (ticket: Ticket) => void;
}

const fieldClass = 'mt-1 h-11 rounded-xl border-slate-700 bg-slate-900 text-white';

export function AdminEditTicketDialog({ ticket, open, onOpenChange, onSaved }: Props) {
  const metals = useMemo(() => storageService.getMetals(), []);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerIdNumber, setCustomerIdNumber] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [plate, setPlate] = useState('');
  const [notes, setNotes] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<Ticket['payoutMethod']>('Cash');
  const [checkNumber, setCheckNumber] = useState('');
  const [lines, setLines] = useState<TicketAmendLineInput[]>([]);
  const [car, setCar] = useState<Partial<CarIntakeRecord>>({});
  const [settleCashDifference, setSettleCashDifference] = useState(false);
  const [addedPhoto, setAddedPhoto] = useState('');
  const [addedPermit, setAddedPermit] = useState('');

  useEffect(() => {
    if (!ticket || !open) return;
    setReason('');
    setCustomerName(ticket.customerName);
    setCustomerPhone(ticket.customerPhone ?? '');
    setCustomerAddress(ticket.customerAddress ?? ticket.carRecord?.customerAddress ?? '');
    setCustomerIdNumber(ticket.customerIdNumber ?? '');
    setCustomerId(ticket.customerId ?? '');
    setPlate(ticket.vehicleLicensePlate ?? '');
    setNotes(ticket.notes ?? '');
    setPayoutMethod(ticket.buying?.payment?.method ?? ticket.payoutMethod);
    setCheckNumber(ticket.buying?.payment?.checkReference ?? ticket.checkNumber ?? '');
    setLines((ticket.scrapLines ?? []).map((line) => ({ id: line.id, metalGradeId: line.metalGradeId, grossWeight: line.grossWeight, tareWeight: line.tareWeight, deductionPercent: line.deductionPercent, deductionReason: line.deductionReason, ratePerLb: line.ratePerLb })));
    setCar(ticket.carRecord ?? {});
    setSettleCashDifference(false);
    setAddedPhoto('');
    setAddedPermit('');
  }, [ticket, open]);

  if (!ticket) return null;

  const save = async () => {
    setSaving(true);
    try {
      const saved = await ticketAmendService.amend(ticket, {
        reason,
        revision: ticketAmendRevision(ticket),
        customerId: customerId || undefined,
        customerName,
        customerPhone,
        customerAddress,
        customerIdNumber,
        vehicleLicensePlate: plate,
        notes,
        payoutMethod,
        checkNumber,
        scrapLines: ticket.ticketType === 'SCRAP_METAL' ? lines : undefined,
        carRecord: ticket.ticketType === 'CAR_SALVAGE' ? { ...car, purchasePrice: Number(car.purchasePrice ?? ticket.finalPayout) } : undefined,
        addedCaptures: {
          ...(addedPhoto && !ticket.complianceCaptures?.idPhotoUrl ? { idPhotoUrl: addedPhoto } : {}),
          ...(addedPermit && !ticket.complianceCaptures?.scrapPermitPhotoUrl ? { scrapPermitPhotoUrl: addedPermit } : {}),
        },
        settleCashDifference,
      });
      toast.success(`Ticket #${ticket.id} updated`, { description: payoutDifferenceLabel(saved.payoutSettlement) ?? 'Edit history recorded' });
      onSaved?.(saved);
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Ticket edit was not saved');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-3xl overflow-x-hidden overflow-y-auto rounded-2xl border-slate-700 bg-slate-950 text-slate-100">
        <DialogHeader>
          <DialogTitle className="text-white">Edit finalized ticket #{ticket.id}</DialogTitle>
          <DialogDescription className="text-slate-300">
            Administrators can correct this ticket after it was finalized or paid. Ticket number, original time, and original photos stay locked. A short reason is required.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label>Seller name</Label><Input className={fieldClass} value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></div>
          <div><Label>Linked seller ID</Label><Input className={fieldClass} value={customerId} onChange={(e) => setCustomerId(e.target.value)} /></div>
          <div><Label>Phone</Label><Input className={fieldClass} value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} /></div>
          <div><Label>Seller ID number</Label><Input className={fieldClass} value={customerIdNumber} onChange={(e) => setCustomerIdNumber(e.target.value)} /></div>
          <div className="sm:col-span-2"><Label>Address</Label><Input className={fieldClass} value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} /></div>
          <div><Label>Plate</Label><Input className={fieldClass} value={plate} onChange={(e) => setPlate(e.target.value)} /></div>
          <div>
            <Label>Payment method</Label>
            <select className={`${fieldClass} w-full px-3`} value={payoutMethod} onChange={(e) => setPayoutMethod(e.target.value as Ticket['payoutMethod'])}>
              <option value="Cash">Cash</option>
              <option value="Check">Check</option>
            </select>
          </div>
          {payoutMethod === 'Check' && <div><Label>Check number</Label><Input className={fieldClass} value={checkNumber} onChange={(e) => setCheckNumber(e.target.value)} /></div>}
          <div className="sm:col-span-2"><Label>Notes</Label><Textarea className="mt-1 min-h-20 rounded-xl border-slate-700 bg-slate-900 text-white" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>

        {ticket.ticketType === 'SCRAP_METAL' && (
          <div className="space-y-3">
            <h3 className="font-bold text-white">Line items</h3>
            {lines.map((line, index) => (
              <div key={line.id} className="grid gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3 sm:grid-cols-5">
                <div className="sm:col-span-2">
                  <Label>Material</Label>
                  <select className={`${fieldClass} w-full px-3`} value={line.metalGradeId} onChange={(e) => setLines((rows) => rows.map((row, i) => i === index ? { ...row, metalGradeId: e.target.value } : row))}>
                    {metals.map((metal: MetalGrade) => <option key={metal.id} value={metal.id}>{metal.name}</option>)}
                    {!metals.some((metal) => metal.id === line.metalGradeId) && <option value={line.metalGradeId}>{ticket.scrapLines?.find((row) => row.id === line.id)?.metalName ?? line.metalGradeId}</option>}
                  </select>
                </div>
                <div><Label>Gross lb</Label><Input className={fieldClass} type="number" inputMode="decimal" value={line.grossWeight} onChange={(e) => setLines((rows) => rows.map((row, i) => i === index ? { ...row, grossWeight: Number(e.target.value) } : row))} /></div>
                <div><Label>Tare lb</Label><Input className={fieldClass} type="number" inputMode="decimal" value={line.tareWeight} onChange={(e) => setLines((rows) => rows.map((row, i) => i === index ? { ...row, tareWeight: Number(e.target.value) } : row))} /></div>
                <div><Label>Price / lb</Label><Input className={fieldClass} type="number" inputMode="decimal" value={line.ratePerLb} onChange={(e) => setLines((rows) => rows.map((row, i) => i === index ? { ...row, ratePerLb: Number(e.target.value) } : row))} /></div>
              </div>
            ))}
          </div>
        )}

        {ticket.ticketType === 'CAR_SALVAGE' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <h3 className="font-bold text-white sm:col-span-2">Vehicle details</h3>
            <div><Label>VIN</Label><Input className={fieldClass} value={car.vin ?? ''} onChange={(e) => setCar((row) => ({ ...row, vin: e.target.value }))} /></div>
            <div><Label>Year</Label><Input className={fieldClass} type="number" value={car.year ?? ''} onChange={(e) => setCar((row) => ({ ...row, year: Number(e.target.value) }))} /></div>
            <div><Label>Make</Label><Input className={fieldClass} value={car.make ?? ''} onChange={(e) => setCar((row) => ({ ...row, make: e.target.value }))} /></div>
            <div><Label>Model</Label><Input className={fieldClass} value={car.model ?? ''} onChange={(e) => setCar((row) => ({ ...row, model: e.target.value }))} /></div>
            <div><Label>Color</Label><Input className={fieldClass} value={car.color ?? ''} onChange={(e) => setCar((row) => ({ ...row, color: e.target.value }))} /></div>
            <div><Label>Purchase price</Label><Input className={fieldClass} type="number" inputMode="decimal" value={car.purchasePrice ?? ticket.finalPayout} onChange={(e) => setCar((row) => ({ ...row, purchasePrice: Number(e.target.value) }))} /></div>
            <div><Label>Title number</Label><Input className={fieldClass} value={car.titleNumber ?? ''} onChange={(e) => setCar((row) => ({ ...row, titleNumber: e.target.value }))} /></div>
            <div><Label>Mileage</Label><Input className={fieldClass} type="number" value={car.mileage ?? ''} onChange={(e) => setCar((row) => ({ ...row, mileage: Number(e.target.value) }))} /></div>
          </div>
        )}

        {!ticket.complianceCaptures?.idPhotoUrl && (
          <div><Label>Add missing ID photo URL</Label><Input className={fieldClass} value={addedPhoto} onChange={(e) => setAddedPhoto(e.target.value)} placeholder="/api/uploads/..." /></div>
        )}
        {!ticket.complianceCaptures?.scrapPermitPhotoUrl && (
          <div><Label>Add missing scrap permit URL (optional)</Label><Input className={fieldClass} value={addedPermit} onChange={(e) => setAddedPermit(e.target.value)} placeholder="/api/uploads/..." /></div>
        )}

        {(ticket.buying?.payment || ticket.ticketType === 'CAR_SALVAGE' || ticket.status === 'COMPLETED') && (
          <label className="flex min-h-11 items-start gap-3 rounded-xl border border-slate-700 bg-slate-900 p-3 text-sm">
            <input type="checkbox" className="mt-1 size-5" checked={settleCashDifference} onChange={(e) => setSettleCashDifference(e.target.checked)} />
            <span>If this is a cash ticket and the payout changed, I actually paid or recovered the difference now. Leave this unchecked to keep the original cash-drawer payout and show the amount still owed or overpaid.</span>
          </label>
        )}

        <div><Label>Reason for this edit *</Label><Textarea className="mt-1 min-h-20 rounded-xl border-slate-700 bg-slate-900 text-white" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Example: tare was entered from the wrong ticket" /></div>

        <TicketEditHistory ticket={ticket} />

        <DialogFooter className="gap-2">
          <Button variant="ghost" className="min-h-11" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button className="min-h-11 bg-amber-500 font-bold text-slate-950 hover:bg-amber-400" onClick={() => void save()} disabled={saving || reason.trim().length < 3}>{saving ? 'Saving…' : 'Save admin correction'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
