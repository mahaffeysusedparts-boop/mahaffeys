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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ListPlus, Plus, Search, Sparkles } from "lucide-react";

const SORTS: { value: CatCodeSort; label: string }[] = [
  { value: "code", label: "Code order" },
  { value: "make-asc", label: "Make (A–Z)" },
  { value: "make-desc", label: "Make (Z–A)" },
  { value: "price-desc", label: "Price (High–Low)" },
  { value: "price-asc", label: "Price (Low–High)" },
];

const selectClass = "h-9 rounded-md border border-slate-800 bg-slate-950 px-2 text-xs text-white";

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
  const frame = size === "thumb"
    ? "h-14 w-14"
    : "h-72 w-full";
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

const CatCodeRow = memo(function CatCodeRow({
  cat,
  onOpen,
  onEdit,
}: {
  cat: CatalyticConverterCode;
  onOpen: (cat: CatalyticConverterCode) => void;
  onEdit: (cat: CatalyticConverterCode) => void;
}) {
  return (
    <TableRow className="border-slate-800 hover:bg-slate-800/40 text-xs">
      <TableCell className="w-16">
        <button
          type="button"
          onClick={() => onOpen(cat)}
          aria-label={`View converter ${cat.code}`}
          className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-md border border-slate-700 p-0"
        >
          <CatCodePhoto code={cat} size="thumb" />
        </button>
      </TableCell>
      <TableCell className="font-bold text-purple-300 font-mono tracking-wider">{cat.code}</TableCell>
      <TableCell className="font-sans font-semibold text-white">
        {cat.make}
        {cat.notes && <span className="block text-[10px] font-normal text-slate-400">{cat.notes}</span>}
      </TableCell>
      <TableCell className="font-sans">
        <Badge variant="outline" className="border-slate-700 text-slate-300 text-[10px]">{cat.category}</Badge>
      </TableCell>
      <TableCell className="text-purple-300 font-bold font-mono">{cat.ptGrams}g</TableCell>
      <TableCell className="text-sky-300 font-bold font-mono">{cat.pdGrams}g</TableCell>
      <TableCell className="text-emerald-300 font-bold font-mono">{cat.rhGrams}g</TableCell>
      <TableCell className="text-right font-extrabold text-emerald-400 font-mono text-sm">
        ${cat.avgMarketValue.toFixed(2)}
      </TableCell>
      <TableCell className="text-right">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => onEdit(cat)}
          aria-label={`Edit converter ${cat.code}`}
          className="h-8 border-slate-700 bg-slate-900 px-2 text-[11px] text-slate-200 hover:bg-slate-800"
        >
          Edit
        </Button>
      </TableCell>
    </TableRow>
  );
});

export function CatCodeRegistry({
  codes,
  onAdd,
  onSync,
  onEdit,
}: {
  codes: CatalyticConverterCode[];
  onAdd: () => void;
  onSync: () => void;
  onEdit: (code: CatalyticConverterCode) => void;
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
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              onClick={onSync}
              variant="outline"
              className="bg-slate-800 border-slate-700 text-purple-300 hover:bg-slate-700 hover:text-purple-200 font-semibold text-xs gap-1.5"
            >
              <ListPlus className="w-4 h-4" /> Sync Common Codes
            </Button>
            <Button
              type="button"
              onClick={onAdd}
              className="bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs gap-1.5"
            >
              <Plus className="w-4 h-4" /> Add Converter Code
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[14rem] flex-1">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-500" />
            <Input
              aria-label="Search converter codes"
              placeholder="Search code, make, or notes..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              autoComplete="off"
              className="bg-slate-950 border-slate-800 text-xs pl-8 h-9"
            />
          </div>
          <select
            aria-label="Filter by make"
            value={make}
            onChange={(event) => setMake(event.target.value)}
            className={`${selectClass} max-w-full`}
          >
            <option value="all">All Makes ({codes.length.toLocaleString("en-US")})</option>
            {makes.map((option) => (
              <option key={option.make} value={option.make}>
                {option.make} ({option.count.toLocaleString("en-US")})
              </option>
            ))}
          </select>
          <select
            aria-label="Sort converters"
            value={sort}
            onChange={(event) => setSort(event.target.value as CatCodeSort)}
            className={selectClass}
          >
            {SORTS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
      </CardHeader>

      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-950">
              <TableRow className="border-slate-800 text-xs">
                <TableHead className="text-slate-400 w-16">Photo</TableHead>
                <TableHead className="text-slate-400">OEM Serial Code</TableHead>
                <TableHead className="text-slate-400">Make / Brand</TableHead>
                <TableHead className="text-slate-400">Converter Category</TableHead>
                <TableHead className="text-slate-400">Pt (Platinum)</TableHead>
                <TableHead className="text-slate-400">Pd (Palladium)</TableHead>
                <TableHead className="text-slate-400">Rh (Rhodium)</TableHead>
                <TableHead className="text-slate-400 text-right">Est. Market Value ($)</TableHead>
                <TableHead className="text-slate-400 text-right">Edit</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {view.items.map((cat) => (
                <CatCodeRow key={cat.id} cat={cat} onOpen={openPreview} onEdit={onEdit} />
              ))}
              {view.total === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="text-center text-slate-500 text-xs py-10">
                    No converter codes match this search. Tap &quot;Sync Common Codes&quot; to load the industry list.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-4 py-3 text-xs text-slate-300">
          <p>
            {view.total === 0
              ? "Showing 0 converters"
              : `Showing ${view.start.toLocaleString("en-US")}–${view.end.toLocaleString("en-US")} of ${view.total.toLocaleString("en-US")}`}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" className="h-8 border-slate-700 bg-slate-950 text-xs" disabled={view.page <= 1} onClick={() => setPage(1)}>
              First
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-8 border-slate-700 bg-slate-950 text-xs" disabled={view.page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>
              Previous
            </Button>
            <label className="flex items-center gap-1.5">
              Page
              <select
                aria-label="Converter page"
                value={view.page}
                onChange={(event) => setPage(Number(event.target.value))}
                className={selectClass}
              >
                {Array.from({ length: view.pageCount }, (_, index) => (
                  <option key={index + 1} value={index + 1}>{index + 1}</option>
                ))}
              </select>
              of {view.pageCount.toLocaleString("en-US")}
            </label>
            <Button type="button" size="sm" variant="outline" className="h-8 border-slate-700 bg-slate-950 text-xs" disabled={view.page >= view.pageCount} onClick={() => setPage((current) => current + 1)}>
              Next
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-8 border-slate-700 bg-slate-950 text-xs" disabled={view.page >= view.pageCount} onClick={() => setPage(view.pageCount)}>
              Last
            </Button>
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
                  <dd className="font-mono font-bold text-emerald-400">${preview.avgMarketValue.toFixed(2)}</dd>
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
