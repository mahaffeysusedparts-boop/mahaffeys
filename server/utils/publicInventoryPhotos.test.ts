import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  decodeImageDataUrl,
  isBlockedAddress,
  parsePublicPhotoSize,
  publicInventoryPhotoPath,
  resizePhoto,
  rewritePublicInventoryPhoto,
} from "./publicInventoryPhotos";

function sampleJpeg(width: number, height: number) {
  const directory = mkdtempSync(join(tmpdir(), "mahaffeys-photo-test-"));
  const output = join(directory, "source.jpg");
  const result = spawnSync("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "lavfi", "-i", `color=c=red:s=${width}x${height}`,
    "-frames:v", "1", output,
  ]);
  if (result.status !== 0) {
    rmSync(directory, { recursive: true, force: true });
    throw new Error(result.stderr.toString() || "Unable to create sample JPEG");
  }
  const bytes = readFileSync(output);
  rmSync(directory, { recursive: true, force: true });
  return bytes;
}

describe("public inventory photos", () => {
  it("rewrites catalog photos to same-origin thumbnails and never returns embedded image data", () => {
    const rewritten = rewritePublicInventoryPhoto({
      id: "veh-1",
      photoUrl: `data:image/jpeg;base64,${"A".repeat(200)}`,
    });
    expect(rewritten).toMatch(/^\/api\/public\/inventory-photo\/veh-1\?size=thumb&v=/);
    expect(rewritten).not.toContain("data:image");
    expect(publicInventoryPhotoPath("veh 2", "detail", "abc")).toBe("/api/public/inventory-photo/veh%202?size=detail&v=abc");
  });

  it("blocks private and loopback photo hosts", () => {
    expect(isBlockedAddress("127.0.0.1")).toBe(true);
    expect(isBlockedAddress("10.0.0.8")).toBe(true);
    expect(isBlockedAddress("192.168.1.20")).toBe(true);
    expect(isBlockedAddress("172.16.4.1")).toBe(true);
    expect(isBlockedAddress("8.8.8.8")).toBe(false);
    expect(parsePublicPhotoSize("detail")).toBe("detail");
    expect(parsePublicPhotoSize("full")).toBe("thumb");
  });

  it("decodes embedded JPEG data URLs", () => {
    const jpeg = sampleJpeg(32, 24);
    const decoded = decodeImageDataUrl(`data:image/jpeg;base64,${jpeg.toString("base64")}`);
    expect(decoded?.contentType).toBe("image/jpeg");
    expect(decoded?.bytes.equals(jpeg)).toBe(true);
  });

  it("resizes a large photo down to a lightweight thumbnail", async () => {
    const original = sampleJpeg(1600, 1200);
    const thumb = await resizePhoto(original, "image/jpeg", 640);
    expect(thumb.length).toBeGreaterThan(100);
    expect(thumb.length).toBeLessThan(original.length);
    expect(thumb.subarray(0, 2).equals(Buffer.from([0xff, 0xd8]))).toBe(true);
  });
});
