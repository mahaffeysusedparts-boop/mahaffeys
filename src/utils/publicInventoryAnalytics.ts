/** Public inventory GA4 helpers. VIN-bearing paths stay off Google Analytics. */

export const PUBLIC_INVENTORY_MEASUREMENT_ID = "G-DY53WLZDPS";

export function isPublicInventoryPath(pathname: string): boolean {
  return pathname === "/inventory" || pathname.startsWith("/inventory/vehicle/");
}

export function publicInventoryPagePath(pathname: string): string {
  if (pathname.startsWith("/inventory/vehicle/")) return "/inventory/vehicle";
  if (pathname === "/inventory") return "/inventory";
  return "/inventory";
}

export function publicInventoryPageTitle(input: { year?: number; make?: string; model?: string } | null | undefined): string {
  const title = [input?.year, input?.make, input?.model].filter(Boolean).join(" ").trim();
  return title || "Vehicle inventory";
}

export function publicInventoryPageLocation(origin: string, pathname: string): string {
  return `${origin.replace(/\/$/, "")}${publicInventoryPagePath(pathname)}`;
}
