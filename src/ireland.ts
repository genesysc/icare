import { Hono } from "hono";
import { createClient } from "@supabase/supabase-js";
import { detectCvFile } from "./cv-file";
import { sendTransactionalEmail } from "./email";

// Public interest form for the Ireland care roles (migration 0071). The
// employer is deliberately not named anywhere (founder, 2026-12-22).

type Bindings = {
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  MEDIA: R2Bucket;
  SENDER_API_KEY?: string;
  SENDER_FROM_EMAIL?: string;
  SENDER_FROM_NAME?: string;
};

export const IRELAND_CONSENT_VERSION = "ireland-v1-2026-12-22";
const MAX_BYTES = 8 * 1024 * 1024;

export const IRELAND_TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpg: "image/jpeg",
  png: "image/png",
} as const;

const MAGIC = { pdf: [0x25, 0x50, 0x44, 0x46], docx: [0x50, 0x4b], jpg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47] };

// The licence type is decided by the file's first bytes, never its name.
function sniff(bytes: Uint8Array, allowed: (keyof typeof MAGIC)[]) {
  return allowed.find((ext) => MAGIC[ext].every((b, i) => bytes[i] === b)) ?? null;
}

const ireland = new Hono<{ Bindings: Bindings }>();

ireland.post("/apply", async (c) => {
  // Refuse oversized bodies before reading them into memory.
  if (Number(c.req.header("content-length")) > 2 * MAX_BYTES + 100_000) {
    return c.json({ error: "Each file must be 8MB or smaller." }, 413);
  }
  const form = await c.req.formData().catch(() => null);
  if (!form) return c.json({ error: "We couldn't read the form. Please try again." }, 400);

  const text = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v.trim() : "";
  };
  if (text("website")) return c.json({ status: "ok" }); // honeypot: bots fill it

  const fullName = text("fullName").slice(0, 200);
  const email = text("email").toLowerCase().slice(0, 254);
  const phone = text("phone").slice(0, 40);
  if (!fullName) return c.json({ error: "Please enter your full name." }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return c.json({ error: "Please enter a valid email address." }, 400);
  if (phone.replace(/\D/g, "").length < 7) return c.json({ error: "Please enter a phone or WhatsApp number." }, 400);
  if (text("consent") !== "yes") return c.json({ error: "Please tick the consent box so we can consider you." }, 400);

  const files: Record<"cv" | "licence", File> = {} as never;
  for (const [key, label] of [["cv", "CV"], ["licence", "driving licence"]] as const) {
    const f = form.get(key) as File | string | null;
    if (!f || typeof f === "string" || f.size === 0) return c.json({ error: `Please attach your ${label}.` }, 400);
    if (f.size > MAX_BYTES) return c.json({ error: `Your ${label} must be 8MB or smaller.` }, 413);
    files[key] = f;
  }

  const cvBytes = new Uint8Array(await files.cv.arrayBuffer());
  const licenceBytes = new Uint8Array(await files.licence.arrayBuffer());
  const declared = detectCvFile(files.cv.type, files.cv.name)?.ext;
  const cvExt = declared && sniff(cvBytes, [declared]) ? declared : null;
  const licenceExt = sniff(licenceBytes, ["pdf", "jpg", "png"]);
  if (!cvExt) return c.json({ error: "Your CV must be a PDF or Word (.docx) file." }, 400);
  if (!licenceExt) return c.json({ error: "Your driving licence must be a PDF, JPG or PNG." }, 400);

  const id = crypto.randomUUID();
  const keys = [`ireland/${id}/cv`, `ireland/${id}/licence`];
  try {
    await c.env.MEDIA.put(keys[0], cvBytes, { httpMetadata: { contentType: IRELAND_TYPES[cvExt] } });
    await c.env.MEDIA.put(keys[1], licenceBytes, { httpMetadata: { contentType: IRELAND_TYPES[licenceExt] } });
    const supabase = createClient(c.env.SUPABASE_URL, c.env.SUPABASE_PUBLISHABLE_KEY);
    const { error } = await supabase.from("ireland_applications").insert({
      id, full_name: fullName, email, phone, cv_ext: cvExt, licence_ext: licenceExt,
      consent_version: IRELAND_CONSENT_VERSION,
    });
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error(`[ireland] ${err instanceof Error ? err.message : err}`);
    await c.env.MEDIA.delete(keys).catch(() => {});
    return c.json({ error: "Something went wrong saving your details. Please try again." }, 500);
  }

  // No applicant details in the email: they stay behind the admin sign-in.
  await sendTransactionalEmail(
    c.env, "info@icareltd.com", "New Ireland application",
    `<p>A new Ireland application has arrived. See it in <a href="https://icareltd.com/admin">iCare admin</a>, Ireland tab.</p>`
  ).catch(() => {});
  return c.json({ status: "ok" }, 201);
});

export default ireland;
