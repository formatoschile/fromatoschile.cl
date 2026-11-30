/// <reference types="bun" />

import { describe, expect, test } from "bun:test";

import { getShopifyImageUrl, getShopifySrcSet } from "./imageUrl";

const SRC =
  "https://cdn.shopify.com/s/files/1/0759/4711/4548/files/doc-vista-previa.webp?v=1796050040";

describe("getShopifyImageUrl", () => {
  test("adds the width and keeps the version query", () => {
    const url = new URL(getShopifyImageUrl({ src: SRC, width: 640 }));

    expect(url.searchParams.get("v")).toBe("1796050040");
    expect(url.searchParams.get("width")).toBe("640");
    expect(url.searchParams.has("crop")).toBe(false);
  });

  test("crops from the top to the given aspect ratio", () => {
    const url = new URL(
      getShopifyImageUrl({ src: SRC, width: 640, cropAspectRatio: 4 / 3 })
    );

    expect(url.searchParams.get("height")).toBe("480");
    expect(url.searchParams.get("crop")).toBe("top");
  });
});

describe("getShopifySrcSet", () => {
  test("lists every width with a width descriptor", () => {
    const srcSet = getShopifySrcSet({ src: SRC, widths: [480, 828] });
    const candidates = srcSet.split(", ");

    expect(candidates).toHaveLength(2);
    expect(candidates[0]).toEndWith(" 480w");
    expect(candidates[1]).toEndWith(" 828w");
    expect(
      new URL(candidates[1]!.split(" ")[0]!).searchParams.get("width")
    ).toBe("828");
  });
});
