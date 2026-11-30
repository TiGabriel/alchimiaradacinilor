"use client";

import { Eye, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { ProductSprigs } from "@/components/media/image-placeholder";
import { ProductImage } from "@/components/media/product-image";
import { SmartImage } from "@/components/media/smart-image";
import { RatingStars } from "@/components/ui/rating-stars";
import { WishlistButton } from "@/features/wishlist/wishlist-button";
import { cn } from "@/lib/utils";
import type { OutboundSource } from "@/services/affiliate/links";
import { productHref, type ProductCardData } from "@/services/catalog/product-types";

import { DoterraButton } from "./doterra-button";
import { ProductBadges } from "./product-badges";
import { QuickView } from "./quick-view";

type ProductCardProps = {
  product: ProductCardData;
  /** Eagerly load the image (first row above the fold). */
  priority?: boolean;
  sizes?: string;
  className?: string;
  /** Why it was recommended ("Recomandat pentru că ai ales: …"). */
  reason?: string | null;
  /** The page the card is on, counted with a click on its doTERRA button. */
  source?: OutboundSource;
};

/**
 * Product tile. Desktop: hover reveals the second image and the quick view.
 * Mobile: compact text.
 */
export function ProductCard({
  product,
  priority,
  sizes = "(min-width: 1280px) 22vw, (min-width: 768px) 30vw, 46vw",
  className,
  reason,
  source = "lista",
}: ProductCardProps) {
  const [quickView, setQuickView] = useState(false);
  const href = productHref(product);
  const [first, second] = product.images;

  return (
    <article className={cn("group/card relative flex flex-col", className)}>
      <div className="relative overflow-hidden rounded-lg bg-product-backdrop">
        <div className="block">
          <div className="transition-transform duration-700 ease-(--ease-botanical) group-hover/card:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover/card:scale-100">
            <ProductImage
              name={product.name}
              productType={product.productType}
              image={first}
              tone={product.tone}
              sizes={sizes}
              priority={priority}
              placeholderSprig={false}
            />
          </div>
          {second ? (
            <SmartImage
              src={second.url}
              alt=""
              aspect="portrait"
              sizes={sizes}
              placeholderSprig={false}
              productPhoto
              wrapperClassName="absolute inset-0 opacity-0 transition-opacity duration-500 group-hover/card:opacity-100"
            />
          ) : null}
        </div>
        <ProductSprigs />

        <ProductBadges product={product} className="absolute top-3 left-3 z-10" />
        <WishlistButton product={product} className="absolute top-2.5 right-2.5 z-10" />

        {/* Desktop quick view */}
        <div className="absolute right-3 bottom-3 z-10 hidden translate-y-2 opacity-0 transition-[opacity,transform] duration-300 ease-(--ease-botanical) group-focus-within/card:translate-y-0 group-focus-within/card:opacity-100 group-hover/card:translate-y-0 group-hover/card:opacity-100 md:flex">
          <button
            type="button"
            onClick={() => setQuickView(true)}
            className="grid size-10 place-items-center rounded-full bg-surface/95 text-ink shadow-soft transition-colors hover:text-forest"
            aria-label={`Previzualizare rapidă: ${product.name}`}
            title="Previzualizare rapidă"
          >
            <Eye aria-hidden className="size-[1.15rem]" />
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-1 pt-3 md:pt-4">
        {product.brandName ? (
          <p className="text-[0.6875rem] font-bold tracking-[0.14em] text-ink-muted uppercase">
            {product.brandName}
          </p>
        ) : null}
        <h3 className="font-display text-[1.0625rem] leading-snug md:text-xl">
          <Link
            href={href}
            className="rounded-xs transition-colors after:absolute after:inset-0 after:z-0 hover:text-forest focus-visible:outline-offset-4"
          >
            {product.name}
          </Link>
        </h3>
        {reason ? (
          <p className="flex items-start gap-1.5 rounded-md bg-forest-soft/60 px-2 py-1.5 text-xs leading-snug text-forest-deep">
            <Sparkles aria-hidden className="mt-0.5 size-3 shrink-0" />
            <span>{reason}</span>
          </p>
        ) : (
          <p className="line-clamp-2 text-sm text-ink-muted max-md:hidden">
            {product.shortDescription}
          </p>
        )}
        {product.rating != null ? (
          <RatingStars
            value={product.rating}
            count={product.reviewCount}
            size="sm"
            className="mt-0.5"
          />
        ) : null}
        {/* The card's only doTERRA button; above its full-size link overlay, so it stays clickable. */}
        <DoterraButton
          product={product}
          source={source}
          size="sm"
          block
          className="relative z-10 mt-auto pt-2"
        />
      </div>

      {quickView ? (
        <QuickView product={product} open={quickView} onOpenChange={setQuickView} />
      ) : null}
    </article>
  );
}
