import type { CatalyticConverterCode } from "@/types/scrap";

/** Rows rendered at once. The full catalog stays in memory; the DOM does not. */
export const CAT_CODE_PAGE_SIZE = 50;

export type CatCodeSort = "code" | "make-asc" | "make-desc" | "price-desc" | "price-asc";

const BARE_IMAGE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.(webp|png|jpe?g)$/i;

export interface CatCodeQuery {
  search: string;
  make: string;
  sort: CatCodeSort;
}

export interface CatMakeOption {
  make: string;
  count: number;
}

/**
 * Photo shown for a converter. `imageUrl` wins. Older rows may only have
 * `photoUrl`. Blank values and unsafe URLs render as N/A.
 */
export function converterImageSrc(code: { imageUrl?: string | null; photoUrl?: string | null }): string | undefined {
  const raw = (code.imageUrl ?? "").trim() || (code.photoUrl ?? "").trim();
  if (!raw || raw.includes("\\") || raw.includes("\0")) return undefined;
  if (/^https?:\/\//i.test(raw) || raw.startsWith("/")) {
    try {
      const parsed = new URL(raw, "http://localhost");
      const path = parsed.pathname;
      if (path.startsWith("/api/cat-images/")) {
        const name = path.slice("/api/cat-images/".length);
        if (!BARE_IMAGE_NAME.test(name) || name.includes("..") || name.includes("/")) return undefined;
        return `/api/cat-images/${name}`;
      }
      if (path.startsWith("/api/uploads/") && !path.includes("..")) return `${path}${parsed.search}`;
    } catch {
      return undefined;
    }
    return undefined;
  }
  if (!BARE_IMAGE_NAME.test(raw) || raw.includes("..")) return undefined;
  return `/api/cat-images/${encodeURIComponent(raw)}`;
}

export function normalizeCatImageUrl(value: string | undefined | null): string | undefined {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return undefined;
  return converterImageSrc({ imageUrl: trimmed });
}

export function catMakeOptions(codes: readonly CatalyticConverterCode[]): CatMakeOption[] {
  const counts = new Map<string, number>();
  for (const code of codes) {
    const make = code.make.trim() || "Unknown";
    counts.set(make, (counts.get(make) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([make, count]) => ({ make, count }))
    .sort((left, right) => left.make.localeCompare(right.make, undefined, { sensitivity: "base" }));
}

function searchText(code: CatalyticConverterCode): string {
  const description = (code as CatalyticConverterCode & { description?: string }).description;
  return [code.code, code.make, code.category, code.notes, description]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join("\n")
    .toLowerCase();
}

function compareCode(left: CatalyticConverterCode, right: CatalyticConverterCode): number {
  return left.code.localeCompare(right.code, undefined, { numeric: true, sensitivity: "base" })
    || left.id.localeCompare(right.id);
}

/** Filter and sort without mutating the stored catalog order. */
export function filterAndSortCatCodes(
  codes: readonly CatalyticConverterCode[],
  query: CatCodeQuery,
): CatalyticConverterCode[] {
  const search = query.search.trim().toLowerCase();
  const make = query.make.trim();
  const filtered = codes.filter((code) => {
    const codeMake = code.make.trim() || "Unknown";
    if (make && make !== "all" && codeMake !== make) return false;
    if (!search) return true;
    return searchText(code).includes(search);
  });
  if (query.sort === "code") return filtered;
  return [...filtered].sort((left, right) => {
    if (query.sort === "make-asc" || query.sort === "make-desc") {
      const byMake = left.make.localeCompare(right.make, undefined, { sensitivity: "base" });
      const directed = query.sort === "make-asc" ? byMake : -byMake;
      return directed || compareCode(left, right);
    }
    const byPrice = left.avgMarketValue - right.avgMarketValue;
    const directed = query.sort === "price-asc" ? byPrice : -byPrice;
    return directed || compareCode(left, right);
  });
}

export interface CatCodePage<T> {
  page: number;
  pageCount: number;
  total: number;
  start: number;
  end: number;
  items: T[];
}

export function paginateCatCodes<T>(items: readonly T[], page: number, pageSize = CAT_CODE_PAGE_SIZE): CatCodePage<T> {
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  const offset = (current - 1) * pageSize;
  return {
    page: current,
    pageCount,
    total,
    start: total === 0 ? 0 : offset + 1,
    end: Math.min(offset + pageSize, total),
    items: items.slice(offset, offset + pageSize),
  };
}

export interface CatCodeDraft {
  code: string;
  make: string;
  category: CatalyticConverterCode["category"];
  ptGrams: number;
  pdGrams: number;
  rhGrams: number;
  avgMarketValue: number;
  notes: string;
  imageUrl: string;
}

/**
 * Builds a catalog row for add or edit. Editing spreads the previous row so
 * `imageUrl` and any other stored fields stay unless this draft replaces them.
 */
export function buildCatCodeDraft(
  previous: CatalyticConverterCode | null,
  draft: CatCodeDraft,
): { entry: CatalyticConverterCode } | { error: string } {
  const code = draft.code.toUpperCase().trim();
  if (!code) return { error: "OEM Serial Code is required" };
  const typedImage = draft.imageUrl.trim();
  const imageUrl = normalizeCatImageUrl(typedImage);
  if (typedImage && !imageUrl) {
    return { error: "Photo must be a converter image path such as /api/cat-images/code.webp" };
  }
  const notes = draft.notes.trim();
  const next: CatalyticConverterCode = {
    ...(previous ?? {
      id: `cat-${Date.now()}`,
      code,
      make: draft.make.trim() || "Unknown",
      category: draft.category,
      ptGrams: draft.ptGrams,
      pdGrams: draft.pdGrams,
      rhGrams: draft.rhGrams,
      avgMarketValue: draft.avgMarketValue,
    }),
    code,
    make: draft.make.trim() || previous?.make || "Unknown",
    category: draft.category,
    ptGrams: draft.ptGrams,
    pdGrams: draft.pdGrams,
    rhGrams: draft.rhGrams,
    avgMarketValue: draft.avgMarketValue,
  };
  if (notes) next.notes = notes;
  else if (previous) delete next.notes;
  else next.notes = "Added via Converter Estimator Tool";
  if (imageUrl) next.imageUrl = imageUrl;
  else delete next.imageUrl;
  return { entry: next };
}
