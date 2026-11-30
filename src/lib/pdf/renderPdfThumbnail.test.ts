/// <reference types="bun" />

import { afterEach, describe, expect, test } from "bun:test";

import { renderPdfThumbnail } from "./renderPdfThumbnail";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("renderPdfThumbnail", () => {
  // Guards against pdf.js upgrades that add methods our custom canvas factory
  // lacks (pdf.js 6.5 broke every thumbnail with `getNoAlphaContext`).
  test("renders page 1 of a PDF to a WebP image", async () => {
    globalThis.fetch = (async () =>
      new Response(buildPdf())) as unknown as typeof fetch;

    const image = await renderPdfThumbnail({
      pdfUrl: "https://cdn.example/preview.pdf",
      widthPx: 200,
    });

    expect(image.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(image.subarray(8, 12).toString("ascii")).toBe("WEBP");
  });
});

/** A one-page PDF (ASCII only, so string offsets are byte offsets). */
function buildPdf(): string {
  const content = "0 0 0 rg 20 20 100 100 re f";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  pdf += `startxref\n${xrefOffset}\n%%EOF`;

  return pdf;
}
