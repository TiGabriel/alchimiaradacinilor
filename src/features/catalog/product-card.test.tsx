// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ProductCardData } from "@/services/catalog/product-types";

import { ProductCard } from "./product-card";

vi.mock("@/features/wishlist/wishlist-context", () => ({
  useWishlist: () => ({ has: () => false, toggle: () => {} }),
}));
vi.mock("./quick-view", () => ({ QuickView: () => null }));

const product = (hasDoterraLink: boolean): ProductCardData => ({
  id: "01900000-0000-7000-8000-000000000001",
  slug: "lavender",
  name: "Levănțică",
  shortDescription: "Aromă florală, rotundă.",
  brandName: "doTERRA",
  productType: "INDIVIDUAL_OIL",
  hasDoterraLink,
  rating: null,
  reviewCount: 0,
  isDemo: false,
  isNew: false,
  images: [],
  tone: null,
});

/** Every "Vezi prețul pe doTERRA" link and every "Link indisponibil momentan" note. */
const outboundCtas = (root: HTMLElement) => [
  ...root.querySelectorAll('a[href^="/spre-doterra/"]'),
  ...[...root.querySelectorAll("p")].filter((p) =>
    p.textContent?.includes("Link indisponibil momentan"),
  ),
];

afterEach(cleanup);

describe("ProductCard", () => {
  it("renders exactly one doTERRA button, counted under the page it is on", () => {
    const { container } = render(<ProductCard product={product(true)} source="ritual" />);
    const ctas = outboundCtas(container);
    expect(ctas).toHaveLength(1);
    expect(ctas[0]!.getAttribute("href")).toBe("/spre-doterra/lavender?sursa=ritual");
    expect(ctas[0]!.getAttribute("target")).toBe("_blank");
  });

  it("counts clicks under the listing by default", () => {
    const { container } = render(<ProductCard product={product(true)} />);
    expect(outboundCtas(container)[0]!.getAttribute("href")).toBe(
      "/spre-doterra/lavender?sursa=lista",
    );
  });

  it("shows a single 'link unavailable' note and no link when there is no referral link", () => {
    const { container } = render(<ProductCard product={product(false)} />);
    expect(outboundCtas(container)).toHaveLength(1);
    expect(container.querySelector('a[href^="/spre-doterra/"]')).toBeNull();
  });
});

/** All .tsx files under src, except tests. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".tsx") && !entry.name.endsWith(".test.tsx") ? [path] : [];
  });
}

describe("pages that render product cards", () => {
  it("never add a second doTERRA button next to a card (the card has its own)", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(join(process.cwd(), "src"))) {
      const code = readFileSync(file, "utf8");
      if (!code.includes("<ProductCard")) continue;
      // Each card sits in a list item; a DoterraButton in the same item is a duplicate CTA.
      for (const match of code.matchAll(/<(li|StaggerItem)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
        const item = match[2]!;
        if (item.includes("<ProductCard") && /<DoterraButton\b/.test(item)) {
          const line = code.slice(0, match.index).split("\n").length;
          offenders.push(`${file.replace(process.cwd(), "").replaceAll("\\", "/")}:${line}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
