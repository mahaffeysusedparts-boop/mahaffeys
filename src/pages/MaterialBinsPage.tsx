import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Package, Plus, Printer, QrCode } from 'lucide-react';
import { toast } from 'sonner';
import { Navbar } from '@/components/layout/Navbar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { materialBinService } from '@/services/materialBinService';
import {
  binPagePath,
  formatBinLbs,
  formatBinTons,
  groupBinsByMaterial,
  type MaterialBinMaterial,
  type MaterialBinRecord,
} from '@/utils/materialBins';

const emptyForm = { name: '', materialId: '', location: '', notes: '' };

export default function MaterialBinsPage() {
  const { isAdmin } = useAuth();
  const [bins, setBins] = useState<MaterialBinRecord[]>([]);
  const [materials, setMaterials] = useState<MaterialBinMaterial[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MaterialBinRecord | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const load = async (archived = showArchived) => {
    setLoading(true);
    try {
      const [list, catalog] = await Promise.all([
        materialBinService.list(archived),
        materialBinService.materials(),
      ]);
      setBins(list.bins);
      setMaterials(catalog.materials);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load bins');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(showArchived); }, [showArchived]);

  const groups = useMemo(() => groupBinsByMaterial(bins.filter((bin) => showArchived || !bin.archivedAt)), [bins, showArchived]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptyForm, materialId: materials[0]?.id ?? '' });
    setFormOpen(true);
  };

  const openEdit = (bin: MaterialBinRecord) => {
    setEditing(bin);
    setForm({ name: bin.name, materialId: bin.materialId, location: bin.location ?? '', notes: bin.notes ?? '' });
    setFormOpen(true);
  };

  const save = async () => {
    if (!form.name.trim() || !form.materialId) {
      toast.error('Bin name and material are required');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await materialBinService.update(editing.code, form);
        toast.success('Bin updated. The printed QR code still works.');
      } else {
        const created = await materialBinService.create(form);
        toast.success(`${created.name} is ready to label`);
      }
      setFormOpen(false);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the bin');
    } finally {
      setSaving(false);
    }
  };

  const archive = async (bin: MaterialBinRecord, archived: boolean) => {
    try {
      await materialBinService.archive(bin.code, archived);
      toast.success(archived ? `${bin.name} archived` : `${bin.name} restored`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update the bin');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight">
              <Package className="h-7 w-7 text-emerald-400" />
              Material bins
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Current weight in each labeled bin. Scan a bin QR code to add, remove, or set the balance.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" className="rounded-xl border-slate-700 bg-slate-900">
              <Link to="/bins/print"><Printer className="mr-2 h-4 w-4" />Print all labels</Link>
            </Button>
            {isAdmin && (
              <Button onClick={openCreate} className="rounded-xl bg-emerald-600 font-bold hover:bg-emerald-500">
                <Plus className="mr-2 h-4 w-4" />New bin
              </Button>
            )}
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
          Show archived bins
        </label>

        {loading ? <p className="text-slate-400">Loading bins…</p> : null}
        {!loading && groups.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-slate-400">
            {isAdmin ? 'No bins yet. Create a bin, print its label, and stick it on the pile.' : 'No bins have been set up yet.'}
          </div>
        ) : null}

        <div className="space-y-5">
          {groups.map((group) => (
            <section key={group.materialId} className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-xl font-black text-white">{group.materialName}</h2>
                  <p className="text-sm text-slate-400">{group.bins.length} bin{group.bins.length === 1 ? '' : 's'}</p>
                </div>
                <p className="font-mono text-lg font-bold text-emerald-300">
                  {formatBinLbs(group.totalLbs)} lb · {formatBinTons(group.totalLbs)} tons
                </p>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {group.bins.map((bin) => (
                  <article key={bin.id} className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <Link to={binPagePath(bin.code)} className="text-lg font-bold text-white hover:text-emerald-300">{bin.name}</Link>
                        <p className="text-xs text-slate-500">{bin.location || 'No location'} · {bin.code}</p>
                      </div>
                      {bin.archivedAt ? <Badge variant="outline" className="border-amber-700 text-amber-300">Archived</Badge> : null}
                    </div>
                    <p className="mt-3 font-mono text-2xl font-black">{formatBinLbs(bin.currentLbs)} lb</p>
                    <p className="text-xs text-slate-400">{formatBinTons(bin.currentLbs)} tons</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button asChild size="sm" className="rounded-xl bg-emerald-700 hover:bg-emerald-600">
                        <Link to={binPagePath(bin.code)}><QrCode className="mr-1 h-4 w-4" />Open bin</Link>
                      </Button>
                      <Button asChild size="sm" variant="outline" className="rounded-xl border-slate-700">
                        <Link to={`/bins/print?code=${encodeURIComponent(bin.code)}`}><Printer className="mr-1 h-4 w-4" />Print label</Link>
                      </Button>
                      {isAdmin && !bin.archivedAt ? (
                        <Button size="sm" variant="outline" className="rounded-xl border-slate-700" onClick={() => openEdit(bin)}>Edit</Button>
                      ) : null}
                      {isAdmin ? (
                        <Button size="sm" variant="outline" className="rounded-xl border-slate-700" onClick={() => void archive(bin, !bin.archivedAt)}>
                          <Archive className="mr-1 h-4 w-4" />{bin.archivedAt ? 'Restore' : 'Archive'}
                        </Button>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="rounded-2xl border-slate-800 bg-slate-950 text-white">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit bin' : 'New material bin'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="bin-name">Bin name</Label>
              <Input id="bin-name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Copper #1 bin A" className="mt-1 bg-slate-900" />
            </div>
            <div>
              <Label htmlFor="bin-material">Material</Label>
              <select
                id="bin-material"
                value={form.materialId}
                onChange={(event) => setForm({ ...form, materialId: event.target.value })}
                className="mt-1 h-10 w-full rounded-md border border-slate-700 bg-slate-900 px-3 text-sm"
              >
                <option value="">Pick a material</option>
                {materials.map((material) => (
                  <option key={material.id} value={material.id}>{material.name}</option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="bin-location">Location (optional)</Label>
              <Input id="bin-location" value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} className="mt-1 bg-slate-900" />
            </div>
            <div>
              <Label htmlFor="bin-notes">Notes (optional)</Label>
              <Textarea id="bin-notes" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} className="mt-1 bg-slate-900" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button onClick={() => void save()} disabled={saving}>{saving ? 'Saving…' : 'Save bin'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
