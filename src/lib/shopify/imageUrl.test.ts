/// <reference types="bun" />

import { describe, expect, test } from "bun:test";

import { getShopifyImageUrl } from "./imageUrl";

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
