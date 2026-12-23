import { useQuery } from '@tanstack/react-query';
import { MAX_ACTIVE_INTAKES } from '@/utils/intakeQueue';
import { pendingIntakeOperation, acknowledgeIntakeOperation, type IntakeOperation } from '@/services/intakeSubmissionService';
import React, { useEffect, useRef, useState } from 'react';
import { useIntakeDraft } from '@/hooks/useIntakeDraft';
import { DraftRecoveryBanner } from './DraftRecoveryBanner';
import { RepeatCustomerReview } from './RepeatCustomerReview';
import { IntakeFieldGuidance, IntakeFieldError, goToIntakeField, type IntakeIssue } from './IntakeFieldGuidance';
import { ComplianceCaptures, Customer, Ticket } from '@/types/scrap';
import { storageService } from '@/services/storageService';
import { customerService, type CustomerInput } from '@/services/customerService';
import { scrapBuyingService } from '@/services/scrapBuyingService';
import { useIntakeRequirements } from '@/services/intakeRequirementsService';
import { ComplianceCaptureModal } from '@/components/compliance/ComplianceCaptureModal';
import { LicenseBarcodeField } from '@/components/compliance/LicenseBarcodeField';
import { calculateComplianceScore, type DLScanResult } from '@/utils/complianceUtils';
import { licenseAutofillSummary, mergeLicenseFields } from '@/utils/licenseAutofill';
import { findReturningSellerByLicense, returningSellerFill } from '@/utils/sellerLicenseMatch';
import { ReturningSellerBanner } from './ReturningSellerBanner';
import { LicenseScanStatus } from '@/components/compliance/LicenseScanStatus';
import { useLicensePhotoScan } from '@/hooks/useLicensePhotoScan';
import type { LicenseScanResult } from '@/services/licenseScanService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ChevronsUpDown,
  CreditCard,
  Loader2,
  Package,
  Phone,
  RefreshCw,
  Scan,
  Scale,
  Truck,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { IntakeProgressStrip } from './IntakeProgressStrip';

interface IntakeCollectionFormProps {
  onBack: () => void;
  onSaved: (ticketId: string) => void;
  onOpenQueue: () => void;
  workspaceNavigation?: (disabled: boolean, beforeLeave: () => Promise<boolean>) => React.ReactNode;
}

const MAX_ACTIVE_LOADS = MAX_ACTIVE_INTAKES;

const emptyCaptures: ComplianceCaptures = {
  personPhotoUrl: undefined,
  idPhotoUrl: undefined,
  vehiclePhotoUrl: undefined,
  licensePlatePhotoUrl: undefined,
  loadPhotoUrl: undefined,
};

export const IntakeCollectionForm: React.FC<IntakeCollectionFormProps> = ({ onBack, onSaved, onOpenQueue, workspaceNavigation }) => {
  const requirements = useIntakeRequirements();
  const [activeLoadCount, setActiveLoadCount] = useState(() => storageService.getTickets().filter(ticket => ticket.ticketType === 'SCRAP_METAL' && ticket.status === 'PENDING').length);
  useEffect(() => storageService.subscribe('mahaffeys_tickets', () => setActiveLoadCount(storageService.getTickets().filter(ticket => ticket.ticketType === 'SCRAP_METAL' && ticket.status === 'PENDING').length)), []);
  const queueStatus = useQuery({ queryKey: ['scrap-buying-queue'], queryFn: () => scrapBuyingService.queue(), refetchInterval: 5000 });
  const authoritativeCount = queueStatus.isError ? null : queueStatus.data?.capacity?.openCount ?? null;
  const queueFull = (authoritativeCount ?? activeLoadCount) >= MAX_ACTIVE_LOADS;
  const [pendingOperation, setPendingOperation] = useState<IntakeOperation | null>(null);
  const [operationLoading, setOperationLoading] = useState(true);
  const [operationError, setOperationError] = useState('');
  useEffect(() => { let active = true; pendingIntakeOperation('CREATE').then(value => { if (active) setPendingOperation(value); }).catch(() => { if (active) setOperationError('Submission recovery is unavailable. Keep this form open; do not submit a replacement intake.'); }).finally(() => { if (active) setOperationLoading(false); }); return () => { active = false; }; }, []);
  const [ticketNumber, setTicketNumber] = useState<string>(() => storageService.generateScrapReceiptNumber());
  const initialReceiptRef = useRef(ticketNumber);
  const [customerSearchOpen, setCustomerSearchOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerResults, setCustomerResults] = useState<Customer[]>([]);
  const [customerSearchLoading, setCustomerSearchLoading] = useState(false);
  const [customerSearchError, setCustomerSearchError] = useState('');
  const [saving, setSaving] = useState(false);

  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [selectedCustomerLabel, setSelectedCustomerLabel] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerIdNumber, setCustomerIdNumber] = useState('');
  const [customerIdType, setCustomerIdType] = useState<Customer['idType'] | ''>('');
  const [customerIdState, setCustomerIdState] = useState('');
  const [vehicleLicensePlate, setVehicleLicensePlate] = useState('');
  const [notes, setNotes] = useState('');

  const [captures, setCaptures] = useState<ComplianceCaptures>(emptyCaptures);
  const sellerFieldsRef = useRef({ customerName, customerPhone, customerAddress, customerIdNumber, customerIdState, customerIdType, selectedCustomerId });
  sellerFieldsRef.current = { customerName, customerPhone, customerAddress, customerIdNumber, customerIdState, customerIdType, selectedCustomerId };
  const [captureOpen, setCaptureOpen] = useState(false);
  const [reviewCustomer, setReviewCustomer] = useState<Customer | null>(null);
  const [matchedSeller, setMatchedSeller] = useState<Customer | null>(null);
  const [saveAttempted, setSaveAttempted] = useState(false);
  const draft = useIntakeDraft('scrap-collection', {
    ticketNumber: { value: ticketNumber, restore: setTicketNumber },
    selectedCustomerId: { value: selectedCustomerId, restore: setSelectedCustomerId },
    selectedCustomer: { value: selectedCustomer, restore: setSelectedCustomer },
    selectedCustomerLabel: { value: selectedCustomerLabel, restore: setSelectedCustomerLabel },
    customerName: { value: customerName, restore: setCustomerName },
    customerPhone: { value: customerPhone, restore: setCustomerPhone },
    customerAddress: { value: customerAddress, restore: setCustomerAddress },
    customerIdNumber: { value: customerIdNumber, restore: setCustomerIdNumber },
    customerIdType: { value: customerIdType, restore: setCustomerIdType },
    customerIdState: { value: customerIdState, restore: setCustomerIdState },
    vehicleLicensePlate: { value: vehicleLicensePlate, restore: setVehicleLicensePlate },
    notes: { value: notes, restore: setNotes },
    captures: { value: captures, restore: setCaptures },
  }, !!(customerName || customerPhone || customerAddress || customerIdNumber || vehicleLicensePlate || notes || Object.values(captures).some(Boolean)) || !!customerIdState || !!customerIdType || ticketNumber !== initialReceiptRef.current);

  const compliance = calculateComplianceScore(captures, 'SCRAP_METAL');
  const issues: IntakeIssue[] = [
    ...(queueFull ? [{ target: 'collection-capacity', message: 'The intake queue is full. Complete or void an open intake first.' }] : []),
    ...(!customerName.trim() ? [{ target: 'collection-seller-name', message: 'Enter the seller name.' }] : []),
    ...(!customerPhone.trim() && requirements.data?.requirePhone ? [{ target: 'collection-phone', message: 'Enter the seller phone.', beforeCompletion: true }] : []),
    ...(!customerIdNumber.trim() && requirements.data?.requireSellerId ? [{ target: 'collection-id', message: 'Enter the seller ID number.', beforeCompletion: true }] : []),
    ...(!customerIdType && !!customerIdNumber.trim() ? [{ target: 'collection-id-type', message: 'Confirm the actual ID type.' }] : []),
    ...(!customerIdState.trim() && requirements.data?.requireSellerId ? [{ target: 'seller-id-state', message: 'Confirm the ID issuing jurisdiction.', beforeCompletion: true }] : []),
    ...(!customerAddress.trim() && requirements.data?.requireAddress ? [{ target: 'seller-address', message: 'Enter the seller address.', beforeCompletion: true }] : []),
    ...(!vehicleLicensePlate.trim() && requirements.data?.requireVehiclePlate ? [{ target: 'collection-plate', message: 'Enter today’s vehicle plate.', beforeCompletion: true }] : []),
    ...(compliance.score < 100 && requirements.data?.requirePhotos ? [{ target: 'collection-photos', message: 'Capture the missing intake photos.', beforeCompletion: true }] : []),
    ...(storageService.getTickets().some(t => t.id === ticketNumber.trim()) ? [{ target: 'collection-receipt', message: 'Receipt number is already used. Generate a new number.' }] : []),
  ];
  const saveBlockers = issues.filter(issue => !issue.beforeCompletion);
  const laterDetails = issues.filter(issue => issue.beforeCompletion);
  const fieldError = (target: string) => target === 'collection-seller-name' && !saveAttempted ? undefined : issues.find(issue => issue.target === target)?.message;
  const pauseReason = saving ? 'Saving this load. Wait for confirmation before starting another intake.'
    : draft.loading || operationLoading ? 'Checking for unfinished work. Wait for this check to finish before entering details.'
    : pendingOperation ? 'The previous save is not confirmed. Check the original submission below; do not create a replacement load.'
    : operationError ? 'Saving is paused after an error. Review the warning and retained inputs below before retrying.'
    : draft.recovery ? 'An unfinished draft is waiting. Resume it or discard it using the recovery options below.'
    : '';

  useEffect(() => {
    if (!customerSearchOpen) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setCustomerSearchLoading(true);
      setCustomerSearchError('');
      try {
        const result = await customerService.list({ search: customerSearch.trim(), pageSize: 20 });
        if (active) setCustomerResults(result.customers);
      } catch (error) {
        if (active) {
          setCustomerResults([]);
          setCustomerSearchError(error instanceof Error ? error.message : 'Unable to search customers');
        }
      } finally {
        if (active) setCustomerSearchLoading(false);
      }
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [customerSearch, customerSearchOpen]);

  const handleRegenerateNumber = () => {
    const next = storageService.generateScrapReceiptNumber();
    setTicketNumber(next);
    toast.info(`Generated receipt #${next}`);
  };

  const applyLicenseFields = (fields: DLScanResult, overwrite = false, source: LicenseScanResult['source'] = 'ocr') => {
    const current = sellerFieldsRef.current;
    const merged = mergeLicenseFields({
      fullName: current.customerName, address: current.customerAddress, idNumber: current.customerIdNumber, idState: current.customerIdState, idType: current.customerIdType,
    }, fields, overwrite);
    if (merged.next.fullName !== undefined) setCustomerName(merged.next.fullName);
    if (merged.next.address !== undefined) setCustomerAddress(merged.next.address);
    if (merged.next.idNumber !== undefined) setCustomerIdNumber(merged.next.idNumber);
    if (merged.next.idState !== undefined) setCustomerIdState(merged.next.idState);
    if (merged.next.idType) setCustomerIdType(merged.next.idType as Customer['idType']);
    draft.markEdited();
    toast.success(licenseAutofillSummary({ source, filled: merged.filled, preserved: merged.preserved, status: fields.fullName || fields.idNumber ? 'READ' : 'PARTIAL' }));
    if (!current.selectedCustomerId && fields.idNumber) {
      void findReturningSellerByLicense(fields.idNumber).then(match => { if (match) applyReturningSeller(match); });
    }
  };

  const applyReturningSeller = (customer: Customer) => {
    const fill = returningSellerFill(customer);
    setSelectedCustomerId(customer.id);
    setSelectedCustomer(customer);
    setSelectedCustomerLabel(customer.isCommercial && customer.companyName ? `${customer.companyName} — ${customer.fullName}` : customer.fullName);
    setMatchedSeller(customer);
    setCustomerName(current => current.trim() || fill.fullName);
    setCustomerPhone(current => current.trim() || fill.phone);
    setCustomerAddress(current => current.trim() || fill.address);
    setCustomerIdNumber(current => current.trim() || fill.idNumber);
    setCustomerIdState(current => current.trim() || fill.idState);
    setCustomerIdType(current => current || fill.idType);
    setCaptures(prev => ({ ...prev, idPhotoUrl: prev.idPhotoUrl || fill.idPhotoUrl || undefined }));
    draft.markEdited();
  };

  const idScanState = useLicensePhotoScan(captures.idPhotoUrl?.startsWith('data:') ? captures.idPhotoUrl : undefined, result => applyLicenseFields(result, false, result.source));

  const handleCustomerSelect = (customer: Customer, plate: string, materials: string[]) => {
    setSelectedCustomerId(customer.id);
    setSelectedCustomer(customer);
    setSelectedCustomerLabel(customer.isCommercial && customer.companyName
      ? `${customer.companyName} — ${customer.fullName}`
      : customer.fullName);
    setCustomerName(customer.fullName);
    setCustomerPhone(customer.phone || '');
    setCustomerAddress(customer.address || '');
    setCustomerIdNumber(customer.idNumber);
    setCustomerIdState(customer.idState);
    setCustomerIdType(customer.idType);
    setVehicleLicensePlate(plate);
    if (materials.length) setNotes(previous => [previous, `Expected materials (unweighed): ${materials.join(', ')}`].filter(Boolean).join('; '));
    // The selected customer's registry photo always wins — freshly retaking it
    // in the compliance studio below will overwrite this again.
    setCaptures((prev) => ({ ...prev, idPhotoUrl: customer.idPhotoUrl, idReadStatus: undefined, idReadWarning: undefined }));
    if (customer.idPhotoUrl) {
      toast.success('ID photo pulled from their customer record');
    }
    setCustomerSearchOpen(false);
    setMatchedSeller(customer);
  };

  const handleSave = async () => {
    if (saving || draft.loading || draft.recovery || operationLoading || pendingOperation || operationError) return;
    setSaveAttempted(true);
    if (!customerName.trim()) {
      goToIntakeField('collection-seller-name');
      return;
    }
    if (queueFull) { goToIntakeField('collection-capacity'); return; }

    if (customerIdNumber.trim() && !customerIdType) { goToIntakeField('collection-id-type'); return; }
    const finalId = ticketNumber.trim() || storageService.generateScrapReceiptNumber();
    if (storageService.getTickets().some((t) => t.id === finalId)) {
      goToIntakeField('collection-receipt');
      return;
    }

    setSaving(true);
    try {
      const customerId = selectedCustomerId;
      const customerInput: CustomerInput = {
        fullName: customerName.trim(),
        phone: customerPhone.trim(),
        idType: customerIdType || 'Driver License',
        idNumber: customerIdNumber.trim(),
        idState: customerIdState.trim().toUpperCase(),
        address: customerAddress.trim(),
        vehicleLicensePlate: vehicleLicensePlate.trim().toUpperCase(),
        vehicleState: selectedCustomer?.vehicleState,
        notes: selectedCustomer?.notes,
        idPhotoUrl: captures.idPhotoUrl,
        isCommercial: selectedCustomer?.isCommercial ?? false,
        companyName: selectedCustomer?.companyName,
        businessAddress: selectedCustomer?.businessAddress,
      };

      const ticket: Ticket = {
        id: finalId,
        ticketType: 'SCRAP_METAL',
        createdAt: new Date().toISOString(),
        status: 'PENDING',
        customerId: customerId || undefined,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim() || undefined,
        customerAddress: customerAddress.trim() || undefined,
        customerIdNumber: customerIdNumber.trim() || undefined,
        vehicleLicensePlate: vehicleLicensePlate.trim().toUpperCase() || undefined,
        scrapLines: [],
        complianceCaptures: captures,
        grossTotal: 0,
        totalDeductions: 0,
        finalPayout: 0,
        payoutMethod: 'Cash',
        operatorName: storageService.getSettings().operatorName,
        notes: notes.trim() || 'Seller info & photos collected — awaiting scale IN weighing.',
      };

      const confirmed = await scrapBuyingService.create(ticket, { input: customerInput, selectedId: customerId || undefined, confirmedProfile: selectedCustomer ?? undefined });
      toast.success(customerId ? 'Customer profile updated' : 'New customer profile created');

      const missing = [
        ...(!customerInput.idNumber && requirements.data?.requireSellerId !== false ? ['seller ID'] : []),
        ...(!customerPhone.trim() && requirements.data?.requirePhone !== false ? ['phone'] : []),
        ...(!customerAddress.trim() && requirements.data?.requireAddress !== false ? ['address'] : []),
        ...(!vehicleLicensePlate.trim() && requirements.data?.requireVehiclePlate !== false ? ['vehicle plate'] : []),
      ];
      if (missing.length) toast.warning('Required seller information is missing', { description: `Required before finalization: ${missing.join(', ')}. An administrator can change yard preferences in Settings.` });

      toast.success(`Intake #${finalId} saved`, {
        description: 'Seller details & photos stored. Continue to the scale to log the IN weight.',
      });
      await draft.clear();
      await acknowledgeIntakeOperation('CREATE');
      onSaved(confirmed.id);
    } catch (error) {
      setPendingOperation(await pendingIntakeOperation('CREATE').catch(() => null));
      setOperationError(error instanceof Error ? error.message : 'Unable to save this intake');
      toast.error(error instanceof Error ? error.message : 'Unable to save this intake');
    } finally {
      setSaving(false);
    }
  };

  const photoSlots = [
    { title: 'ID / License', icon: CreditCard, val: captures.idPhotoUrl },
    { title: 'Seller Face', icon: UserCheck, val: captures.personPhotoUrl },
    { title: 'Vehicle 45°', icon: Truck, val: captures.vehiclePhotoUrl },
    { title: 'License Plate', icon: Scan, val: captures.licensePlatePhotoUrl },
    { title: 'Cargo Load', icon: Package, val: captures.loadPhotoUrl },
  ];

  const navigationBlocked = draft.loading || !!draft.recovery || saving || operationLoading || !!pendingOperation || !!operationError || !!draft.error;
  const beforeLeave = async () => !navigationBlocked && await draft.flush();
  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-24 sm:pb-12">
      <details className="rounded-2xl border border-slate-700 bg-slate-900 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-sky-100">Switch workspace</summary>
        <div className="mt-3">{workspaceNavigation?.(navigationBlocked, beforeLeave)}</div>
      </details>
      <div id="collection-recovery"><DraftRecoveryBanner draft={draft}/></div>
      <details className="rounded-2xl border border-slate-700 bg-slate-900 p-3" open={operationError || pendingOperation || draft.error ? true : undefined}>
        <summary className="cursor-pointer text-sm font-semibold text-sky-100">Load progress &amp; queue status</summary>
        <div className="mt-3 space-y-3">
          <IntakeProgressStrip input={{ collection: true, evidence: { customerName, customerPhone, customerAddress, customerIdNumber, vehicleLicensePlate, complianceCaptures: captures }, requirements: requirements.data, verified: !requirements.isError && !!requirements.data && !draft.loading && !draft.recovery, identity: !!customerIdNumber.trim() && !!customerIdType && !!customerIdState.trim(), saveFailed: !!operationError || !!pendingOperation || !!draft.error }}/>
          <p role="status" className="text-sm text-sky-100">{authoritativeCount === null ? `Queue capacity unverified · cached ${activeLoadCount}/${MAX_ACTIVE_LOADS}` : `Confirmed queue capacity: ${authoritativeCount}/${MAX_ACTIVE_LOADS}`}</p>
        </div>
      </details>
      {operationError && <div role="alert" className="rounded-xl border border-amber-700 bg-amber-950 p-4 text-amber-100">{operationError}{!pendingOperation && <Button variant="link" className="text-amber-100" onClick={() => setOperationError('')}>Review retained inputs</Button>}</div>}
      {pendingOperation && <div role="alert" className="rounded-xl border border-amber-700 bg-amber-950 p-4 text-amber-100">Interrupted submission retained separately from this form. Reconcile its original values before starting another intake.
        <Button disabled={saving} className="mt-3 rounded-xl bg-sky-700 text-white" onClick={async () => {
          setSaving(true);
          try { const confirmed = await scrapBuyingService.retry('CREATE'); await draft.clear(); await acknowledgeIntakeOperation('CREATE'); onSaved(confirmed.id); }
          catch (error) { setOperationError(error instanceof Error ? error.message : 'Not confirmed—review/retry'); setPendingOperation(await pendingIntakeOperation('CREATE').catch(() => pendingOperation)); }
          finally { setSaving(false); }
        }}>Reconcile original intake &amp; continue</Button>
      </div>}
      <section id="collection-continuation" aria-label="Continue to scale guidance" className="space-y-3">
        {pauseReason ? <div role="status" className="rounded-2xl border border-amber-600 bg-amber-950 p-4 text-amber-100">
          <h2 className="text-base font-bold">Why you cannot continue yet</h2>
          <p className="mt-2 text-sm leading-relaxed">{pauseReason}</p>
          {draft.recovery && !pendingOperation && !operationError && <Button type="button" onClick={() => goToIntakeField('collection-recovery')} className="mt-3 min-h-11 rounded-xl bg-amber-700 text-white hover:bg-amber-600">Show draft recovery options</Button>}
        </div> : <>
          <IntakeFieldGuidance issues={saveBlockers} title="Before you can continue to scale" description="Fix these items to save this load. Use Take me there to open the right field."/>
          {!saveBlockers.length && <p role="status" className="rounded-2xl border border-emerald-700 bg-emerald-950 p-4 text-sm font-semibold text-emerald-100">Ready to save and continue to scale. The server will check the load when you save.</p>}
          {laterDetails.length > 0 && <details className="rounded-xl border border-sky-700 bg-sky-950 p-3 text-sky-100">
            <summary className="cursor-pointer text-sm font-semibold">Can finish at the scale ({laterDetails.length}) — does not stop saving</summary>
            <div className="mt-3"><IntakeFieldGuidance issues={laterDetails} title="Needed before payment, not before saving" description="You can save and weigh this load now. Finish these details before recording payment."/></div>
          </details>}
        </>}
        {draft.error && !draft.recovery && <p className="text-sm text-amber-100">Autosave is unavailable. Keep this form open and save the intake before leaving; do not rely on draft recovery.</p>}
        {requirements.isError && <p role="status" className="rounded-xl border border-sky-700 bg-sky-950 p-3 text-sm text-sky-100">Yard requirements could not refresh. This does not stop saving a draft; payment still needs verified requirements. <Button type="button" variant="link" onClick={() => void requirements.refetch()} className="min-h-11 text-sky-100">Retry requirement check</Button></p>}
      </section>
      <fieldset disabled={draft.loading || !!draft.recovery || saving || operationLoading || !!pendingOperation || !!operationError} className="contents">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { void beforeLeave().then(allowed => { if (allowed) onBack(); }); }}
            className="text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-white">New scrap load</h1>
            </div>
            <p className="mt-1 text-sm text-slate-200">
              Enter seller details, add photos, then save to start weighing.
            </p>
          </div>
        </div>

        <details open={fieldError('collection-receipt') ? true : undefined} className="rounded-xl border border-slate-700 bg-slate-950 p-3">
          <summary className="cursor-pointer text-sm text-slate-200">Receipt #{ticketNumber} · edit</summary>
          <div className="mt-3 flex items-center gap-2">
            <div>
              <Label htmlFor="collection-receipt" className="text-xs text-slate-200">Receipt number</Label>
              <Input id="collection-receipt" aria-invalid={!!fieldError('collection-receipt')} value={ticketNumber} onChange={e => setTicketNumber(e.target.value)} className="mt-1 h-11 w-36 rounded-xl border-slate-700 bg-slate-900 font-mono text-amber-200"/>
              <IntakeFieldError message={fieldError('collection-receipt')}/>
            </div>
            <Button type="button" variant="outline" onClick={handleRegenerateNumber} className="mt-5 h-11 rounded-xl border-slate-700 bg-slate-800 text-slate-100"><RefreshCw className="mr-2 h-4 w-4"/>New #</Button>
          </div>
        </details>
      </div>

      <div className="grid grid-cols-1 gap-6">
        {/* Left: Seller + Photos */}
        <div className="space-y-6">
          {/* Seller card */}
          <Card className="rounded-2xl border-slate-800 bg-slate-900 text-white shadow-xl">
            <CardHeader className="flex flex-row items-center justify-between border-b border-slate-800 bg-slate-950/80 px-4 py-3.5">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-950 text-sm font-black text-emerald-400 ring-1 ring-emerald-500/30">1</span>
                <CardTitle className="text-sm font-bold uppercase tracking-wide text-slate-300">
                  Customer / Seller Profile
                </CardTitle>
              </div>
              <Badge className="border border-slate-700 bg-slate-800 font-mono text-[10px] text-slate-300">
                SEARCH OR ADD NEW
              </Badge>
            </CardHeader>

            <CardContent className="space-y-4 p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label className="text-xs text-slate-300">Find Registered Customer</Label>
                  <Popover open={customerSearchOpen} onOpenChange={setCustomerSearchOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        role="combobox"
                        aria-label="Find Registered Customer"
                        aria-expanded={customerSearchOpen}
                        className="mt-1 h-11 w-full justify-between rounded-xl border-slate-800 bg-slate-950 px-3 text-xs font-normal text-white hover:bg-slate-900"
                      >
                        <span className="truncate">{selectedCustomerLabel || 'Search existing customers...'}</span>
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-slate-500" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-[min(420px,calc(100vw-2rem))] rounded-xl border-slate-700 bg-slate-900 p-0 text-white shadow-2xl">
                      <Command shouldFilter={false} className="rounded-xl bg-slate-900 text-white">
                        <CommandInput
                          value={customerSearch}
                          onValueChange={setCustomerSearch}
                          placeholder="Name, company, phone, ID, address..."
                          className="text-xs text-white placeholder:text-slate-500"
                        />
                        <CommandList>
                          {customerSearchLoading ? (
                            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400"><Loader2 className="h-4 w-4 animate-spin text-emerald-400" /> Searching...</div>
                          ) : customerSearchError ? (
                            <div className="px-4 py-6 text-center text-xs text-rose-300">{customerSearchError}</div>
                          ) : (
                            <>
                              <CommandEmpty>No matching customer found. Enter seller details to create one on save.</CommandEmpty>
                              <CommandGroup heading="Customers">
                                {customerResults.map((customer) => (
                                  <CommandItem
                                    key={customer.id}
                                    value={customer.id}
                                    onSelect={() => { setCustomerSearchOpen(false); setReviewCustomer(customer); }}
                                    className="items-start rounded-lg px-3 py-2.5 text-white data-[selected=true]:bg-emerald-950"
                                  >
                                    <Check className={`mr-2 mt-0.5 h-4 w-4 text-emerald-400 ${selectedCustomerId === customer.id ? 'opacity-100' : 'opacity-0'}`} />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2">
                                        <span className="truncate text-xs font-bold">{customer.isCommercial && customer.companyName ? customer.companyName : customer.fullName}</span>
                                        {customer.isCommercial && <Badge className="rounded-full bg-cyan-950 text-[8px] text-cyan-300">Commercial</Badge>}
                                      </div>
                                      <p className="truncate text-[10px] text-slate-400">{customer.isCommercial ? `${customer.fullName} · ` : ''}{customer.phone || customer.idNumber}</p>
                                    </div>
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            </>
                          )}
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>

                <div>
                  <Label htmlFor="collection-seller-name" className="text-xs text-slate-300">Seller Name *</Label>
                  <Input
                    id="collection-seller-name" aria-invalid={!!fieldError('collection-seller-name')}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Marcus Vance"
                    className="mt-1 h-11 border-slate-800 bg-slate-950 text-xs font-bold text-white"
                  />
                  <IntakeFieldError message={fieldError('collection-seller-name')}/>
                </div>
              </div>

              <p className="text-sm text-slate-200">Returning seller? Search first — saved ID details fill immediately. Or photograph the front of a new ID and keep working while it reads.</p>
              <LicenseBarcodeField onRead={result => applyLicenseFields(result, false, result.source)}/>
              <ReturningSellerBanner customer={matchedSeller}/>
              {(() => {
                const fields = [
                  { key: 'phone', required: requirements.data?.requirePhone !== false, content: <div>
                    <Label htmlFor="collection-phone" className="flex items-center gap-1 text-xs text-slate-300"><Phone className="h-3 w-3 text-emerald-400" /> Phone Number</Label>
                    <Input id="collection-phone" aria-invalid={!!fieldError('collection-phone')} value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} placeholder="(555) 000-0000" className="mt-1 h-11 rounded-xl border-slate-700 bg-slate-950 text-white" />
                    <IntakeFieldError message={fieldError('collection-phone')}/>
                  </div> },
                  { key: 'identity', required: requirements.data?.requireSellerId !== false, content: <div className="space-y-3 sm:col-span-2">
                    <div>
                      <Label htmlFor="collection-id" className="text-xs text-slate-300">Driver License / ID #</Label>
                      <Input id="collection-id" aria-invalid={!!fieldError('collection-id')} value={customerIdNumber} onChange={e => setCustomerIdNumber(e.target.value)} onBlur={() => { if (!selectedCustomerId && customerIdNumber.trim()) void findReturningSellerByLicense(customerIdNumber).then(match => { if (match) applyReturningSeller(match); }); }} placeholder="e.g. DL-4481029-GA" className="mt-1 h-11 rounded-xl border-slate-700 bg-slate-950 text-white" />
                      <IntakeFieldError message={fieldError('collection-id')}/>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <Label htmlFor="collection-id-type" className="text-xs text-slate-300">Actual ID type</Label>
                        <Select value={customerIdType} onValueChange={value => setCustomerIdType(value as Customer['idType'])}><SelectTrigger id="collection-id-type" className="mt-1 h-11 rounded-xl border-slate-700 bg-slate-950 text-white"><SelectValue placeholder="Confirm the ID type"/></SelectTrigger><SelectContent>{(['Driver License','State ID','Passport','Military ID'] as const).map(type => <SelectItem key={type} value={type}>{type}</SelectItem>)}</SelectContent></Select>
                        <IntakeFieldError message={fieldError('collection-id-type')}/>
                      </div>
                      <div>
                        <Label htmlFor="seller-id-state" className="text-xs text-slate-300">Actual ID issuing state / jurisdiction</Label>
                        <Input id="seller-id-state" aria-invalid={!!fieldError('seller-id-state')} value={customerIdState} onChange={e => setCustomerIdState(e.target.value.toUpperCase())} maxLength={40} className="mt-1 h-11 rounded-xl border-slate-700 bg-slate-950 text-white" />
                        <IntakeFieldError message={fieldError('seller-id-state')}/>
                      </div>
                    </div>
                    <p className="text-xs text-slate-300">Check the type and issuing state against the actual ID.</p>
                  </div> },
                  { key: 'plate', required: requirements.data?.requireVehiclePlate !== false, content: <div>
                    <Label htmlFor="collection-plate" className="text-xs text-slate-300">Vehicle License Plate</Label>
                    <Input id="collection-plate" aria-invalid={!!fieldError('collection-plate')} value={vehicleLicensePlate} onChange={e => setVehicleLicensePlate(e.target.value.toUpperCase())} placeholder="e.g. TOW-912 (GA)" className="mt-1 h-11 rounded-xl border-slate-700 bg-slate-950 text-white" />
                    <IntakeFieldError message={fieldError('collection-plate')}/>
                  </div> },
                  { key: 'address', required: requirements.data?.requireAddress !== false, content: <div className="sm:col-span-2">
                    <Label htmlFor="seller-address" className="text-xs text-slate-300">Seller address</Label>
                    <Input id="seller-address" aria-invalid={!!fieldError('seller-address')} value={customerAddress} onChange={e => setCustomerAddress(e.target.value)} maxLength={500} placeholder="Actual seller address" className="mt-1 h-11 rounded-xl border-slate-700 bg-slate-950 text-white" />
                    <IntakeFieldError message={fieldError('seller-address')}/>
                  </div> },
                ];
                return <>
                  {fields.some(field => field.required) && <section aria-label="Required seller details" className="space-y-3">
                    <h3 className="text-sm font-semibold text-emerald-200">Required before payment</h3>
                    <div className="grid gap-4 sm:grid-cols-2">{fields.filter(field => field.required).map(field => <React.Fragment key={field.key}>{field.content}</React.Fragment>)}</div>
                  </section>}
                  <details className="rounded-xl border border-slate-700 bg-slate-950 p-3">
                    <summary className="cursor-pointer text-sm font-semibold text-sky-100">Optional seller details &amp; notes</summary>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      {fields.filter(field => !field.required).map(field => <React.Fragment key={field.key}>{field.content}</React.Fragment>)}
                      <div className="sm:col-span-2">
                        <Label htmlFor="collection-notes" className="text-xs text-slate-300">Intake Notes</Label>
                        <Input id="collection-notes" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional — material description, directions, etc." className="mt-1 h-11 rounded-xl border-slate-700 bg-slate-900 text-white" />
                      </div>
                    </div>
                  </details>
                </>;
              })()}
            </CardContent>
          </Card>

          {/* Photos card */}
          <Card id="collection-photos" className="border-blue-500/40 bg-slate-900 text-white shadow-xl">
            <IntakeFieldError message={fieldError('collection-photos')}/>
            <CardHeader className="flex flex-row items-center justify-between border-b border-blue-500/30 bg-blue-950 px-4 py-3.5">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-950 text-sm font-black text-blue-300 ring-1 ring-blue-500/30">2</span>
                <CardTitle className="text-sm font-bold uppercase tracking-wide text-white">
                  Intake Photos {requirements.data?.requirePhotos === false ? '· Optional' : ''}
                </CardTitle>
              </div>
              <Badge
                className={`font-mono text-xs ${
                  compliance.score === 100
                    ? 'border border-emerald-500/40 bg-emerald-950 text-emerald-400'
                    : 'border border-amber-500/40 bg-amber-950 text-amber-400'
                }`}
              >
                {compliance.score}% Captured
              </Badge>
            </CardHeader>

            <CardContent className="space-y-4 p-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {photoSlots.map((slot) => {
                  const Icon = slot.icon;
                  return (
                    <button
                      key={slot.title}
                      type="button"
                      onClick={() => setCaptureOpen(true)}
                      className={`group rounded-xl border p-2 text-center transition-all active:scale-[0.98] ${
                        slot.val
                          ? 'border-emerald-500/60 bg-slate-800/90 hover:border-emerald-400'
                          : 'border-slate-800 bg-slate-950/80 hover:border-blue-500/60'
                      }`}
                    >
                      <div className="relative mb-1 flex aspect-video items-center justify-center overflow-hidden rounded-lg border border-slate-800/80 bg-slate-950">
                        {slot.val ? (
                          <img src={slot.val} alt={slot.title} className="h-full w-full object-cover" />
                        ) : (
                          <Icon className="h-5 w-5 text-slate-500" />
                        )}
                        {slot.val && (
                          <span className="absolute right-1 top-1 rounded-full bg-emerald-500 p-0.5 text-slate-950">
                            <CheckCircle2 className="h-3 w-3 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <span className="block truncate text-[11px] font-semibold text-slate-200">{slot.title}</span>
                      <span className="text-[9px] font-semibold text-slate-500">
                        {slot.val ? 'CAPTURED' : 'TAP TO ADD'}
                      </span>
                    </button>
                  );
                })}
              </div>

              <Button
                onClick={() => setCaptureOpen(true)}
                className="h-11 w-full gap-2 bg-blue-600 text-xs font-bold text-white hover:bg-blue-500"
              >
                <Camera className="h-4 w-4" /> Open Photo Compliance Studio
              </Button>
              <LicenseScanStatus state={idScanState}/>
              {captures.idReadWarning && <p role="alert" className="rounded-xl border border-amber-700 bg-amber-950 p-3 text-xs text-amber-100">{captures.idReadWarning}</p>}
            </CardContent>
          </Card>
        </div>

        {/* Right: Summary + Save */}
        <div className="space-y-6">
          <Card className="border-slate-800 bg-slate-900 text-white shadow-xl">
            <CardHeader className="flex flex-row items-center gap-2 border-b border-slate-800 bg-slate-950/60 px-4 py-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-950 text-sm font-black text-emerald-400 ring-1 ring-emerald-500/30">3</span>
              <CardTitle className="text-sm font-bold uppercase tracking-wide text-slate-300">
                Save &amp; Send to Scale
              </CardTitle>
            </CardHeader>

            <CardContent className="space-y-4 p-4">
              {queueFull && <div id="collection-capacity" className="rounded-xl border border-amber-700 bg-amber-950 p-3 text-sm text-amber-100"><p>All {MAX_ACTIVE_LOADS} intake slots are occupied. Open the scale queue and complete or void an open load to free a slot. Your draft is kept when you switch.</p><Button onClick={() => { void beforeLeave().then(allowed => { if (allowed) onOpenQueue(); }); }} variant="outline" className="mt-3 min-h-11 rounded-xl border-amber-600 bg-amber-900 text-amber-100 hover:bg-amber-800">Open scale queue</Button></div>}
              <p id="collection-save-help" role="status" className={`rounded-xl border p-3 text-sm ${pauseReason || saveBlockers.length ? 'border-amber-700 bg-amber-950 text-amber-100' : 'border-emerald-700 bg-emerald-950 text-emerald-100'}`}>{pauseReason || (saveBlockers.length ? `Before continuing: ${saveBlockers[0].message}${saveBlockers.length > 1 ? ` ${saveBlockers.length - 1} more item(s) are listed above.` : ''}` : laterDetails.length ? 'You can continue. Missing seller details and photos can be finished at the scale before payment.' : 'You can continue. Save this load to start weighing.')}</p>
              <Button
                id="collection-handoff"
                aria-describedby="collection-save-help"
                onClick={() => void handleSave()}
                disabled={saving || queueFull}
                className="h-auto min-h-12 w-full gap-2 whitespace-normal rounded-xl bg-emerald-600 px-3 py-3 text-sm font-extrabold text-white shadow-lg shadow-emerald-950 hover:bg-emerald-500"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Scale className="h-4 w-4" />}
                {saving ? 'Saving Intake...' : 'Save Intake & Continue to Scale'}
                {!saving && <ArrowRight className="h-4 w-4" />}
              </Button>

              <p className="text-sm text-slate-200">This saves the load to the queue. No payment is recorded yet.</p>
            </CardContent>
          </Card>

          <details className="rounded-2xl border border-slate-700 p-4 text-xs text-slate-200">
            <summary className="cursor-pointer text-sm font-semibold">Yard requirement settings</summary>
            <div className="mt-3 space-y-2">
              <p>{requirements.data ? `Photos: ${requirements.data.requirePhotos ? 'required' : 'optional'} · Phone: ${requirements.data.requirePhone ? 'required' : 'optional'} · Address: ${requirements.data.requireAddress ? 'required' : 'optional'} · Seller ID: ${requirements.data.requireSellerId ? 'required' : 'optional'} · Plate: ${requirements.data.requireVehiclePlate ? 'required' : 'optional'} · Review: ${requirements.data.requireExplicitReview ? 'required' : 'optional'}.` : 'Loading yard requirements…'}</p>
              <p>Required information must be completed before payment. You can save an incomplete load and finish it at the scale.</p>
              <a href="/settings#intake-requirements" className="inline-block font-semibold text-emerald-200 underline">Administrator requirement settings</a>
            </div>
          </details>
        </div>
      </div>

      </fieldset>
      <RepeatCustomerReview customer={reviewCustomer} onCancel={() => setReviewCustomer(null)} onConfirm={handleCustomerSelect} suggestMaterials/>
      <ComplianceCaptureModal
        isOpen={captureOpen}
        onClose={() => setCaptureOpen(false)}
        initialCaptures={captures}
        onSaveCaptures={(next) => setCaptures(next)}
        licenseFields={{ fullName: customerName, idNumber: customerIdNumber, idState: customerIdState, idType: customerIdType || 'Driver License', address: customerAddress }}
        onLicenseRead={(fields, options) => applyLicenseFields(fields, options?.overwrite === true)}
        intakeType="SCRAP_METAL"
      />
    </div>
  );
};
