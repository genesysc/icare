import { describe, expect, it } from "vitest";
import { detectCvFile, isLegacyWord, CV_DOC_MESSAGE, CV_UNSUPPORTED_MESSAGE } from "../../src/cv-file";

const PDF = "application/pdf";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

describe("detectCvFile", () => {
  it("accepts a PDF and a .docx by their content type", () => {
    expect(detectCvFile(PDF, "cv.pdf")).toEqual({ mime: PDF, ext: "pdf" });
    expect(detectCvFile(DOCX, "cv.docx")).toEqual({ mime: DOCX, ext: "docx" });
  });
  it("ignores case and parameters on the content type", () => {
    expect(detectCvFile("Application/PDF; charset=binary", "x")).toEqual({ mime: PDF, ext: "pdf" });
  });
  it("accepts a real PDF/.docx whose content type is missing or generic, going by the file name (some phones report no type)", () => {
    for (const ct of [undefined, null, "", "application/octet-stream", "binary/octet-stream"]) {
      expect(detectCvFile(ct as any, "My CV.PDF"), String(ct)).toEqual({ mime: PDF, ext: "pdf" });
      expect(detectCvFile(ct as any, "my cv.DocX"), String(ct)).toEqual({ mime: DOCX, ext: "docx" });
    }
    expect(detectCvFile("application/x-pdf", "cv")).toEqual({ mime: PDF, ext: "pdf" });
  });
  it("refuses other kinds of file even when named .pdf with a clearly different type", () => {
    expect(detectCvFile("image/png", "cv.pdf")).toBeNull();
    expect(detectCvFile("text/plain", "cv.docx")).toBeNull();
  });
  it("refuses unknown names with a generic type", () => {
    expect(detectCvFile("application/octet-stream", "cv.exe")).toBeNull();
    expect(detectCvFile("", "")).toBeNull();
    expect(detectCvFile("", null)).toBeNull();
  });
  it("refuses the old .doc format (the converter cannot read it) and says how to fix it", () => {
    expect(detectCvFile("application/msword", "cv.doc")).toBeNull();
    expect(detectCvFile("", "cv.doc")).toBeNull();
    expect(CV_DOC_MESSAGE).toContain(".docx");
    expect(CV_DOC_MESSAGE.toLowerCase()).toContain("pdf");
    expect(CV_UNSUPPORTED_MESSAGE.toLowerCase()).toContain("pdf");
    expect(CV_UNSUPPORTED_MESSAGE).toContain("Word");
  });

  it("only treats a .doc name as legacy Word when the declared type is Word or generic, not when it is clearly something else", () => {
    expect(isLegacyWord("application/msword", "cv.doc")).toBe(true);
    expect(isLegacyWord("", "cv.doc")).toBe(true);
    expect(isLegacyWord("application/octet-stream", "cv.doc")).toBe(true);
    expect(isLegacyWord("image/png", "cv.doc")).toBe(false);
    expect(isLegacyWord("text/plain", "cv.doc")).toBe(false);
  });
});
