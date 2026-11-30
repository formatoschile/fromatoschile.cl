import { describe, expect, it } from "bun:test";

import { withCheckoutTiming } from "./checkoutTiming";

describe("withCheckoutTiming", () => {
  it("adds the tap time and route to a permalink", () => {
    expect(
      withCheckoutTiming({
        url: "https://checkout.example.com/cart/123:1",
        route: "buy_now",
        tappedAt: 1796058199349.2,
      })
    ).toBe(
      "https://checkout.example.com/cart/123:1?fc_tap=1796058199349&fc_route=buy_now"
    );
  });

  it("keeps the checkout URL's own parameters", () => {
    const url = new URL(
      withCheckoutTiming({
        url: "https://checkout.example.com/cart/c/abc?key=k1&_s=s1",
        route: "cart",
        tappedAt: 1000,
      })
    );

    expect(url.searchParams.get("key")).toBe("k1");
    expect(url.searchParams.get("_s")).toBe("s1");
    expect(url.searchParams.get("fc_tap")).toBe("1000");
    expect(url.searchParams.get("fc_route")).toBe("cart");
  });
});
