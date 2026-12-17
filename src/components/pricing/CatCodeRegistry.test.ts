// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { CatalyticConverterCode } from "@/types/scrap";
import { CAT_CODE_PAGE_SIZE } from "@/utils/catCodeLookup";
import { CatCodeRegistry } from "./CatCodeRegistry";

function code(index: number, extras: Partial<CatalyticConverterCode> = {}): CatalyticConverterCode {
  return {
    id: `c-${index}`,
    code: `CODE-${String(index).padStart(4, "0")}`,
    make: index % 2 === 0 ? "Ford" : "Toyota",
    category: "Foreign Small",
    ptGrams: 1,
    pdGrams: 1,
    rhGrams: 0.2,
    avgMarketValue: index,
    notes: index === 3 ? "special manifold note" : undefined,
    ...extras,
  };
}

const catalog = Array.from({ length: 1249 }, (_, index) => code(index, index === 1 ? { imageUrl: "/api/cat-images/one.webp" } : {}));

async function renderRegistry() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const onEdit = vi.fn();
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(CatCodeRegistry, {
      codes: catalog,
      onAdd: vi.fn(),
      onSync: vi.fn(),
      onEdit,
    }));
  });
  return { container, root, onEdit };
}

describe("converter pricing list", () => {
  it("renders one page of thumbnails, with N/A when a photo is missing or broken", async () => {
    const { container, root } = await renderRegistry();
    const table = container.querySelector("[data-cat-table]") as HTMLElement;
    const cards = container.querySelector("[data-cat-cards]") as HTMLElement;
    const photos = [...table.querySelectorAll("button")].filter((button) => button.hasAttribute("data-code"));
    expect(photos).toHaveLength(CAT_CODE_PAGE_SIZE);
    expect(cards.querySelectorAll("button").length).toBeGreaterThan(0);
    expect([...cards.querySelectorAll("button")].filter((button) => button.hasAttribute("data-code"))).toHaveLength(CAT_CODE_PAGE_SIZE);
    expect(table.querySelectorAll("img")).toHaveLength(1);
    expect(container.textContent).toContain("N/A");
    expect(container.textContent).toContain("Showing 1–50 of 1,249");
    expect(container.querySelector('[aria-label="Filter by make"]')?.textContent).toContain("All Makes (1,249)");
    expect(container.querySelector('[aria-label="Filter by make"]')?.textContent).toContain("Ford (625)");
    expect(container.querySelector('[aria-label="Filter by make"]')?.textContent).toContain("Toyota (624)");

    const image = table.querySelector("img") as HTMLImageElement;
    expect(image.getAttribute("loading")).toBe("lazy");
    expect(image.getAttribute("decoding")).toBe("async");
    expect(image.getAttribute("width")).toBe("56");
    expect(image.getAttribute("height")).toBe("56");
    await act(async () => {
      image.dispatchEvent(new Event("error"));
    });
    expect(table.querySelectorAll("img")).toHaveLength(0);
    expect(photos[1].textContent).toContain("N/A");

    await act(async () => root.unmount());
    container.remove();
  });

  it("filters by make, searches notes, sorts by price, and opens the photo preview", async () => {
    const { container, root, onEdit } = await renderRegistry();
    const make = container.querySelector('[aria-label="Filter by make"]') as HTMLSelectElement;
    await act(async () => {
      make.value = "Toyota";
      make.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.textContent).toContain("Showing 1–50 of 624");
    expect(container.textContent).not.toContain("CODE-0000");

    const search = container.querySelector('[aria-label="Search converter codes"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(search, "special manifold");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.textContent).toContain("CODE-0003");
    expect(container.textContent).toContain("Showing 1–1 of 1");

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(search, "");
      search.dispatchEvent(new Event("input", { bubbles: true }));
      make.value = "all";
      make.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const sort = container.querySelector('[aria-label="Sort converters"]') as HTMLSelectElement;
    await act(async () => {
      sort.value = "price-desc";
      sort.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.textContent).toContain("CODE-1248");
    expect(container.textContent?.indexOf("CODE-1248")).toBeLessThan(container.textContent?.indexOf("CODE-1247") ?? 0);

    const next = [...container.querySelectorAll("button")].find((button) => button.textContent === "Next") as HTMLButtonElement;
    await act(async () => next.click());
    expect(container.textContent).toContain("Showing 51–100 of 1,249");
    expect(container.textContent).not.toContain("CODE-1248");

    const table = container.querySelector("[data-cat-table]") as HTMLElement;
    const view = table.querySelector('[data-code="CODE-1198"]') as HTMLButtonElement;
    await act(async () => view.click());
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain("CODE-1198");
    expect(dialog?.textContent).toContain("Ford");
    expect(dialog?.textContent).toContain("$1,198.00");
    expect(dialog?.textContent).toContain("No notes");
    expect(dialog?.textContent).toContain("N/A");

    const edit = container.querySelector('[aria-label="Edit CODE-1197"]') as HTMLButtonElement;
    await act(async () => edit.click());
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ code: "CODE-1197", avgMarketValue: 1197 }));

    await act(async () => root.unmount());
    container.remove();
  });

  it("hides add, edit, and delete from employees who can only look up converters", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(createElement(CatCodeRegistry, {
        codes: catalog.slice(0, 2),
        canEdit: false,
        onAdd: vi.fn(),
        onSync: vi.fn(),
        onEdit: vi.fn(),
        onDelete: vi.fn(),
      }));
    });
    expect(container.textContent).not.toContain("Add Converter Code");
    expect(container.querySelector('[aria-label="Edit CODE-0000"]')).toBeNull();
    expect(container.querySelector('[aria-label="Delete CODE-0000"]')).toBeNull();
    expect(container.querySelector('[data-code="CODE-0000"]')).toBeTruthy();
    expect(container.querySelector('[aria-label="Filter by make"]')).toBeTruthy();
    expect(container.querySelector('[aria-label="Sort converters"]')).toBeTruthy();
    await act(async () => root.unmount());
    container.remove();
  });
});
