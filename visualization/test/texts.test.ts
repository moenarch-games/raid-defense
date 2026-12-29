import { describe, expect, test } from "bun:test";
import { createI18n } from "@moritzbrantner/i18n";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { guideTexts } from "../src/guideTexts";
import { supportedLocales, translations } from "../src/translations";

// Every text of the game exists in every language, and no component writes its own sentences.

const src = join(import.meta.dir, "../src");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "generated" ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("texts", () => {
  test("every key written out in the source exists in every language", async () => {
    const keys = new Set(
      sources(src).flatMap((path) =>
        [...readFileSync(path, "utf8").matchAll(/"((?:play|editor|guide|game|menu|problem|settings)\.[\w.]+)"/g)].map(
          (match) => match[1] as string,
        ),
      ),
    );
    expect(keys.size).toBeGreaterThan(100);
    for (const locale of supportedLocales) {
      const i18n = await createI18n({ fallbackLocale: locale, locale, resources: translations });
      const missing = [...keys].filter(
        (key) => !i18n.exists(key) && !i18n.exists(key, { count: 2 }),
      );
      expect({ locale, missing }).toEqual({ locale, missing: [] });
    }
  });

  test("the field guide has the same topics in every language", () => {
    const shape = (locale: (typeof supportedLocales)[number]) =>
      guideTexts[locale].sections.map((section) => [
        section.paragraphs?.length ?? 0,
        section.steps?.length ?? 0,
        section.terms?.length ?? 0,
      ]);
    expect(shape("de")).toEqual(shape("en"));
  });

  test("components take their sentences from the translations", () => {
    expect(existsSync(join(src, "game"))).toBe(true);
    const literal = />\s*[A-Z][a-z]+ [a-z]+[^<>{}=;()]*</;
    const offenders = sources(src).filter(
      (path) => path.endsWith(".tsx") && literal.test(readFileSync(path, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
