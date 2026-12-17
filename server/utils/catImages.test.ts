import { mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CAT_IMAGE_CACHE_CONTROL, readCatImage, resolveCatImageDirectory, sanitizeCatImageFilename } from "./catImages";

const { requireUser } = vi.hoisted(() => ({ requireUser: vi.fn() }));

vi.mock("nitro", () => ({ defineHandler: (handler: unknown) => handler }));
vi.mock("nitro/h3", () => ({
  getRouterParam: (event: { context: { params: Record<string, string> } }, name: string) => event.context.params[name],
  createError: (error: { statusCode: number; statusMessage: string }) => Object.assign(new Error(error.statusMessage), error),
}));
vi.mock("./auth", () => ({ requireUser }));

import catImageRoute from "../routes/api/cat-images/[filename].get";

const handle = catImageRoute as unknown as (event: { context: { params: Record<string, string> } }) => Promise<Response>;

describe("converter image filenames", () => {
  it("rejects traversal and non-image names", () => {
    expect(sanitizeCatImageFilename("17410-0P020.webp")).toBe("17410-0P020.webp");
    expect(sanitizeCatImageFilename("photo.PNG")).toBe("photo.PNG");
    for (const bad of ["../secret.webp", "..\\secret.webp", "/etc/passwd", "a/b.webp", "a.webp/../../x", "..", "photo.svg", "photo.html", "photo.webp\0.jpg", "", "%2e%2e%2fsecret.webp"]) {
      expect(sanitizeCatImageFilename(bad)).toBeNull();
    }
  });
});

describe("converter image files", () => {
  let directory: string;
  let outside: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "cat-images-"));
    outside = await mkdtemp(join(tmpdir(), "cat-outside-"));
    vi.stubEnv("NITRO_CAT_IMAGE_DIR", directory);
    requireUser.mockResolvedValue({ id: "clerk", fullName: "Jackson" });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("uses the override directory and falls back outside .output", () => {
    expect(resolveCatImageDirectory()).toBe(directory);
    vi.stubEnv("NITRO_CAT_IMAGE_DIR", "");
    expect(resolveCatImageDirectory().endsWith("/data/cat-images")).toBe(true);
  });

  it("serves a webp from the directory with a year-long immutable cache", async () => {
    await writeFile(join(directory, "tacoma.webp"), Buffer.from("RIFFWEBP"));
    const image = await readCatImage("tacoma.webp", directory);
    expect(image?.contentType).toBe("image/webp");
    expect(Buffer.from(image!.bytes).toString()).toBe("RIFFWEBP");

    const response = await handle({ context: { params: { filename: "tacoma.webp" } } });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/webp");
    expect(response.headers.get("Cache-Control")).toBe(CAT_IMAGE_CACHE_CONTROL);
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(await response.text()).toBe("RIFFWEBP");
  });

  it("does not follow a symlink out of the image directory", async () => {
    await writeFile(join(outside, "secret.png"), Buffer.from("secret"));
    await symlink(join(outside, "secret.png"), join(directory, "link.png"));
    expect(await readCatImage("link.png", directory)).toBeNull();
    await expect(handle({ context: { params: { filename: "link.png" } } })).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rejects a traversal name before reading", async () => {
    await expect(handle({ context: { params: { filename: "../secret.webp" } } })).rejects.toMatchObject({ statusCode: 400 });
    expect(requireUser).toHaveBeenCalled();
  });
});
