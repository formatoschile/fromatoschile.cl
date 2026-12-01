/// <reference types="bun" />

import { describe, expect, test } from "bun:test";

import type { LandingContext } from "./landing";
import {
  cartAttributesFromLanding,
  hasCampaignParams,
  landingFromLocation,
  mergeLanding,
  parseLanding,
  serializeLanding,
} from "./landing";

const NOW = new Date("2026-11-27T15:00:00.000Z");
const SITE = "https://www.formatoschile.cl";

function landingAt({
  path,
  referrer = "",
}: {
  path: string;
  referrer?: string;
}): LandingContext {
  const landing = landingFromLocation({
    href: SITE + path,
    referrer,
    now: NOW,
  });
  if (!landing) throw new Error("expected a landing");
  return landing;
}

describe("landingFromLocation", () => {
  test("reads the path and every campaign parameter", () => {
    const landing = landingAt({
      path: "/product/contrato?utm_source=google&utm_medium=cpc&utm_campaign=arriendo&gclid=abc&q=x#top",
    });

    expect(landing).toEqual({
      landing: "/product/contrato",
      landedAt: "2026-11-27T15:00:00.000Z",
      params: {
        utm_source: "google",
        utm_medium: "cpc",
        utm_campaign: "arriendo",
        gclid: "abc",
      },
    });
  });

  test("keeps an external referrer as origin + path, without its query", () => {
    const landing = landingAt({
      path: "/",
      referrer: "https://www.google.com/search?q=contrato+arriendo",
    });

    expect(landing.referrer).toBe("https://www.google.com/search");
  });

  test.each([
    "https://www.formatoschile.cl/catalogo",
    "https://checkout.formatoschile.cl/checkouts/cn/abc",
    "https://formatoschile.cl/",
    "https://shop.app/checkout/123",
    "https://formatos-chile.myshopify.com/checkouts/abc",
    "",
    "not a url",
  ])("drops a same-site, checkout or unusable referrer: %p", (referrer) => {
    expect(landingAt({ path: "/", referrer })).not.toHaveProperty("referrer");
  });

  test("on a preview host, another *.vercel.app is an outside referrer", () => {
    const landing = landingFromLocation({
      href: "https://formatos-git-feature.vercel.app/",
      referrer: "https://unrelated-project.vercel.app/page",
      now: NOW,
    });

    expect(landing?.referrer).toBe("https://unrelated-project.vercel.app/page");
  });

  test("caps each captured value at 255 code points", () => {
    const landing = landingAt({
      path: `/?utm_content=${"x".repeat(1000)}`,
    });

    expect(landing.params.utm_content).toHaveLength(255);
  });

  test("returns null for an unparseable URL", () => {
    expect(
      landingFromLocation({ href: "nope", referrer: "", now: NOW })
    ).toBeNull();
  });
});

describe("mergeLanding", () => {
  const organic = landingAt({ path: "/" });
  const adClick = landingAt({ path: "/product/a?gclid=one" });
  const newsletter = landingAt({
    path: "/catalogo?utm_source=newsletter&utm_medium=email",
  });

  test("stores a bare first landing, so an organic visit is recorded", () => {
    expect(hasCampaignParams(organic)).toBe(false);
    expect(mergeLanding({ stored: null, incoming: organic })).toEqual(organic);
  });

  test("a campaign landing replaces a bare one", () => {
    expect(mergeLanding({ stored: organic, incoming: adClick })).toEqual(
      adClick
    );
  });

  test("a later bare landing never overwrites a campaign", () => {
    expect(mergeLanding({ stored: adClick, incoming: organic })).toBeNull();
  });

  test("a new campaign landing replaces the previous campaign", () => {
    expect(mergeLanding({ stored: adClick, incoming: newsletter })).toEqual(
      newsletter
    );
  });
});

describe("parseLanding", () => {
  const landing = landingAt({
    path: "/?utm_source=meta&fbclid=xyz",
    referrer: "https://l.facebook.com/l.php?u=secret",
  });

  test("round-trips, raw or URI-encoded", () => {
    const json = serializeLanding(landing);

    expect(parseLanding(json)).toEqual(landing);
    expect(parseLanding(encodeURIComponent(json))).toEqual(landing);
  });

  test.each([undefined, "", "{", "[]", '"x"', '{"landing":1,"landedAt":"x"}'])(
    "rejects %p",
    (raw) => {
      expect(parseLanding(raw)).toBeNull();
    }
  );

  test("drops unknown parameters and non-string values", () => {
    const parsed = parseLanding(
      JSON.stringify({
        landing: "/",
        landedAt: "2026-11-27T15:00:00.000Z",
        referrer: 42,
        params: { utm_source: "ok", evil: "x", gclid: { nested: true } },
      })
    );

    expect(parsed).toEqual({
      landing: "/",
      landedAt: "2026-11-27T15:00:00.000Z",
      params: { utm_source: "ok" },
    });
  });
});

describe("cartAttributesFromLanding", () => {
  test("fixed underscore keys, empty values left out", () => {
    const landing = landingAt({
      path: "/product/a?utm_source=google&utm_campaign=arriendo&gbraid=g1",
      referrer: "https://www.google.com/",
    });

    expect(cartAttributesFromLanding({ landing })).toEqual([
      { key: "_landing", value: "/product/a" },
      { key: "_referrer", value: "https://www.google.com/" },
      { key: "_landed_at", value: "2026-11-27T15:00:00.000Z" },
      { key: "_utm_source", value: "google" },
      { key: "_utm_campaign", value: "arriendo" },
      { key: "_gbraid", value: "g1" },
    ]);
  });

  test("strips control characters, trims and caps at 255", () => {
    const parsed = parseLanding(
      JSON.stringify({
        landing: "/",
        landedAt: "2026-11-27T15:00:00.000Z",
        params: {
          utm_campaign: "  spring\u0000\nsale\u007f  ",
          utm_content: "x".repeat(400),
          utm_term: "\u0001\u0002",
        },
      })
    );
    const attributes = cartAttributesFromLanding({ landing: parsed });

    expect(attributes).toContainEqual({
      key: "_utm_campaign",
      value: "springsale",
    });
    expect(
      attributes.find(({ key }) => key === "_utm_content")?.value
    ).toHaveLength(255);
    expect(attributes.map(({ key }) => key)).not.toContain("_utm_term");
  });

  test("never splits an emoji when capping", () => {
    const parsed = parseLanding(
      JSON.stringify({
        landing: "/",
        landedAt: "2026-11-27T15:00:00.000Z",
        params: { utm_campaign: "😀".repeat(300) },
      })
    );
    const value =
      cartAttributesFromLanding({ landing: parsed }).find(
        ({ key }) => key === "_utm_campaign"
      )?.value ?? "";

    expect(Array.from(value)).toHaveLength(255);
    expect(value).toBe("😀".repeat(255));
  });

  test("nothing stored, nothing attached", () => {
    expect(cartAttributesFromLanding({ landing: null })).toEqual([]);
  });
});

describe("serializeLanding", () => {
  test("shrinks values until the encoded cookie fits the browser limit", () => {
    const huge = "ñ😀".repeat(255);
    const landing: LandingContext = {
      landing: `/${huge}`,
      referrer: `https://example.com/${huge}`,
      landedAt: "2026-11-27T15:00:00.000Z",
      params: {
        utm_source: huge,
        utm_medium: huge,
        utm_campaign: huge,
        utm_term: huge,
        utm_content: huge,
        gclid: huge,
        fbclid: huge,
      },
    };

    const serialized = serializeLanding(landing);

    expect(encodeURIComponent(serialized).length).toBeLessThanOrEqual(3800);
    expect(parseLanding(serialized)?.params.utm_source).toBeTruthy();
  });

  test("never shortens a well-formed click ID while shrinking", () => {
    const huge = "ñ😀".repeat(255);
    const fbclid = `IwZXh0bgNhZW0BMABhZGlkAasa_aem_${"A1b2-C3d4_".repeat(20)}`;
    const gclid = "Cj0KCQiA".repeat(25);
    const landing: LandingContext = {
      landing: `/${huge}`,
      referrer: `https://example.com/${huge}`,
      landedAt: "2026-11-27T15:00:00.000Z",
      params: {
        utm_source: huge,
        utm_medium: huge,
        utm_campaign: huge,
        utm_term: huge,
        utm_content: huge,
        gclid,
        fbclid,
      },
    };

    const serialized = serializeLanding(landing);
    const parsed = parseLanding(serialized);

    expect(encodeURIComponent(serialized).length).toBeLessThanOrEqual(3800);
    expect(parsed?.params.fbclid).toBe(fbclid);
    expect(parsed?.params.gclid).toBe(gclid);
    expect(parsed?.params.utm_source?.length).toBeLessThan(255);
  });

  test("leaves a normal landing untouched", () => {
    const landing = landingAt({ path: "/?utm_source=google&gclid=abc" });

    expect(parseLanding(serializeLanding(landing))).toEqual(landing);
  });
});
