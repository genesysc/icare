import { beforeEach, describe, expect, it, vi } from "vitest";

let insertError: { message: string } | null = null;
const rows: any[] = [];
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ from: () => ({ insert: async (r: any) => (rows.push(r), { error: insertError }) }) }),
}));
vi.mock("../../src/email", () => ({ sendTransactionalEmail: async () => ({ sent: true }) }));

import ireland from "../../src/ireland";

const stored = new Set<string>();
const env = {
  MEDIA: {
    put: async (k: string) => void stored.add(k),
    delete: async (ks: string[]) => ks.forEach((k) => stored.delete(k)),
  },
};
const PDF = new File(["%PDF-1.7 x"], "cv.pdf", { type: "application/pdf" });
const JPG = new File([new Uint8Array([0xff, 0xd8, 0xff, 0])], "l.jpg", { type: "image/jpeg" });

const send = (over: Record<string, string | File> = {}) => {
  const f = new FormData();
  const all = { fullName: "Ann Lee", email: "ann@example.com", phone: "07700 900123", consent: "yes", cv: PDF, licence: JPG, ...over };
  for (const [k, v] of Object.entries(all)) f.set(k, v);
  return ireland.request("/apply", { method: "POST", body: f }, env);
};

beforeEach(() => { rows.length = 0; stored.clear(); insertError = null; });

describe("Ireland application", () => {
  it("stores both files and one row", async () => {
    expect((await send()).status).toBe(201);
    expect([...stored]).toEqual([`ireland/${rows[0].id}/cv`, `ireland/${rows[0].id}/licence`]);
    expect(rows[0]).toMatchObject({ cv_ext: "pdf", licence_ext: "jpg" });
  });

  it("refuses bad input and stores nothing", async () => {
    const fake = new File(["<html>"], "l.jpg", { type: "image/jpeg" });
    for (const bad of [{ consent: "" }, { email: "nope" }, { phone: "1" }, { licence: fake }, { cv: fake }, { cv: "" }]) {
      expect((await send(bad)).status).toBe(400);
    }
    expect(rows).toHaveLength(0);
    expect(stored.size).toBe(0);
  });

  it("removes the files if the row can't be saved", async () => {
    insertError = { message: "boom" };
    expect((await send()).status).toBe(500);
    expect(stored.size).toBe(0);
  });
});
