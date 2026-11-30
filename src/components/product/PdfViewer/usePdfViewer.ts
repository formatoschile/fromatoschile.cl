import { useEffect, useRef, useState } from "react";
import * as Sentry from "@sentry/nextjs";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";

// Copied into `public/` by `scripts/copy-pdfjs-assets.ts`. Without the wasm
// image decoders, CCITTFax/JBIG2/JPEG 2000 images (typical of scanned
// documents) are dropped and the page renders blank.
const PDFJS_WORKER_URL = "/pdfjs/pdf.worker.min.mjs";
const PDFJS_WASM_URL = "/pdfjs/wasm/";
// Render at the sheet's on-screen width times the screen density, capped:
// past 2x the extra pixels aren't visible but cost a lot to draw (a 3x phone
// at the old fixed scale drew ~18M px, over iOS Safari's canvas limit).
const MAX_PIXEL_RATIO = 2;
// Used when the sheet has no measurable width yet.
const FALLBACK_RENDER_WIDTH_PX = 1200;

interface UsePdfViewerResult {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  currentPage: number;
  numPages: number;
  /** True until the first page has been drawn on the canvas. */
  isLoading: boolean;
  hasError: boolean;
  goToPreviousPage: () => void;
  goToNextPage: () => void;
}

/**
 * Loads a PDF with pdf.js and renders the current page to a canvas.
 * Dynamically imports pdf.js so it never lands in the server bundle, and
 * only once `shouldLoad` is true.
 */
export const usePdfViewer = ({
  url,
  shouldLoad,
}: {
  url: string;
  /** Hold off on fetching pdf.js, its worker and the PDF until true. */
  shouldLoad: boolean;
}): UsePdfViewerResult => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const documentRef = useRef<PDFDocumentProxy | null>(null);
  const loadingTaskRef = useRef<PDFDocumentLoadingTask | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    if (!shouldLoad) return;

    let isCancelled = false;

    const loadDocument = async () => {
      setIsLoading(true);
      setHasError(false);

      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;

        const loadingTask = pdfjs.getDocument({
          url,
          wasmUrl: PDFJS_WASM_URL,
        });
        loadingTaskRef.current = loadingTask;
        const pdfDocument = await loadingTask.promise;
        if (isCancelled) return;

        documentRef.current = pdfDocument;
        setNumPages(pdfDocument.numPages);
        setCurrentPage(1);
      } catch (error) {
        if (isCancelled) return;
        Sentry.captureException(error, {
          tags: { component: "PdfViewer", stage: "load" },
        });
        setHasError(true);
        setIsLoading(false);
      }
    };

    loadDocument();

    return () => {
      isCancelled = true;
      loadingTaskRef.current?.destroy();
      loadingTaskRef.current = null;
      documentRef.current = null;
    };
  }, [url, shouldLoad]);

  useEffect(() => {
    const pdfDocument = documentRef.current;
    const canvas = canvasRef.current;
    if (!pdfDocument || !canvas) return;

    let isCancelled = false;
    let renderTask: ReturnType<
      Awaited<ReturnType<typeof pdfDocument.getPage>>["render"]
    > | null = null;

    const renderPage = async () => {
      const page = await pdfDocument.getPage(currentPage);
      if (isCancelled) return;

      const context = canvas.getContext("2d");
      if (!context) return;

      const viewport = page.getViewport({
        scale: getRenderScale({
          canvas,
          pageWidth: page.getViewport({ scale: 1 }).width,
        }),
      });

      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.aspectRatio = `${viewport.width} / ${viewport.height}`;

      renderTask = page.render({ canvasContext: context, viewport, canvas });
      await renderTask.promise;
      if (!isCancelled) setIsLoading(false);
    };

    renderPage().catch((error: unknown) => {
      if (!isCancelled) {
        Sentry.captureException(error, {
          tags: { component: "PdfViewer", stage: "render" },
        });
        setHasError(true);
        setIsLoading(false);
      }
    });

    return () => {
      isCancelled = true;
      renderTask?.cancel();
    };
    // numPages flips 0 -> N when documentRef.current is first populated, which is
    // what actually triggers the first render.
    // oxlint-disable-next-line react/exhaustive-effect-dependencies
  }, [currentPage, numPages]);

  const goToPreviousPage = () => {
    setCurrentPage((page) => Math.max(1, page - 1));
  };

  const goToNextPage = () => {
    setCurrentPage((page) => Math.min(numPages, page + 1));
  };

  return {
    canvasRef,
    currentPage,
    numPages,
    isLoading,
    hasError,
    goToPreviousPage,
    goToNextPage,
  };
};

function getRenderScale({
  canvas,
  pageWidth,
}: {
  canvas: HTMLCanvasElement;
  pageWidth: number;
}): number {
  const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  // The canvas itself is hidden while loading; its sheet is always laid out.
  const sheetWidth = canvas.parentElement?.clientWidth ?? 0;
  const targetWidth =
    sheetWidth > 0 ? sheetWidth * pixelRatio : FALLBACK_RENDER_WIDTH_PX;

  return targetWidth / pageWidth;
}
