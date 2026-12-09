import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "./markdown";

describe("learn markdown", () => {
  it("renders button names and safe links", () => {
    const inlines = parseInline("Tap **Sign In** and read [the statute](https://www.scstatehouse.gov/code/t16c017.php).");
    expect(inlines.map((item) => item.type)).toEqual(["text", "strong", "text", "link", "text"]);
    expect(parseInline("[bad](javascript:alert(1))")[0]).toMatchObject({ type: "text" });
  });

  it("keeps steps as a list and does not treat html as markup", () => {
    const blocks = parseMarkdown("## Steps\n\n- One\n- Two\n\n<script>alert(1)</script>");
    expect(blocks[0]).toMatchObject({ type: "heading" });
    expect(blocks[1]).toMatchObject({ type: "list" });
    expect(blocks[2]).toMatchObject({ type: "paragraph" });
    const paragraph = blocks[2];
    if (paragraph.type !== "paragraph") throw new Error("expected paragraph");
    expect(paragraph.inlines[0]).toMatchObject({ type: "text", text: "<script>alert(1)</script>" });
  });
});
