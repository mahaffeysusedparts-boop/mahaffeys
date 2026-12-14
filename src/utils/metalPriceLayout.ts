import type { MetalGrade, MetalPriceGroup, MetalPricePlacement } from '@/types/scrap';
export type { MetalPriceLayout } from '@/types/scrap';

/** Shared yard state key. Synced with the rest of the scrap price catalog. */
export const METAL_PRICE_LAYOUT_KEY = 'mahaffeys_metal_price_layout';

export interface ResolvedMetalGroup {
  id: string;
  name: string;
  metals: MetalGrade[];
}

export function categoryGroupId(category: string): string {
  return `category:${category}`;
}

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * Accept only a complete version-1 layout. Anything else — including an empty
 * document — means the caller should keep the current category order.
 * The returned object is a copy, so reading never mutates stored prices or the input.
 */
export function readMetalPriceLayout(stored: unknown): MetalPriceLayout | null {
  if (!stored || typeof stored !== 'object') return null;
  const record = stored as { version?: unknown; groups?: unknown; placements?: unknown };
  if (record.version !== 1 || !Array.isArray(record.groups) || !Array.isArray(record.placements)) return null;

  const groups: MetalPriceGroup[] = [];
  const seenGroups = new Set<string>();
  for (const entry of record.groups) {
    if (!entry || typeof entry !== 'object') continue;
    const group = entry as { id?: unknown; name?: unknown; sortOrder?: unknown };
    if (typeof group.id !== 'string' || typeof group.name !== 'string') continue;
    const id = group.id.trim();
    const name = group.name.trim();
    if (!id || !name || seenGroups.has(id)) continue;
    seenGroups.add(id);
    groups.push({ id, name, sortOrder: finite(group.sortOrder, groups.length) });
  }
  if (groups.length === 0) return null;
  groups.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  groups.forEach((group, index) => {
    group.sortOrder = index;
  });

  const groupIds = new Set(groups.map((group) => group.id));
  const rawPlacements: MetalPricePlacement[] = [];
  for (const entry of record.placements) {
    if (!entry || typeof entry !== 'object') continue;
    const placement = entry as { metalId?: unknown; groupId?: unknown; sortOrder?: unknown };
    if (typeof placement.metalId !== 'string' || typeof placement.groupId !== 'string') continue;
    if (!placement.metalId || !groupIds.has(placement.groupId)) continue;
    rawPlacements.push({
      metalId: placement.metalId,
      groupId: placement.groupId,
      sortOrder: finite(placement.sortOrder, rawPlacements.length),
    });
  }
  rawPlacements.sort((a, b) => a.sortOrder - b.sortOrder || a.metalId.localeCompare(b.metalId));
  const seenMetals = new Set<string>();
  const placements: MetalPricePlacement[] = [];
  for (const placement of rawPlacements) {
    if (seenMetals.has(placement.metalId)) continue;
    seenMetals.add(placement.metalId);
    placements.push(placement);
  }
  const counters = new Map<string, number>();
  for (const placement of placements) {
    const sortOrder = counters.get(placement.groupId) ?? 0;
    placement.sortOrder = sortOrder;
    counters.set(placement.groupId, sortOrder + 1);
  }
  return { version: 1, groups, placements };
}

/** Category groups in the order those categories first appear, grades in their current list order. */
export function defaultMetalPriceLayout(metals: readonly MetalGrade[]): MetalPriceLayout {
  const groups: MetalPriceGroup[] = [];
  const placements: MetalPricePlacement[] = [];
  const groupIndexByCategory = new Map<string, number>();
  for (const metal of metals) {
    const category = metal.category?.trim() || 'Ungrouped';
    let groupIndex = groupIndexByCategory.get(category);
    if (groupIndex === undefined) {
      groupIndex = groups.length;
      groupIndexByCategory.set(category, groupIndex);
      groups.push({ id: categoryGroupId(category), name: category, sortOrder: groupIndex });
    }
    const groupId = groups[groupIndex].id;
    const sortOrder = placements.filter((placement) => placement.groupId === groupId).length;
    placements.push({ metalId: metal.id, groupId, sortOrder });
  }
  return { version: 1, groups, placements };
}

/**
 * Groups to render. A saved layout wins; grades it does not mention are appended
 * to a same-named category group (or a new category group at the end).
 * Grade objects are the same references that were passed in.
 */
export function resolveMetalPriceGroups(metals: readonly MetalGrade[], stored: unknown): ResolvedMetalGroup[] {
  const layout = readMetalPriceLayout(stored) ?? defaultMetalPriceLayout(metals);
  const byId = new Map(metals.map((metal) => [metal.id, metal]));
  const groups: ResolvedMetalGroup[] = layout.groups.map((group) => ({
    id: group.id,
    name: group.name,
    metals: layout.placements
      .filter((placement) => placement.groupId === group.id && byId.has(placement.metalId))
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((placement) => byId.get(placement.metalId)!),
  }));
  const placed = new Set(groups.flatMap((group) => group.metals.map((metal) => metal.id)));
  for (const metal of metals) {
    if (placed.has(metal.id)) continue;
    const category = metal.category?.trim() || 'Ungrouped';
    let group = groups.find((entry) => entry.id === categoryGroupId(category) || entry.name.toLowerCase() === category.toLowerCase());
    if (!group) {
      group = { id: categoryGroupId(category), name: category, metals: [] };
      groups.push(group);
    }
    group.metals.push(metal);
    placed.add(metal.id);
  }
  return groups;
}

export function layoutFromGroups(groups: readonly ResolvedMetalGroup[]): MetalPriceLayout {
  return {
    version: 1,
    groups: groups.map((group, index) => ({ id: group.id, name: group.name, sortOrder: index })),
    placements: groups.flatMap((group) => group.metals.map((metal, index) => ({
      metalId: metal.id,
      groupId: group.id,
      sortOrder: index,
    }))),
  };
}

/** `insertAt` is the index in the list as it looks before the grade is removed. */
export function moveMetal(groups: ResolvedMetalGroup[], metalId: string, toGroupId: string, insertAt: number): ResolvedMetalGroup[] {
  const from = groups.find((group) => group.metals.some((metal) => metal.id === metalId));
  const to = groups.find((group) => group.id === toGroupId);
  if (!from || !to) return groups;
  const fromIndex = from.metals.findIndex((metal) => metal.id === metalId);
  let index = insertAt;
  if (from.id === to.id && index > fromIndex) index -= 1;
  const maxIndex = from.id === to.id ? from.metals.length - 1 : to.metals.length;
  index = Math.max(0, Math.min(index, maxIndex));
  if (from.id === to.id && index === fromIndex) return groups;
  const next = groups.map((group) => ({ ...group, metals: group.metals.slice() }));
  const source = next.find((group) => group.id === from.id)!;
  const target = next.find((group) => group.id === to.id)!;
  const [metal] = source.metals.splice(fromIndex, 1);
  target.metals.splice(index, 0, metal);
  return next;
}

export function shiftMetal(groups: ResolvedMetalGroup[], metalId: string, delta: -1 | 1): ResolvedMetalGroup[] {
  const group = groups.find((entry) => entry.metals.some((metal) => metal.id === metalId));
  if (!group) return groups;
  const fromIndex = group.metals.findIndex((metal) => metal.id === metalId);
  const toIndex = fromIndex + delta;
  if (toIndex < 0 || toIndex >= group.metals.length) return groups;
  return moveMetal(groups, metalId, group.id, delta > 0 ? fromIndex + 2 : fromIndex - 1);
}

export function moveGroup(groups: ResolvedMetalGroup[], groupId: string, insertAt: number): ResolvedMetalGroup[] {
  const from = groups.findIndex((group) => group.id === groupId);
  if (from < 0) return groups;
  let index = insertAt;
  if (index > from) index -= 1;
  index = Math.max(0, Math.min(index, groups.length - 1));
  if (index === from) return groups;
  const next = groups.slice();
  const [group] = next.splice(from, 1);
  next.splice(index, 0, group);
  return next;
}

export function shiftGroup(groups: ResolvedMetalGroup[], groupId: string, delta: -1 | 1): ResolvedMetalGroup[] {
  const from = groups.findIndex((group) => group.id === groupId);
  if (from < 0) return groups;
  const to = from + delta;
  if (to < 0 || to >= groups.length) return groups;
  return moveGroup(groups, groupId, delta > 0 ? from + 2 : from - 1);
}

export function createGroup(groups: ResolvedMetalGroup[], name: string): { groups: ResolvedMetalGroup[]; error?: string } {
  const trimmed = name.trim();
  if (!trimmed) return { groups, error: 'Enter a group name' };
  if (groups.some((group) => group.name.toLowerCase() === trimmed.toLowerCase())) {
    return { groups, error: `A group named "${trimmed}" already exists` };
  }
  const id = globalThis.crypto?.randomUUID ? `grp-${crypto.randomUUID()}` : `grp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return { groups: [...groups, { id, name: trimmed, metals: [] }] };
}

export function renameGroup(groups: ResolvedMetalGroup[], groupId: string, name: string): { groups: ResolvedMetalGroup[]; error?: string } {
  const trimmed = name.trim();
  if (!trimmed) return { groups, error: 'Enter a group name' };
  const current = groups.find((group) => group.id === groupId);
  if (!current) return { groups, error: 'That group is no longer on the list' };
  if (groups.some((group) => group.id !== groupId && group.name.toLowerCase() === trimmed.toLowerCase())) {
    return { groups, error: `A group named "${trimmed}" already exists` };
  }
  if (current.name === trimmed) return { groups };
  return { groups: groups.map((group) => (group.id === groupId ? { ...group, name: trimmed } : group)) };
}

export function removeGroup(groups: ResolvedMetalGroup[], groupId: string): { groups: ResolvedMetalGroup[]; error?: string } {
  const group = groups.find((entry) => entry.id === groupId);
  if (!group) return { groups };
  if (group.metals.length > 0) return { groups, error: 'Move the grades out of this group before removing it' };
  if (groups.length <= 1) return { groups, error: 'Keep at least one group' };
  return { groups: groups.filter((entry) => entry.id !== groupId) };
}
