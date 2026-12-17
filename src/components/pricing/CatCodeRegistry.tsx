import { memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import type { CatalyticConverterCode } from "@/types/scrap";
import {
  CAT_CODE_PAGE_SIZE,
  type CatCodeSort,
  catMakeOptions,
  converterImageSrc,
  filterAndSortCatCodes,
  paginateCatCodes,
} from "@/utils/catCodeLookup";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ListPlus, Pencil, Plus, Search, Sparkles, Trash2 } from "lucide-react";

const SORTS: { value: CatCodeSort; label: string }[] = [
  { value: "code", label: "Code order" },
  { value: "make-asc", label: "Make (A–Z)" },
  { value: "make-desc", label: "Make (Z–A)" },
  { value: "price-desc", label: "Price (High–Low)" },
  { value: "price-asc", label: "Price (Low–High)" },
];

const selectClass = "h-11 rounded-xl border border-slate-700 bg-slate-950 px-3 text-base text-white";

function money(value: number) {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

function CatCodePhoto({
  code,
  size,
}: {
  code: CatalyticConverterCode;
  size: "thumb" | "preview";
}) {
  const src = converterImageSrc(code);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  const showImage = Boolean(src) && !failed;
  const frame = size === "thumb" ? "h-14 w-14" : "h-72 w-full";
  return (
    <span className={`flex ${frame} shrink-0 items-center justify-center overflow-hidden bg-slate-950`}>
      {showImage ? (
        <img
          src={src}
          alt={size === "preview" ? `${code.code} converter photo` : ""}
          width={size === "thumb" ? 56 : 640}
          height={size === "thumb" ? 56 : 288}
          loading={size === "thumb" ? "lazy" : "eager"}
          decoding="async"
          draggable={false}
          className={size === "thumb" ? "h-14 w-14 object-cover" : "h-72 w-full object-contain"}
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="text-[11px] font-bold tracking-wide text-slate-400">N/A</span>
      )}
    </span>
  );
}

function PhotoButton({ code, onOpen }: { code: CatalyticConverterCode; onOpen: (code: CatalyticConverterCode) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(code)}
      data-code={code.code}
      aria-label={`View ${code.make} converter photo`}
      className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-700 p-0"
    >
      <CatCodePhoto code={code} size="thumb" />
    </button>
  );
}

const CatCodeCard = memo(function CatCodeCard({
  cat,
  canEdit,
  onOpen,
  onEdit,
  onDelete,
}: {
  cat: CatalyticConverterCode;
  canEdit: boolean;
  onOpen: (cat: CatalyticConverterCode) => void;
  onEdit: (cat: CatalyticConverterCode) => void;
  onDelete?: (cat: CatalyticConverterCode) => void;
}) {
  return (
    <article className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
      <div className="flex items-start gap-3">
        <PhotoButton code={cat} onOpen={onOpen} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="break-all font-mono text-base font-bold text-purple-300">{cat.code}</p>
              <p className="mt-1 text-sm font-semibold text-white">{cat.make}</p>
              <p className="text-xs text-slate-400">{cat.category}</p>
            </div>
            <p className="text-right text-lg font-black text-emerald-300">{money(cat.avgMarketValue)}</p>
          </div>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-lg bg-slate-900 p-2"><dt className="text-xs text-slate-400">Pt</dt><dd className="font-bold text-purple-200">{cat.ptGrams}g</dd></div>
        <div className="rounded-lg bg-slate-900 p-2"><dt className="text-xs text-slate-400">Pd</dt><dd className="font-bold text-sky-200">{cat.pdGrams}g</dd></div>
        <div className="rounded-lg bg-slate-900 p-2"><dt className="text-xs text-slate-400">Rh</dt><dd className="font-bold text-emerald-200">{cat.rhGrams}g</dd></div>
      </dl>
      {cat.notes && <p className="mt-2 text-xs text-slate-400">{cat.notes}</p>}
      {canEdit && (
        <div className="mt-3 flex gap-2">
          <Button type="button" onClick={() => onEdit(cat)} variant="outline" aria-label={`Edit ${cat.code}`} className="h-11 flex-1 rounded-xl border-slate-700 bg-slate-900 text-white"><Pencil className="mr-1 h-4 w-4" /> Edit</Button>
          {onDelete && <Button type="button" onClick={() => onDelete(cat)} variant="outline" aria-label={`Delete ${cat.code}`} className="h-11 flex-1 rounded-xl border-red-900 bg-red-950 text-red-200"><Trash2 className="mr-1 h-4 w-4" /> Delete</Button>}
        </div>
      )}
    </article>
  );
});

const CatCodeRow = memo(function CatCodeRow({
  cat,
  canEdit,
  onOpen,
  onEdit,
  onDelete,
}: {
  cat: CatalyticConverterCode;
  canEdit: boolean;
  onOpen: (cat: CatalyticConverterCode) => void;
  onEdit: (cat: CatalyticConverterCode) => void;
  onDelete?: (cat: CatalyticConverterCode) => void;
}) {
  return (
    <tr className="border-t border-slate-800">
      <td className="p-3"><PhotoButton code={cat} onOpen={onOpen} /></td>
      <td className="p-3 font-mono font-bold tracking-wide text-purple-300">{cat.code}</td>
      <td className="p-3 font-semibold text-white">{cat.make}{cat.notes && <span className="mt-1 block text-xs font-normal text-slate-400">{cat.notes}</span>}</td>
      <td className="p-3"><Badge variant="outline" className="border-slate-700 text-slate-200">{cat.category}</Badge></td>
      <td className="p-3 font-bold text-purple-200">{cat.ptGrams}g</td>
      <td className="p-3 font-bold text-sky-200">{cat.pdGrams}g</td>
      <td className="p-3 font-bold text-emerald-200">{cat.rhGrams}g</td>
      <td className="p-3 text-right font-mono text-base font-black text-emerald-300">{money(cat.avgMarketValue)}</td>
      {canEdit && (
        <td className="p-3 text-right">
          <Button type="button" onClick={() => onEdit(cat)} variant="ghost" className="h-11 text-slate-200" aria-label={`Edit ${cat.code}`}><Pencil className="h-4 w-4" /></Button>
          {onDelete && <Button type="button" onClick={() => onDelete(cat)} variant="ghost" className="h-11 text-red-300" aria-label={`Delete ${cat.code}`}><Trash2 className="h-4 w-4" /></Button>}
        </td>
      )}
    </tr>
  );
});

export function CatCodeRegistry({
  codes,
  canEdit = true,
  onAdd,
  onSync,
  onEdit,
  onDelete,
}: {
  codes: CatalyticConverterCode[];
  canEdit?: boolean;
  onAdd: () => void;
  onSync: () => void;
  onEdit: (code: CatalyticConverterCode) => void;
  onDelete?: (code: CatalyticConverterCode) => void;
}) {
  const [search, setSearch] = useState("");
  const [make, setMake] = useState("all");
  const [sort, setSort] = useState<CatCodeSort>("code");
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<CatalyticConverterCode | null>(null);
  const deferredSearch = useDeferredValue(search);
  const makes = useMemo(() => catMakeOptions(codes), [codes]);
  const filtered = useMemo(
    () => filterAndSortCatCodes(codes, { search: deferredSearch, make, sort }),
    [codes, deferredSearch, make, sort],
  );
  const view = useMemo(() => paginateCatCodes(filtered, page, CAT_CODE_PAGE_SIZE), [filtered, page]);
  const openPreview = useCallback((code: CatalyticConverterCode) => setPreview(code), []);
  const columnCount = canEdit ? 9 : 8;

  useEffect(() => {
    setPage(1);
  }, [deferredSearch, make, sort]);

  useEffect(() => {
    if (page > view.pageCount) setPage(view.pageCount);
  }, [page, view.pageCount]);

  return (
    <Card className="bg-slate-900 border-slate-800 text-white shadow-xl overflow-hidden">
      <CardHeader className="py-4 px-6 bg-slate-950/60 border-b border-slate-800 flex flex-col gap-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-purple-400" /> Catalytic Converter OEM Stamped Code Registry ({codes.length.toLocaleString("en-US")})
            </CardTitle>
            <p className="text-xs text-slate-400 mt-0.5">
              Search stamped shell numbers, filter by make, and open a photo to price the converter.
            </p>
          </div>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" onClick={onSync} variant="outline" className="h-11 rounded-xl border-slate-700 bg-slate-800 text-purple-200 hover:bg-slate-700">
                <ListPlus className="mr-1 h-4 w-4" /> Sync Common Codes
              </Button>
              <Button type="button" onClick={onAdd} className="h-11 rounded-xl bg-purple-600 font-semibold text-white hover:bg-purple-500">
                <Plus className="mr-1 h-4 w-4" /> Add Converter Code
              </Button>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative min-w-[16rem] flex-1">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
            <Input
              aria-label="Search converter codes"
              placeholder="Search code, make, or notes"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              autoComplete="off"
              className="h-11 border-slate-700 bg-slate-950 pl-10 text-base text-white"
            />
          </div>
          <select aria-label="Filter by make" value={make} onChange={(event) => setMake(event.target.value)} className={`${selectClass} max-w-full`}>
            <option value="all">All Makes ({codes.length.toLocaleString("en-US")})</option>
            {makes.map((option) => (
              <option key={option.make} value={option.make}>{option.make} ({option.count.toLocaleString("en-US")})</option>
            ))}
          </select>
          <select aria-label="Sort converters" value={sort} onChange={(event) => setSort(event.target.value as CatCodeSort)} className={selectClass}>
            {SORTS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div data-cat-cards className="grid gap-3 p-3 lg:hidden">
          {view.items.map((cat) => (
            <CatCodeCard key={cat.id} cat={cat} canEdit={canEdit} onOpen={openPreview} onEdit={onEdit} onDelete={onDelete} />
          ))}
          {view.total === 0 && <p className="px-2 py-8 text-center text-sm text-slate-400">No converter codes match this search.</p>}
        </div>
        <div data-cat-table className="hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="bg-slate-950 text-slate-300">
              <tr>
                <th className="p-3">Photo</th>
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
              {view.items.map((cat) => (
                <CatCodeRow key={cat.id} cat={cat} canEdit={canEdit} onOpen={openPreview} onEdit={onEdit} onDelete={onDelete} />
              ))}
              {view.total === 0 && (
                <tr>
                  <td colSpan={columnCount} className="px-3 py-10 text-center text-slate-400">No converter codes match this search.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-4 py-3 text-sm text-slate-300">
          <p>
            {view.total === 0
              ? "Showing 0 converters"
              : `Showing ${view.start.toLocaleString("en-US")}–${view.end.toLocaleString("en-US")} of ${view.total.toLocaleString("en-US")}`}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" className="h-11 border-slate-700 bg-slate-950" disabled={view.page <= 1} onClick={() => setPage(1)}>First</Button>
            <Button type="button" size="sm" variant="outline" className="h-11 border-slate-700 bg-slate-950" disabled={view.page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</Button>
            <label className="flex items-center gap-1.5">
              Page
              <select aria-label="Converter page" value={view.page} onChange={(event) => setPage(Number(event.target.value))} className={selectClass}>
                {Array.from({ length: view.pageCount }, (_, index) => (
                  <option key={index + 1} value={index + 1}>{index + 1}</option>
                ))}
              </select>
              of {view.pageCount.toLocaleString("en-US")}
            </label>
            <Button type="button" size="sm" variant="outline" className="h-11 border-slate-700 bg-slate-950" disabled={view.page >= view.pageCount} onClick={() => setPage((current) => current + 1)}>Next</Button>
            <Button type="button" size="sm" variant="outline" className="h-11 border-slate-700 bg-slate-950" disabled={view.page >= view.pageCount} onClick={() => setPage(view.pageCount)}>Last</Button>
          </div>
        </div>
      </CardContent>
      <Dialog open={preview !== null} onOpenChange={(open) => { if (!open) setPreview(null); }}>
        <DialogContent className="bg-slate-950 text-slate-100 border-slate-800 sm:max-w-xl">
          {preview && (
            <>
              <DialogHeader>
                <DialogTitle className="text-base font-bold text-white font-mono tracking-wide">{preview.code}</DialogTitle>
              </DialogHeader>
              <div className="overflow-hidden rounded-xl border border-slate-800">
                <CatCodePhoto code={preview} size="preview" />
              </div>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-slate-500">Make</dt>
                  <dd className="font-semibold text-white">{preview.make}</dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-slate-500">Price</dt>
                  <dd className="font-mono font-bold text-emerald-400">{money(preview.avgMarketValue)}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[11px] uppercase tracking-wide text-slate-500">Notes</dt>
                  <dd className="text-slate-200">{preview.notes?.trim() || "No notes"}</dd>
                </div>
              </dl>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
