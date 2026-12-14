export type BinDeductionItem = { id: string; name: string; enabled: boolean; estimate?: boolean } & (
  { mode: 'FIXED'; pounds: number } | { mode: 'RANGED'; minPounds: number; maxPounds: number }
);
export interface BinDeductionCatalog { revision: number; starterPresetsVersion?: number; items: BinDeductionItem[] }
export interface BinSelection { itemId: string; quantity: number; poundsPerUnit?: number }
export interface BinDeductionEntry { itemId: string; name: string; quantity: number; poundsPerUnit: number }
export interface BinReview {
  cycleId: string; revision: number; catalogRevision: number; items: BinDeductionEntry[];
  totalLbs: number; employeeId: string; employeeName: string; submittedAt: string;
}
export interface BinReviewAcknowledgment { cycleId: string; reviewRevision: number; missingReviewAcknowledged?: true }
export interface MissingBinReview { cycleId: string; actorId: string; actorName: string; acknowledgedAt: string }
export interface BinCycle { cycleId: string; ticketId: string; number: number; sellerName: string; plate: string; inLbs: number; open: boolean; review: BinReview | null }

/** Bump when the starter list changes. A saved catalog at this version is never refilled. */
export const STARTER_PRESET_VERSION = 1;

/**
 * Typical empty weights, in pounds, for containers people bring into a Carolinas scrapyard.
 * These are estimates, not scale readings. Saved catalogs keep their own weights.
 */
export const STARTER_BIN_PRESETS: BinDeductionItem[] = [
  { id: 'bucket-5gal', name: '5-gallon bucket', enabled: true, mode: 'FIXED', pounds: 2, estimate: true },
  { id: 'steel-drum-55', name: '55-gallon steel drum', enabled: true, mode: 'FIXED', pounds: 40, estimate: true },
  { id: 'plastic-drum-55', name: '55-gallon plastic drum', enabled: true, mode: 'FIXED', pounds: 22, estimate: true },
  { id: 'steel-drum-30', name: '30-gallon steel drum', enabled: true, mode: 'FIXED', pounds: 26, estimate: true },
  { id: 'gaylord', name: 'Gaylord box', enabled: true, mode: 'FIXED', pounds: 30, estimate: true },
  { id: 'wood-pallet', name: 'Wooden pallet', enabled: true, mode: 'FIXED', pounds: 40, estimate: true },
  { id: 'plastic-pallet', name: 'Plastic pallet', enabled: true, mode: 'FIXED', pounds: 28, estimate: true },
  { id: 'ibc-tote', name: 'IBC tote', enabled: true, mode: 'FIXED', pounds: 135, estimate: true },
  { id: 'plastic-tote', name: 'Plastic tote', enabled: true, mode: 'FIXED', pounds: 6, estimate: true },
  { id: 'passenger-tire', name: 'Passenger tire', enabled: true, mode: 'FIXED', pounds: 22, estimate: true },
  { id: 'truck-tire', name: 'Truck tire', enabled: true, mode: 'FIXED', pounds: 110, estimate: true },
  { id: 'steel-wheel', name: 'Steel wheel', enabled: true, mode: 'FIXED', pounds: 20, estimate: true },
  { id: 'propane-20', name: '20 lb propane tank (empty)', enabled: true, mode: 'FIXED', pounds: 18, estimate: true },
  { id: 'propane-100', name: '100 lb propane tank (empty)', enabled: true, mode: 'FIXED', pounds: 70, estimate: true },
  { id: 'small-steel-bin', name: 'Small steel bin (about 1/2 yard)', enabled: true, mode: 'FIXED', pounds: 400, estimate: true },
  { id: 'bulk-bag', name: 'Bulk bag', enabled: true, mode: 'FIXED', pounds: 5, estimate: true },
  { id: 'shopping-cart', name: 'Shopping cart', enabled: true, mode: 'FIXED', pounds: 40, estimate: true },
  { id: 'milk-crate', name: 'Milk crate', enabled: true, mode: 'FIXED', pounds: 4, estimate: true },
];

const ORIGINAL_BIN_ITEMS: BinDeductionItem[] = [
  { id: 'dirt', name: 'Dirt, Mud, & Excessive Rust', enabled: true, mode: 'FIXED', pounds: 5 },
  { id: 'tire', name: 'Tire', enabled: true, mode: 'FIXED', pounds: 150 },
  { id: 'fluids', name: 'Fluids & Hazardous Liquids', enabled: true, mode: 'RANGED', minPounds: 5, maxPounds: 50 },
  { id: 'tanks', name: 'Tanks', enabled: true, mode: 'FIXED', pounds: 200 },
];

export const DEFAULT_BIN_CATALOG: BinDeductionCatalog = {
  revision: 1,
  starterPresetsVersion: STARTER_PRESET_VERSION,
  items: [...ORIGINAL_BIN_ITEMS, ...STARTER_BIN_PRESETS],
};
