// Line widths (% of the text column) of each paragraph of the fake page.
const FAKE_PARAGRAPHS: readonly (readonly number[])[] = [
  [100, 96, 100, 72],
  [100, 92, 98, 100, 58],
  [100, 88, 100, 64],
  [96, 100, 80],
];

/**
 * Decorative stand-in for page 1 of a document: a title bar, paragraphs of
 * soft grey lines and signature lines, blurred a little. Pure markup and CSS
 * (no image bytes, no JS), so it is in the server HTML and shows from the very
 * first paint. Fills its parent: put it as the first child of the A4 sheet,
 * which must be `relative overflow-hidden`; later siblings (blurred preview,
 * placeholder image, canvas) paint over it. Used by PdfViewer and
 * ProductPageSkeleton so the sheet looks the same in both.
 */
export const FakeDocument: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 flex flex-col px-[11%] pt-[10%] pb-[9%] blur-[2px]"
    >
      <div className="bg-brand-ink/20 mx-auto h-3 w-[56%] rounded-full sm:h-4" />
      <div className="bg-brand-ink/10 mx-auto mt-2 h-1.5 w-[34%] rounded-full sm:h-2" />

      <div className="mt-[7%] flex flex-1 flex-col justify-between">
        {FAKE_PARAGRAPHS.map((widths, paragraph) => (
          <div key={paragraph} className="flex flex-col gap-1.5 sm:gap-2">
            {widths.map((width, line) => (
              <div
                key={line}
                className="bg-graphite-muted/45 h-1.5 rounded-full sm:h-2"
                style={{ width: `${width}%` }}
              />
            ))}
          </div>
        ))}
      </div>

      <div className="mt-[8%] flex justify-between">
        <div className="bg-graphite-muted/60 h-px w-[34%]" />
        <div className="bg-graphite-muted/60 h-px w-[34%]" />
      </div>
    </div>
  );
};
