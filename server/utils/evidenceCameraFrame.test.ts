import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ bridge: vi.fn(), adc: vi.fn(), local: vi.fn() }));
vi.mock("./go2rtcSnapshot", () => ({ acquireGo2rtcFrame: mocks.bridge }));
vi.mock("./alarmComClient", () => ({ getAdcSnapshotCached: mocks.adc }));
vi.mock("./cameraSnapshots", () => ({ acquireCameraSnapshot: mocks.local }));

import { cameraFailureReason, captureEvidenceCameraFrame } from "./evidenceCameraFrame";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("evidence camera frames", () => {
  it("reads a live bridge camera without the Alarm.com login", async () => {
    mocks.bridge.mockResolvedValue({ bytes: Buffer.from("jpeg"), contentType: "image/jpeg", capturedAt: "2026-12-16T00:00:00.000Z" });
    const frame = await captureEvidenceCameraFrame({ id: "bridge-h-shed", name: "H-Shed" });
    expect(frame.bytes.toString()).toBe("jpeg");
    expect(mocks.bridge).toHaveBeenCalledWith("h-shed", undefined, 15_000);
    expect(mocks.adc).not.toHaveBeenCalled();
    expect(mocks.local).not.toHaveBeenCalled();
  });

  it("still uses the saved Alarm.com login only for a synced camera", async () => {
    const body = Uint8Array.from([1, 2, 3]).buffer;
    mocks.adc.mockResolvedValue({ body, contentType: "image/jpeg", capturedAt: Date.parse("2026-12-16T00:00:00.000Z"), fromCache: false });
    const frame = await captureEvidenceCameraFrame({ id: "adc-front", name: "Front" });
    expect(mocks.adc).toHaveBeenCalledWith("front");
    expect(mocks.bridge).not.toHaveBeenCalled();
    expect(frame.contentType).toBe("image/jpeg");
  });

  it("keeps a local camera on the local snapshot path", async () => {
    mocks.local.mockResolvedValue({ cameraId: "cam-overview", bytes: Buffer.from("local"), contentType: "image/jpeg", capturedAt: "2026-12-16T00:00:00.000Z" });
    await captureEvidenceCameraFrame({ id: "cam-overview", name: "Scale Overview" }, undefined, 25_000);
    expect(mocks.local).toHaveBeenCalledWith("cam-overview", undefined, 25_000);
    expect(mocks.bridge).not.toHaveBeenCalled();
    expect(mocks.adc).not.toHaveBeenCalled();
  });

  it("names the camera in the reason the desk can show", () => {
    expect(cameraFailureReason("H-Shed", new Error("The H-Shed camera did not return a picture."))).toBe("The H-Shed camera did not return a picture.");
    expect(cameraFailureReason("H-Shed", new Error("Camera disconnected"))).toBe("The H-Shed camera did not take a picture. Camera disconnected.");
    expect(cameraFailureReason("H-Shed", new Error(""))).toBe("The H-Shed camera could not be reached.");
  });
});
