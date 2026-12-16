import { expect, it } from "vitest";
import { liveScaleCapturePounds } from "./liveScaleCapture";

const live = { connected: true, stale: false, isStable: true, unit: "LBS" as const, grossWeight: 18420.4 };

it("captures the live gross in pounds only while the scale reading is current and stable", () => {
  expect(liveScaleCapturePounds(live)).toBe(18420.4);
  expect(liveScaleCapturePounds({ ...live, unit: "KG", grossWeight: 1 })).toBe(2.2);
  expect(liveScaleCapturePounds({ ...live, stale: true })).toBeNull();
  expect(liveScaleCapturePounds({ ...live, connected: false })).toBeNull();
  expect(liveScaleCapturePounds({ ...live, isStable: false })).toBeNull();
  expect(liveScaleCapturePounds({ ...live, grossWeight: -1 })).toBeNull();
});
