import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("./apiClient", () => ({ apiRequest: mocks.apiRequest }));

import { captureShedPhoto } from "./scaleEvidenceCapture";

beforeEach(() => vi.resetAllMocks());

describe("scale evidence capture", () => {
  it("returns the saved picture", async () => {
    mocks.apiRequest.mockResolvedValue({ attached: true, url: "/api/uploads/11111111-1111-1111-1111-111111111111", capturedAt: "2026-12-16T00:00:00.000Z" });
    await expect(captureShedPhoto("truck")).resolves.toEqual({
      url: "/api/uploads/11111111-1111-1111-1111-111111111111",
      capturedAt: "2026-12-16T00:00:00.000Z",
    });
    expect(mocks.apiRequest.mock.calls[0][1].body).toBe(JSON.stringify({ scaleId: "truck" }));
  });

  it("keeps the server's reason when the picture is missed", async () => {
    mocks.apiRequest.mockResolvedValue({ attached: false, reason: "The H-Shed camera did not take a picture." });
    const photo = await captureShedPhoto("truck");
    expect(photo).toEqual({ missed: true, reason: "The H-Shed camera did not take a picture." });
    expect(photo.reason).not.toMatch(/named SHED|SHED camera did not/);
  });

  it("does not invent a SHED message when the camera does not answer", async () => {
    mocks.apiRequest.mockRejectedValue(Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }));
    const photo = await captureShedPhoto("truck");
    expect(photo).toEqual({ missed: true, reason: "The camera did not answer in time." });
  });
});
