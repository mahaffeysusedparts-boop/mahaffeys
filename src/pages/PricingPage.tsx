import React, { useEffect, useMemo, useState } from 'react';
import { MetalGrade, AutoSalvageCategoryRate, CatalyticConverterCode } from '@/types/scrap';
import { storageService } from '@/services/storageService';
import { useAuth } from '@/context/AuthContext';
import { Navbar } from '@/components/layout/Navbar';
import { PriceSheetManager } from '@/components/pricing/PriceSheetManager';
import { PublishedPartsPrices } from '@/components/pricing/PublishedPartsPrices';
import { MetalPriceList } from '@/components/pricing/MetalPriceList';
import { useMetalPriceLayout } from '@/hooks/useMetalPriceLayout';
import { layoutFromGroups, resolveMetalPriceGroups } from '@/utils/metalPriceLayout';
import { canEditPrices } from '@/utils/stateAccess';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Car,
  Scale,
  Save,
  Plus,
  TrendingUp,
  RotateCcw,
  Sparkles,
  Search,
  Trash2,
  Star,
  ListPlus,
  Pencil,
} from 'lucide-react';
import { toast } from 'sonner';

const METAL_CATEGORIES: MetalGrade['category'][] = [
  'Non-Ferrous',
  'Ferrous',
  'Precious',
  'E-Waste',
  'Batteries & Auto',
];

const CAT_CATEGORIES: CatalyticConverterCode['category'][] = [
  'Domestic Large',
  'Foreign Small',
  'Exotic / High-Grade',
  'Aftermarket',
  'Diesel DPF Filter',
];

export type PricingSection = 'scrap' | 'parts' | 'cats';

function money(value: number) {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export default function PricingPage({ embedded = false, section = 'scrap' }: { embedded?: boolean; section?: PricingSection }) {
  const { user } = useAuth();
  const canEdit = canEditPrices(user?.role);
  const [metals, setMetals] = useState<MetalGrade[]>(storageService.getMetals());
  const [carRates, setCarRates] = useState<AutoSalvageCategoryRate[]>(storageService.getCarRates());
  const [catCodes, setCatCodes] = useState<CatalyticConverterCode[]>(storageService.getCatCodes());
  const { layout, saveLayout, refreshLayout } = useMetalPriceLayout();
  const metalGroups = useMemo(() => resolveMetalPriceGroups(metals, layout), [metals, layout]);
  const persistMetalGroups = (next: typeof metalGroups) => {
    if (!canEdit || next === metalGroups) return;
    saveLayout(layoutFromGroups(next));
  };

  useEffect(() => {
    if (canEdit) return;
    const refresh = () => {
      setMetals(storageService.getMetals());
      setCarRates(storageService.getCarRates());
      setCatCodes(storageService.getCatCodes());
    };
    const keys = ['mahaffeys_metals', 'mahaffeys_car_rates', 'mahaffeys_cat_codes'] as const;
    const unsubscribers = keys.map((key) => storageService.subscribe(key, refresh));
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [canEdit]);

  // Search & Filters for Cat Codes
  const [catSearch, setCatSearch] = useState('');
  const [addCatModalOpen, setAddCatModalOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catDeleteTarget, setCatDeleteTarget] = useState<CatalyticConverterCode | null>(null);

  // Metal grade add/edit management
  const [metalModalOpen, setMetalModalOpen] = useState(false);
  const [editingMetalId, setEditingMetalId] = useState<string | null>(null);
  const [metalDeleteTarget, setMetalDeleteTarget] = useState<MetalGrade | null>(null);
  const [metalForm, setMetalForm] = useState({
    name: '',
    code: '',
    category: 'Non-Ferrous' as MetalGrade['category'],
    ratePerLb: 0.5,
    description: '',
    isPopular: false,
  });

  // New Cat Code Form
  const [newCode, setNewCode] = useState('');
  const [newMake, setNewMake] = useState('Ford');
  const [newCategory, setNewCategory] = useState<CatalyticConverterCode['category']>('Domestic Large');
  const [newPtGrams, setNewPtGrams] = useState(2.5);
  const [newPdGrams, setNewPdGrams] = useState(1.8);
  const [newRhGrams, setNewRhGrams] = useState(0.3);
  const [newVal, setNewVal] = useState(180);

  // Editing states
  const handleMetalRateChange = (id: string, newRate: number) => {
    const updated = metals.map((m) => (m.id === id ? { ...m, ratePerLb: newRate } : m));
    setMetals(updated);
  };

  const handleSaveMetals = () => {
    if (!canEdit) return;
    const previous = storageService.getMetals();
    metals.forEach((metal) => {
      const oldRate = previous.find((item) => item.id === metal.id)?.ratePerLb;
      if (oldRate !== metal.ratePerLb) {
        storageService.saveRateHistory({
          id: `rate-${Date.now()}-${metal.id}`,
          metalGradeId: metal.id,
          metalName: metal.name,
          ratePerLb: metal.ratePerLb,
          changedAt: new Date().toISOString(),
        });
      }
    });
    storageService.saveMetals(metals);
    toast.success('Scrap metal prices updated & saved');
  };

  // --- Metal grade CRUD ---
  const openAddMetalModal = () => {
    setEditingMetalId(null);
    setMetalForm({
      name: '',
      code: '',
      category: 'Non-Ferrous',
      ratePerLb: 0.5,
      description: '',
      isPopular: false,
    });
    setMetalModalOpen(true);
  };

  const openEditMetalModal = (metal: MetalGrade) => {
    setEditingMetalId(metal.id);
    setMetalForm({
      name: metal.name,
      code: metal.code,
      category: metal.category,
      ratePerLb: metal.ratePerLb,
      description: metal.description,
      isPopular: Boolean(metal.isPopular),
    });
    setMetalModalOpen(true);
  };

  const handleSaveMetalGrade = () => {
    if (!canEdit) return;
    const name = metalForm.name.trim();
    const code = metalForm.code.trim().toUpperCase();
    if (!name) {
      toast.error('Grade name is required');
      return;
    }
    if (!code) {
      toast.error('Yard code is required');
      return;
    }
    if (metalForm.ratePerLb < 0 || !Number.isFinite(metalForm.ratePerLb)) {
      toast.error('Rate per pound must be zero or greater');
      return;
    }
    const nameClash = metals.some(
      (m) => m.id !== editingMetalId && m.name.toLowerCase() === name.toLowerCase()
    );
    if (nameClash) {
      toast.error(`A grade named "${name}" already exists`);
      return;
    }
    const codeClash = metals.some(
      (m) => m.id !== editingMetalId && m.code.toUpperCase() === code
    );
    if (codeClash) {
      toast.error(`Yard code "${code}" is already used by another grade`);
      return;
    }

    if (editingMetalId) {
      const updated = metals.map((m) =>
        m.id === editingMetalId
          ? { ...m, ...metalForm, name, code, ratePerLb: Math.round(metalForm.ratePerLb * 100) / 100 }
          : m
      );
      setMetals(updated);
      storageService.saveMetals(updated);
      toast.success(`Updated metal grade: ${name}`);
    } else {
      const newMetal: MetalGrade = {
        id: `m-${Date.now()}`,
        name,
        code,
        category: metalForm.category,
        ratePerLb: Math.round(metalForm.ratePerLb * 100) / 100,
        description: metalForm.description.trim() || `${name} purchased by the pound`,
        isPopular: metalForm.isPopular,
      };
      const updated = [...metals, newMetal];
      setMetals(updated);
      storageService.saveMetals(updated);
      toast.success(`Added ${name} to the metals you buy`);
    }
    setMetalModalOpen(false);
  };

  const handleTogglePopular = (metal: MetalGrade) => {
    if (!canEdit) return;
    const updated = metals.map((m) =>
      m.id === metal.id ? { ...m, isPopular: !m.isPopular } : m
    );
    setMetals(updated);
    storageService.saveMetals(updated);
    toast.success(
      metal.isPopular
        ? `Removed ${metal.name} from popular quick-pick buttons`
        : `Pinned ${metal.name} to popular quick-pick buttons`
    );
  };

  const handleDeleteMetalGrade = () => {
    if (!canEdit || !metalDeleteTarget) return;
    const updated = metals.filter((m) => m.id !== metalDeleteTarget.id);
    setMetals(updated);
    storageService.saveMetals(updated);
    toast.success(`Removed ${metalDeleteTarget.name} from the pricing catalog`, {
      description: 'Existing tickets keep their recorded grade and rate.',
    });
    setMetalDeleteTarget(null);
  };

  const handleCarRateChange = (id: string, field: keyof AutoSalvageCategoryRate, value: number) => {
    const updated = carRates.map((c) => (c.id === id ? { ...c, [field]: value } : c));
    setCarRates(updated);
  };

  const handleSaveCarRates = () => {
    if (!canEdit) return;
    storageService.saveCarRates(carRates);
    toast.success('Auto salvage category rates saved');
  };

  // Quick rate adjustment
  const handleBulkMetalBump = (category: string, delta: number) => {
    if (!canEdit) return;
    const updated = metals.map((m) => {
      if (m.category === category) {
        return { ...m, ratePerLb: Math.max(0.01, Math.round((m.ratePerLb + delta) * 100) / 100) };
      }
      return m;
    });
    setMetals(updated);
    storageService.saveMetals(updated);
    toast.success(`Adjusted ${category} rates by ${delta > 0 ? '+' : ''}$${delta.toFixed(2)}/lb`);
  };

  // Save new Cat Code
  const openAddCat = () => {
    setEditingCatId(null);
    setNewCode('');
    setNewMake('Ford');
    setNewCategory('Domestic Large');
    setNewPtGrams(2.5);
    setNewPdGrams(1.8);
    setNewRhGrams(0.3);
    setNewVal(180);
    setAddCatModalOpen(true);
  };

  const openEditCat = (cat: CatalyticConverterCode) => {
    setEditingCatId(cat.id);
    setNewCode(cat.code);
    setNewMake(cat.make);
    setNewCategory(cat.category);
    setNewPtGrams(cat.ptGrams);
    setNewPdGrams(cat.pdGrams);
    setNewRhGrams(cat.rhGrams);
    setNewVal(cat.avgMarketValue);
    setAddCatModalOpen(true);
  };

  const handleSaveCatCode = () => {
    if (!canEdit) return;
    const code = newCode.toUpperCase().trim();
    if (!code) {
      toast.error("OEM Serial Code is required");
      return;
    }
    if ([newPtGrams, newPdGrams, newRhGrams, newVal].some((value) => !Number.isFinite(value) || value < 0)) {
      toast.error('Assay grams and payout must be zero or greater');
      return;
    }
    const existing = storageService.getCatCodes();
    if (existing.some((entry) => entry.id !== editingCatId && entry.code.toUpperCase() === code)) {
      toast.error(`Converter code ${code} is already on the list`);
      return;
    }
    const saved: CatalyticConverterCode = {
      id: editingCatId ?? `cat-${Date.now()}`,
      code,
      make: newMake.trim() || 'Unknown',
      category: newCategory,
      ptGrams: newPtGrams,
      pdGrams: newPdGrams,
      rhGrams: newRhGrams,
      avgMarketValue: Math.round(newVal * 100) / 100,
      notes: editingCatId ? existing.find((entry) => entry.id === editingCatId)?.notes : 'Added from Cat Pricing',
      photoUrl: editingCatId ? existing.find((entry) => entry.id === editingCatId)?.photoUrl : undefined,
    };
    const updated = editingCatId
      ? existing.map((entry) => (entry.id === editingCatId ? saved : entry))
      : [saved, ...existing];
    storageService.saveCatCodes(updated);
    setCatCodes(updated);
    setAddCatModalOpen(false);
    setEditingCatId(null);
    toast.success(editingCatId ? `Updated converter code ${saved.code}` : `Added converter code ${saved.code}`);
    setNewCode('');
  };

  const handleDeleteCatCode = () => {
    if (!canEdit || !catDeleteTarget) return;
    const updated = storageService.getCatCodes().filter((entry) => entry.id !== catDeleteTarget.id);
    storageService.saveCatCodes(updated);
    setCatCodes(updated);
    toast.success(`Removed converter code ${catDeleteTarget.code}`);
    setCatDeleteTarget(null);
  };

  // Merge any common industry codes missing from the registry
  const handleSyncCommonCodes = () => {
    if (!canEdit) return;
    const added = storageService.mergeCommonCatCodes();
    setCatCodes(storageService.getCatCodes());
    if (added > 0) {
      toast.success(`Loaded ${added} common OEM converter codes`, {
        description: 'Any codes you added yourself were kept — only missing ones were merged in.',
      });
    } else {
      toast.info('All common OEM codes are already in your registry');
    }
  };

  const filteredCatCodes = catCodes.filter(
    (c) =>
      c.code.toLowerCase().includes(catSearch.toLowerCase()) ||
      c.make.toLowerCase().includes(catSearch.toLowerCase()) ||
      c.category.toLowerCase().includes(catSearch.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {!embedded && <Navbar />}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        
        <div className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-xl sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              {section === 'parts' ? <Car className="h-6 w-6 text-emerald-400" /> : section === 'cats' ? <Sparkles className="h-6 w-6 text-purple-400" /> : <Scale className="h-6 w-6 text-emerald-400" />}
              <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                {section === 'parts' ? 'Part Pricing' : section === 'cats' ? 'Cat Pricing' : 'Scrap Pricing'}
              </h2>
            </div>
            <p className="mt-1 max-w-3xl text-sm text-slate-300">
              {section === 'parts'
                ? 'Published parts prices for the counter and the yard. The public guide uses this same list.'
                : section === 'cats'
                  ? 'Catalytic converter codes and the yard’s estimated payout. This is the yard list, not a live metal market.'
                  : 'Scrap metal buy prices and vehicle scrap rates. The scale uses these same numbers.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!canEdit && (
              <p className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-semibold text-slate-200">View only. An administrator can change prices.</p>
            )}
            {canEdit && section === 'scrap' && (
              <Button
                onClick={() => {
                  storageService.resetPricingToDefaults();
                  setMetals(storageService.getMetals());
                  setCarRates(storageService.getCarRates());
                  setCatCodes(storageService.getCatCodes());
                  refreshLayout();
                  toast.info('Price catalog reset to factory default rates');
                }}
                variant="outline"
                className="h-11 rounded-xl border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
              >
                <RotateCcw className="mr-1 h-4 w-4" /> Reset Defaults
              </Button>
            )}
          </div>
        </div>

        {section === 'parts' && (
          <div className="space-y-6">
            <PublishedPartsPrices />
            {canEdit ? <PriceSheetManager /> : null}
          </div>
        )}

        {section === 'scrap' && (
          <div className="space-y-6">
            
            {canEdit && <Card className="bg-slate-900/90 border-slate-800 text-white p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <TrendingUp className="w-4 h-4 text-emerald-400" /> Quick Category Market Adjustments:
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleBulkMetalBump('Non-Ferrous', 0.10)}
                    className="h-8 bg-slate-800 border-slate-700 hover:bg-slate-700 text-emerald-400 text-xs font-mono"
                  >
                    Non-Ferrous +$0.10/lb
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleBulkMetalBump('Non-Ferrous', -0.10)}
                    className="h-8 bg-slate-800 border-slate-700 hover:bg-slate-700 text-red-400 text-xs font-mono"
                  >
                    Non-Ferrous -$0.10/lb
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleBulkMetalBump('Ferrous', 0.01)}
                    className="h-8 bg-slate-800 border-slate-700 hover:bg-slate-700 text-emerald-400 text-xs font-mono"
                  >
                    Steel/Iron +$0.01/lb
                  </Button>
                  <Button
                    onClick={handleSaveMetals}
                    size="sm"
                    className="h-8 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs ml-auto"
                  >
                    <Save className="w-3.5 h-3.5 mr-1" /> Save All Metal Rates
                  </Button>
                </div>
              </div>
            </Card>}

            {/* Metal Rates Table */}
            <Card className="bg-slate-900 border-slate-800 text-white shadow-xl overflow-hidden">
              <CardHeader className="py-4 px-6 bg-slate-950/60 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-bold text-white flex items-center gap-2">
                    <Scale className="w-5 h-5 text-emerald-400" /> Metal Grades You Buy ({metals.length})
                  </CardTitle>
                  <p className="text-xs text-slate-400">
                    Add, edit, pin, group, or rearrange metal grades. Order and groups are shared with every scale and phone.
                  </p>
                </div>
                {canEdit && (
                <Button
                  onClick={openAddMetalModal}
                  className="h-11 shrink-0 rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-500"
                >
                  <Plus className="mr-1 h-4 w-4" /> Add Metal Grade
                </Button>
                )}
              </CardHeader>

              <CardContent className="p-0">
                <MetalPriceList
                  groups={metalGroups}
                  onGroupsChange={persistMetalGroups}
                  onRateChange={handleMetalRateChange}
                  onTogglePopular={handleTogglePopular}
                  onEdit={openEditMetalModal}
                  onDelete={setMetalDeleteTarget}
                  readOnly={!canEdit}
                />
              </CardContent>
            </Card>

            <Card className="bg-slate-900 border-slate-800 text-white shadow-xl">
              <CardHeader className="flex flex-col gap-3 border-b border-slate-800 bg-slate-950/60 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div>
                  <CardTitle className="text-base font-bold text-white">Vehicle scrap rates</CardTitle>
                  <p className="mt-1 text-sm text-slate-300">
                    Per-ton buy rate and bonuses for a catalytic converter, engine, or battery. Paid tickets keep the rate they were written with.
                  </p>
                </div>
                {canEdit && (
                  <Button onClick={handleSaveCarRates} className="h-11 rounded-xl bg-amber-600 font-bold text-white hover:bg-amber-500">
                    <Save className="mr-1 h-4 w-4" /> Save vehicle rates
                  </Button>
                )}
              </CardHeader>
              <CardContent className="grid gap-3 p-4 sm:grid-cols-2">
                {carRates.map((rate) => (
                  <article key={rate.id} className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
                    <h3 className="text-base font-bold text-white">{rate.categoryName}</h3>
                    <p className="mt-1 text-sm text-slate-400">{rate.description}</p>
                    <dl className="mt-4 grid grid-cols-2 gap-3">
                      {([
                        ['Rate per ton', 'ratePerTon', rate.ratePerTon],
                        ['Cat converter bonus', 'flatBonusWithCat', rate.flatBonusWithCat],
                        ['Engine / trans bonus', 'flatBonusWithEngine', rate.flatBonusWithEngine],
                        ['Battery bonus', 'flatBonusWithBattery', rate.flatBonusWithBattery],
                      ] as const).map(([label, field, value]) => (
                        <div key={field}>
                          <dt className="text-xs font-semibold text-slate-400">{label}</dt>
                          {canEdit ? (
                            <Input
                              aria-label={`${rate.categoryName} ${label}`}
                              type="number"
                              inputMode="decimal"
                              value={value}
                              onChange={(event) => handleCarRateChange(rate.id, field, parseFloat(event.target.value) || 0)}
                              className="mt-1 h-11 border-slate-700 bg-slate-900 font-mono text-base font-bold text-emerald-300"
                            />
                          ) : (
                            <dd className="mt-1 text-lg font-black text-emerald-300">{money(value)}</dd>
                          )}
                        </div>
                      ))}
                    </dl>
                  </article>
                ))}
              </CardContent>
            </Card>
          </div>
        )}

        {section === 'cats' && (
          <div className="space-y-6">
            {/* Main Table & Search */}
            <Card className="bg-slate-900 border-slate-800 text-white shadow-xl overflow-hidden">
              <CardHeader className="py-4 px-6 bg-slate-950/60 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-base font-bold text-white flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-purple-400" /> Catalytic Converter OEM Stamped Code Registry ({catCodes.length})
                  </CardTitle>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Search stamped shell numbers to estimate precious metal assay content and statutory market valuation.
                  </p>
                </div>

                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
                  <div className="relative min-w-[16rem] flex-1">
                    <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
                    <Input
                      aria-label="Search converter codes"
                      placeholder="Search code, make, or category"
                      value={catSearch}
                      onChange={(e) => setCatSearch(e.target.value)}
                      className="h-11 border-slate-700 bg-slate-950 pl-10 text-base text-white"
                    />
                  </div>
                  {canEdit && (
                    <>
                      <Button onClick={handleSyncCommonCodes} variant="outline" className="h-11 rounded-xl border-slate-700 bg-slate-800 text-purple-200 hover:bg-slate-700">
                        <ListPlus className="mr-1 h-4 w-4" /> Sync Common Codes
                      </Button>
                      <Button onClick={openAddCat} className="h-11 rounded-xl bg-purple-600 font-semibold text-white hover:bg-purple-500">
                        <Plus className="mr-1 h-4 w-4" /> Add Converter Code
                      </Button>
                    </>
                  )}
                </div>
              </CardHeader>

              <CardContent className="p-0">
                <div className="grid gap-3 p-3 lg:hidden">
                  {filteredCatCodes.map((cat) => (
                    <article key={cat.id} className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="break-all font-mono text-base font-bold text-purple-300">{cat.code}</p>
                          <p className="mt-1 text-sm font-semibold text-white">{cat.make}</p>
                          <p className="text-xs text-slate-400">{cat.category}</p>
                        </div>
                        <p className="text-right text-lg font-black text-emerald-300">{money(cat.avgMarketValue)}</p>
                      </div>
                      <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
                        <div className="rounded-lg bg-slate-900 p-2"><dt className="text-xs text-slate-400">Pt</dt><dd className="font-bold text-purple-200">{cat.ptGrams}g</dd></div>
                        <div className="rounded-lg bg-slate-900 p-2"><dt className="text-xs text-slate-400">Pd</dt><dd className="font-bold text-sky-200">{cat.pdGrams}g</dd></div>
                        <div className="rounded-lg bg-slate-900 p-2"><dt className="text-xs text-slate-400">Rh</dt><dd className="font-bold text-emerald-200">{cat.rhGrams}g</dd></div>
                      </dl>
                      {cat.notes && <p className="mt-2 text-xs text-slate-400">{cat.notes}</p>}
                      {canEdit && (
                        <div className="mt-3 flex gap-2">
                          <Button onClick={() => openEditCat(cat)} variant="outline" className="h-11 flex-1 rounded-xl border-slate-700 bg-slate-900 text-white"><Pencil className="mr-1 h-4 w-4" /> Edit</Button>
                          <Button onClick={() => setCatDeleteTarget(cat)} variant="outline" className="h-11 flex-1 rounded-xl border-red-900 bg-red-950 text-red-200"><Trash2 className="mr-1 h-4 w-4" /> Delete</Button>
                        </div>
                      )}
                    </article>
                  ))}
                  {filteredCatCodes.length === 0 && <p className="px-2 py-8 text-center text-sm text-slate-400">No converter codes match “{catSearch}”.</p>}
                </div>
                <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[880px] text-left text-sm">
                  <thead className="bg-slate-950 text-slate-300">
                    <tr>
                      <th className="p-3">OEM code</th>
                      <th className="p-3">Make</th>
                      <th className="p-3">Category</th>
                      <th className="p-3">Pt</th>
                      <th className="p-3">Pd</th>
                      <th className="p-3">Rh</th>
                      <th className="p-3 text-right">Estimated payout</th>
                      {canEdit && <th className="p-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCatCodes.map((cat) => (
                      <tr key={cat.id} className="border-t border-slate-800">
                        <td className="p-3 font-mono font-bold tracking-wide text-purple-300">{cat.code}</td>
                        <td className="p-3 font-semibold text-white">{cat.make}{cat.notes && <span className="mt-1 block text-xs font-normal text-slate-400">{cat.notes}</span>}</td>
                        <td className="p-3"><Badge variant="outline" className="border-slate-700 text-slate-200">{cat.category}</Badge></td>
                        <td className="p-3 font-bold text-purple-200">{cat.ptGrams}g</td>
                        <td className="p-3 font-bold text-sky-200">{cat.pdGrams}g</td>
                        <td className="p-3 font-bold text-emerald-200">{cat.rhGrams}g</td>
                        <td className="p-3 text-right font-mono text-base font-black text-emerald-300">{money(cat.avgMarketValue)}</td>
                        {canEdit && (
                          <td className="p-3 text-right">
                            <Button onClick={() => openEditCat(cat)} variant="ghost" className="h-11 text-slate-200" aria-label={`Edit ${cat.code}`}><Pencil className="h-4 w-4" /></Button>
                            <Button onClick={() => setCatDeleteTarget(cat)} variant="ghost" className="h-11 text-red-300" aria-label={`Delete ${cat.code}`}><Trash2 className="h-4 w-4" /></Button>
                          </td>
                        )}
                      </tr>
                    ))}
                    {filteredCatCodes.length === 0 && (
                      <tr>
                        <td colSpan={canEdit ? 8 : 7} className="px-3 py-10 text-center text-slate-400">No converter codes match “{catSearch}”.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

      </main>

      {/* Add Converter Code Modal */}
      <Dialog open={addCatModalOpen} onOpenChange={setAddCatModalOpen}>
        <DialogContent className="bg-slate-950 text-slate-100 border-slate-800 sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-purple-400" /> {editingCatId ? 'Update converter code' : 'Add converter code'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-slate-300">Stamped OEM Serial Code *</Label>
              <Input
                value={newCode}
                onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                placeholder="e.g. 4R31-5E212-AA"
                className="bg-slate-900 border-slate-800 text-purple-300 font-mono font-bold text-xs mt-1"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-slate-300">Manufacturer / Make</Label>
                <Input
                  value={newMake}
                  onChange={(e) => setNewMake(e.target.value)}
                  placeholder="e.g. Ford / Lincoln"
                  className="bg-slate-900 border-slate-800 text-white text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-slate-300">Category</Label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as any)}
                  className="w-full h-9 bg-slate-900 border border-slate-800 rounded-md text-xs text-white px-2 mt-1"
                >
                  <option value="Domestic Large">Domestic Large</option>
                  <option value="Foreign Small">Foreign Small</option>
                  <option value="Exotic / High-Grade">Exotic / High-Grade</option>
                  <option value="Aftermarket">Aftermarket</option>
                  <option value="Diesel DPF Filter">Diesel DPF Filter</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label className="text-slate-300">Pt (Grams)</Label>
                <Input
                  type="number"
                  value={newPtGrams}
                  onChange={(e) => setNewPtGrams(parseFloat(e.target.value) || 0)}
                  className="bg-slate-900 border-slate-800 text-purple-300 text-xs mt-1 font-mono"
                />
              </div>

              <div>
                <Label className="text-slate-300">Pd (Grams)</Label>
                <Input
                  type="number"
                  value={newPdGrams}
                  onChange={(e) => setNewPdGrams(parseFloat(e.target.value) || 0)}
                  className="bg-slate-900 border-slate-800 text-sky-300 text-xs mt-1 font-mono"
                />
              </div>

              <div>
                <Label className="text-slate-300">Rh (Grams)</Label>
                <Input
                  type="number"
                  value={newRhGrams}
                  onChange={(e) => setNewRhGrams(parseFloat(e.target.value) || 0)}
                  className="bg-slate-900 border-slate-800 text-emerald-300 text-xs mt-1 font-mono"
                />
              </div>
            </div>

            <div>
              <Label className="text-slate-300">Estimated Market Payout ($)</Label>
              <Input
                type="number"
                value={newVal}
                onChange={(e) => setNewVal(parseFloat(e.target.value) || 0)}
                className="bg-slate-900 border-slate-800 text-emerald-400 font-bold text-xs mt-1 font-mono"
              />
            </div>
          </div>

          <DialogFooter className="pt-2 border-t border-slate-800">
            <Button variant="ghost" onClick={() => setAddCatModalOpen(false)} className="text-slate-400">
              Cancel
            </Button>
            <Button onClick={handleSaveCatCode} className="bg-purple-600 hover:bg-purple-500 text-white font-bold">
              {editingCatId ? 'Save changes' : 'Add code'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={catDeleteTarget !== null} onOpenChange={(open) => !open && setCatDeleteTarget(null)}>
        <AlertDialogContent className="border-slate-800 bg-slate-950 text-slate-100">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-white">
              <Trash2 className="h-5 w-5 text-red-400" /> Remove {catDeleteTarget?.code}?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-slate-400">
              This code leaves the yard price list. Tickets already written keep their recorded amounts.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700">Keep code</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteCatCode} className="bg-red-600 font-bold text-white hover:bg-red-500">Remove code</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Add / Edit Metal Grade Modal */}
      <Dialog open={metalModalOpen} onOpenChange={setMetalModalOpen}>
        <DialogContent className="bg-slate-950 text-slate-100 border-slate-800 sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-white flex items-center gap-2">
              <Scale className="w-5 h-5 text-emerald-400" />
              {editingMetalId ? `Edit Metal Grade` : 'Add Metal Grade You Buy'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-slate-300">Grade Name *</Label>
                <Input
                  value={metalForm.name}
                  onChange={(e) => setMetalForm({ ...metalForm, name: e.target.value })}
                  placeholder="e.g. Bare Bright Copper"
                  className="bg-slate-900 border-slate-800 text-white font-bold text-xs mt-1"
                />
              </div>

              <div>
                <Label className="text-slate-300">Yard Code *</Label>
                <Input
                  value={metalForm.code}
                  onChange={(e) => setMetalForm({ ...metalForm, code: e.target.value.toUpperCase() })}
                  placeholder="e.g. CU-BRIGHT"
                  className="bg-slate-900 border-slate-800 text-emerald-400 font-mono text-xs mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-slate-300">Category</Label>
                <Select
                  value={metalForm.category}
                  onValueChange={(value) => setMetalForm({ ...metalForm, category: value as MetalGrade['category'] })}
                >
                  <SelectTrigger className="bg-slate-900 border-slate-800 text-white text-xs mt-1 h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-slate-900 border-slate-800 text-white">
                    {METAL_CATEGORIES.map((category) => (
                      <SelectItem key={category} value={category}>{category}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-slate-300">Rate ($ / LB) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={metalForm.ratePerLb}
                  onChange={(e) => setMetalForm({ ...metalForm, ratePerLb: parseFloat(e.target.value) || 0 })}
                  className="bg-slate-900 border-slate-800 text-emerald-400 font-mono font-bold text-xs mt-1"
                />
              </div>
            </div>

            <div>
              <Label className="text-slate-300">Description</Label>
              <Input
                value={metalForm.description}
                onChange={(e) => setMetalForm({ ...metalForm, description: e.target.value })}
                placeholder="What you accept for this grade (shown on intake)"
                className="bg-slate-900 border-slate-800 text-white text-xs mt-1"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <Star className={`w-4 h-4 ${metalForm.isPopular ? 'text-amber-400 fill-amber-400' : 'text-slate-500'}`} />
                <div>
                  <p className="text-white font-bold">Popular quick-pick grade</p>
                  <p className="text-[10px] text-slate-400">Pins this grade to the large buttons on intake stations</p>
                </div>
              </div>
              <Switch
                checked={metalForm.isPopular}
                onCheckedChange={(checked) => setMetalForm({ ...metalForm, isPopular: checked })}
              />
            </div>
          </div>

          <DialogFooter className="pt-2 border-t border-slate-800">
            <Button variant="ghost" onClick={() => setMetalModalOpen(false)} className="text-slate-400">
              Cancel
            </Button>
            <Button onClick={handleSaveMetalGrade} className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold">
              {editingMetalId ? 'Save Changes' : 'Add Metal Grade'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Metal Grade Confirmation */}
      <AlertDialog open={metalDeleteTarget !== null} onOpenChange={(open) => !open && setMetalDeleteTarget(null)}>
        <AlertDialogContent className="bg-slate-950 text-slate-100 border-slate-800">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-white">
              <Trash2 className="w-5 h-5 text-red-400" /> Remove {metalDeleteTarget?.name}?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-slate-400">
              This grade will no longer be offered on intake stations or the pricing sheet. Existing tickets keep
              their recorded grade and rate, so past payouts are unaffected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700">
              Keep Grade
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteMetalGrade}
              className="bg-red-600 hover:bg-red-500 text-white font-bold"
            >
              Remove Grade
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
