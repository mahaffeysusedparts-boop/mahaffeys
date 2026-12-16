import { describe, expect, it } from "vitest";
import type { ComplianceCaptures } from "../types/scrap";
import {
  SHED_PHOTO_WAIT_MS,
  SHED_SNAPSHOT_TIMEOUT_MS,
  applyShedPhotoToTicket,
  pickShedCamera,
  resolveWeightPhotoCamera,
  shedCameraChoices,
  shedPhotoMissNote,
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

  it("offers every live stream the Cameras page can show, and skips a stream id that is not a name", () => {
    const choices = shedCameraChoices([], [], [{ src: "tire shed", name: "Tire Shed" }, { src: "a/b", name: "Bad" }]);
    expect(choices.map((camera) => camera.id)).toEqual(["bridge-tire shed"]);
  });

  it("does not treat the live H-Shed camera as a camera named SHED", () => {
    const live = shedCameraChoices(
      [{ id: "cam-overview", name: "Scale Overview", isActive: true }],
      [],
      [{ src: "h-shed", name: "H-Shed" }],
    );
    expect(pickShedCamera(live)).toBeNull();
    expect(live.find((camera) => camera.name === "H-Shed")?.id).toBe("bridge-h-shed");
  });
});

describe("weight photo camera", () => {
  const cameras = shedCameraChoices(
    [
      { id: "cam-overview", name: "Scale Overview", isActive: true },
      { id: "cam-shed", name: "SHED", isActive: true },
    ],
    [],
    [{ src: "h-shed", name: "H-Shed" }, { src: "a-front", name: "A-Front" }],
  );
  const scales = [{ id: "truck", evidenceCameras: { load: "bridge-h-shed", vehicle: "bridge-a-front" } }];

  it("uses the selected Load camera instead of the camera named SHED", () => {
    expect(resolveWeightPhotoCamera(scales, cameras, "truck")).toEqual({
      camera: { id: "bridge-h-shed", name: "H-Shed", isActive: true },
      reason: null,
    });
  });

  it("keeps a camera named SHED when Load is not selected", () => {
    expect(resolveWeightPhotoCamera([{ id: "truck", evidenceCameras: { vehicle: "bridge-a-front" } }], cameras, "truck").camera?.id).toBe("cam-shed");
  });

  it("says why no picture will be taken when nothing is selected and no camera is named SHED", () => {
    const overview = shedCameraChoices(
      [{ id: "cam-overview", name: "Scale Overview", isActive: true }],
      [],
      [{ src: "h-shed", name: "H-Shed" }],
    );
    expect(resolveWeightPhotoCamera([{ id: "truck" }], overview, "truck")).toEqual({
      camera: null,
      reason: "No load camera is selected for this scale.",
    });
  });

  it("does not replace a missing Load camera with a different one", () => {
    expect(resolveWeightPhotoCamera([{ id: "truck", evidenceCameras: { load: "bridge-gone" } }], cameras, "truck")).toEqual({
      camera: null,
      reason: "The selected load camera is no longer available.",
    });
    expect(resolveWeightPhotoCamera([], cameras, "missing-scale").reason).toBe("That scale is no longer configured.");
  });
});

describe("desk note when the picture is missed", () => {
  it("shows the real reason instead of always naming the SHED camera", () => {
    expect(shedPhotoMissNote("The H-Shed camera did not take a picture.")).toBe("Weight saved. The H-Shed camera did not take a picture.");
    expect(shedPhotoMissNote("No load camera is selected for this scale")).toBe("Weight saved. No load camera is selected for this scale.");
    expect(shedPhotoMissNote("")).toBe("Weight saved. The scale camera did not take a picture.");
    expect(shedPhotoMissNote("The H-Shed camera could not be reached.")).not.toMatch(/SHED camera did not take a picture/);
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
