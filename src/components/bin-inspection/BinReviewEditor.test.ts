// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { BinReviewEditor } from './BinReviewEditor';
import type { BinCycle, BinReview } from '@/types/binDeductions';

const mocks = vi.hoisted(() => ({
  submit: vi.fn(),
  catalog: { revision: 1, items: [{ id: 'tire', name: 'Tire', enabled: true, mode: 'FIXED' as const, pounds: 150 }] },
}));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock('@/hooks/useEditableBinCatalog', () => ({
  useEditableBinCatalog: () => ({
    query: { isPending: false, isError: false, refetch: vi.fn() },
    catalog: mocks.catalog,
    update: vi.fn(),
    message: '',
    saving: false,
    flush: async () => mocks.catalog,
    reload: vi.fn(),
  }),
}));
vi.mock('@/services/binInspectionService', () => ({ binInspectionService: { submit: mocks.submit } }));

const cycleId = '00000000-0000-4000-8000-000000000001';
function cycle(review: BinReview | null, open = true): BinCycle {
  return { cycleId, ticketId: 'BIN-SYNC', number: 1, sellerName: 'Bin Test Seller', plate: 'BIN-251', inLbs: 2000, open, review };
}
function review(items: BinReview['items'], revision = 1): BinReview {
  const totalLbs = items.reduce((sum, item) => sum + item.quantity * item.poundsPerUnit, 0);
  return { cycleId, revision, catalogRevision: 1, items, totalLbs, employeeId: 'scale', employeeName: 'Scale Tester', submittedAt: '2026-12-15T12:00:00.000Z' };
}

function buttons(container: HTMLElement) {
  return [...container.querySelectorAll('button')];
}
function buttonNamed(container: HTMLElement, name: string) {
  return buttons(container).find(button => button.textContent?.replace(/\s+/g, ' ').trim() === name);
}

describe('bin deductions on the weigh-in form', () => {
  let container: HTMLDivElement;
  let root: Root;
  async function render(node: ReactNode) {
    await act(async () => { root.render(node); });
  }
  function mount() {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  }
  async function unmount() {
    await act(async () => root.unmount());
    container.remove();
  }

  it('keeps an empty load to one Add deduction button until the fields are opened', async () => {
    mount();
    await render(createElement(BinReviewEditor, { cycle: cycle(null), embedded: true }));
    expect(buttonNamed(container, 'Add deduction')).toBeTruthy();
    expect(container.querySelector('[aria-label="Search deduction presets"]')).toBeNull();
    expect(container.textContent).not.toContain('Draft deduction total');
    await act(async () => buttonNamed(container, 'Add deduction')!.click());
    expect(container.querySelector('[aria-label="Search deduction presets"]')).toBeTruthy();
    expect(container.textContent).toContain('Draft deduction total: 0 lb');
    await act(async () => buttonNamed(container, 'Hide deductions')!.click());
    expect(container.querySelector('[aria-label="Search deduction presets"]')).toBeNull();
    expect(buttonNamed(container, 'Add deduction')).toBeTruthy();
    expect(mocks.submit).not.toHaveBeenCalled();
    await unmount();
  });

  it('shows a draft summary after the fields are hidden and discards it without a server write', async () => {
    mount();
    await render(createElement(BinReviewEditor, { cycle: cycle(null), embedded: true }));
    await act(async () => buttonNamed(container, 'Add deduction')!.click());
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Increase Tire"]')!.click());
    expect(container.textContent).toContain('Draft deduction total: 150 lb');
    await act(async () => buttonNamed(container, 'Hide deductions')!.click());
    expect(container.textContent).toContain('Draft deduction · 150 lb');
    expect(container.textContent).toContain('Tire: 1 × 150 lb = 150 lb');
    expect(container.textContent).toContain('Payable weight does not include this until you apply it.');
    expect(container.querySelector('[aria-label="Search deduction presets"]')).toBeNull();
    await act(async () => buttonNamed(container, 'Remove deduction')!.click());
    expect(buttonNamed(container, 'Add deduction')).toBeTruthy();
    expect(container.textContent).not.toContain('Tire: 1 × 150 lb = 150 lb');
    expect(mocks.submit).not.toHaveBeenCalled();
    await unmount();
  });

  it('summarizes a deduction already on the ticket and removes it through the same empty review', async () => {
    mocks.submit.mockResolvedValue(review([], 2));
    mount();
    await render(createElement(BinReviewEditor, { cycle: cycle(review([{ itemId: 'tire', name: 'Tire', quantity: 1, poundsPerUnit: 150 }])), embedded: true }));
    expect(container.querySelector('[aria-label="Search deduction presets"]')).toBeNull();
    expect(container.textContent).toContain('Applied deduction · 150 lb');
    expect(container.textContent).toContain('Tire: 1 × 150 lb = 150 lb');
    await act(async () => buttonNamed(container, 'Edit deduction')!.click());
    expect(container.querySelector('[aria-label="Search deduction presets"]')).toBeTruthy();
    await act(async () => buttonNamed(container, 'Hide deductions')!.click());
    await act(async () => buttonNamed(container, 'Remove deduction')!.click());
    expect(mocks.submit).toHaveBeenCalledTimes(1);
    expect(mocks.submit).toHaveBeenCalledWith(cycleId, 1, 1, []);
    expect(buttonNamed(container, 'Add deduction')).toBeTruthy();
    expect(container.textContent).not.toContain('Applied deduction · 150 lb');
    await unmount();
  });

  it('leaves the dedicated inspection page expanded', async () => {
    mount();
    await render(createElement(BinReviewEditor, { cycle: cycle(null) }));
    expect(container.querySelector('[aria-label="Search deduction presets"]')).toBeTruthy();
    expect(buttonNamed(container, 'Submit bin review')).toBeTruthy();
    expect(buttonNamed(container, 'Add deduction')).toBeUndefined();
    await unmount();
  });
});
