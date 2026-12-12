// Which files we accept as a CV, and why.
//
// PDF and Word .docx are both supported by Workers AI's toMarkdown (see
// developers.cloudflare.com/workers-ai/features/markdown-conversion/supported-
// formats). The old binary Word format (.doc) is NOT, so it gets its own message.
//
// Some phones and browsers (WhatsApp / Google Drive picks, some Android
// browsers) report an empty or generic content type for a perfectly good PDF, so
// a missing/generic type falls back to the file extension. A clearly different
// type (image/png, text/plain...) is still refused.
// The onboarding page carries a copy of this rule (src/onboarding.html, between
// the cv-kind markers); tests/cv/cv-upload-types.test.ts runs it against the same cases.

export const PDF_MIME = "application/pdf";
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const CV_DOC_MESSAGE =
  "Older Word (.doc) files can't be read. Please open it in Word and save it as a PDF or a .docx file, then try again.";
export const CV_UNSUPPORTED_MESSAGE =
  "We can read PDF or Word (.docx) CVs. Please choose a file in one of those formats, or fill it in yourself.";

export type CvKind = { mime: string; ext: "pdf" | "docx" };

const GENERIC_TYPES = new Set(["", "application/octet-stream", "binary/octet-stream"]);

function extensionOf(name: string | null | undefined): string {
  const m = /\.([a-z0-9]+)$/i.exec((name || "").trim());
  return m ? m[1].toLowerCase() : "";
}

export function detectCvFile(contentType: string | null | undefined, fileName: string | null | undefined): CvKind | null {
  const type = (contentType || "").split(";")[0].trim().toLowerCase();
  if (type === PDF_MIME || type === "application/x-pdf") return { mime: PDF_MIME, ext: "pdf" };
  if (type === DOCX_MIME) return { mime: DOCX_MIME, ext: "docx" };
  if (GENERIC_TYPES.has(type)) {
    const ext = extensionOf(fileName);
    if (ext === "pdf") return { mime: PDF_MIME, ext: "pdf" };
    if (ext === "docx") return { mime: DOCX_MIME, ext: "docx" };
  }
  return null;
}

// Legacy .doc: either declared as Word, or a missing/generic type with a .doc name.
// A clearly different declared type (image/png, text/plain...) is just "unsupported",
// even if the name happens to end in .doc.
export function isLegacyWord(contentType: string | null | undefined, fileName: string | null | undefined): boolean {
  const type = (contentType || "").split(";")[0].trim().toLowerCase();
  if (type === "application/msword") return true;
  return GENERIC_TYPES.has(type) && extensionOf(fileName) === "doc";
}

// The page sends the file name percent-encoded (an HTTP header can't carry
// non-Latin characters, so a raw name like "سيرة.pdf" or one with a curly
// apostrophe would make the browser refuse the whole upload).
export function decodeFileNameHeader(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return decodeURIComponent(value).slice(0, 200);
  } catch {
    return value.slice(0, 200);
  }
}

// The converter needs a name that ends in the right extension.
export function nameForConverter(originalName: string | null, kind: CvKind): string {
  if (originalName && originalName.toLowerCase().endsWith("." + kind.ext)) return originalName;
  const base = originalName ? originalName.replace(/\.[^./\\]*$/, "") : "";
  return `${base || "cv"}.${kind.ext}`;
}
