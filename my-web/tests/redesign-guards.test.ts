import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { printWhenFontsReady } from "@/app/admin/tracking-slip/print-when-ready";

describe("redesign guards", () => {
  it("ghost-button ink colour cannot outrank the red quotation-cancel button", () => {
    const css = readFileSync("app/admin/buttons.css", "utf8");
    // Same specificity as `.quote-decision .quote-cancel` would let load order decide; :where() keeps it lower.
    expect(css).not.toMatch(/^\.admin-page \.ghost-button \{ color/m);
    expect(css).toMatch(/:where\(\.admin-page\) \.ghost-button \{ color: var\(--ink\); \}/);
  });

  it("tracking slip waits for fonts before printing", async () => {
    let release!: () => void;
    const ready = new Promise<void>((r) => { release = r; });
    const calls: string[] = [];
    const done = printWhenFontsReady({ fonts: { ready } }, () => calls.push("print"));
    await Promise.resolve();
    expect(calls).toEqual([]);
    release();
    await done;
    expect(calls).toEqual(["print"]);
  });

  it("tracking slip still prints when the font API is missing", async () => {
    const calls: string[] = [];
    await printWhenFontsReady({}, () => calls.push("print"));
    expect(calls).toEqual(["print"]);
  });
});
