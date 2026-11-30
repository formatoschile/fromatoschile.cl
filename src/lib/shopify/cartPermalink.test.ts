import { describe, expect, it } from "bun:test";

import { buildCartPermalink } from "./cartPermalink";

const ORIGIN = "https://checkout.example.com";
const VARIANT = "gid://shopify/ProductVariant/67793899159604";

describe("buildCartPermalink", () => {
  it("builds a one-item permalink from a variant GID", () => {
    expect(
      buildCartPermalink({ checkoutOrigin: ORIGIN, variantId: VARIANT })
    ).toBe("https://checkout.example.com/cart/67793899159604:1");
  });

  it("adds attributes as encoded attributes[key] params", () => {
    const url = buildCartPermalink({
      checkoutOrigin: ORIGIN,
      variantId: VARIANT,
      attributes: [
        { key: "_utm_source", value: "google ads" },
        { key: "_landing", value: "/product/a?b=c&d" },
      ],
    });

    const params = new URL(url ?? "").searchParams;
    expect(params.get("attributes[_utm_source]")).toBe("google ads");
    expect(params.get("attributes[_landing]")).toBe("/product/a?b=c&d");
  });

  it("returns null for anything that is not a variant GID", () => {
    for (const variantId of [
      "",
      "67793899159604",
      "gid://shopify/Product/67793899159604",
      "gid://shopify/ProductVariant/12/../cart",
    ]) {
      expect(buildCartPermalink({ checkoutOrigin: ORIGIN, variantId })).toBe(
        null
      );
    }
  });
});
