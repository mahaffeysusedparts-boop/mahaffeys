import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ComplianceCaptures, Customer, Ticket } from '@/types/scrap';
import type { IntakeRequirements } from '@/types/intakeRequirements';
import { customerService } from '@/services/customerService';
import { scrapBuyingService } from '@/services/scrapBuyingService';
import { useIntakeDraft } from '@/hooks/useIntakeDraft';
import { DraftRecoveryBanner } from './DraftRecoveryBanner';
import { IntakeFieldError, type IntakeIssue } from './IntakeFieldGuidance';
import { INTAKE_PHOTO_FIELDS } from '@/utils/intakeRequirements';
import { ComplianceCaptureModal } from '@/components/compliance/ComplianceCaptureModal';
import { LicenseBarcodeField } from '@/components/compliance/LicenseBarcodeField';
import { mergeLicenseFields } from '@/utils/licenseAutofill';
import { LicenseScanStatus } from '@/components/compliance/LicenseScanStatus';
import { useLicensePhotoScan } from '@/hooks/useLicensePhotoScan';
import { findReturningSellerByLicense, returningSellerFill } from '@/utils/sellerLicenseMatch';
import { sellerEditorChanged } from '@/utils/sellerProfileMatch';
import type { DLScanResult } from '@/utils/complianceUtils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Camera } from 'lucide-react';
import { CounterCustomerLookup } from '@/components/customers/CounterCustomerLookup';

type SellerInput = Parameters<typeof scrapBuyingService.updateSeller>[1];
export type ScaleSellerEditorHandle = { flush: () => Promise<boolean> };

export const ScaleSellerEditor = forwardRef<ScaleSellerEditorHandle, {
  ticket: Ticket; requirements?: IntakeRequirements; onSave: (value: SellerInput) => Promise<boolean>; onDirtyChange: (dirty: boolean) => void;
}>(function ScaleSellerEditor({ ticket, requirements, onSave, onDirtyChange }, ref) {
  const profile = useQuery({ queryKey: ['intake-seller', ticket.customerId], enabled: !!ticket.customerId,
    queryFn: () => customerService.get(ticket.customerId!), staleTime: 0 });
  const [phone, setPhone] = useState(ticket.customerPhone ?? '');
  const [address, setAddress] = useState(ticket.customerAddress ?? '');
  const [idNumber, setIdNumber] = useState(ticket.customerIdNumber ?? '');
  const [idState, setIdState] = useState('');
  const [idType, setIdType] = useState<Customer['idType'] | ''>('');
  const [plate, setPlate] = useState(ticket.vehicleLicensePlate ?? '');
  const [captures, setCaptures] = useState<ComplianceCaptures>(ticket.complianceCaptures ?? {});
  const [dirty, setDirty] = useState(false);
  const [photosOpen, setPhotosOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedNote, setSavedNote] = useState('');
  const draft = useIntakeDraft(`scale-seller:${ticket.id}`, {
    phone: { value: phone, restore: value => { setPhone(value); setDirty(true); } },
    address: { value: address, restore: value => { setAddress(value); setDirty(true); } }, idNumber: { value: idNumber, restore: value => { setIdNumber(value); setDirty(true); } },
    idState: { value: idState, restore: value => { setIdState(value); setDirty(true); } }, idType: { value: idType, restore: value => { setIdType(value); setDirty(true); } },
    plate: { value: plate, restore: value => { setPlate(value); setDirty(true); } }, captures: { value: captures, restore: value => { setCaptures(value); setDirty(true); } },
  }, dirty);
  const baselineReady = !profile.isLoading;
  const currentFields = { phone, address, idNumber, idState, idType, plate, idPhotoUrl: captures.idPhotoUrl, scrapPermitPhotoUrl: captures.scrapPermitPhotoUrl };
  const fieldsRef = useRef(currentFields);
  fieldsRef.current = currentFields;
  const refreshDirty = (next = fieldsRef.current) => {
    const changed = sellerEditorChanged(ticket, profile.data, next);
    setDirty(changed);
    if (!changed) setSavedNote('');
    return changed;
  };
  useEffect(() => {
    if (draft.loading || draft.recovery) return;
    if (!dirty) {
      setPhone(ticket.customerPhone ?? ''); setAddress(ticket.customerAddress || profile.data?.address || '');
      setIdNumber(ticket.customerIdNumber || profile.data?.idNumber || '');
      setIdState(profile.data?.idState ?? ''); setIdType(profile.data?.idType ?? '');
      setPlate(ticket.vehicleLicensePlate ?? ''); setCaptures(ticket.complianceCaptures ?? {});
      return;
    }
    if (!idState && profile.data?.idState) setIdState(profile.data.idState);
    if (!idType && profile.data?.idType) setIdType(profile.data.idType);
  }, [ticket, profile.data, dirty, draft.loading, draft.recovery, idState, idType]);
  useEffect(() => { onDirtyChange(dirty || !!draft.recovery || draft.loading); }, [dirty, draft.recovery, draft.loading, onDirtyChange]);
  const markEdited = (next: Partial<typeof currentFields> = {}) => {
    draft.markEdited();
    const merged = { ...fieldsRef.current, ...next };
    fieldsRef.current = merged;
    refreshDirty(merged);
  };
  const sellerFieldsRef = { current: { address, idNumber, idState, idType } };
  sellerFieldsRef.current = { address, idNumber, idState, idType };
  const applyLicenseFields = (fields: DLScanResult, overwrite = false) => {
    const merged = mergeLicenseFields(sellerFieldsRef.current, fields, overwrite);
    if (merged.next.address !== undefined) setAddress(merged.next.address);
    if (merged.next.idNumber !== undefined) setIdNumber(merged.next.idNumber);
    if (merged.next.idState !== undefined) setIdState(merged.next.idState);
    if (merged.next.idType) setIdType(merged.next.idType as Customer['idType']);
    markEdited({
      address: merged.next.address ?? address,
      idNumber: merged.next.idNumber ?? idNumber,
      idState: merged.next.idState ?? idState,
      idType: (merged.next.idType as Customer['idType'] | undefined) ?? idType,
    });
    if (fields.idNumber) {
      void findReturningSellerByLicense(fields.idNumber).then(match => {
        if (!match) return;
        const fill = returningSellerFill(match);
        setAddress(current => current.trim() || fill.address);
        setIdNumber(current => current.trim() || fill.idNumber);
        setIdState(current => current.trim() || fill.idState);
        setIdType(current => current || fill.idType);
        setCaptures(prev => ({ ...prev, idPhotoUrl: prev.idPhotoUrl || fill.idPhotoUrl || undefined, scrapPermitPhotoUrl: prev.scrapPermitPhotoUrl || fill.scrapPermitPhotoUrl || undefined }));
        markEdited({
          address: fieldsRef.current.address.trim() || fill.address,
          idNumber: fieldsRef.current.idNumber.trim() || fill.idNumber,
          idState: fieldsRef.current.idState.trim() || fill.idState,
          idType: fieldsRef.current.idType || fill.idType,
          idPhotoUrl: captures.idPhotoUrl || fill.idPhotoUrl || undefined,
          scrapPermitPhotoUrl: captures.scrapPermitPhotoUrl || fill.scrapPermitPhotoUrl || undefined,
        });
      });
    }
  };
  const idScanState = useLicensePhotoScan(captures.idPhotoUrl?.startsWith('data:') ? captures.idPhotoUrl : undefined, result => applyLicenseFields(result, false));
  const issues: IntakeIssue[] = [
    ...(!phone.trim() && requirements?.requirePhone ? [{ target: 'scale-seller-phone', message: 'Seller phone is required.' }] : []),
    ...(!address.trim() && requirements?.requireAddress ? [{ target: 'scale-seller-address', message: 'Seller address is required.' }] : []),
    ...(!idNumber.trim() && requirements?.requireSellerId ? [{ target: 'scale-seller-id', message: 'Seller ID number is required.' }] : []),
    ...(!idState.trim() && (requirements?.requireSellerId || !!idNumber.trim()) ? [{ target: 'scale-seller-state', message: 'Confirm the ID issuing jurisdiction.' }] : []),
    ...(!plate.trim() && requirements?.requireVehiclePlate ? [{ target: 'scale-seller-plate', message: 'Today’s vehicle plate is required.' }] : []),
    ...(requirements?.requirePhotos && INTAKE_PHOTO_FIELDS.some(field => !captures[field]) ? [{ target: 'scale-seller-photos', message: 'Capture all missing intake photos.' }] : []),
  ];
  const message = (target: string) => issues.find(issue => issue.target === target)?.message;
  const save = async () => {
    if (saving || draft.recovery || draft.loading) return false;
    if (!dirty) return true;
    const nextState = idState.trim() || profile.data?.idState || '';
    const nextType = idType || profile.data?.idType || '';
    if (idNumber.trim() && !nextState) { setError('Confirm the ID issuing jurisdiction beside the ID field.'); return false; }
    if (!nextType) { setError('Confirm the ID type before these seller details can be kept.'); return false; }
    if (nextState !== idState) setIdState(nextState);
    if (nextType !== idType) setIdType(nextType);
    setSaving(true); setError('');
    try {
      if (await onSave({ phone, address, idNumber, idState: nextState, idType: nextType, plate, captures })) {
        await draft.clear(); setDirty(false); setSavedNote('Seller details kept with this load.'); void profile.refetch();
        return true;
      }
      setError('Seller changes were not saved. Resolve the conflict or save warning and retry.');
      return false;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Seller correction cleanup failed; retained inputs require review.');
      return false;
    } finally { setSaving(false); }
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  useImperativeHandle(ref, () => ({ flush: () => saveRef.current() }), []);
  useEffect(() => {
    if (!dirty || saving || draft.recovery || draft.loading || !baselineReady) return;
    const timer = window.setTimeout(() => { void saveRef.current(); }, 700);
    return () => window.clearTimeout(timer);
  }, [dirty, saving, draft.recovery, draft.loading, baselineReady, phone, address, idNumber, idState, idType, plate, captures]);
  const fields = [
    { id: 'scale-seller-phone', label: 'Seller phone', value: phone, set: setPhone, max: 80, key: 'phone' as const },
    { id: 'scale-seller-address', label: 'Seller address', value: address, set: setAddress, max: 500, key: 'address' as const },
    { id: 'scale-seller-id', label: 'Seller ID number', value: idNumber, set: setIdNumber, max: 120, key: 'idNumber' as const },
    { id: 'scale-seller-state', label: 'ID issuing jurisdiction', value: idState, set: setIdState, max: 40, key: 'idState' as const },
    { id: 'scale-seller-plate', label: 'Today’s vehicle plate', value: plate, set: setPlate, max: 80, key: 'plate' as const },
  ];
  return <section id="scale-seller-editor" className="space-y-4 rounded-2xl border border-sky-800 bg-slate-900 p-4">
    <DraftRecoveryBanner draft={draft}/>
    {profile.isError && <p role="alert" className="text-xs text-amber-200">Could not load the customer profile. Retry before correcting ID details.<Button variant="link" onClick={() => void profile.refetch()} className="text-amber-100">Retry</Button></p>}
    <details open={issues.length > 0 || dirty || !!draft.recovery || !!error ? true : undefined}>
    <summary className="cursor-pointer font-bold text-sky-100">Seller details &amp; photos{issues.length ? ` · ${issues.length} missing requirement${issues.length === 1 ? '' : 's'}` : ' · review or edit'}</summary>
    <p className="mt-3 text-xs text-slate-200">Edits and new photos are kept with this load automatically. The saved customer profile changes only when a field actually changes.</p>
    <fieldset disabled={saving || draft.loading || !!draft.recovery || profile.isLoading || profile.isError} className="mt-3 space-y-3">
      <CounterCustomerLookup
        selectedLabel={ticket.customerName}
        onSelect={(customer) => {
          const next = {
            phone: customer.phone || '',
            address: customer.address || '',
            idNumber: customer.idNumber || '',
            idState: customer.idState || '',
            idType: customer.idType,
            plate: customer.vehicleLicensePlate || plate,
            idPhotoUrl: customer.idPhotoUrl || captures.idPhotoUrl,
            scrapPermitPhotoUrl: customer.scrapPermitPhotoUrl || captures.scrapPermitPhotoUrl,
          };
          setPhone(next.phone);
          setAddress(next.address);
          setIdNumber(next.idNumber);
          setIdState(next.idState);
          setIdType(next.idType);
          if (customer.vehicleLicensePlate) setPlate(customer.vehicleLicensePlate);
          setCaptures(prev => ({ ...prev, idPhotoUrl: customer.idPhotoUrl || prev.idPhotoUrl, scrapPermitPhotoUrl: customer.scrapPermitPhotoUrl || prev.scrapPermitPhotoUrl }));
          markEdited(next);
        }}
        onCreate={(created) => {
          if (created.phone) setPhone(created.phone);
          markEdited({ phone: created.phone || phone });
        }}
      />
      <LicenseBarcodeField onRead={result => applyLicenseFields(result, false)}/>
      <LicenseScanStatus state={idScanState}/>
      <div className="grid gap-3 sm:grid-cols-2">{fields.map(field => <div key={field.id}><Label htmlFor={field.id} className="text-xs text-slate-100">{field.label}</Label><Input id={field.id} maxLength={field.max} value={field.value} onChange={event => { field.set(event.target.value); markEdited({ [field.key]: event.target.value }); }} aria-invalid={!!message(field.id)} className="mt-1 h-11 rounded-xl border-slate-700 bg-slate-950 text-white"/><IntakeFieldError message={message(field.id)}/></div>)}<div><Label className="text-xs text-slate-100">ID type</Label><Select value={idType} onValueChange={value => { setIdType(value as Customer['idType']); markEdited({ idType: value }); }}><SelectTrigger className="mt-1 h-11 rounded-xl border-slate-700 bg-slate-950"><SelectValue placeholder="Confirm ID type"/></SelectTrigger><SelectContent>{(['Driver License','State ID','Passport','Military ID'] as const).map(type => <SelectItem key={type} value={type}>{type}</SelectItem>)}</SelectContent></Select></div></div>
      <div id="scale-seller-photos" className="space-y-2"><Button onClick={() => setPhotosOpen(true)} variant="outline" className="rounded-xl border-sky-700 bg-sky-950 text-sky-100"><Camera className="mr-2 h-4 w-4"/>Capture missing photos</Button><IntakeFieldError message={message('scale-seller-photos')}/><div className="flex flex-wrap gap-2">{INTAKE_PHOTO_FIELDS.map(field => captures[field] && <img key={field} src={captures[field]} alt={field.replace('PhotoUrl','')} className="h-16 w-20 rounded-lg object-cover"/>)}{captures.scrapPermitPhotoUrl && <img src={captures.scrapPermitPhotoUrl} alt="Scrap permit" className="h-16 w-20 rounded-lg object-cover"/>}</div></div>
      <p role="status" className="text-xs text-sky-100">{saving ? 'Keeping seller details with this load…' : dirty ? 'Seller edits will be kept automatically.' : savedNote || 'Seller details match this load.'}</p>
    </fieldset>
    </details>
    {dirty && <p className="text-xs text-amber-200">Seller edits are being kept with this load. Payment waits until that finishes.</p>}
    {captures.idReadWarning && <p role="alert" className="text-xs text-amber-200">{captures.idReadWarning}</p>}
    {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
    <ComplianceCaptureModal isOpen={photosOpen} onClose={() => setPhotosOpen(false)} initialCaptures={captures} intakeType="SCRAP_METAL" onSaveCaptures={value => { setCaptures(value); markEdited({ idPhotoUrl: value.idPhotoUrl, scrapPermitPhotoUrl: value.scrapPermitPhotoUrl }); }}
      licenseFields={{ fullName: ticket.customerName, idNumber, idState, idType: idType || 'Driver License', address }}
      onLicenseRead={(fields, options) => applyLicenseFields(fields, options?.overwrite === true)}/>
  </section>;
});
