import { describe, expect, it } from "vitest";
import {
  isPublicInventoryPath,
  publicInventoryPageLocation,
  publicInventoryPagePath,
  publicInventoryPageTitle,
} from "./publicInventoryAnalytics";

describe("public inventory analytics paths", () => {
  it("tracks only public inventory routes and strips VINs from the reported path", () => {
    expect(isPublicInventoryPath("/inventory")).toBe(true);
    expect(isPublicInventoryPath("/inventory/vehicle/1HGCM82633A004352")).toBe(true);
    expect(isPublicInventoryPath("/intake")).toBe(false);
    expect(isPublicInventoryPath("/settings")).toBe(false);
    expect(publicInventoryPagePath("/inventory/vehicle/1HGCM82633A004352")).toBe("/inventory/vehicle");
    expect(publicInventoryPageLocation("https://app.mahaffeysusedparts.com", "/inventory/vehicle/1HGCM82633A004352")).toBe(
      "https://app.mahaffeysusedparts.com/inventory/vehicle",
    );
    expect(publicInventoryPageTitle({ year: 2004, make: "Honda", model: "Civic" })).toBe("2004 Honda Civic");
    expect(publicInventoryPageTitle({ year: 2004, make: "Honda", model: "Civic" })).not.toContain("1HGCM82633A004352");
  });
});
