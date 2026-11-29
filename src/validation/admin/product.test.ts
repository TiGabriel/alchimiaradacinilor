import { describe, expect, it } from "vitest";

import { productFormSchema, type ProductFormInput } from "./product";

const base: ProductFormInput = {
  name: "Lavandă",
  slug: "lavanda",
  sku: "ar-lav-10",
  brandId: "",
  categoryId: "01900000-0000-7000-8000-000000000001",
  productType: "INDIVIDUAL_OIL",
  shortDescription: "Aromă florală, rotundă, pentru serile liniștite.",
  description: "Lavanda are o notă florală moale, ușor dulceagă, potrivită ritualurilor de seară.",
  usageInfo: "",
  safetyInfo: "",
  needs: [],
  aromas: [],
  tagIds: [],
  attributes: { volumeMl: "10", tankCapacityMl: "300", botanicalName: "Lavandula angustifolia" },
};

const errors = (input: ProductFormInput) => {
  const r = productFormSchema.safeParse(input);
  return r.success
    ? {}
    : Object.fromEntries(r.error.issues.map((i) => [i.path.join("."), i.message]));
};

describe("productFormSchema", () => {
  it("treats a product as real unless it is marked as a demo", () => {
    expect(productFormSchema.parse(base).isDemo).toBe(false);
    expect(productFormSchema.parse({ ...base, isDemo: true }).isDemo).toBe(true);
  });

  it("keeps kit contents only for kits, in order, without duplicates", () => {
    const a = "01900000-0000-7000-8000-00000000000a";
    const b = "01900000-0000-7000-8000-00000000000b";
    const items = [
      { id: a, quantity: 1 },
      { id: b, quantity: 2 },
    ];
    expect(
      productFormSchema.parse({ ...base, productType: "KIT", kitItems: items }).kitItems,
    ).toEqual(items);
    // Another type drops them, so switching a kit to an oil clears its contents.
    expect(productFormSchema.parse({ ...base, kitItems: items }).kitItems).toEqual([]);
    expect(
      errors({ ...base, productType: "KIT", kitItems: [items[0]!, { id: a, quantity: 3 }] }),
    ).toHaveProperty("kitItems");
    expect(
      errors({ ...base, productType: "KIT", kitItems: [{ id: "", quantity: 1 }] }),
    ).toHaveProperty("kitItems.0.id", "Alege produsul din listă.");
    expect(
      errors({ ...base, productType: "KIT", kitItems: [{ id: a, quantity: 0 }] }),
    ).toHaveProperty("kitItems.0.quantity");
  });

  it("normalises SKU and type-specific attributes", () => {
    const parsed = productFormSchema.parse(base);
    expect(parsed).toMatchObject({
      sku: "AR-LAV-10",
      brandId: null,
      usageInfo: null,
      attributes: { volumeMl: 10, botanicalName: "Lavandula angustifolia" },
    });
    // A diffuser field on an oil is dropped.
    expect(parsed.attributes).not.toHaveProperty("tankCapacityMl");
  });

  it("has no price field: prices are only shown on doTERRA", () => {
    expect(productFormSchema.parse({ ...base, price: "59,90" })).not.toHaveProperty("price");
  });

  it("rejects invalid slugs and a missing category", () => {
    expect(errors({ ...base, slug: "Lavandă Mare" })).toHaveProperty("slug");
    expect(errors({ ...base, categoryId: "" })).toHaveProperty("categoryId");
  });

  it("refuses medical or therapeutic claims in customer-facing copy", () => {
    expect(
      errors({ ...base, shortDescription: "Tratează insomnia și anxietatea." }),
    ).toHaveProperty("shortDescription");
    expect(errors({ ...base, usageInfo: "Previne răcelile." })).toHaveProperty("usageInfo");
  });

  it("validates taxonomy links", () => {
    const id = "01900000-0000-7000-8000-000000000002";
    expect(errors({ ...base, needs: [{ id, relevance: 4 }] })).toHaveProperty("needs.0.relevance");
    expect(
      errors({
        ...base,
        aromas: [
          { id, intensity: 3 },
          { id, intensity: 2 },
        ],
      }),
    ).toHaveProperty("aromas");
  });

  it("keeps the doTERRA link and item number optional, trimmed and well-formed", () => {
    const parsed = productFormSchema.parse(base);
    expect(parsed).toMatchObject({
      referralUrl: null,
      doterraItemNumber: null,
    });
    expect(parsed).not.toHaveProperty("priceChecked");
    expect(
      productFormSchema.parse({
        ...base,
        referralUrl: "  https://www.doterra.com/RO/ro_RO/p/lavender-oil  ",
        doterraItemNumber: " 30010001 ",
      }),
    ).toMatchObject({
      referralUrl: "https://www.doterra.com/RO/ro_RO/p/lavender-oil",
      doterraItemNumber: "30010001",
    });
    expect(errors({ ...base, referralUrl: "http://www.doterra.com/p" })).toHaveProperty(
      "referralUrl",
    );
    expect(errors({ ...base, referralUrl: "doterra.com/p" })).toHaveProperty("referralUrl");
    expect(errors({ ...base, doterraItemNumber: "LAV-10" })).toHaveProperty("doterraItemNumber");
  });
});
