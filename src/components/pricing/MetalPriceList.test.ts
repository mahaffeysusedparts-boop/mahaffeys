// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { MetalGrade } from '@/types/scrap';
import { MetalPriceList } from './MetalPriceList';
import { layoutFromGroups, moveMetal, resolveMetalPriceGroups } from '@/utils/metalPriceLayout';
import { storageService } from '@/services/storageService';

function grade(partial: Pick<MetalGrade, 'id' | 'name' | 'category' | 'ratePerLb'>): MetalGrade {
  return { code: partial.id.toUpperCase(), description: partial.name, ...partial };
}

const metals: MetalGrade[] = [
  grade({ id: 'steel', name: 'Steel', category: 'Ferrous', ratePerLb: 0.08 }),
  grade({ id: 'copper', name: 'Bare Bright Copper', category: 'Non-Ferrous', ratePerLb: 3.2 }),
  grade({ id: 'iron', name: 'Iron', category: 'Ferrous', ratePerLb: 0.06 }),
  grade({ id: 'brass', name: 'Brass', category: 'Non-Ferrous', ratePerLb: 1.8 }),
];

describe('scrap price list controls', () => {
  it('reorders with the arrow buttons and the move menu without touching prices', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const groups = resolveMetalPriceGroups(metals, null);
    const onGroupsChange = vi.fn();
    const onRateChange = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(createElement(MetalPriceList, {
        groups,
        onGroupsChange,
        onRateChange,
        onTogglePopular: vi.fn(),
        onEdit: vi.fn(),
        onDelete: vi.fn(),
      }));
    });

    const button = (label: string) => [...container.querySelectorAll('button')].find((entry) => entry.getAttribute('aria-label') === label) as HTMLButtonElement;
    expect(button('Move Steel up').disabled).toBe(true);
    expect(button('Move Ferrous group up').disabled).toBe(true);
    expect(container.textContent).toContain('Ferrous');
    expect(container.textContent).toContain('Non-Ferrous');

    await act(async () => button('Move Steel down').click());
    const shifted = onGroupsChange.mock.calls[0][0];
    expect(shifted[0].metals.map((metal: MetalGrade) => metal.name)).toEqual(['Iron', 'Steel']);
    expect(shifted[0].metals.map((metal: MetalGrade) => metal.ratePerLb)).toEqual([0.06, 0.08]);
    expect(metals.map((metal) => metal.ratePerLb)).toEqual([0.08, 3.2, 0.06, 1.8]);

    const select = container.querySelector('[aria-label="Move Brass to another group"]') as HTMLSelectElement;
    const ferrousId = groups.find((group) => group.name === 'Ferrous')!.id;
    await act(async () => {
      select.value = ferrousId;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const moved = onGroupsChange.mock.calls.at(-1)[0];
    expect(moved[0].metals.map((metal: MetalGrade) => metal.id)).toContain('brass');
    expect(moved[0].metals.find((metal: MetalGrade) => metal.id === 'brass').ratePerLb).toBe(1.8);

    const price = container.querySelector('[aria-label="Steel price per pound"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(price, '0.09');
      price.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onRateChange).toHaveBeenCalledWith('steel', 0.09);
    expect(onGroupsChange).toHaveBeenCalledTimes(2);

    await act(async () => root.unmount());
    container.remove();
  });

  it('drags a grade into another group by pointer, including a touch-style move', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const groups = resolveMetalPriceGroups(metals, null);
    const onGroupsChange = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(createElement(MetalPriceList, {
        groups,
        onGroupsChange,
        onRateChange: vi.fn(),
        onTogglePopular: vi.fn(),
        onEdit: vi.fn(),
        onDelete: vi.fn(),
      }));
    });
    const steel = container.querySelector('[data-metal-id="steel"]') as HTMLElement;
    const handle = container.querySelector('[data-metal-id="brass"] [data-drag-handle]') as HTMLButtonElement;
    document.elementsFromPoint = () => [steel];
    const point = (type: string, y: number) => handle.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 1, button: 0, clientX: 20, clientY: y, pointerType: 'touch',
    }));
    await act(async () => {
      point('pointerdown', 10);
      point('pointermove', 48);
      point('pointerup', 48);
    });
    const moved = onGroupsChange.mock.calls.at(-1)?.[0];
    expect(moved?.[0].metals.map((metal: MetalGrade) => metal.id)).toEqual(['steel', 'brass', 'iron']);
    expect(moved?.[0].metals.find((metal: MetalGrade) => metal.id === 'brass').ratePerLb).toBe(1.8);
    await act(async () => root.unmount());
    container.remove();
  });

  it('shows prices without edit controls when the list is view-only', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const groups = resolveMetalPriceGroups(metals, null);
    const onRateChange = vi.fn();
    const onGroupsChange = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(createElement(MetalPriceList, {
        groups,
        onGroupsChange,
        onRateChange,
        onTogglePopular: vi.fn(),
        onEdit: vi.fn(),
        onDelete: vi.fn(),
        readOnly: true,
      }));
    });
    expect(container.textContent).toContain('$0.08');
    expect(container.textContent).toContain('/ lb');
    expect(container.querySelector('[aria-label="Move Steel up"]')).toBeNull();
    expect(container.querySelector('[aria-label="Edit Steel"]')).toBeNull();
    expect(container.querySelector('input')).toBeNull();
    expect(onRateChange).not.toHaveBeenCalled();
    expect(onGroupsChange).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    container.remove();
  });

  it('saves the arrangement beside the price catalog and does not rewrite prices', () => {
    storageService.resetPricingToDefaults();
    storageService.saveMetals(metals);
    const savedPrices = localStorage.getItem('mahaffeys_metals');
    const layout = layoutFromGroups(moveMetal(resolveMetalPriceGroups(metals, null), 'brass', resolveMetalPriceGroups(metals, null)[0].id, 0));
    storageService.saveMetalPriceLayout(layout);
    expect(localStorage.getItem('mahaffeys_metals')).toBe(savedPrices);
    expect(storageService.getMetals().map((metal) => metal.ratePerLb)).toEqual([0.08, 3.2, 0.06, 1.8]);
    const stored = storageService.getMetalPriceLayout();
    expect(stored?.groups.map((group) => group.name)).toEqual(['Ferrous', 'Non-Ferrous']);
    expect(stored?.placements.find((placement) => placement.metalId === 'brass')?.groupId).toBe(stored?.groups[0].id);
    expect(resolveMetalPriceGroups(storageService.getMetals(), stored)[0].metals.map((metal) => metal.name)).toEqual(['Brass', 'Steel', 'Iron']);
    storageService.resetPricingToDefaults();
  });
});
