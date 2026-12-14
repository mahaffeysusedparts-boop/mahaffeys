import { Button } from '@/components/ui/button';
import { BinPresetBoard } from '@/components/bin-inspection/BinPresetBoard';
import { useEditableBinCatalog } from '@/hooks/useEditableBinCatalog';

export function BinDeductionSettings() {
  const presets = useEditableBinCatalog();
  const catalog = presets.catalog;
  return (
    <section className="space-y-4 rounded-3xl border border-teal-700 bg-slate-900 p-4 text-slate-100 sm:p-6">
      <h2 className="text-xl font-extrabold text-teal-300">Bin deduction presets</h2>
      <p className="text-sm leading-relaxed text-slate-300">
        These are the bins, barrels, and other items taken off the net weight. The starter weights are estimates for a Carolinas scrapyard, not a scale reading.
        Tap a number to change it, or use the plus and minus buttons. You can rename, reorder, add, and remove presets here.
        The list is saved with the yard data and shared by the scale computer, iPad, and phones. Finished and paid tickets keep the deduction they were saved with.
      </p>
      {presets.query.isPending && <p>Loading presets…</p>}
      {presets.query.isError && <p role="alert">Could not load presets. <Button type="button" className="ml-2 h-11 rounded-xl" onClick={() => presets.query.refetch()}>Retry</Button></p>}
      {catalog?.items && <>
        <p className="text-sm">Catalog revision {presets.query.data?.revision ?? catalog.revision}</p>
        <BinPresetBoard tone="dark" catalog={catalog} onCatalogChange={presets.update} />
        <div className="flex flex-wrap gap-3 pb-16 xl:pb-0">
          <Button type="button" className="h-14 rounded-xl bg-teal-600 px-5 text-base hover:bg-teal-500" disabled={presets.saving} onClick={() => void presets.flush().catch(() => undefined)}>Save preset list</Button>
          <Button type="button" variant="outline" className="h-14 rounded-xl px-5 text-base" disabled={presets.saving} onClick={presets.reload}>Reload preset list</Button>
        </div>
      </>}
      {presets.message && <p role="status" className="text-amber-200">{presets.message}</p>}
    </section>
  );
}
