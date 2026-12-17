import { describe, expect, it } from "vitest";
import type { CatalyticConverterCode } from "@/types/scrap";
import {
  CAT_CODE_PAGE_SIZE,
  buildCatCodeDraft,
  catMakeOptions,
  converterImageSrc,
  filterAndSortCatCodes,
  paginateCatCodes,
} from "./catCodeLookup";

function code(partial: Partial<CatalyticConverterCode> & Pick<CatalyticConverterCode, "id" | "code" | "make" | "avgMarketValue">): CatalyticConverterCode {
  return {
    category: "Foreign Small",
    ptGrams: 1,
    pdGrams: 1,
    rhGrams: 0.2,
    ...partial,
  };
}

const catalog = [
  code({ id: "1", code: "B", make: "Ford", avgMarketValue: 50, notes: "manifold" }),
  code({ id: "2", code: "A", make: "toyota", avgMarketValue: 200, notes: "Tacoma shell" }),
  code({ id: "3", code: "C", make: "Ford", avgMarketValue: 80 }),
];

describe("converter photo urls", () => {
  it("keeps rows without imageUrl working and prefers imageUrl over photoUrl", () => {
    expect(converterImageSrc(code({ id: "x", code: "X", make: "Ford", avgMarketValue: 1 }))).toBeUndefined();
    expect(converterImageSrc({ imageUrl: "  ", photoUrl: "" })).toBeUndefined();
    expect(converterImageSrc({ imageUrl: "17410-0P020.webp" })).toBe("/api/cat-images/17410-0P020.webp");
    expect(converterImageSrc({ imageUrl: "/api/cat-images/a.webp", photoUrl: "/api/uploads/old" })).toBe("/api/cat-images/a.webp");
    expect(converterImageSrc({ photoUrl: "/api/uploads/legacy-photo" })).toBe("/api/uploads/legacy-photo");
    expect(converterImageSrc({ imageUrl: "javascript:alert(1)" })).toBeUndefined();
    expect(converterImageSrc({ imageUrl: "https://cdn.example/cat.webp" })).toBeUndefined();
    expect(converterImageSrc({ imageUrl: "/api/cat-images/../secret.webp" })).toBeUndefined();
  });
});

describe("converter lookup", () => {
  it("searches code, make, and notes, and builds make counts in alphabetical order", () => {
    expect(filterAndSortCatCodes(catalog, { search: "tacoma", make: "all", sort: "code" }).map((entry) => entry.id)).toEqual(["2"]);
    expect(filterAndSortCatCodes(catalog, { search: "ford", make: "all", sort: "code" }).map((entry) => entry.code)).toEqual(["B", "C"]);
    expect(catMakeOptions(catalog)).toEqual([
      { make: "Ford", count: 2 },
      { make: "toyota", count: 1 },
    ]);
  });

  it("sorts by make and price without changing the default code order", () => {
    expect(filterAndSortCatCodes(catalog, { search: "", make: "all", sort: "code" }).map((entry) => entry.code)).toEqual(["B", "A", "C"]);
    expect(filterAndSortCatCodes(catalog, { search: "", make: "Ford", sort: "make-asc" }).map((entry) => entry.code)).toEqual(["B", "C"]);
    expect(filterAndSortCatCodes(catalog, { search: "", make: "all", sort: "make-desc" }).map((entry) => entry.make)).toEqual(["toyota", "Ford", "Ford"]);
    expect(filterAndSortCatCodes(catalog, { search: "", make: "all", sort: "price-desc" }).map((entry) => entry.avgMarketValue)).toEqual([200, 80, 50]);
    expect(filterAndSortCatCodes(catalog, { search: "", make: "all", sort: "price-asc" }).map((entry) => entry.avgMarketValue)).toEqual([50, 80, 200]);
  });

  it("pages a large catalog instead of returning every row", () => {
    const many = Array.from({ length: 1249 }, (_, index) => code({
      id: `c-${index}`,
      code: `C${index}`,
      make: index % 3 === 0 ? "Honda" : "Ford",
      avgMarketValue: index,
    }));
    const page = paginateCatCodes(many, 2);
    expect(page.total).toBe(1249);
    expect(page.items).toHaveLength(CAT_CODE_PAGE_SIZE);
    expect(page.start).toBe(51);
    expect(page.pageCount).toBe(25);
    expect(paginateCatCodes(many, 99).page).toBe(25);
  });
});

describe("converter editing", () => {
  it("preserves imageUrl and other stored fields when the photo is unchanged", () => {
    const previous = code({
      id: "keep",
      code: "OLD",
      make: "Ford",
      avgMarketValue: 10,
      imageUrl: "/api/cat-images/old.webp",
      photoUrl: "/api/uploads/legacy",
      notes: "yard note",
    });
    (previous as CatalyticConverterCode & { buyerCode?: string }).buyerCode = "sheet-9";
    const result = buildCatCodeDraft(previous, {
      code: "new-code",
      make: "Ford",
      category: "Domestic Large",
      ptGrams: 2,
      pdGrams: 1,
      rhGrams: 0.1,
      avgMarketValue: 90,
      notes: "yard note",
      imageUrl: "/api/cat-images/old.webp",
    });
    expect(result).toMatchObject({
      entry: {
        id: "keep",
        code: "NEW-CODE",
        avgMarketValue: 90,
        imageUrl: "/api/cat-images/old.webp",
        photoUrl: "/api/uploads/legacy",
        buyerCode: "sheet-9",
        category: "Domestic Large",
      },
    });
  });

  it("keeps a missing imageUrl missing on older rows", () => {
    const previous = code({ id: "plain", code: "PLAIN", make: "GM", avgMarketValue: 12, notes: "no photo" });
    const result = buildCatCodeDraft(previous, {
      code: "PLAIN",
      make: "GM",
      category: "Domestic Large",
      ptGrams: 1,
      pdGrams: 1,
      rhGrams: 0.2,
      avgMarketValue: 15,
      notes: "no photo",
      imageUrl: "",
    });
    expect("entry" in result && result.entry.imageUrl).toBeUndefined();
    expect("entry" in result && result.entry.avgMarketValue).toBe(15);
  });
});
