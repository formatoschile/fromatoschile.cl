/// <reference types="bun" />

import { describe, expect, test } from "bun:test";

import { toImageDataUrl } from "./imageBlur";

const BYTES = new Uint8Array([1, 2, 3]).buffer;

describe("toImageDataUrl", () => {
  test("base64-encodes an image response", () => {
    expect(toImageDataUrl({ bytes: BYTES, contentType: "image/webp" })).toBe(
      "data:image/webp;base64,AQID"
    );
  });

  test("drops content-type parameters", () => {
    expect(
      toImageDataUrl({ bytes: BYTES, contentType: "image/jpeg; charset=x" })
    ).toBe("data:image/jpeg;base64,AQID");
  });

  test.each([null, "text/html", ""])(
    "rejects content type %p",
    (contentType) => {
      expect(toImageDataUrl({ bytes: BYTES, contentType })).toBeNull();
    }
  );

  test("rejects an empty body", () => {
    expect(
      toImageDataUrl({ bytes: new ArrayBuffer(0), contentType: "image/webp" })
    ).toBeNull();
  });
});
