import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { db } from "@/lib/db";
import { readLocalObject } from "@/lib/storage/local";
import { getDashboard } from "@/services/admin/dashboard";
import { AdminError } from "@/services/admin/errors";
import {
  addProductImage,
  deleteProduct,
  getAdminProduct,
  listAdminProducts,
  removeProductImage,
  reorderProductImages,
  saveProduct,
  setProductThumbnail,
} from "@/services/admin/products";
import { deleteTaxonomy, saveTaxonomy } from "@/services/admin/taxonomy";
import { ForbiddenError, type Actor } from "@/services/auth/permissions";

import { makeProduct, makeVerifiedUser } from "./helpers";

async function actors() {
  const admin = await makeVerifiedUser({ email: "admin@example.ro" });
  const editor = await makeVerifiedUser({ email: "editor@example.ro" });
  return {
    admin: { id: admin.id, roles: ["admin"] } as Actor,
    editor: { id: editor.id, roles: ["editor"] } as Actor,
    customer: { id: editor.id, roles: ["customer"] } as Actor,
  };
}

async function category(slug = "uleiuri") {
  return db.category.create({ data: { slug, name: slug } });
}

function productInput(categoryId: string, overrides: Record<string, unknown> = {}) {
  return {
    name: "Lavandă Test",
    slug: "lavanda-test",
    sku: "LAV-TEST",
    brandId: "",
    categoryId,
    productType: "INDIVIDUAL_OIL",
    shortDescription: "Aromă florală pentru serile liniștite.",
    description: "O notă florală moale, potrivită ritualurilor de seară și momentelor calme.",
    usageInfo: "",
    safetyInfo: "",
    needs: [],
    aromas: [],
    tagIds: [],
    attributes: { volumeMl: "10" },
    seo: { seoTitle: "Lavandă", metaDescription: "", noIndex: false },
    ...overrides,
  };
}

const jpeg = (color: string) =>
  sharp({ create: { width: 400, height: 400, channels: 3, background: color } })
    .jpeg()
    .toBuffer();

describe("admin authorization", () => {
  it("services refuse actors without the right permission", async () => {
    const { editor, customer, admin } = await actors();
    const cat = await category();
    await expect(saveProduct(customer, productInput(cat.id))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(
      saveTaxonomy(customer, "etichete", { name: "Nou", slug: "nou" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    // Admin View is admin-only: editors are refused like customers.
    await expect(listAdminProducts(editor, {})).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      saveTaxonomy(editor, "etichete", { name: "Nou", slug: "nou" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getDashboard(editor)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getDashboard(customer)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listAdminProducts(admin, {})).resolves.toMatchObject({ total: 0 });
  });

  it("dashboard shows real all-time totals and recent accounts", async () => {
    const { admin } = await actors();
    const cat = await category();
    await saveProduct(admin, productInput(cat.id));

    const forAdmin = await getDashboard(admin);
    expect(forAdmin.totals.activeProducts).toBe(1);
    const users = await db.user.count();
    expect(forAdmin.totals).toMatchObject({ products: 1, users, quizResults: 0, articles: 0 });
    expect(forAdmin.kpis.newMembers).toBe(users);
    expect(forAdmin.recentUsers.map((u) => u.email)).toContain("admin@example.ro");
  });
});

describe("product admin", () => {
  it("creates and updates a product with its relations and SEO", async () => {
    const { admin } = await actors();
    const cat = await category();
    const need = await db.need.create({ data: { slug: "seara", name: "Seară" } });
    const aroma = await db.aromaProfile.create({ data: { slug: "floral", name: "Floral" } });
    const tag = await db.tag.create({ data: { slug: "nou", name: "Nou" } });

    const { id } = await saveProduct(
      admin,
      productInput(cat.id, {
        needs: [{ id: need.id, relevance: 3 }],
        aromas: [{ id: aroma.id, intensity: 5 }],
        tagIds: [tag.id],
      }),
    );
    let product = await getAdminProduct(admin, id);
    expect(product).toMatchObject({
      sku: "LAV-TEST",
      attributes: { volumeMl: 10 },
    });
    expect(product?.seo).toMatchObject({ seoTitle: "Lavandă" });
    expect(product?.needs).toEqual([{ needId: need.id, relevance: 3 }]);

    await saveProduct(admin, productInput(cat.id, { needs: [], tagIds: [] }), id);
    product = await getAdminProduct(admin, id);
    // No price is asked for; the stored one is kept as it was (D-093).
    expect(product).toMatchObject({ price: 0 });
    expect(product?.needs).toEqual([]);
    expect(product?.tags).toEqual([]);
    expect(product?.aromaProfiles).toEqual([]);
  });

  it("reports slug/SKU clashes on the fields", async () => {
    const { admin } = await actors();
    const cat = await category();
    await saveProduct(admin, productInput(cat.id));
    const clash = await saveProduct(admin, productInput(cat.id, { sku: "ALT-SKU" })).catch(
      (e) => e,
    );
    expect(clash).toBeInstanceOf(AdminError);
    expect(clash.fieldErrors).toHaveProperty("slug");
  });

  it("uploads, reorders, picks the thumbnail and removes images", async () => {
    const { admin } = await actors();
    const product = await makeProduct();
    for (const color of ["#aa0000", "#00aa00", "#0000aa"])
      await addProductImage(admin, product.id, new Blob([new Uint8Array(await jpeg(color))]), "");
    const images = async () =>
      (
        await db.productImage.findMany({
          where: { productId: product.id },
          orderBy: { position: "asc" },
        })
      ).map((i) => i.id);
    const [a, b, c] = await images();
    await reorderProductImages(admin, product.id, [c!, a!, b!]);
    expect(await images()).toEqual([c, a, b]);
    await setProductThumbnail(admin, product.id, b!);
    expect(await images()).toEqual([b, c, a]);
    await expect(reorderProductImages(admin, product.id, [a!, b!])).rejects.toBeInstanceOf(
      AdminError,
    );

    const media = await db.productImage.findUniqueOrThrow({
      where: { id: c! },
      include: { media: true },
    });
    await removeProductImage(admin, product.id, c!);
    expect(await images()).toEqual([b, a]);
    expect(await readLocalObject(media.media.storageKey)).toBeNull();
    const positions = await db.productImage.findMany({
      where: { productId: product.id },
      select: { position: true },
    });
    expect(positions.map((p) => p.position).sort()).toEqual([0, 1]);
    for (const id of await images()) await removeProductImage(admin, product.id, id);
  });

  it("deletes only products that are not part of a kit", async () => {
    const { admin } = await actors();
    const kit = await makeProduct();
    const component = await makeProduct();
    const unused = await makeProduct();
    await db.kitItem.create({ data: { kitId: kit.id, componentId: component.id } });
    await expect(deleteProduct(admin, component.id)).rejects.toThrow("dezactivează-l");
    await deleteProduct(admin, unused.id);
    expect(await db.product.findUnique({ where: { id: unused.id } })).toBeNull();
  });
});

describe("taxonomy admin", () => {
  it("prevents category cycles and deleting categories in use", async () => {
    const { admin } = await actors();
    const root = await category("root");
    const child = await db.category.create({
      data: { slug: "child", name: "Child", parentId: root.id },
    });
    const cycle = await saveTaxonomy(
      admin,
      "categorii",
      { name: "Root", slug: "root", parentId: child.id },
      root.id,
    ).catch((e) => e);
    expect(cycle).toBeInstanceOf(AdminError);
    expect(cycle.fieldErrors).toHaveProperty("parentId");
    await expect(deleteTaxonomy(admin, "categorii", root.id)).rejects.toThrow("subcategorii");
    await makeProduct(); // lands in the helper's "test" category
    const used = await db.category.findUniqueOrThrow({ where: { slug: "test" } });
    await expect(deleteTaxonomy(admin, "categorii", used.id)).rejects.toThrow("produse");
    await deleteTaxonomy(admin, "categorii", child.id);
  });

  it("reports duplicate slugs on the slug field", async () => {
    const { admin } = await actors();
    await saveTaxonomy(admin, "etichete", { name: "Nou", slug: "nou" });
    const dup = await saveTaxonomy(admin, "etichete", { name: "Nou 2", slug: "nou" }).catch(
      (e) => e,
    );
    expect(dup).toBeInstanceOf(AdminError);
    expect(dup.fieldErrors).toHaveProperty("slug");
  });
});
