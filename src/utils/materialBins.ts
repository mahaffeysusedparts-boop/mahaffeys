/** Shared bin-weight helpers used by the yard screens and the server. */

export const BIN_LABEL_ORIGIN = 'https://app.mahaffeysusedparts.com';
export const BIN_CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const BIN_CODE_LENGTH = 10;
export const BIN_CODE_PATTERN = /^[abcdefghjkmnpqrstuvwxyz23456789]{10}$/;

export type MaterialBinAction = 'CREATED' | 'UPDATED' | 'ARCHIVED' | 'RESTORED' | 'ADD' | 'REMOVE' | 'SET' | 'CORRECT';
export type MaterialBinWeightAction = 'ADD' | 'REMOVE' | 'SET';

export interface MaterialBinRecord {
  id: string;
  code: string;
  name: string;
  materialId: string;
  materialName: string;
  location: string | null;
  notes: string | null;
  currentLbs: number;
  archivedAt: string | null;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string | null;
  updatedByName: string | null;
}

export interface MaterialBinEvent {
  id: string;
  binId: string;
  action: MaterialBinAction;
  amountLbs: number | null;
  beforeLbs: number;
  afterLbs: number;
  note: string | null;
  actorId: string;
  actorName: string;
  sourceTicketId: string | null;
  sourceLineId: string | null;
  correctsEventId: string | null;
  createdAt: string;
}

export interface MaterialBinMaterial {
  id: string;
  name: string;
  category: string;
  code: string;
}

export interface MaterialBinGroup {
  materialId: string;
  materialName: string;
  totalLbs: number;
  bins: MaterialBinRecord[];
}

export function roundBinLbs(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10) / 10;
}

export function formatBinLbs(lbs: number): string {
  return roundBinLbs(lbs).toLocaleString('en-US', { maximumFractionDigits: 1 });
}

export function formatBinTons(lbs: number): string {
  return (roundBinLbs(lbs) / 2000).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
}

export function isBinCode(value: string): boolean {
  return BIN_CODE_PATTERN.test(value);
}

export function binPagePath(code: string): string {
  return `/bins/${encodeURIComponent(code)}`;
}

/** Printed labels always point at the live yard app so a reprint stays valid. */
export function binQrUrl(code: string): string {
  return `${BIN_LABEL_ORIGIN}${binPagePath(code)}`;
}

export function parseBinWeight(value: unknown): number | null {
  const amount = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (!Number.isFinite(amount)) return null;
  return roundBinLbs(amount);
}

export function nextBinWeight(action: MaterialBinWeightAction, beforeLbs: number, amountLbs: number): number {
  const before = roundBinLbs(beforeLbs);
  const amount = roundBinLbs(amountLbs);
  if (action === 'ADD') return roundBinLbs(before + amount);
  if (action === 'REMOVE') return roundBinLbs(before - amount);
  return amount;
}

export function wouldGoNegative(afterLbs: number): boolean {
  return roundBinLbs(afterLbs) < 0;
}

export function groupBinsByMaterial(bins: readonly MaterialBinRecord[]): MaterialBinGroup[] {
  const groups = new Map<string, MaterialBinGroup>();
  for (const bin of bins) {
    const existing = groups.get(bin.materialId);
    if (existing) {
      existing.bins.push(bin);
      existing.totalLbs = roundBinLbs(existing.totalLbs + bin.currentLbs);
      if (!existing.materialName && bin.materialName) existing.materialName = bin.materialName;
    } else {
      groups.set(bin.materialId, {
        materialId: bin.materialId,
        materialName: bin.materialName,
        totalLbs: roundBinLbs(bin.currentLbs),
        bins: [bin],
      });
    }
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      bins: [...group.bins].sort((a, b) => a.name.localeCompare(b.name) || a.code.localeCompare(b.code)),
    }))
    .sort((a, b) => a.materialName.localeCompare(b.materialName) || a.materialId.localeCompare(b.materialId));
}

export function binLabelModel(bin: Pick<MaterialBinRecord, 'code' | 'name' | 'materialName' | 'location'>) {
  return {
    materialName: bin.materialName,
    binName: bin.name,
    location: bin.location,
    qrUrl: binQrUrl(bin.code),
    scanText: 'Scan to add / remove / set weight',
    yardName: "Mahaffey's Used Cars & Parts",
  };
}

export function actionLabel(action: MaterialBinAction): string {
  if (action === 'ADD') return 'Added';
  if (action === 'REMOVE') return 'Removed';
  if (action === 'SET') return 'Set balance';
  if (action === 'CORRECT') return 'Corrected';
  if (action === 'CREATED') return 'Created';
  if (action === 'UPDATED') return 'Edited';
  if (action === 'ARCHIVED') return 'Archived';
  return 'Restored';
}
