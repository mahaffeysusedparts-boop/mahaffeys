import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { GENERAL_GUIDE_NOTE, learnSeedRecords } from "./learnSeed";
import { LEARN_CATEGORIES } from "./learnModel";
import { copperGradingCheatSheetPdfBase64 } from "../seeds/learn/copperGradingCheatSheet";

describe("learn starter content", () => {
  const records = learnSeedRecords();

  it("keeps the copper cheat sheet and does not leave a category empty of real material", () => {
    const sheet = records.find((record) => record.title === "Copper Grading Cheat Sheet");
    expect(sheet).toMatchObject({ kind: "file", category: "Copper & Metal Grading", fileName: "copper-grading-cheat-sheet.pdf" });
    for (const category of LEARN_CATEGORIES) {
      expect(records.some((record) => record.category === category)).toBe(true);
    }
    expect(new Set(records.map((record) => record.id)).size).toBe(records.length);
  });

  it("marks yard practice as general and the statute as not legal advice", () => {
    const general = records.filter((record) => record.category !== "How to Use the App" && record.kind === "guide");
    expect(general.length).toBeGreaterThan(0);
    for (const record of general) expect(record.bodyMarkdown).toContain(GENERAL_GUIDE_NOTE);
    const statute = records.find((record) => record.title === "South Carolina scrap buying rules");
    expect(statute?.bodyMarkdown).toContain("not legal advice");
    expect(statute?.bodyMarkdown).toContain("https://www.scstatehouse.gov/code/t16c017.php");
    expect(statute?.bodyMarkdown).toContain("one year");
  });

  it("embeds the same PDF bytes that are stored next to the seed", async () => {
    const file = await readFile(new URL("../seeds/learn/copper-grading-cheat-sheet.pdf", import.meta.url));
    const embedded = Buffer.from(copperGradingCheatSheetPdfBase64, "base64");
    expect(embedded.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(createHash("sha256").update(embedded).digest("hex")).toBe(createHash("sha256").update(file).digest("hex"));
  });
});
