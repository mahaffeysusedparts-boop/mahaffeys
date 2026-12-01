import { describe, expect, it } from 'vitest';
import type { MetalGrade } from '@/types/scrap';
import {
  METAL_PRICE_LAYOUT_KEY,
  createGroup,
  defaultMetalPriceLayout,
  layoutFromGroups,
  moveGroup,
  moveMetal,
  readMetalPriceLayout,
  removeGroup,
  renameGroup,
  resolveMetalPriceGroups,
  shiftGroup,
  shiftMetal,
} from './metalPriceLayout';

function grade(partial: Pick<MetalGrade, 'id' | 'name' | 'category'> & Partial<MetalGrade>): MetalGrade {
  return {
    code: partial.id.toUpperCase(),
    description: partial.name,
    ratePerLb: partial.ratePerLb ?? 1,
    ...partial,
  };
}

const metals: MetalGrade[] = [
  grade({ id: 'steel', name: 'Steel', category: 'Ferrous', ratePerLb: 0.08 }),
  grade({ id: 'copper', name: 'Bare Bright Copper', category: 'Non-Ferrous', ratePerLb: 3.2 }),
  grade({ id: 'iron', name: 'Iron', category: 'Ferrous', ratePerLb: 0.06 }),
  grade({ id: 'batteries', name: 'Batteries', category: 'Batteries & Auto', ratePerLb: 0.22 }),
  grade({ id: 'brass', name: 'Brass', category: 'Non-Ferrous', ratePerLb: 1.8 }),
];

function names(groups: { name: string; metals: { name: string }[] }[]) {
  return groups.map((group) => [group.name, group.metals.map((metal) => metal.name)]);
}

describe('scrap price list arrangement', () => {
  it('keeps the shared storage key stable', () => {
    expect(METAL_PRICE_LAYOUT_KEY).toBe('mahaffeys_metal_price_layout');
  });

  it('groups by category in the current list order when nothing has been arranged', () => {
    expect(names(resolveMetalPriceGroups(metals, null))).toEqual([
      ['Ferrous', ['Steel', 'Iron']],
      ['Non-Ferrous', ['Bare Bright Copper', 'Brass']],
      ['Batteries & Auto', ['Batteries']],
    ]);
    expect(resolveMetalPriceGroups(metals, undefined)[0].metals[0]).toBe(metals[0]);
    expect(metals.map((metal) => metal.ratePerLb)).toEqual([0.08, 3.2, 0.06, 0.22, 1.8]);
  });

  it('treats a missing, empty, or corrupt layout as the current category order', () => {
    const fallback = names(resolveMetalPriceGroups(metals, null));
    expect(names(resolveMetalPriceGroups(metals, {}))).toEqual(fallback);
    expect(names(resolveMetalPriceGroups(metals, { version: 2, groups: [], placements: [] }))).toEqual(fallback);
    expect(names(resolveMetalPriceGroups(metals, { version: 1, groups: [], placements: [] }))).toEqual(fallback);
    expect(names(resolveMetalPriceGroups(metals, { version: 1, groups: 'copper', placements: [] }))).toEqual(fallback);
    expect(readMetalPriceLayout(null)).toBeNull();
  });

  it('uses a saved order and leaves unsorted new grades in their category', () => {
    const stored = {
      version: 1,
      groups: [
        { id: 'grp-copper', name: 'Copper', sortOrder: 1 },
        { id: 'grp-steel', name: 'Steel', sortOrder: 0 },
      ],
      placements: [
        { metalId: 'iron', groupId: 'grp-steel', sortOrder: 0 },
        { metalId: 'steel', groupId: 'grp-steel', sortOrder: 1 },
        { metalId: 'copper', groupId: 'grp-copper', sortOrder: 0 },
        { metalId: 'missing', groupId: 'grp-copper', sortOrder: 1 },
        { metalId: 'copper', groupId: 'grp-steel', sortOrder: 0 },
      ],
    };
    const extra = grade({ id: 'wire', name: '#2 Copper', category: 'Non-Ferrous', ratePerLb: 2.5 });
    const resolved = resolveMetalPriceGroups([...metals, extra], stored);
    expect(names(resolved)).toEqual([
      ['Steel', ['Iron', 'Steel']],
      ['Copper', ['Bare Bright Copper']],
      ['Batteries & Auto', ['Batteries']],
      ['Non-Ferrous', ['Brass', '#2 Copper']],
    ]);
    expect(resolved[1].metals[0].ratePerLb).toBe(3.2);
    expect(extra.ratePerLb).toBe(2.5);
  });

  it('moves grades and groups without changing prices or the original list', () => {
    const start = resolveMetalPriceGroups(metals, null);
    const moved = moveMetal(start, 'brass', start[0].id, 1);
    expect(names(moved)).toEqual([
      ['Ferrous', ['Steel', 'Brass', 'Iron']],
      ['Non-Ferrous', ['Bare Bright Copper']],
      ['Batteries & Auto', ['Batteries']],
    ]);
    expect(moved[0].metals[1]).toBe(metals[4]);
    expect(names(start)[1][1]).toEqual(['Bare Bright Copper', 'Brass']);
    expect(metals.map((metal) => [metal.id, metal.ratePerLb])).toEqual([
      ['steel', 0.08], ['copper', 3.2], ['iron', 0.06], ['batteries', 0.22], ['brass', 1.8],
    ]);

    const shifted = shiftMetal(start, 'steel', 1);
    expect(names(shifted)[0]).toEqual(['Ferrous', ['Iron', 'Steel']]);
    expect(shiftMetal(start, 'steel', -1)).toBe(start);
    expect(moveMetal(start, 'steel', start[0].id, 1)).toBe(start);

    const regrouped = moveGroup(start, start[2].id, 0);
    expect(names(regrouped).map((group) => group[0])).toEqual(['Batteries & Auto', 'Ferrous', 'Non-Ferrous']);
    expect(shiftGroup(regrouped, regrouped[0].id, -1)).toBe(regrouped);
    expect(names(shiftGroup(start, start[0].id, 1)).map((group) => group[0])).toEqual(['Non-Ferrous', 'Ferrous', 'Batteries & Auto']);
    expect(names(shiftGroup(start, start[1].id, -1)).map((group) => group[0])).toEqual(['Non-Ferrous', 'Ferrous', 'Batteries & Auto']);
    expect(names(shiftMetal(start, 'iron', -1))[0]).toEqual(['Ferrous', ['Iron', 'Steel']]);
  });

  it('round-trips a custom arrangement and can add, rename, or remove a group', () => {
    const custom = layoutFromGroups(moveMetal(resolveMetalPriceGroups(metals, null), 'copper', categoryGroupOf(metals, 'Ferrous'), 0));
    const again = layoutFromGroups(resolveMetalPriceGroups(metals, custom));
    expect(again).toEqual(custom);
    expect(defaultMetalPriceLayout(metals).placements.map((placement) => placement.metalId)).toEqual(metals.map((metal) => metal.id));

    const created = createGroup(resolveMetalPriceGroups(metals, null), ' Copper ');
    expect(created.error).toBeUndefined();
    expect(created.groups.at(-1)?.name).toBe('Copper');
    expect(created.groups.at(-1)?.metals).toEqual([]);
    expect(createGroup(created.groups, 'copper').error).toMatch(/already exists/);
    expect(createGroup(created.groups, '  ').error).toMatch(/name/);

    const renamed = renameGroup(created.groups, created.groups.at(-1)!.id, 'Red metals');
    expect(renamed.groups.at(-1)?.name).toBe('Red metals');
    expect(renameGroup(renamed.groups, renamed.groups.at(-1)!.id, 'Ferrous').error).toMatch(/already exists/);
    expect(renameGroup(renamed.groups, renamed.groups.at(-1)!.id, 'Red metals').groups).toBe(renamed.groups);

    expect(removeGroup(renamed.groups, renamed.groups[0].id).error).toMatch(/Move the grades/);
    const removed = removeGroup(renamed.groups, renamed.groups.at(-1)!.id);
    expect(removed.groups).toHaveLength(renamed.groups.length - 1);
    expect(removeGroup(removed.groups.slice(0, 1).map((group) => ({ ...group, metals: [] })), removed.groups[0].id).error).toMatch(/at least one/);
  });
});

function categoryGroupOf(list: MetalGrade[], category: MetalGrade['category']) {
  return resolveMetalPriceGroups(list, null).find((group) => group.name === category)!.id;
}
