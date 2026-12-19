export type PublicInventoryPhotoSize = "thumb" | "detail";

export function publicInventoryPhotoSrc(
  vehicle: { id?: string; photoUrl?: string | null },
  size: PublicInventoryPhotoSize = "thumb",
): string {
  if (!vehicle.id || !vehicle.photoUrl) return "";
  if (vehicle.photoUrl.startsWith("/api/public/inventory-photo/")) {
    const url = new URL(vehicle.photoUrl, "http://localhost");
    url.searchParams.set("size", size);
    return `${url.pathname}${url.search}`;
  }
  return `/api/public/inventory-photo/${encodeURIComponent(vehicle.id)}?size=${size}`;
}
