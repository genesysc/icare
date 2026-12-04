import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { readFileSync } from "node:fs";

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
import { TimeoutError, withTimeout } from "../../src/with-timeout";

// A chainable stand-in for the supabase-js query builder, recording every write.
function fakeSb() {
  const writes: Array<{ table: string; op: string; vals: any }> = [];
  const rows: Record<string, unknown[]> = {
    professions: [{ id: "prof-1", name: "Registered Nurse" }],
    clinical_skills: [{ id: "skill-1", label: "Wound care" }],
    qualification_types: [{ id: "qt-1", label: "NVQ Level 3" }],
  };
  const sb = {
    writes,
    from(table: string) {
      let op = "select";
      let vals: any = null;
      const resolve = () => {
        if (table === "cv_imports" && op === "insert") return { data: { id: "imp-1", candidate_id: "user-1", ...vals }, error: null };
        if (table === "cv_imports" && op === "update") {
          writes.push({ table, op, vals });
          return { data: { id: "imp-1", ...vals }, error: null };
        }
        return { data: rows[table] ?? [], error: null };
      };
      const q: any = {
        insert: (v: any) => { op = "insert"; vals = v; return q; },
        update: (v: any) => { op = "update"; vals = v; return q; },
        select: () => q,
        eq: () => q,
        order: () => q,
        limit: () => q,
        single: () => Promise.resolve(resolve()),
        then: (a: any, b: any) => Promise.resolve(resolve()).then(a, b),
      };
      return q;
    },
  };
  (globalThis as any).__sb = sb;
  return sb;
}

const goodModelOutput = {
  response: {
    headline: "Registered Nurse",
    about: "Experienced nurse",
    town: "Bolton",
    profession_ids: ["prof-1"],
    skill_ids: ["skill-1"],
    employment_history: [],
    qualifications: [],
    registration: null,
    sensitive_categories_noticed: [],
    overall_confidence: "high",
  },
};

function makeEnv(ai: { run: (m: string, i: any) => Promise<any>; toMarkdown?: (f: any, o: any) => Promise<any> }) {
  return {
    SUPABASE_URL: "x",
    SUPABASE_PUBLISHABLE_KEY: "y",
    MEDIA: { put: async () => undefined },
    AI: {
      toMarkdown: ai.toMarkdown ?? (async () => ({ format: "markdown", data: "Jane Nurse\nRegistered Nurse, Bolton. NVQ Level 3." })),
      run: ai.run,
    },
  };
}

const upload = (env: any) => {
  const app = new Hono<any>();
  app.route("/candidates", candidates);
  return app.request(
    "/candidates/me/cv",
    { method: "POST", headers: { "Content-Type": "application/pdf", "X-File-Name": "cv.pdf" }, body: new Uint8Array([37, 80, 68, 70]) },
    env
  );
};

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, "error").mockImplementation(() => undefined); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("CV import model choice", () => {
  it("uses a fast non-reasoning JSON-mode model, not glm-4.7-flash (reasoning; hung ~4 minutes live on 2026-12-03)", async () => {
    fakeSb();
    const models: string[] = [];
    const env = makeEnv({ run: async (m) => { models.push(m); return goodModelOutput; } });
    const r = await upload(env);
    expect(r.status).toBe(200);
    expect(models).toEqual(["@cf/meta/llama-3.3-70b-instruct-fp8-fast"]);
  });

  it("sends the schema in Workers AI's JSON-mode shape for that model (raw schema, not an OpenAI name/schema wrapper)", async () => {
    fakeSb();
    let input: any;
    const env = makeEnv({ run: async (_m, i) => { input = i; return goodModelOutput; } });
    await upload(env);
    expect(input.response_format.type).toBe("json_schema");
    expect(input.response_format.json_schema.type).toBe("object");
    expect(input.response_format.json_schema.properties).toBeDefined();
    expect(input.response_format.json_schema.schema).toBeUndefined();
  });

  it("keeps the whole prompt inside the model's 24k-token window", async () => {
    fakeSb();
    let input: any;
    const longCv = "Worked as a carer. ".repeat(20000); // ~380k chars
    const env = makeEnv({
      toMarkdown: async () => ({ format: "markdown", data: longCv }),
      run: async (_m, i) => { input = i; return goodModelOutput; },
    });
    await upload(env);
    const chars = input.messages.reduce((n: number, m: any) => n + m.content.length, 0);
    expect(chars).toBeLessThan((24000 - 4000) * 3);
  });
});

describe("CV import outcomes", () => {
  it("stores the parsed draft and answers status parsed", async () => {
    const sb = fakeSb();
    const env = makeEnv({ run: async () => goodModelOutput });
    const r = await upload(env);
    const j: any = await r.json();
    expect(j.cv_import.status).toBe("parsed");
    expect(j.cv_import.parsed.headline).toBe("Registered Nurse");
    expect(sb.writes.at(-1)!.vals.status).toBe("parsed");
  });

  it("an empty model answer ends as unreadable with a friendly message, never left parsing", async () => {
    const sb = fakeSb();
    const env = makeEnv({ run: async () => ({ response: "" }) });
    const j: any = await (await upload(env)).json();
    expect(j.cv_import.status).toBe("unreadable");
    expect(sb.writes.at(-1)!.vals.status).toBe("unreadable");
  });

  it("a model that never answers is cut off, the candidate gets a clear failure, and the row is not left parsing", async () => {
    const sb = fakeSb();
    const env = makeEnv({ run: () => new Promise(() => undefined) }); // hangs forever
    const pending = upload(env);
    await vi.advanceTimersByTimeAsync(85_000); // well inside Cloudflare's 100s gateway limit
    const r = await pending;
    const j: any = await r.json();
    expect(j.cv_import.status).toBe("failed");
    expect(j.cv_import.error_detail).toContain("longer than expected");
    expect(sb.writes.at(-1)!.vals.status).toBe("failed");
  });

  it("a PDF conversion that never answers is also cut off", async () => {
    const sb = fakeSb();
    const env = makeEnv({ toMarkdown: () => new Promise(() => undefined), run: async () => goodModelOutput });
    const pending = upload(env);
    await vi.advanceTimersByTimeAsync(85_000);
    const j: any = await (await pending).json();
    expect(j.cv_import.status).toBe("failed");
    expect(sb.writes.at(-1)!.vals.status).toBe("failed");
  });

  it("a context-length error retries once with a smaller budget and can still succeed", async () => {
    fakeSb();
    let calls = 0;
    const env = makeEnv({
      run: async () => {
        calls++;
        if (calls === 1) throw new Error("BadRequestError: maximum context length exceeded");
        return goodModelOutput;
      },
    });
    const j: any = await (await upload(env)).json();
    expect(calls).toBe(2);
    expect(j.cv_import.status).toBe("parsed");
  });

  it("a slow first attempt plus a retry still finishes inside the overall deadline", async () => {
    fakeSb();
    let calls = 0;
    const env = makeEnv({
      run: () => {
        calls++;
        return calls === 1
          ? new Promise((_, rej) => setTimeout(() => rej(new Error("maximum context length")), 40_000))
          : new Promise(() => undefined);
      },
    });
    const pending = upload(env);
    await vi.advanceTimersByTimeAsync(90_000);
    const j: any = await (await pending).json();
    expect(j.cv_import.status).toBe("failed");
  });
});

describe("withTimeout", () => {
  it("rejects with TimeoutError after the limit and passes values through before it", async () => {
    await expect(withTimeout(Promise.resolve(7), 1000, "x")).resolves.toBe(7);
    const slow = withTimeout(new Promise(() => undefined), 1000, "slow step");
    const assertion = expect(slow).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(1001);
    await assertion;
  });
});

describe("onboarding page upload", () => {
  const html = readFileSync("src/onboarding.html", "utf8");
  it("gives up waiting after a limit instead of spinning forever", () => {
    expect(html).toContain("AbortController");
    expect(html).toMatch(/signal:\s*\w+\.signal/);
    expect(html).toContain("longer than expected");
  });
});
