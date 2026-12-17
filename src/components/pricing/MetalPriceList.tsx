import React, { useEffect, useRef, useState } from 'react';
import type { MetalGrade } from '@/types/scrap';
import type { ResolvedMetalGroup } from '@/utils/metalPriceLayout';
import {
  createGroup,
  moveGroup,
  moveMetal,
  removeGroup,
  renameGroup,
  shiftGroup,
  shiftMetal,
} from '@/utils/metalPriceLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ChevronDown, ChevronUp, GripVertical, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

interface MetalPriceListProps {
  groups: ResolvedMetalGroup[];
  onGroupsChange: (groups: ResolvedMetalGroup[]) => void;
  onRateChange: (id: string, rate: number) => void;
  onTogglePopular: (metal: MetalGrade) => void;
  onEdit: (metal: MetalGrade) => void;
  onDelete: (metal: MetalGrade) => void;
  /** Hides reorder, rate, and catalog controls. Prices stay readable. */
  readOnly?: boolean;
}

type DragSession = {
  kind: 'item' | 'group';
  metalId?: string;
  groupId: string;
  label: string;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
};

type DropHint =
  | { kind: 'item'; groupId: string; index: number }
  | { kind: 'group'; index: number };

function categoryTone(category: string): string {
  if (category === 'Non-Ferrous') return 'border-amber-500/40 text-amber-300';
  if (category === 'Ferrous') return 'border-blue-500/40 text-blue-300';
  return 'border-purple-500/40 text-purple-300';
}

function dropTargetFromPoint(x: number, y: number, drag: DragSession): DropHint | null {
  const stack = document.elementsFromPoint?.(x, y) ?? [];
  if (drag.kind === 'group') {
    const card = stack.map((element) => element.closest('[data-price-group]')).find((element): element is HTMLElement => element instanceof HTMLElement);
    if (!card) return null;
    const index = Number(card.dataset.index);
    const rect = card.getBoundingClientRect();
    return { kind: 'group', index: y > rect.top + rect.height / 2 ? index + 1 : index };
  }
  const item = stack.map((element) => element.closest('[data-price-item]')).find((element): element is HTMLElement => element instanceof HTMLElement);
  if (item) {
    const index = Number(item.dataset.index);
    const rect = item.getBoundingClientRect();
    return {
      kind: 'item',
      groupId: item.dataset.groupId || '',
      index: y > rect.top + rect.height / 2 ? index + 1 : index,
    };
  }
  const card = stack.map((element) => element.closest('[data-price-group]')).find((element): element is HTMLElement => element instanceof HTMLElement);
  if (!card) return null;
  const items = card.querySelector('[data-price-items]');
  const count = items ? items.querySelectorAll('[data-price-item]').length : 0;
  const top = items?.getBoundingClientRect().top ?? card.getBoundingClientRect().bottom;
  return { kind: 'item', groupId: card.dataset.groupId || '', index: y < top ? 0 : count };
}

export function MetalPriceList({
  groups,
  onGroupsChange,
  onRateChange,
  onTogglePopular,
  onEdit,
  onDelete,
  readOnly = false,
}: MetalPriceListProps) {
  const [newGroupName, setNewGroupName] = useState('');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const skipRenameBlur = useRef(false);
  const [dragging, setDragging] = useState<DragSession | null>(null);
  const [pointer, setPointer] = useState({ x: 0, y: 0 });
  const [dropHint, setDropHint] = useState<DropHint | null>(null);
  const groupsRef = useRef(groups);
  const onGroupsChangeRef = useRef(onGroupsChange);
  const dragRef = useRef<DragSession | null>(null);
  const scrollFrame = useRef<number | null>(null);
  groupsRef.current = groups;
  onGroupsChangeRef.current = onGroupsChange;

  useEffect(() => () => {
    if (scrollFrame.current != null) cancelAnimationFrame(scrollFrame.current);
  }, []);

  useEffect(() => {
    if (editingGroupId && !groups.some((group) => group.id === editingGroupId)) setEditingGroupId(null);
  }, [editingGroupId, groups]);

  const applyGroups = (next: ResolvedMetalGroup[]) => {
    if (next !== groups) onGroupsChange(next);
  };

  const finishDrag = (x: number, y: number) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (scrollFrame.current != null) cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = null;
    setDragging(null);
    setDropHint(null);
    if (!drag?.active) return;
    const target = dropTargetFromPoint(x, y, drag);
    if (!target) return;
    const current = groupsRef.current;
    const next = drag.kind === 'group'
      ? (target.kind === 'group' ? moveGroup(current, drag.groupId, target.index) : current)
      : (target.kind === 'item' && drag.metalId ? moveMetal(current, drag.metalId, target.groupId, target.index) : current);
    if (next !== current) onGroupsChangeRef.current(next);
  };

  const queueScroll = () => {
    if (scrollFrame.current != null) return;
    const step = () => {
      const drag = dragRef.current;
      if (!drag?.active) {
        scrollFrame.current = null;
        return;
      }
      const edge = 72;
      const delta = drag.y < edge ? -16 : drag.y > window.innerHeight - edge ? 16 : 0;
      if (delta) window.scrollBy(0, delta);
      setDropHint(dropTargetFromPoint(drag.x, drag.y, drag));
      scrollFrame.current = delta ? requestAnimationFrame(step) : null;
    };
    scrollFrame.current = requestAnimationFrame(step);
  };

  const startDrag = (event: React.PointerEvent<HTMLButtonElement>, drag: Omit<DragSession, 'pointerId' | 'startX' | 'startY' | 'x' | 'y' | 'active'>) => {
    if (event.button !== 0) return;
    try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { /* The pointer can already be gone on a quick tap. */ }
    dragRef.current = {
      ...drag,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      active: false,
    };
  };

  const moveDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!drag.active && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 8) return;
    drag.active = true;
    setDragging({ ...drag });
    setPointer({ x: event.clientX, y: event.clientY });
    setDropHint(dropTargetFromPoint(event.clientX, event.clientY, drag));
    queueScroll();
  };

  const endDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (dragRef.current && event.pointerId !== dragRef.current.pointerId) return;
    finishDrag(event.clientX, event.clientY);
  };

  const addGroup = () => {
    const result = createGroup(groups, newGroupName);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    setNewGroupName('');
    onGroupsChange(result.groups);
    toast.success(`Added the ${result.groups.at(-1)?.name} group`);
  };

  const commitRename = (groupId: string) => {
    const result = renameGroup(groups, groupId, draftName);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    setEditingGroupId(null);
    if (result.groups !== groups) onGroupsChange(result.groups);
  };

  return (
    <div className={dragging ? 'select-none' : undefined}>
      <div className="border-b border-slate-800 px-4 py-3 sm:px-6">
        <p className="text-sm leading-relaxed text-slate-300">
          {readOnly
            ? 'These are the yard’s current buy prices per pound. An administrator updates them. The scale uses this same list.'
            : 'Grades are grouped for the price list. Drag a handle, or use the arrows, to move a grade or a whole group. The order is saved with your scrap prices, so it stays put after a refresh and matches on the scale computer and your phone. Moving a grade does not change its price.'}
        </p>
        {!readOnly && <form
          className="mt-3 flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            addGroup();
          }}
        >
          <Input
            aria-label="New group name"
            value={newGroupName}
            onChange={(event) => setNewGroupName(event.target.value)}
            placeholder="New group, such as Copper, Steel, or Brass"
            className="h-11 border-slate-700 bg-slate-950 text-sm text-white"
          />
          <Button type="submit" className="h-11 bg-slate-800 text-white hover:bg-slate-700">
            <Plus className="h-4 w-4" /> Add group
          </Button>
        </form>}
      </div>

      {groups.length === 0 && (
        <p className="px-6 py-10 text-center text-sm text-slate-400">
          {readOnly ? 'No metal grades are on the price list yet.' : 'No metal grades configured. Tap "Add Metal Grade" to start building your buy list.'}
        </p>
      )}

      <div className="space-y-3 p-3 sm:p-4">
        {groups.map((group, groupIndex) => {
          const groupTop = dropHint?.kind === 'group' && dropHint.index === groupIndex;
          const groupBottom = dropHint?.kind === 'group' && dropHint.index === groups.length && groupIndex === groups.length - 1;
          const emptyDrop = group.metals.length === 0 && dropHint?.kind === 'item' && dropHint.groupId === group.id;
          return (
            <section
              key={group.id}
              data-price-group
              data-group-id={group.id}
              data-index={groupIndex}
              className={`overflow-hidden rounded-xl border bg-slate-950/50 ${emptyDrop ? 'border-emerald-400' : 'border-slate-800'} ${groupTop ? 'shadow-[inset_0_3px_0_0_#34d399]' : ''} ${groupBottom ? 'shadow-[inset_0_-3px_0_0_#34d399]' : ''}`}
            >
              <div className="flex items-center gap-1 border-b border-slate-800 bg-slate-950 px-2 py-2 sm:px-3">
                {!readOnly && <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  data-drag-handle
                  aria-label={`Drag to reorder ${group.name}`}
                  className="h-11 w-11 shrink-0 touch-none text-slate-400 hover:bg-slate-800 hover:text-white"
                  onPointerDown={(event) => startDrag(event, { kind: 'group', groupId: group.id, label: group.name })}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowUp') { event.preventDefault(); applyGroups(shiftGroup(groups, group.id, -1)); }
                    if (event.key === 'ArrowDown') { event.preventDefault(); applyGroups(shiftGroup(groups, group.id, 1)); }
                  }}
                >
                  <GripVertical className="h-5 w-5" />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label={`Move ${group.name} group up`} disabled={groupIndex === 0} onClick={() => applyGroups(shiftGroup(groups, group.id, -1))} className="h-11 w-11 text-slate-300 hover:bg-slate-800 hover:text-white">
                  <ChevronUp className="h-5 w-5" />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label={`Move ${group.name} group down`} disabled={groupIndex === groups.length - 1} onClick={() => applyGroups(shiftGroup(groups, group.id, 1))} className="h-11 w-11 text-slate-300 hover:bg-slate-800 hover:text-white">
                  <ChevronDown className="h-5 w-5" />
                </Button>
                </>}
                <div className="min-w-0 flex-1 px-2">
                  {editingGroupId === group.id ? (
                    <form
                      className="flex gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        commitRename(group.id);
                      }}
                    >
                      <Input
                        aria-label={`Rename ${group.name}`}
                        value={draftName}
                        autoFocus
                        onChange={(event) => setDraftName(event.target.value)}
                        onBlur={() => {
                          if (skipRenameBlur.current) {
                            skipRenameBlur.current = false;
                            return;
                          }
                          commitRename(group.id);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            skipRenameBlur.current = true;
                            setEditingGroupId(null);
                          }
                        }}
                        className="h-11 border-slate-700 bg-slate-900 text-sm font-bold text-white"
                      />
                    </form>
                  ) : (
                    <h3 title={group.name} className="break-words text-sm font-black tracking-wide text-white">
                      {group.name}
                      <span className="ml-2 text-xs font-semibold text-slate-500">{group.metals.length}</span>
                    </h3>
                  )}
                </div>
                {!readOnly && <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Rename ${group.name}`}
                  onClick={() => { setEditingGroupId(group.id); setDraftName(group.name); }}
                  className="h-11 w-11 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${group.name} group`}
                  disabled={group.metals.length > 0 || groups.length <= 1}
                  title={group.metals.length > 0 ? 'Move the grades out of this group first' : 'Remove this empty group'}
                  onClick={() => {
                    const result = removeGroup(groups, group.id);
                    if (result.error) toast.error(result.error);
                    else applyGroups(result.groups);
                  }}
                  className="h-11 w-11 text-slate-500 hover:bg-red-950 hover:text-red-300"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
                </>}
              </div>

              <ul data-price-items className="divide-y divide-slate-800">
                {group.metals.map((metal, index) => {
                  const showTop = dropHint?.kind === 'item' && dropHint.groupId === group.id && dropHint.index === index;
                  const showBottom = dropHint?.kind === 'item' && dropHint.groupId === group.id && dropHint.index === group.metals.length && index === group.metals.length - 1;
                  return (
                    <li
                      key={metal.id}
                      data-price-item
                      data-metal-id={metal.id}
                      data-group-id={group.id}
                      data-index={index}
                      className={`flex flex-col gap-2 px-2 py-2 sm:flex-row sm:items-center sm:px-3 ${dragging?.metalId === metal.id ? 'opacity-40' : ''} ${showTop ? 'shadow-[inset_0_3px_0_0_#34d399]' : ''} ${showBottom ? 'shadow-[inset_0_-3px_0_0_#34d399]' : ''}`}
                    >
                      <div className="flex min-w-0 items-start gap-1">
                      {!readOnly && <>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        data-drag-handle
                        aria-label={`Drag to reorder ${metal.name}`}
                        className="h-11 w-11 shrink-0 touch-none text-slate-500 hover:bg-slate-800 hover:text-white"
                        onPointerDown={(event) => startDrag(event, { kind: 'item', metalId: metal.id, groupId: group.id, label: metal.name })}
                        onPointerMove={moveDrag}
                        onPointerUp={endDrag}
                        onPointerCancel={endDrag}
                        onKeyDown={(event) => {
                          if (event.key === 'ArrowUp') { event.preventDefault(); applyGroups(shiftMetal(groups, metal.id, -1)); }
                          if (event.key === 'ArrowDown') { event.preventDefault(); applyGroups(shiftMetal(groups, metal.id, 1)); }
                        }}
                      >
                        <GripVertical className="h-5 w-5" />
                      </Button>
                      <div className="flex shrink-0">
                        <Button type="button" variant="ghost" size="icon" aria-label={`Move ${metal.name} up`} disabled={index === 0} onClick={() => applyGroups(shiftMetal(groups, metal.id, -1))} className="h-11 w-11 text-slate-300 hover:bg-slate-800 hover:text-white">
                          <ChevronUp className="h-5 w-5" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" aria-label={`Move ${metal.name} down`} disabled={index === group.metals.length - 1} onClick={() => applyGroups(shiftMetal(groups, metal.id, 1))} className="h-11 w-11 text-slate-300 hover:bg-slate-800 hover:text-white">
                          <ChevronDown className="h-5 w-5" />
                        </Button>
                      </div>
                      </>}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-white">{metal.name}</span>
                          <span className="font-mono text-[11px] text-slate-500">{metal.code}</span>
                          {metal.category !== group.name && (
                            <Badge variant="outline" className={`text-[10px] ${categoryTone(metal.category)}`}>{metal.category}</Badge>
                          )}
                        </div>
                        {metal.description && <p className="truncate text-[11px] text-slate-400">{metal.description}</p>}
                      </div>
                      </div>
                      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
                        {!readOnly && groups.length > 1 && (
                          <label className="flex min-w-[11rem] flex-1 items-center gap-2 text-[11px] text-slate-400">
                            Move to
                            <select
                              aria-label={`Move ${metal.name} to another group`}
                              value={group.id}
                              onChange={(event) => {
                                const target = groups.find((entry) => entry.id === event.target.value);
                                applyGroups(moveMetal(groups, metal.id, event.target.value, target?.metals.length ?? 0));
                              }}
                              className="h-11 min-w-[8rem] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-white"
                            >
                              {groups.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                            </select>
                          </label>
                        )}
                      <div className="ml-auto flex flex-col items-end gap-1">
                        {readOnly ? (
                          <p aria-label={`${metal.name} price per pound`} className="font-mono text-lg font-black text-emerald-300">
                            ${metal.ratePerLb.toFixed(2)}<span className="ml-1 text-xs font-semibold text-slate-400">/ lb</span>
                            {metal.isPopular ? <span className="ml-2 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">Popular</span> : null}
                          </p>
                        ) : (
                        <>
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-slate-500">$</span>
                          <Input
                            aria-label={`${metal.name} price per pound`}
                            type="number"
                            step="0.01"
                            value={metal.ratePerLb}
                            onChange={(event) => onRateChange(metal.id, parseFloat(event.target.value) || 0)}
                            className="h-11 w-24 border-slate-700 bg-slate-950 text-right font-mono text-xs font-bold text-emerald-400 sm:h-8"
                          />
                        </div>
                        <div className="flex items-center">
                          <Button type="button" variant="ghost" size="icon" aria-label={metal.isPopular ? `Remove ${metal.name} from popular quick picks` : `Pin ${metal.name} to popular quick picks`} onClick={() => onTogglePopular(metal)} className={`h-11 w-11 ${metal.isPopular ? 'text-amber-400 hover:bg-amber-950' : 'text-slate-600 hover:bg-slate-800 hover:text-amber-400'}`}>
                            <Star className={`h-4 w-4 ${metal.isPopular ? 'fill-amber-400' : ''}`} />
                          </Button>
                          <Button type="button" variant="ghost" size="icon" aria-label={`Edit ${metal.name}`} onClick={() => onEdit(metal)} className="h-11 w-11 text-slate-400 hover:bg-slate-800 hover:text-white">
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${metal.name}`} onClick={() => onDelete(metal)} className="h-11 w-11 text-slate-500 hover:bg-red-950 hover:text-red-400">
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                        </>
                        )}
                      </div>
                      </div>
                    </li>
                  );
                })}
                {group.metals.length === 0 && (
                  <li className="px-4 py-4 text-xs text-slate-500">Nothing in this group yet. Move a grade here from its list.</li>
                )}
              </ul>
            </section>
          );
        })}
      </div>

      {dragging && (
        <div className="pointer-events-none fixed z-[80] -translate-y-12 rounded-lg border border-emerald-500 bg-slate-900 px-3 py-2 text-xs font-bold text-white shadow-xl" style={{ left: pointer.x, top: pointer.y }}>
          {dragging.label}
        </div>
      )}
    </div>
  );
}
