import { defineHandler } from "nitro";
import { createError, getQuery, setResponseHeader } from "nitro/h3";
import type { PullYardVehicleStatus } from "../../../src/types/scrap";
import { queryInventory } from "../../utils/inventory";
import { loadMergedInventory } from "../../utils/inventoryState";
import { rewritePublicInventoryPhoto } from "../../utils/publicInventoryPhotos";
import { isPublicYardVehicle } from "../../../src/utils/vehicleLogSheet";

const SORT_OPTIONS = new Set([
  "dateSetInYard_asc", "dateSetInYard_desc",
  "year_asc", "year_desc",
  "make_asc", "make_desc",
  "model_asc", "model_desc",
  "price_asc", "price_desc",
]);
const STATUSES = new Set<PullYardVehicleStatus>(["PENDING", "AVAILABLE", "CRUSHED"]);

const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;
const boundedInteger = (value: string | undefined, fallback: number, min: number, max: number) => {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw createError({ statusCode: 400, statusMessage: `Expected an integer between ${min} and ${max}` });
  }
  return parsed;
};
const optionalNumber = (value: string | undefined) => {
  if (!value) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) throw createError({ statusCode: 400, statusMessage: "Invalid numeric filter" });
  return parsed;
};

export default defineHandler(async (event) => {
  const raw = getQuery(event);
  const page = boundedInteger(first(raw.page), 1, 1, 1_000_000);
  const limit = boundedInteger(first(raw.limit), 24, 1, 100);
  const sort = first(raw.sort) || "dateSetInYard_desc";
  const statusValue = first(raw.status)?.toUpperCase() as PullYardVehicleStatus | undefined;
  if (!SORT_OPTIONS.has(sort)) throw createError({ statusCode: 400, statusMessage: "Invalid inventory sort option" });
  if (statusValue && !STATUSES.has(statusValue)) throw createError({ statusCode: 400, statusMessage: "Invalid vehicle status" });

  const { vehicles, updatedAt } = await loadMergedInventory();
  const response = queryInventory(vehicles.filter(isPublicYardVehicle), {
    page,
    limit,
    search: first(raw.search)?.slice(0, 100),
    vin: first(raw.vin)?.slice(0, 120),
    section: first(raw.section)?.slice(0, 100),
    part: first(raw.part)?.slice(0, 100),
    status: statusValue,
    excludeCrushed: first(raw.excludeCrushed) === "true",
    yearMin: optionalNumber(first(raw.yearMin)),
    yearMax: optionalNumber(first(raw.yearMax)),
    priceMin: optionalNumber(first(raw.priceMin)),
    priceMax: optionalNumber(first(raw.priceMax)),
    sort,
  });
  const publicItems = response.items.map(({ purchasePrice: _purchasePrice, notes: _notes, originSource: _originSource, sourceTicketId: _sourceTicketId, history: _history, vehicleRevision: _revision, paymentMethod: _paymentMethod, stockNumber: _stockNumber, logCondition: _logCondition, partChecks, photoUrl, ...vehicle }) => ({
    ...vehicle,
    photoUrl: rewritePublicInventoryPhoto({ id: vehicle.id, photoUrl }),
    partChecks: partChecks?.map(({ name, status, checkedAt }) => ({ name, status, checkedAt, checkedBy: 'Yard staff' })),
  }));

  setResponseHeader(event, "Cache-Control", "no-store");
  return { ...response, items: publicItems, updatedAt };
});
