import { useCallback, useEffect, useRef, useState } from 'react';
import type { Customer } from '@/types/scrap';
import { customerService, type CustomerInput } from '@/services/customerService';
import { LicenseBarcodeField } from '@/components/compliance/LicenseBarcodeField';
import { LicensePhotoReader } from '@/components/compliance/LicensePhotoReader';
import { isPdfLicenseFile, scanLicenseFile } from '@/services/licenseScanService';
import { publishLicensePhotoScan, startLicensePhotoScan } from '@/services/licenseScanSession';
import { mergeLicenseFields } from '@/utils/licenseAutofill';
import type { DLScanResult } from '@/utils/complianceUtils';
import { compressLicenseImage, uploadDataUrl } from '@/services/mediaService';
import { LicenseScanStatus } from '@/components/compliance/LicenseScanStatus';
import { useLicensePhotoScan } from '@/hooks/useLicensePhotoScan';
import { Navbar } from '@/components/layout/Navbar';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Building2, Car, ChevronLeft, ChevronRight, CreditCard, Edit3, Loader2, RefreshCw, Search, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useLinkedSearch } from '@/hooks/useLinkedSearch';
import { displayPersonName } from '@/utils/displayName';
import type { CustomerDuplicateGroup } from '@/services/customerService';
import { CounterCustomerLookup } from '@/components/customers/CounterCustomerLookup';
import { SellerPermitCapture } from '@/components/customers/SellerPermitCapture';
import { CounterSignupQr } from '@/components/customers/CounterSignupQr';

const PAGE_SIZE = 25;
const emptyForm: CustomerInput = {
  fullName: '',
  phone: '',
  idType: 'Driver License',
  idNumber: '',
  idState: '',
  address: '',
  vehicleLicensePlate: '',
  isCommercial: false,
  companyName: '',
  businessAddress: '',
};

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useLinkedSearch();
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [form, setForm] = useState<CustomerInput>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [duplicateGroups, setDuplicateGroups] = useState<CustomerDuplicateGroup[]>([]);
  const [selectedMergeIds, setSelectedMergeIds] = useState<string[]>([]);
  const [merging, setMerging] = useState(false);
  const idFileRef = useRef<HTMLInputElement>(null);
  const [idPreview, setIdPreview] = useState('');
  const [permitPreview, setPermitPreview] = useState('');

  const applyLicenseFields = (fields: DLScanResult, overwrite = false) => {
    setForm(current => {
      const merged = mergeLicenseFields(current, fields, overwrite);
      return { ...current, ...merged.next, idType: (merged.next.idType as Customer['idType']) || current.idType };
    });
  };
  const idScanState = useLicensePhotoScan(idPreview.startsWith('data:') ? idPreview : undefined, fields => applyLicenseFields(fields, false));

  const loadDuplicates = useCallback(async () => {
    try {
      setDuplicateGroups(await customerService.duplicates());
    } catch (loadError) {
      toast.error(loadError instanceof Error ? loadError.message : 'Unable to check possible duplicate profiles');
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await customerService.list({ search: debouncedSearch, page, pageSize: PAGE_SIZE });
      setCustomers(result.customers);
      setTotal(result.total);
      setTotalPages(result.totalPages);
    } catch (loadError) {
      setCustomers([]);
      setError(loadError instanceof Error ? loadError.message : 'Unable to load customers');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  useEffect(() => {
    void loadDuplicates();
  }, [loadDuplicates]);

  const openAdd = () => {
    setEditingCustomer(null);
    setForm({ ...emptyForm });
    setIdPreview('');
    setPermitPreview('');
    setModalOpen(true);
  };

  const openEdit = (customer: Customer) => {
    setEditingCustomer(customer);
    setForm({
      fullName: customer.fullName,
      phone: customer.phone || '',
      idType: customer.idType,
      idNumber: customer.idNumber,
      idState: customer.idState,
      address: customer.address || '',
      vehicleLicensePlate: customer.vehicleLicensePlate || '',
      vehicleState: customer.vehicleState || '',
      notes: customer.notes || '',
      idPhotoUrl: customer.idPhotoUrl,
      scrapPermitPhotoUrl: customer.scrapPermitPhotoUrl,
      isCommercial: customer.isCommercial,
      companyName: customer.companyName || '',
      businessAddress: customer.businessAddress || '',
    });
    setIdPreview(customer.idPhotoUrl || '');
    setPermitPreview(customer.scrapPermitPhotoUrl || '');
    setModalOpen(true);
  };

  const updateForm = <K extends keyof CustomerInput>(key: K, value: CustomerInput[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const saveCustomer = async () => {
    if (!form.fullName.trim()) {
      toast.error('Full name is required');
      return;
    }
    if (form.isCommercial && !form.companyName?.trim()) {
      toast.error('Company name is required for commercial accounts');
      return;
    }

    setSaving(true);
    try {
      if (editingCustomer) {
        await customerService.update(editingCustomer.id, form);
        toast.success(`Updated ${form.fullName.trim()}`);
      } else {
        await customerService.create(form);
        toast.success(`Registered ${form.fullName.trim()}`);
      }
      setModalOpen(false);
      setEditingCustomer(null);
      await Promise.all([loadCustomers(), loadDuplicates()]);
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : 'Unable to save customer');
    } finally {
      setSaving(false);
    }
  };

  const toggleMergeCustomer = (customerId: string) => {
    setSelectedMergeIds(current => {
      if (current.includes(customerId)) return current.filter(id => id !== customerId);
      const group = duplicateGroups.find(item => item.customers.some(customer => customer.id === customerId));
      if (!group) return current;
      if (current.length > 0 && !current.every(id => group.customers.some(customer => customer.id === id))) {
        toast.error('Merge one duplicate group at a time');
        return current;
      }
      return [...current, customerId];
    });
  };
  const selectedMergeGroup = duplicateGroups.find(group => selectedMergeIds.every(id => group.customers.some(customer => customer.id === id)) && selectedMergeIds.some(id => group.customers.some(customer => customer.id === id)));
  const keptMergeCustomer = selectedMergeGroup?.customers.find(customer => customer.id === selectedMergeGroup.suggestedKeepId);

  const mergeSelected = async () => {
    if (selectedMergeIds.length < 2) return;
    setMerging(true);
    try {
      const merged = await customerService.merge(selectedMergeIds);
      toast.success(`Merged duplicate profiles into ${merged.fullName}`);
      setSelectedMergeIds([]);
      await Promise.all([loadCustomers(), loadDuplicates()]);
    } catch (mergeError) {
      toast.error(mergeError instanceof Error ? mergeError.message : 'Unable to merge selected profiles');
    } finally {
      setMerging(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 font-sans text-slate-100">
      <Navbar />
      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Users className="h-6 w-6 text-emerald-400" />
              <h1 className="text-2xl font-bold tracking-tight text-white">Seller Compliance & Customer Registry</h1>
            </div>
            <p className="mt-1 text-xs text-slate-400">Searchable seller and commercial profiles stored securely across workstations</p>
          </div>
          <Button onClick={openAdd} className="rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-500">
            <UserPlus className="mr-1.5 h-4 w-4" /> Register Customer
          </Button>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
          <Card className="rounded-2xl border-slate-800 bg-slate-900 text-white shadow-lg">
            <CardContent className="space-y-4 p-4">
              <CounterCustomerLookup
                autoFocus
                onSelect={(customer) => {
                  setSearch(customer.customerCode || customer.fullName);
                  openEdit(customer);
                }}
                onCreate={(draft) => {
                  setEditingCustomer(null);
                  setForm({ ...emptyForm, fullName: draft.fullName, phone: draft.phone || '' });
                  setIdPreview('');
                  setModalOpen(true);
                }}
              />
              <div className="relative w-full">
                <Search className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                <Input
                  placeholder="Filter the registry by name, phone, ID, plate, or customer code..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="rounded-xl border-slate-800 bg-slate-950 pl-9 text-xs text-white"
                />
              </div>
              <span className="text-xs font-semibold text-slate-400">{total.toLocaleString()} customer{total === 1 ? '' : 's'}</span>
            </CardContent>
          </Card>
          <CounterSignupQr />
        </div>

        {duplicateGroups.length > 0 && (
          <Card className="rounded-2xl border-amber-700 bg-amber-950/40 text-white shadow-lg" data-testid="customer-duplicates-panel">
            <CardContent className="space-y-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h2 className="font-bold text-amber-200">Possible duplicate profiles</h2><p className="mt-1 text-xs text-amber-100/80">Matches use ID number, phone, or similar name. Review before merging.</p></div>
                <Button disabled={selectedMergeIds.length < 2 || merging} onClick={() => void mergeSelected()} className="rounded-xl bg-amber-500 font-bold text-slate-950 hover:bg-amber-400" data-testid="merge-customers-button">
                  {merging ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Merge selected ({selectedMergeIds.length})
                </Button>
              </div>
              {selectedMergeIds.length >= 2 && keptMergeCustomer && (
                <p className="text-xs text-amber-100" data-testid="merge-kept-id">Open tickets will be paid under {keptMergeCustomer.fullName}'s ID {keptMergeCustomer.idNumber || 'with no ID number on file'}.</p>
              )}
              <div className="space-y-3">
                {duplicateGroups.map(group => (
                  <div key={group.customers.map(customer => customer.id).join(':')} className="rounded-xl border border-amber-800 bg-slate-950/70 p-3">
                    <div className="mb-2 flex flex-wrap gap-2">{group.reasons.map(reason => <Badge key={reason} className="border border-amber-500/30 bg-amber-950 text-[10px] text-amber-200">{reason}</Badge>)}</div>
                    <div className="space-y-2">
                      {group.customers.map(customer => (
                        <label key={customer.id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-800 p-3 hover:bg-slate-900">
                          <input type="checkbox" checked={selectedMergeIds.includes(customer.id)} onChange={() => toggleMergeCustomer(customer.id)} className="h-4 w-4 accent-amber-500" />
                          <span className="min-w-0 flex-1"><span className="block font-bold">{customer.fullName} {customer.idNumber && <span className="font-mono text-amber-300">· {customer.idNumber}</span>}</span><span className="text-xs text-slate-400">{customer.phone || 'No phone'} · {customer.address || 'No address'}</span></span>
                          {customer.id === group.suggestedKeepId && <Badge className="bg-emerald-900 text-emerald-200">Suggested primary</Badge>}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        <Card className="overflow-hidden rounded-2xl border-slate-800 bg-slate-900 text-white shadow-xl">
          <CardContent className="p-0">
            {loading ? (
              <div className="flex items-center justify-center gap-2 p-16 text-sm text-slate-400"><Loader2 className="h-5 w-5 animate-spin text-emerald-400" /> Loading customers...</div>
            ) : error ? (
              <div className="flex flex-col items-center gap-3 p-12 text-center">
                <p className="text-sm font-semibold text-rose-300">{error}</p>
                <Button variant="outline" onClick={() => void loadCustomers()} className="rounded-xl border-slate-700 bg-slate-800 text-white hover:bg-slate-700"><RefreshCw className="mr-2 h-4 w-4" /> Try again</Button>
              </div>
            ) : customers.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-400">{search.trim() ? 'No customers match this search.' : 'No customers yet.'}</div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-slate-950">
                    <TableRow className="border-slate-800 text-xs">
                      <TableHead className="w-12 text-slate-400">ID</TableHead>
                      <TableHead className="text-slate-400">Customer / Company</TableHead>
                      <TableHead className="text-slate-400">ID Credentials</TableHead>
                      <TableHead className="text-slate-400">Phone & Plate</TableHead>
                      <TableHead className="text-right text-slate-400">Lifetime Weight</TableHead>
                      <TableHead className="text-right text-slate-400">Lifetime Payouts</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {customers.map((customer) => (
                      <TableRow key={customer.id} className="border-slate-800 text-xs hover:bg-slate-800/50">
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <div className="flex h-8 w-11 items-center justify-center overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
                              {customer.idPhotoUrl ? <img src={customer.idPhotoUrl} alt="Customer ID" className="h-full w-full object-cover" /> : <CreditCard className="h-4 w-4 text-slate-600" />}
                            </div>
                            {customer.scrapPermitPhotoUrl && (
                              <div className="flex h-8 w-11 items-center justify-center overflow-hidden rounded-lg border border-amber-800 bg-slate-950">
                                <img src={customer.scrapPermitPhotoUrl} alt="Scrap permit" className="h-full w-full object-cover" />
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-2 font-bold text-white">
                            {customer.isCommercial && customer.companyName ? customer.companyName : displayPersonName(customer.fullName)}
                            {customer.isCommercial && <Badge className="rounded-full border border-cyan-500/40 bg-cyan-950 px-2 text-[9px] font-bold uppercase tracking-wide text-cyan-300">Commercial</Badge>}
                          </div>
                          {customer.isCommercial && <span className="block text-[10px] text-slate-300">Contact: {displayPersonName(customer.fullName)}</span>}
                          <span className="block max-w-xs text-[10px] font-normal text-slate-400">{customer.isCommercial ? customer.businessAddress || customer.address || 'No address on file' : customer.address || 'No address on file'}</span>
                        </TableCell>
                        <TableCell className="font-mono text-slate-300">
                          <Badge variant="outline" className="mr-1.5 rounded-full border-slate-700 text-[10px] text-emerald-400">{customer.idType}</Badge>
                          {customer.idNumber} ({customer.idState})
                        </TableCell>
                        <TableCell className="text-slate-300">
                          <div className="text-[11px]">{customer.phone || 'No phone listed'}</div>
                          {customer.vehicleLicensePlate && <div className="mt-0.5 flex items-center gap-1 font-mono text-[10px] text-amber-400"><Car className="h-3 w-3" /> Tag: {customer.vehicleLicensePlate}</div>}
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-slate-300">{customer.totalWeightLbs.toLocaleString()} LBS</TableCell>
                        <TableCell className="text-right font-mono font-extrabold text-emerald-400">${customer.totalPayouts.toFixed(2)}</TableCell>
                        <TableCell className="text-right">
                          <Button size="sm" variant="ghost" onClick={() => openEdit(customer)} className="h-8 rounded-lg text-xs text-slate-300 hover:bg-slate-800 hover:text-white"><Edit3 className="mr-1 h-3.5 w-3.5 text-emerald-400" /> Edit</Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {!loading && !error && totalPages > 1 && (
          <div className="flex items-center justify-end gap-3">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} className="rounded-xl border-slate-700 bg-slate-900 text-white"><ChevronLeft className="mr-1 h-4 w-4" /> Previous</Button>
            <span className="text-xs font-semibold text-slate-400">Page {page} of {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)} className="rounded-xl border-slate-700 bg-slate-900 text-white">Next <ChevronRight className="ml-1 h-4 w-4" /></Button>
          </div>
        )}
      </main>

      <Dialog open={modalOpen} onOpenChange={(open) => !saving && setModalOpen(open)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl border-slate-800 bg-slate-900 text-slate-100 sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold text-white">
              {editingCustomer ? <Edit3 className="h-5 w-5 text-emerald-400" /> : <UserPlus className="h-5 w-5 text-emerald-400" />}
              {editingCustomer ? 'Edit Customer Profile' : 'Register Customer Profile'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-cyan-500/20 bg-cyan-950/40 p-3">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-900 text-cyan-300"><Building2 className="h-4 w-4" /></span>
                <div><Label htmlFor="commercial" className="font-bold text-white">Commercial account</Label><p className="mt-0.5 text-[10px] text-cyan-200/70">Add company and business location details</p></div>
              </div>
              <Switch id="commercial" checked={form.isCommercial} onCheckedChange={(checked) => updateForm('isCommercial', checked)} className="data-[state=checked]:bg-cyan-500 data-[state=unchecked]:bg-slate-700" />
            </div>

            {form.isCommercial && (
              <div className="grid gap-3 rounded-xl border border-cyan-500/20 bg-slate-950/60 p-3 sm:grid-cols-2">
                <div><Label className="text-slate-300">Company Name *</Label><Input value={form.companyName || ''} onChange={(event) => updateForm('companyName', event.target.value)} placeholder="Mahaffey Logistics" className="mt-1 border-slate-800 bg-slate-950 text-white" /></div>
                <div><Label className="text-slate-300">Business Address</Label><Input value={form.businessAddress || ''} onChange={(event) => updateForm('businessAddress', event.target.value)} placeholder="Business location" className="mt-1 border-slate-800 bg-slate-950 text-white" /></div>
              </div>
            )}

            <LicenseBarcodeField onRead={result => applyLicenseFields(result, false)}/>
            <div className="flex flex-wrap items-center gap-2">
              <input ref={idFileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                void (async () => {
                  try {
                    if (isPdfLicenseFile(file)) {
                      toast.success('ID PDF uploaded. Fields will fill in the background.');
                      const scanned = await scanLicenseFile(file);
                      if (!scanned.previewDataUrl) throw new Error('The license PDF could not be converted to an image.');
                      publishLicensePhotoScan(scanned.previewDataUrl, scanned);
                      setIdPreview(scanned.previewDataUrl);
                      const url = await uploadDataUrl(scanned.previewDataUrl, `customer-id-${Date.now()}.jpg`);
                      updateForm('idPhotoUrl', url);
                      return;
                    }
                    const preview = await compressLicenseImage(file);
                    setIdPreview(preview);
                    void startLicensePhotoScan(preview);
                    const url = await uploadDataUrl(preview, `customer-id-${Date.now()}.jpg`);
                    updateForm('idPhotoUrl', url);
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : 'Unable to read that ID file');
                  }
                })();
              }}/>
              <Button type="button" variant="outline" onClick={() => idFileRef.current?.click()} className="rounded-xl border-slate-700 bg-slate-900 text-slate-100"><CreditCard className="mr-2 h-4 w-4"/>Scan or upload ID</Button>
            </div>
            <LicenseScanStatus state={idScanState}/>
            {idPreview && <LicensePhotoReader imageUrl={idPreview} currentFields={form} onAutoFill={fields => applyLicenseFields(fields, false)} onApply={fields => applyLicenseFields(fields, true)} onStatus={() => undefined}/>}
            <SellerPermitCapture
              permitUrl={permitPreview}
              pulledFromRecord={!!editingCustomer?.scrapPermitPhotoUrl && permitPreview === editingCustomer.scrapPermitPhotoUrl}
              onChange={(url) => { setPermitPreview(url); updateForm('scrapPermitPhotoUrl', url); }}
            />
            <div><Label className="text-slate-300">{form.isCommercial ? 'Authorized Contact Name *' : 'Full Name *'}</Label><Input value={form.fullName} onChange={(event) => updateForm('fullName', event.target.value)} placeholder="e.g. Marcus Vance" className="mt-1 border-slate-800 bg-slate-950 text-white" /></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><Label className="text-slate-300">ID Type</Label><select value={form.idType} onChange={(event) => updateForm('idType', event.target.value as Customer['idType'])} className="mt-1 h-10 w-full rounded-lg border border-slate-800 bg-slate-950 px-3 text-xs text-white"><option>Driver License</option><option>State ID</option><option>Passport</option><option>Military ID</option></select></div>
              <div><Label className="text-slate-300">ID Number (optional)</Label><Input value={form.idNumber} onChange={(event) => updateForm('idNumber', event.target.value)} className="mt-1 border-slate-800 bg-slate-950 text-white" /></div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><Label className="text-slate-300">Phone Number</Label><Input value={form.phone} onChange={(event) => updateForm('phone', event.target.value)} placeholder="(555) 000-0000" className="mt-1 border-slate-800 bg-slate-950 text-white" /></div>
              <div><Label className="text-slate-300">Default License Plate</Label><Input value={form.vehicleLicensePlate || ''} onChange={(event) => updateForm('vehicleLicensePlate', event.target.value.toUpperCase())} placeholder="TOW-912" className="mt-1 border-slate-800 bg-slate-950 font-mono uppercase text-white" /></div>
            </div>
            <div className="grid grid-cols-[1fr_90px] gap-3">
              <div><Label className="text-slate-300">Residential Address</Label><Input value={form.address} onChange={(event) => updateForm('address', event.target.value)} placeholder="Street, city, state, ZIP" className="mt-1 border-slate-800 bg-slate-950 text-white" /></div>
              <div><Label className="text-slate-300">ID State</Label><Input value={form.idState} onChange={(event) => updateForm('idState', event.target.value.toUpperCase())} className="mt-1 border-slate-800 bg-slate-950 text-center uppercase text-white" /></div>
            </div>
          </div>

          <DialogFooter className="border-t border-slate-800 pt-3">
            <Button variant="ghost" disabled={saving} onClick={() => setModalOpen(false)} className="text-slate-400">Cancel</Button>
            <Button disabled={saving} onClick={() => void saveCustomer()} className="rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-500">{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{editingCustomer ? 'Update Profile' : 'Save Customer'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
