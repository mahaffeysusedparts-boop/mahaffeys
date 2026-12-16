import { describe, expect, it } from "vitest";
import type { ComplianceCaptures } from "../types/scrap";
import {
  SHED_PHOTO_WAIT_MS,
  SHED_SNAPSHOT_TIMEOUT_MS,
  applyShedPhotoToTicket,
  pickShedCamera,
  shedCameraChoices,
} from "./shedPhoto";

const upload = "/api/uploads/11111111-1111-1111-1111-111111111111";

describe("SHED camera selection", () => {
  const cameras = shedCameraChoices(
    [
      { id: "cam-overview", name: "Scale Overview", isActive: true },
      { id: "cam-shed", name: "SHED", isActive: true },
      { id: "cam-paused", name: "shed", isActive: false, provider: "LOCAL" },
      { id: "adc-copied", name: "SHED", isActive: true, provider: "ALARM_COM" },
    ],
    [
      { deviceId: "cloud-shed", name: "Shed", isActive: true },
      { deviceId: "front", name: "Front gate", isActive: true },
      { deviceId: "off", name: "SHED", isActive: false },
    ],
  );

  it("uses the yard camera named SHED and ignores Scale Overview and Alarm.com copies", () => {
    expect(pickShedCamera(cameras)?.id).toBe("cam-shed");
  });

  it("matches the name without caring about capitalization", () => {
    expect(pickShedCamera(shedCameraChoices([{ id: "cam-1", name: "  Shed  ", isActive: true }], []))?.id).toBe("cam-1");
    expect(pickShedCamera(shedCameraChoices([{ id: "cam-1", name: "Shed door", isActive: true }], []))).toBeNull();
  });

  it("uses an Alarm.com camera named SHED only when no yard camera has that name", () => {
    const cloudOnly = shedCameraChoices(
      [{ id: "cam-overview", name: "Scale Overview", isActive: true }],
      [{ deviceId: "cloud-shed", name: "SHED", isActive: true }],
    );
    expect(pickShedCamera(cloudOnly)?.id).toBe("adc-cloud-shed");
    expect(pickShedCamera(shedCameraChoices([], [{ deviceId: "front", name: "Front gate", isActive: true }]))).toBeNull();
  });

  it("skips a paused camera named SHED", () => {
    expect(pickShedCamera(shedCameraChoices([{ id: "cam-shed", name: "SHED", isActive: false }], []))).toBeNull();
  });
});

describe("shed photo on the ticket", () => {
  const ticket: { complianceCaptures: ComplianceCaptures } = {
    complianceCaptures: { idPhotoUrl: "/api/uploads/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", personPhotoUrl: "/kept" },
  };

  it("saves the inbound frame as the load picture and the outbound frame as the seller's vehicle", () => {
    const inbound = applyShedPhotoToTicket(ticket, "SCALE_IN", upload);
    expect(inbound.complianceCaptures?.loadPhotoUrl).toBe(upload);
    expect(inbound.complianceCaptures?.idPhotoUrl).toBe(ticket.complianceCaptures.idPhotoUrl);
    expect(inbound.complianceCaptures?.vehiclePhotoUrl).toBeUndefined();
    const outbound = applyShedPhotoToTicket(inbound, "SCALE_OUT", upload);
    expect(outbound.complianceCaptures?.vehiclePhotoUrl).toBe(upload);
    expect(outbound.complianceCaptures?.loadPhotoUrl).toBe(upload);
  });

  it("leaves the ticket alone when the camera missed or the weight is not an in or out", () => {
    expect(applyShedPhotoToTicket(ticket, "SCALE_IN", undefined)).toBe(ticket);
    expect(applyShedPhotoToTicket(ticket, "SCALE_OUT", "http://camera/shot")).toBe(ticket);
    expect(applyShedPhotoToTicket(ticket, "SINGLE_WEIGHT", upload)).toBe(ticket);
    expect(applyShedPhotoToTicket(ticket, "SPLIT_GROSS", upload)).toBe(ticket);
  });
});

describe("shed snapshot wait", () => {
  it("gives a slow camera time to answer before the desk gives up", () => {
    expect(SHED_SNAPSHOT_TIMEOUT_MS).toBeGreaterThanOrEqual(20_000);
    expect(SHED_PHOTO_WAIT_MS).toBeGreaterThan(SHED_SNAPSHOT_TIMEOUT_MS);
  });
});
