import { describe, expect, it } from "vitest";
import { publicInventoryPhotoSrc } from "./publicInventoryPhoto";

describe("publicInventoryPhotoSrc", () => {
  it("asks the public thumbnail endpoint for catalog cards", () => {
    expect(publicInventoryPhotoSrc({ id: "veh-1", photoUrl: "https://cdn.example/full.jpg" })).toBe(
      "/api/public/inventory-photo/veh-1?size=thumb",
    );
  });

  it("keeps rewritten inventory photo URLs and can request a larger detail image", () => {
    expect(publicInventoryPhotoSrc({
      id: "veh-1",
      photoUrl: "/api/public/inventory-photo/veh-1?size=thumb&v=abc123",
    }, "detail")).toBe("/api/public/inventory-photo/veh-1?size=detail&v=abc123");
  });

  it("returns an empty source when the vehicle has no photo", () => {
    expect(publicInventoryPhotoSrc({ id: "veh-1" })).toBe("");
  });
});
