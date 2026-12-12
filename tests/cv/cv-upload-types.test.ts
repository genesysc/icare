import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { readFileSync } from "node:fs";
import vm from "node:vm";

vi.mock("../../src/middleware", () => ({
  requireAuth: async (c: any, next: any) => {
    c.set("supabase", (globalThis as any).__sb);
    c.set("userId", "user-1");
    await next();
  },
}));
vi.mock("../../src/email", () => ({ sendTransactionalEmail: async () => ({ sent: true }) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({}) }));

import candidates from "../../src/candidates";

const PDF = "application/pdf";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const inserted: any[] = [];
const updates: any[] = [];
function fakeSb() {
  inserted.length = 0;
  updates.length = 0;
  (globalThis as any).__sb = {
    from(table: string) {
      let op = "select";
      let vals: any = null;
      const resolve = () => {
        if (table === "cv_imports" && op === "insert") { inserted.push(vals); return { data: { id: "imp-1", candidate_id: "user-1", ...vals }, error: null }; }
        if (table === "cv_imports" && op === "update") { updates.push(vals); return { data: { id: "imp-1", ...vals }, error: null }; }
        return { data: [], error: null };
      };
      const q: any = {
        insert: (v: any) => { op = "insert"; vals = v; return q; },
        update: (v: any) => { op = "update"; vals = v; return q; },
        select: () => q, eq: () => q, order: () => q, limit: () => q,
        single: () => Promise.resolve(resolve()),
        then: (a: any, b: any) => Promise.resolve(resolve()).then(a, b),
      };
      return q;
    },
  };
}
const goodOutput = { response: { headline: "Nurse", about: "", town: "Bolton", profession_ids: [], skill_ids: [], employment_history: [], qualifications: [], registration: null, sensitive_categories_noticed: [], overall_confidence: "high" } };

let seen: { name?: string; type?: string; putKey?: string; putType?: string } = {};
let storageFails = false;
const env = () => {
  seen = {};
  return {
    SUPABASE_URL: "x", SUPABASE_PUBLISHABLE_KEY: "y",
    MEDIA: { put: async (key: string, _b: unknown, o: any) => { if (storageFails) throw new Error("R2 unavailable"); seen.putKey = key; seen.putType = o?.httpMetadata?.contentType; } },
    AI: {
      toMarkdown: async (f: any) => { seen.name = f.name; seen.type = f.blob.type; return { format: "markdown", data: "Jane Nurse, Registered Nurse, Bolton." }; },
      run: async () => goodOutput,
    },
  };
};
const upload = (headers: Record<string, string>, bytes = 4) => {
  const app = new Hono<any>();
  app.route("/candidates", candidates);
  return app.request("/candidates/me/cv", { method: "POST", headers, body: new Uint8Array(bytes).fill(65) }, env());
};

beforeEach(() => { storageFails = false; vi.spyOn(console, "error").mockImplementation(() => undefined); vi.spyOn(console, "log").mockImplementation(() => undefined); fakeSb(); });
afterEach(() => vi.restoreAllMocks());

describe("POST /candidates/me/cv file types", () => {
  it("accepts a Word .docx, converts it as a docx, and stores its real type and extension", async () => {
    const r = await upload({ "Content-Type": DOCX, "X-File-Name": "Jane CV.docx" });
    expect(r.status).toBe(200);
    expect(((await r.json()) as any).cv_import.status).toBe("parsed");
    expect(seen.type).toBe(DOCX);
    expect(seen.name).toBe("Jane CV.docx");
    expect(seen.putKey).toMatch(/\.docx$/);
    expect(seen.putType).toBe(DOCX);
    expect(inserted[0].mime_type).toBe(DOCX);
  });
  it("still accepts a normal PDF", async () => {
    const r = await upload({ "Content-Type": PDF, "X-File-Name": "cv.pdf" });
    expect(r.status).toBe(200);
    expect(seen.type).toBe(PDF);
    expect(seen.putKey).toMatch(/\.pdf$/);
    expect(inserted[0].mime_type).toBe(PDF);
  });
  it("accepts a real PDF sent with a generic content type, by its file name", async () => {
    const r = await upload({ "Content-Type": "application/octet-stream", "X-File-Name": "WhatsApp CV.pdf" });
    expect(r.status).toBe(200);
    expect(seen.type).toBe(PDF);
  });
  it("gives the converter a file name with the right extension even if none was sent", async () => {
    await upload({ "Content-Type": DOCX });
    expect(seen.name).toMatch(/\.docx$/);
    await upload({ "Content-Type": PDF });
    expect(seen.name).toMatch(/\.pdf$/);
  });
  it("reads a percent-encoded file name, so names with non-Latin letters or curly apostrophes upload fine", async () => {
    const name = "سيرة ذاتية – Jane’s CV.pdf";
    const r = await upload({ "Content-Type": PDF, "X-File-Name": encodeURIComponent(name) });
    expect(r.status).toBe(200);
    expect(inserted[0].original_name).toBe(name);
    expect(seen.name).toBe(name);
  });
  it("does not choke on a file name header that is not valid percent-encoding", async () => {
    const r = await upload({ "Content-Type": PDF, "X-File-Name": "100%_cv.pdf" });
    expect(r.status).toBe(200);
    expect(inserted[0].original_name).toBe("100%_cv.pdf");
  });
  it("refuses an old .doc with a clear way forward, and records nothing", async () => {
    const r = await upload({ "Content-Type": "application/msword", "X-File-Name": "cv.doc" });
    expect(r.status).toBe(400);
    const j: any = await r.json();
    expect(j.error).toContain(".docx");
    expect(inserted.length).toBe(0);
  });
  it("a clearly different type named .doc gets the generic message, not the Word one", async () => {
    const r = await upload({ "Content-Type": "image/png", "X-File-Name": "cv.doc" });
    expect(r.status).toBe(400);
    const j: any = await r.json();
    expect(j.error).not.toContain("Older Word");
    expect(j.error).toContain("PDF or Word");
  });
  it("if saving the file fails, the import ends as failed with a friendly message instead of being left at 'parsing'", async () => {
    storageFails = true;
    const r = await upload({ "Content-Type": PDF, "X-File-Name": "cv.pdf" });
    const j: any = await r.json();
    expect(j.cv_import.status).toBe("failed");
    expect(j.cv_import.error_detail.length).toBeGreaterThan(10);
    expect(updates.at(-1).status).toBe("failed");
  });
  it("refuses an unrelated file type with a friendly message", async () => {
    const r = await upload({ "Content-Type": "image/png", "X-File-Name": "cv.png" });
    expect(r.status).toBe(400);
    expect(((await r.json()) as any).error).toContain("PDF");
    expect(inserted.length).toBe(0);
  });
  it("tells a candidate plainly when a file is empty or too big", async () => {
    const empty = await upload({ "Content-Type": PDF, "X-File-Name": "cv.pdf" }, 0);
    expect(empty.status).toBe(400);
    expect(((await empty.json()) as any).error.toLowerCase()).toContain("empty");
    const big = await upload({ "Content-Type": PDF, "X-File-Name": "cv.pdf" }, 8 * 1024 * 1024 + 1);
    expect(big.status).toBe(400);
    expect(((await big.json()) as any).error).toContain("8MB");
  });
});

// The page can't import the server helper, so it carries its own copy of the rule
// (between two markers). Run that copy for real and make sure it agrees with the server.
describe("onboarding page upload checks", () => {
  const html = readFileSync("src/onboarding.html", "utf8");
  const block = html.split("// ---- cv-kind:start ----")[1]?.split("// ---- cv-kind:end ----")[0];

  it("carries the file-type rule in a block the test can run", () => {
    expect(block).toBeTruthy();
  });

  const run = (file: { name: string; type: string }) => {
    const ctx: any = {};
    vm.createContext(ctx);
    vm.runInContext(block as string + "\nthis.out = icareCvKind(" + JSON.stringify(file) + ");", ctx);
    return ctx.out;
  };

  it("accepts PDFs and .docx, including a PDF the phone reports with no type", () => {
    expect(run({ name: "cv.pdf", type: PDF })).toEqual({ ok: true, mime: PDF, ext: "pdf" });
    expect(run({ name: "My CV.PDF", type: "" })).toEqual({ ok: true, mime: PDF, ext: "pdf" });
    expect(run({ name: "cv.docx", type: DOCX })).toEqual({ ok: true, mime: DOCX, ext: "docx" });
    expect(run({ name: "cv.docx", type: "" })).toEqual({ ok: true, mime: DOCX, ext: "docx" });
    expect(run({ name: "cv.pdf", type: "application/octet-stream" })).toEqual({ ok: true, mime: PDF, ext: "pdf" });
  });
  it("refuses old .doc and other files with specific messages", () => {
    const doc = run({ name: "cv.doc", type: "application/msword" });
    expect(doc.ok).toBe(false);
    expect(doc.message).toContain(".docx");
    const png = run({ name: "cv.png", type: "image/png" });
    expect(png.ok).toBe(false);
    expect(png.message).toContain("PDF");
  });
  it("asks for PDF or Word, lets the picker offer both, and sends the detected type", () => {
    expect(html).toContain("PDF or Word");
    expect(html).toMatch(/id="cv-file" type="file" accept="[^"]*\.docx[^"]*"/);
    expect(html).toMatch(/"Content-Type":\s*kind\.mime/);
  });
  it("sends the file name percent-encoded (a raw non-Latin name makes the browser refuse the request before it is sent)", () => {
    expect(html).toContain("encodeURIComponent(file.name)");
    expect(html).not.toMatch(/"X-File-Name":\s*file\.name/);
  });
  it("a timeout that fires while the response is being read is reported as a timeout, not as an unreadable CV", () => {
    // Only a body that isn't JSON is tolerated; an abort must reach the AbortError handler.
    expect(html).toMatch(/res\.json\(\)\.catch\(function \(e\) \{\s*if \(e && e\.name === "AbortError"\) throw e;/);
  });
  it("handles an expired sign-in with a clear message and a way back, not 'couldn't read that CV'", () => {
    expect(html).toMatch(/res\.status === 401|result\.status === 401/);
    expect(html).toContain("sign-in has expired");
  });
  it("shows the server's own plain-language message when it refuses a file", () => {
    expect(html).toMatch(/result\.body\.error/);
  });
});
