import { Hono } from "hono";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireAuth } from "./middleware";
import { sendTransactionalEmail } from "./email";
import { candidateProfilePublishedEmail } from "./emails/candidate-profile-published";
import { containsEvaluativeLanguage } from "./employer-chat-guardrail";
import { TimeoutError, withTimeout } from "./with-timeout";
import { CV_DOC_MESSAGE, CV_UNSUPPORTED_MESSAGE, decodeFileNameHeader, detectCvFile, isLegacyWord, nameForConverter } from "./cv-file";

type Bindings = {
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  MEDIA: R2Bucket;
  AI: Ai;
  SENDER_API_KEY?: string;
  SENDER_FROM_EMAIL?: string;
};

type Variables = {
  supabase: SupabaseClient;
  userId: string;
};

const candidates = new Hono<{ Bindings: Bindings; Variables: Variables }>();

candidates.use("*", requireAuth);

// Only these candidates columns are directly client-writable. Fields like
// is_published, completeness, onboarding_done are owned by
// publish_my_profile() / onboarding triggers in the DB, not the client.
const WRITABLE_FIELDS = [
  "headline",
  "about",
  "proud_of",
  "postcode_district",
  "town",
  "travel_radius_miles",
  "willing_to_relocate",
  "right_to_work",
  "visa_expiry",
  "has_driving_licence",
  "has_own_vehicle",
  "availability",
  "available_from",
  "shift_prefs",
  "min_hourly_rate",
  // Network visibility (migration 0070) — separate from employer visibility
  // (is_published). Whether OTHER MEMBERS can discover/contact this member.
  "peer_discoverable",
] as const;

candidates.get("/me", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("candidates")
    .select("*")
    .eq("id", c.get("userId"))
    .single();

  if (error) return c.json({ error: error.message }, 404);
  return c.json({ candidate: data });
});

candidates.patch("/me", async (c) => {
  const body = await c.req.json();
  const update: Record<string, unknown> = {};
  for (const field of WRITABLE_FIELDS) {
    if (field in body) update[field] = body[field];
  }
  if ("peer_discoverable" in update && typeof update.peer_discoverable !== "boolean") {
    return c.json({ error: "peer_discoverable must be true or false" }, 400);
  }
  if (Object.keys(update).length === 0) {
    return c.json({ error: "no writable fields in body" }, 400);
  }

  const { data, error } = await c
    .get("supabase")
    .from("candidates")
    .update(update)
    .eq("id", c.get("userId"))
    .select()
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ candidate: data });
});

// --- Onboarding progress (SPRINTS.md Sprint 2) ---
// The wizard spans several sprints (Sprint 2: basics/skills/availability,
// Sprint 3: work history/quals/registrations, Sprint 4: DBS/refs/prompts,
// Sprint 5: photo/review/publish) — onboarding_step is a single monotonic
// counter across all of it, onboarding_done only flips true at the very
// end (Sprint 5), not after any individual sprint's steps.

candidates.post("/me/onboarding/advance", async (c) => {
  const body = await c.req.json().catch(() => null);
  const step = typeof body?.step === "number" ? body.step : null;
  const event = typeof body?.event === "string" ? body.event : "advanced";
  if (step === null || !Number.isInteger(step) || step < 1) {
    return c.json({ error: "step must be a positive integer" }, 400);
  }

  const supabase = c.get("supabase");
  const userId = c.get("userId");

  const { data: current, error: readError } = await supabase
    .from("candidates")
    .select("onboarding_step")
    .eq("id", userId)
    .single();
  if (readError) return c.json({ error: readError.message }, 400);

  const nextStep = Math.max(current.onboarding_step, step);
  const { data, error } = await supabase
    .from("candidates")
    .update({ onboarding_step: nextStep })
    .eq("id", userId)
    .select("onboarding_step")
    .single();
  if (error) return c.json({ error: error.message }, 400);

  const { error: eventError } = await supabase
    .from("onboarding_events")
    .insert({ candidate_id: userId, step, event });
  if (eventError) return c.json({ error: eventError.message }, 400);

  return c.json({ onboarding_step: data.onboarding_step });
});

candidates.post("/me/onboarding/complete", async (c) => {
  const supabase = c.get("supabase");
  const userId = c.get("userId");

  const { data, error } = await supabase
    .from("candidates")
    .update({ onboarding_done: true })
    .eq("id", userId)
    .select("onboarding_done, onboarding_step")
    .single();
  if (error) return c.json({ error: error.message }, 400);

  await supabase.from("onboarding_events").insert({
    candidate_id: userId,
    step: data.onboarding_step,
    event: "completed",
  });

  return c.json({ onboarding_done: data.onboarding_done });
});

candidates.post("/me/publish", async (c) => {
  const supabase = c.get("supabase");
  const { data, error } = await supabase.rpc("publish_my_profile");
  if (error) return c.json({ error: error.message }, 400);

  if (data) {
    const { data: account } = await supabase.from("accounts").select("full_name, email").eq("id", c.get("userId")).single();
    if (account) {
      const { subject, html } = candidateProfilePublishedEmail({
        fullName: account.full_name,
        dashboardUrl: new URL(c.req.url).origin + "/dashboard",
      });
      await sendTransactionalEmail(c.env, account.email, subject, html);
    }
  }

  return c.json({ published: data });
});

// Sprint 21 — wireframe screen 08's "Findable by employers" master
// switch. is_published is deliberately NOT in WRITABLE_FIELDS above (it's
// meant to be owned by publish_my_profile()'s completeness gate, not a
// bare PATCH) — but turning IT off never needed a gate, only turning it
// back on does, and /me/publish already covers that reversible half.
// This route is the missing other half: a plain, ungated unpublish. RLS
// (candidate_self, id = auth.uid()) already allows a candidate to write
// any column on their own row, same as every other candidate-owned
// field — this route doesn't change what's reachable, only adds a
// dedicated, narrow entry point for it, consistent with /me/publish and
// /me/close-account already being their own single-purpose routes rather
// than folded into the generic PATCH /me.
candidates.post("/me/unpublish", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("candidates")
    .update({ is_published: false })
    .eq("id", c.get("userId"))
    .select("is_published")
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ published: data.is_published });
});

candidates.post("/me/photo", async (c) => {
  // multipart/form-data, not a raw body — a raw Blob body with a manually
  // set Content-Type has known inconsistencies on some WebKit/Safari
  // versions (a founder report of "Upload does nothing, no error, on
  // iPhone Safari" that survived a defensive try/catch and full backend
  // verification, 2026-09-12 — FormData is the standard, most reliably
  // cross-browser way to send a file via fetch).
  const requestContentType = c.req.header("Content-Type") || "";
  let file: File | null = null;
  if (requestContentType.startsWith("multipart/form-data")) {
    const form = await c.req.formData().catch(() => null);
    const value = form?.get("photo");
    file = value instanceof File ? value : null;
  } else if (requestContentType.startsWith("image/")) {
    // Back-compat with any other caller still sending a raw image body.
    file = new File([await c.req.arrayBuffer()], "photo", { type: requestContentType });
  }
  if (!file) return c.json({ error: "No image file found in the upload" }, 400);

  const contentType = file.type || "application/octet-stream";
  if (!contentType.startsWith("image/")) {
    return c.json({ error: "Content-Type must be an image/* type" }, 400);
  }

  const userId = c.get("userId");
  const key = `candidates/${userId}/photo`;
  const body = await file.arrayBuffer();
  await c.env.MEDIA.put(key, body, { httpMetadata: { contentType } });

  const { data, error } = await c
    .get("supabase")
    .from("candidates")
    .update({ photo_path: key })
    .eq("id", userId)
    .select("photo_path")
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ candidate: data });
});

// GET-back for the photo the candidate just uploaded — scoped to their own
// key (never a general /media/:key route, so there's no key-enumeration
// surface). Good enough for the wizard/dashboard to preview it; a
// consent-gated route for employers to view it after shortlist is later
// scope, not this sprint's.
candidates.get("/me/photo", async (c) => {
  const userId = c.get("userId");
  const object = await c.env.MEDIA.get(`candidates/${userId}/photo`);
  if (!object) return c.json({ error: "No photo uploaded" }, 404);

  return new Response(object.body, {
    headers: { "Content-Type": object.httpMetadata?.contentType || "application/octet-stream" },
  });
});

// Peer photo (SPRINTS.md Sprint 24) — candidate-to-candidate, NOT
// consent-gated like employers.ts's equivalent route: within iCare,
// identity is free-for-all between candidates (see migration 0030's
// header comment), so the only checks are the same ones candidate_
// discover already enforces — signed in as a candidate, viewing a member
// who is visible in the Network (migration 0070: active, named, and either
// discoverable or already connected — finished profile NOT required).
candidates.get("/:id/photo", async (c) => {
  const supabase = c.get("supabase");
  const targetId = c.req.param("id");

  const [{ data: isCandidate }, { data: isDiscoverable }] = await Promise.all([
    supabase.rpc("current_role_is", { p_role: "candidate" }),
    // "visible" = discoverable OR already connected (migration 0070), the same rule
    // the Discover/profile views use, so opting out never blanks a connection's photo.
    supabase.rpc("candidate_peer_visible", { p_candidate_id: targetId }),
  ]);
  if (!isCandidate || !isDiscoverable) return c.json({ error: "Not found" }, 404);

  const object = await c.env.MEDIA.get(`candidates/${targetId}/photo`);
  if (!object) return c.json({ error: "No photo uploaded" }, 404);

  return new Response(object.body, {
    headers: { "Content-Type": object.httpMetadata?.contentType || "application/octet-stream" },
  });
});

// --- Intro video (Sprint 9 remainder) — same pattern as photo above.
// candidates.intro_video_path has existed since 0001_init but nothing ever
// wrote or served it; needed now so shortlist consent (Sprint 9) has an
// actual video to unlock for employers, not just an empty column.
candidates.post("/me/video", async (c) => {
  const contentType = c.req.header("Content-Type");
  if (!contentType?.startsWith("video/")) {
    return c.json({ error: "Content-Type must be a video/* type" }, 400);
  }

  const userId = c.get("userId");
  const key = `candidates/${userId}/video`;
  const body = await c.req.arrayBuffer();
  if (body.byteLength > 100 * 1024 * 1024) return c.json({ error: "File too large — 100MB maximum" }, 400);
  await c.env.MEDIA.put(key, body, { httpMetadata: { contentType } });

  const { data, error } = await c
    .get("supabase")
    .from("candidates")
    .update({ intro_video_path: key })
    .eq("id", userId)
    .select("intro_video_path")
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ candidate: data });
});

candidates.get("/me/video", async (c) => {
  const userId = c.get("userId");
  const object = await c.env.MEDIA.get(`candidates/${userId}/video`);
  if (!object) return c.json({ error: "No video uploaded" }, 404);

  return new Response(object.body, {
    headers: { "Content-Type": object.httpMetadata?.contentType || "application/octet-stream" },
  });
});

candidates.delete("/me/video", async (c) => {
  const userId = c.get("userId");
  await c.env.MEDIA.delete(`candidates/${userId}/video`);

  const { data, error } = await c
    .get("supabase")
    .from("candidates")
    .update({ intro_video_path: null })
    .eq("id", userId)
    .select("intro_video_path")
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ candidate: data });
});

// --- Professions (candidate's own set, replace-whole-set semantics) ---

candidates.get("/me/professions", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("candidate_professions")
    .select("profession_id, is_primary, professions(id, name, family, regulator)")
    .eq("candidate_id", c.get("userId"));

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ professions: data });
});

candidates.put("/me/professions", async (c) => {
  const body = await c.req.json();
  const professionIds: unknown = body.profession_ids;
  const primaryId: unknown = body.primary_id;
  if (!Array.isArray(professionIds)) {
    return c.json({ error: "profession_ids must be an array" }, 400);
  }

  const supabase = c.get("supabase");
  const userId = c.get("userId");

  const { error: deleteError } = await supabase
    .from("candidate_professions")
    .delete()
    .eq("candidate_id", userId);
  if (deleteError) return c.json({ error: deleteError.message }, 400);

  if (professionIds.length === 0) return c.json({ professions: [] });

  const rows = professionIds.map((profession_id) => ({
    candidate_id: userId,
    profession_id,
    is_primary: profession_id === primaryId,
  }));

  const { data, error } = await supabase.from("candidate_professions").insert(rows).select();
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ professions: data });
});

// --- Skills (same replace-whole-set pattern) ---

candidates.get("/me/skills", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("candidate_skills")
    .select("skill_id, clinical_skills(id, label, family)")
    .eq("candidate_id", c.get("userId"));

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ skills: data });
});

candidates.put("/me/skills", async (c) => {
  const body = await c.req.json();
  const skillIds: unknown = body.skill_ids;
  if (!Array.isArray(skillIds)) {
    return c.json({ error: "skill_ids must be an array" }, 400);
  }

  const supabase = c.get("supabase");
  const userId = c.get("userId");

  const { error: deleteError } = await supabase
    .from("candidate_skills")
    .delete()
    .eq("candidate_id", userId);
  if (deleteError) return c.json({ error: deleteError.message }, 400);

  if (skillIds.length === 0) return c.json({ skills: [] });

  const rows = skillIds.map((skill_id) => ({ candidate_id: userId, skill_id }));
  const { data, error } = await supabase.from("candidate_skills").insert(rows).select();
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ skills: data });
});

// --- Employment history (independent records, full CRUD) ---

const EMPLOYMENT_FIELDS = [
  "employer",
  "job_title",
  "setting",
  "started_on",
  "ended_on",
  "is_current",
  "description",
  "sort_order",
] as const;

candidates.get("/me/employment-history", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("employment_history")
    .select("*")
    .eq("candidate_id", c.get("userId"))
    .order("sort_order", { ascending: true });

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ employment_history: data });
});

candidates.post("/me/employment-history", async (c) => {
  const body = await c.req.json();
  const insert: Record<string, unknown> = { candidate_id: c.get("userId") };
  for (const field of EMPLOYMENT_FIELDS) {
    if (field in body) insert[field] = body[field];
  }

  const { data, error } = await c
    .get("supabase")
    .from("employment_history")
    .insert(insert)
    .select()
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ employment_history: data }, 201);
});

candidates.patch("/me/employment-history/:id", async (c) => {
  const body = await c.req.json();
  const update: Record<string, unknown> = {};
  for (const field of EMPLOYMENT_FIELDS) {
    if (field in body) update[field] = body[field];
  }
  if (Object.keys(update).length === 0) {
    return c.json({ error: "no writable fields in body" }, 400);
  }

  const { data, error } = await c
    .get("supabase")
    .from("employment_history")
    .update(update)
    .eq("id", c.req.param("id"))
    .eq("candidate_id", c.get("userId"))
    .select()
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ employment_history: data });
});

candidates.delete("/me/employment-history/:id", async (c) => {
  const { error } = await c
    .get("supabase")
    .from("employment_history")
    .delete()
    .eq("id", c.req.param("id"))
    .eq("candidate_id", c.get("userId"));

  if (error) return c.json({ error: error.message }, 400);
  return c.body(null, 204);
});

// --- Qualifications (SPRINTS.md Sprint 3) ---
// status is server-owned: starts "none" (DB default) until evidence is
// uploaded, then moves to "submitted" — review happens manually via the
// Supabase dashboard for now (no reviewer UI yet).

const QUALIFICATION_FIELDS = ["type_id", "title", "awarding_body", "awarded_on", "expires_on"] as const;

candidates.get("/me/qualifications", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("qualifications")
    .select("*")
    .eq("candidate_id", c.get("userId"))
    .order("awarded_on", { ascending: false });

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ qualifications: data });
});

candidates.post("/me/qualifications", async (c) => {
  const body = await c.req.json();
  const insert: Record<string, unknown> = { candidate_id: c.get("userId") };
  for (const field of QUALIFICATION_FIELDS) {
    if (field in body) insert[field] = body[field];
  }

  const { data, error } = await c.get("supabase").from("qualifications").insert(insert).select().single();
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ qualification: data }, 201);
});

candidates.patch("/me/qualifications/:id", async (c) => {
  const body = await c.req.json();
  const update: Record<string, unknown> = {};
  for (const field of QUALIFICATION_FIELDS) {
    if (field in body) update[field] = body[field];
  }
  if (Object.keys(update).length === 0) {
    return c.json({ error: "no writable fields in body" }, 400);
  }

  const { data, error } = await c
    .get("supabase")
    .from("qualifications")
    .update(update)
    .eq("id", c.req.param("id"))
    .eq("candidate_id", c.get("userId"))
    .select()
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ qualification: data });
});

candidates.delete("/me/qualifications/:id", async (c) => {
  const { error } = await c
    .get("supabase")
    .from("qualifications")
    .delete()
    .eq("id", c.req.param("id"))
    .eq("candidate_id", c.get("userId"));

  if (error) return c.json({ error: error.message }, 400);
  return c.body(null, 204);
});

candidates.post("/me/qualifications/:id/evidence", async (c) => {
  const contentType = c.req.header("Content-Type");
  if (!contentType || !(contentType.startsWith("image/") || contentType === "application/pdf")) {
    return c.json({ error: "Content-Type must be an image/* type or application/pdf" }, 400);
  }

  const userId = c.get("userId");
  const qualificationId = c.req.param("id");
  const supabase = c.get("supabase");

  const { data: current, error: readError } = await supabase
    .from("qualifications")
    .select("status")
    .eq("id", qualificationId)
    .eq("candidate_id", userId)
    .single();
  if (readError) return c.json({ error: readError.message }, 404);

  const key = `candidates/${userId}/qualifications/${qualificationId}/evidence`;
  const body = await c.req.arrayBuffer();
  await c.env.MEDIA.put(key, body, { httpMetadata: { contentType } });

  const nextStatus = current.status === "none" ? "submitted" : current.status;
  const { data, error } = await supabase
    .from("qualifications")
    .update({ evidence_path: key, status: nextStatus })
    .eq("id", qualificationId)
    .eq("candidate_id", userId)
    .select()
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ qualification: data });
});

// --- Registrations (SPRINTS.md Sprint 3) ---
// status defaults to "submitted" (DB default) — a registration is a
// factual claim (regulator + reg number) the candidate is making up
// front, unlike a qualification which starts unevidenced. Review still
// happens manually via the Supabase dashboard for now.

const REGISTRATION_FIELDS = ["regulator", "reg_number", "register_name", "expires_on"] as const;

candidates.get("/me/registrations", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("registrations")
    .select("*")
    .eq("candidate_id", c.get("userId"));

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ registrations: data });
});

candidates.post("/me/registrations", async (c) => {
  const body = await c.req.json();
  const insert: Record<string, unknown> = { candidate_id: c.get("userId") };
  for (const field of REGISTRATION_FIELDS) {
    if (field in body) insert[field] = body[field];
  }

  const { data, error } = await c.get("supabase").from("registrations").insert(insert).select().single();
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ registration: data }, 201);
});

candidates.patch("/me/registrations/:id", async (c) => {
  const body = await c.req.json();
  const update: Record<string, unknown> = {};
  for (const field of REGISTRATION_FIELDS) {
    if (field in body) update[field] = body[field];
  }
  if (Object.keys(update).length === 0) {
    return c.json({ error: "no writable fields in body" }, 400);
  }

  const { data, error } = await c
    .get("supabase")
    .from("registrations")
    .update(update)
    .eq("id", c.req.param("id"))
    .eq("candidate_id", c.get("userId"))
    .select()
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ registration: data });
});

candidates.delete("/me/registrations/:id", async (c) => {
  const { error } = await c
    .get("supabase")
    .from("registrations")
    .delete()
    .eq("id", c.req.param("id"))
    .eq("candidate_id", c.get("userId"));

  if (error) return c.json({ error: error.message }, 400);
  return c.body(null, 204);
});

// --- DBS status + consent (SPRINTS.md Sprint 4) ---
// One row per candidate (candidate_id is the primary key), so this is an
// upsert, not list CRUD. consent_given_at is server-owned: it's stamped
// the moment consent_to_check first flips true, and cleared if consent is
// withdrawn — never client-supplied, so it's an honest record of when
// consent was actually given, not just claimed.

const DBS_FIELDS = ["level", "issued_on", "certificate_number", "workforce", "on_update_service"] as const;

candidates.get("/me/dbs", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("dbs_records")
    .select("*")
    .eq("candidate_id", c.get("userId"))
    .maybeSingle();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ dbs: data });
});

candidates.put("/me/dbs", async (c) => {
  const body = await c.req.json();
  const userId = c.get("userId");
  const supabase = c.get("supabase");

  const { data: current, error: readError } = await supabase
    .from("dbs_records")
    .select("consent_to_check, consent_given_at")
    .eq("candidate_id", userId)
    .maybeSingle();
  if (readError) return c.json({ error: readError.message }, 400);

  const consentRequested = body.consent_to_check === true;
  const update: Record<string, unknown> = { candidate_id: userId, consent_to_check: consentRequested };
  for (const field of DBS_FIELDS) {
    if (field in body) update[field] = body[field];
  }
  if (consentRequested) {
    update.consent_given_at = current?.consent_to_check ? current.consent_given_at : new Date().toISOString();
  } else {
    update.consent_given_at = null;
  }

  const { data, error } = await supabase
    .from("dbs_records")
    .upsert(update, { onConflict: "candidate_id" })
    .select()
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ dbs: data });
});

// --- References (SPRINTS.md Sprint 4) ---
// Collects referee details only. Reg 22 (non-negotiable #7) requires two
// references confirmed *before a placement*, not before publish — the
// actual referee-response flow (token, outbound email) is deferred to a
// later sprint since it needs real outbound email, blocked on the parked
// domain/Sender.net work.

const REFERENCE_FIELDS = ["referee_name", "referee_org", "referee_email", "relationship"] as const;

candidates.get("/me/references", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("candidate_references")
    .select("*")
    .eq("candidate_id", c.get("userId"));

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ references: data });
});

candidates.post("/me/references", async (c) => {
  const body = await c.req.json();
  const insert: Record<string, unknown> = { candidate_id: c.get("userId") };
  for (const field of REFERENCE_FIELDS) {
    if (field in body) insert[field] = body[field];
  }

  const { data, error } = await c.get("supabase").from("candidate_references").insert(insert).select().single();
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ reference: data }, 201);
});

candidates.patch("/me/references/:id", async (c) => {
  const body = await c.req.json();
  const update: Record<string, unknown> = {};
  for (const field of REFERENCE_FIELDS) {
    if (field in body) update[field] = body[field];
  }
  if (Object.keys(update).length === 0) {
    return c.json({ error: "no writable fields in body" }, 400);
  }

  const { data, error } = await c
    .get("supabase")
    .from("candidate_references")
    .update(update)
    .eq("id", c.req.param("id"))
    .eq("candidate_id", c.get("userId"))
    .select()
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ reference: data });
});

candidates.delete("/me/references/:id", async (c) => {
  const { error } = await c
    .get("supabase")
    .from("candidate_references")
    .delete()
    .eq("id", c.req.param("id"))
    .eq("candidate_id", c.get("userId"));

  if (error) return c.json({ error: error.message }, 400);
  return c.body(null, 204);
});

// --- Self-expression prompts (SPRINTS.md Sprint 4) ---
// One row per (candidate_id, prompt_id) — answering a prompt is an
// upsert, clearing it is a delete. Answering any given prompt is
// optional; there's no "must answer N of them" requirement.

candidates.get("/me/prompts", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("candidate_prompts")
    .select("prompt_id, answer, updated_at")
    .eq("candidate_id", c.get("userId"));

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ prompts: data });
});

candidates.put("/me/prompts/:promptId", async (c) => {
  const body = await c.req.json();
  const answer = typeof body.answer === "string" ? body.answer.trim() : "";
  if (!answer) return c.json({ error: "answer must not be empty" }, 400);

  const { data, error } = await c
    .get("supabase")
    .from("candidate_prompts")
    .upsert(
      { candidate_id: c.get("userId"), prompt_id: c.req.param("promptId"), answer, updated_at: new Date().toISOString() },
      { onConflict: "candidate_id,prompt_id" },
    )
    .select()
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ prompt: data });
});

candidates.delete("/me/prompts/:promptId", async (c) => {
  const { error } = await c
    .get("supabase")
    .from("candidate_prompts")
    .delete()
    .eq("candidate_id", c.get("userId"))
    .eq("prompt_id", c.req.param("promptId"));

  if (error) return c.json({ error: error.message }, 400);
  return c.body(null, 204);
});

// --- Posts (candidate's own professional stories/opinions/experiences) ---
// No topic restriction and no pre-publish review, by design (founder,
// 2026-08-26 chat) — candidates are trusted the same way a LinkedIn author
// is. Moderation is report-then-manual, matching this codebase's existing
// pattern of manual review via the Supabase dashboard (see employer
// verification): an employer can call flag_candidate_post() (src/employers.ts),
// which just sets is_flagged — nothing here polices content up front.
//
// Rounds composer (2026-09-12): five post types share this table
// (candidate_posts.post_type, migration 0034). Media (photo/video/
// document) is uploaded first via POST /me/posts/media, which returns a
// media_path this endpoint then references — same two-step shape as the
// CV import flow above, so a half-finished upload never leaves a
// dangling R2 object with no referencing row. Check-in is a named-venue
// field, never free text or device coordinates (see 0034's migration
// comment) — checkin_venue_name is either an existing employer's
// org_name (checkin_employer_id set) or a free-typed name for a
// training centre/conference the employers table doesn't have.

const POST_FIELDS = ["title", "body", "visibility"] as const;
const POST_VISIBILITIES = ["public", "connections"] as const;
const POST_TYPES = ["text", "photo", "video", "document", "checkin"] as const;

candidates.get("/me/posts", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("candidate_posts")
    .select("*")
    .eq("candidate_id", c.get("userId"))
    .order("created_at", { ascending: false });

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ posts: data });
});

// Upload media for a not-yet-created post. Returns a media_path to pass
// to POST /me/posts — mirrors the profile photo/video upload pattern
// above, but keyed by a fresh id per upload (a candidate can have many
// posts with media, unlike the single profile photo/video slot).
candidates.post("/me/posts/media", async (c) => {
  const contentType = c.req.header("Content-Type");
  const isImage = contentType?.startsWith("image/");
  const isVideo = contentType?.startsWith("video/");
  const isPdf = contentType === "application/pdf";
  if (!isImage && !isVideo && !isPdf) {
    return c.json({ error: "Content-Type must be image/*, video/*, or application/pdf" }, 400);
  }

  const userId = c.get("userId");
  const body = await c.req.arrayBuffer();
  if (body.byteLength === 0) return c.json({ error: "Empty file" }, 400);
  const maxBytes = isVideo ? 100 * 1024 * 1024 : 20 * 1024 * 1024;
  if (body.byteLength > maxBytes) {
    return c.json({ error: `File too large — ${maxBytes / (1024 * 1024)}MB maximum` }, 400);
  }

  const mediaId = crypto.randomUUID();
  const key = `candidates/${userId}/posts/${mediaId}`;
  await c.env.MEDIA.put(key, body, { httpMetadata: { contentType } });

  return c.json({
    media_path: key,
    media_filename: c.req.header("X-File-Name") || null,
    media_size_bytes: body.byteLength,
  });
});

// Media attached to any post this candidate can see — looked up via
// candidate_peer_feed first (the query surface for everyone else's
// posts, same bypass-RLS-via-view pattern as candidate_discover), falling
// back to the candidate's own row (candidate_posts_self RLS) since
// candidate_peer_feed excludes a candidate's own connections-only posts
// from their own feed by design.
candidates.get("/posts/:id/media", async (c) => {
  const postId = Number(c.req.param("id"));
  const supabase = c.get("supabase");

  const { data: feedPost } = await supabase.from("candidate_peer_feed").select("media_path").eq("id", postId).maybeSingle();
  let mediaPath = feedPost?.media_path ?? null;
  if (!mediaPath) {
    const { data: ownPost } = await supabase
      .from("candidate_posts")
      .select("media_path")
      .eq("id", postId)
      .eq("candidate_id", c.get("userId"))
      .maybeSingle();
    mediaPath = ownPost?.media_path ?? null;
  }
  if (!mediaPath) return c.json({ error: "Not found" }, 404);

  const object = await c.env.MEDIA.get(mediaPath);
  if (!object) return c.json({ error: "Not found" }, 404);

  return new Response(object.body, {
    headers: { "Content-Type": object.httpMetadata?.contentType || "application/octet-stream" },
  });
});

candidates.post("/me/posts", async (c) => {
  const body = await c.req.json();
  const text = typeof body.body === "string" ? body.body.trim() : "";
  if (!text) return c.json({ error: "body is required" }, 400);
  if (text.length > 8000) return c.json({ error: "Post is too long — 8000 characters maximum" }, 400);

  const postType = (POST_TYPES as readonly string[]).includes(body.post_type) ? body.post_type : "text";
  const insert: Record<string, unknown> = { candidate_id: c.get("userId"), body: text, post_type: postType };
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title) insert.title = title;
  // Sprint 24: public by default (matches what posts already were before
  // this — visible to any verified employer, no consent required) with
  // an explicit "connections" opt-in narrowing to accepted connections.
  if (typeof body.visibility === "string") {
    if (!(POST_VISIBILITIES as readonly string[]).includes(body.visibility)) {
      return c.json({ error: "visibility must be one of " + POST_VISIBILITIES.join(", ") }, 400);
    }
    insert.visibility = body.visibility;
  }

  if (postType === "photo" || postType === "video" || postType === "document") {
    const mediaPath = typeof body.media_path === "string" ? body.media_path : "";
    if (!mediaPath) return c.json({ error: "media_path is required for a photo/video/document post" }, 400);
    insert.media_path = mediaPath;
    insert.media_filename = typeof body.media_filename === "string" ? body.media_filename : null;
    insert.media_size_bytes = typeof body.media_size_bytes === "number" ? body.media_size_bytes : null;
    insert.media_duration_seconds = typeof body.media_duration_seconds === "number" ? body.media_duration_seconds : null;
  }

  if (postType === "checkin") {
    const venueName = typeof body.checkin_venue_name === "string" ? body.checkin_venue_name.trim() : "";
    if (!venueName) return c.json({ error: "checkin_venue_name is required for a check-in post" }, 400);
    insert.checkin_venue_name = venueName;
    if (typeof body.checkin_employer_id === "string" && body.checkin_employer_id) {
      insert.checkin_venue_type = "employer";
      insert.checkin_employer_id = body.checkin_employer_id;
    } else {
      insert.checkin_venue_type = "external";
    }
  }

  const { data: post, error } = await c.get("supabase").from("candidate_posts").insert(insert).select().single();
  if (error) return c.json({ error: error.message }, 400);

  const mentionIds = Array.isArray(body.mentioned_candidate_ids)
    ? body.mentioned_candidate_ids.filter((id: unknown): id is string => typeof id === "string")
    : [];
  if (mentionIds.length > 0) {
    const rows = mentionIds.map((mentioned_candidate_id: string) => ({ post_id: post.id, mentioned_candidate_id }));
    await c.get("supabase").from("post_mentions").insert(rows);
  }

  return c.json({ post }, 201);
});

// @Mention search while composing — platform-wide (candidates are
// trusted with mentioning anyone, same tier of info Network's Discover
// already shows), not limited to connections. candidate_mention_search
// (migration 0038) deliberately doesn't share candidate_discover's
// self/connection exclusions — you should be able to mention an existing
// connection too.
candidates.get("/mention-search", async (c) => {
  const q = (c.req.query("q") || "").trim();
  if (q.length < 2) return c.json({ candidates: [] });

  const { data, error } = await c
    .get("supabase")
    .from("candidate_mention_search")
    .select("*")
    .ilike("full_name", `%${q}%`)
    .neq("id", c.get("userId"))
    .limit(8);

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ candidates: data });
});

// Check-in venue lookup — scoped, not open geolocation: the client sends
// a free-text query plus an optional GPS-derived viewbox to narrow
// results, and the response is only ever a list of NAMED places. Raw
// coordinates never leave the browser or get stored anywhere here — only
// a candidate's own final venue-name pick (POST /me/posts) is ever
// saved. Employer venues from this platform's own directory are offered
// first; OpenStreetMap Nominatim only fills in venues that aren't
// already one of our employers (training centres, conference venues).
candidates.get("/checkin/venues", async (c) => {
  const q = (c.req.query("q") || "").trim();
  if (!q || q.length < 2) return c.json({ employers: [], places: [] });

  const supabase = c.get("supabase");
  const { data: employerMatches } = await supabase
    .from("employers")
    .select("id, org_name")
    .ilike("org_name", `%${q}%`)
    .eq("is_verified", true)
    .limit(8);

  const viewbox = c.req.query("viewbox"); // "minLon,maxLat,maxLon,minLat" — optional GPS-derived bounding box
  const params = new URLSearchParams({ q, format: "jsonv2", limit: "8", addressdetails: "0" });
  if (viewbox && /^-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(viewbox)) {
    params.set("viewbox", viewbox);
    params.set("bounded", "1");
  }

  let places: { name: string }[] = [];
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: { "User-Agent": "iCare-app/1.0 (info@icareltd.com)" },
    });
    if (res.ok) {
      const results = await res.json<{ display_name: string; name?: string }[]>();
      places = results.map((r) => ({ name: r.name || r.display_name.split(",")[0] }));
    }
  } catch {
    // Nominatim hiccup — employer matches still work, just no external suggestions.
  }

  return c.json({
    employers: (employerMatches || []).map((e) => ({ id: e.id, name: e.org_name })),
    places,
  });
});

// --- Reactions & comments (Rounds) ---
// Exactly one reaction type ("Helpful") — no share/repost by design:
// uncontrolled resharing works against the consent-gated visibility
// model everywhere else on this platform. Both go through security-
// definer RPCs (toggle_post_reaction/add_post_comment, migration 0035)
// that re-check the same visibility rule candidate_peer_feed encodes, so
// a candidate can't react to or comment on a post they can't actually see.

candidates.post("/posts/:id/reaction", async (c) => {
  const { data, error } = await c.get("supabase").rpc("toggle_post_reaction", { p_post_id: Number(c.req.param("id")) });
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ reacted: data });
});

candidates.get("/posts/:id/comments", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("post_comments_feed")
    .select("*")
    .eq("post_id", c.req.param("id"))
    .order("created_at", { ascending: true });

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ comments: data });
});

candidates.post("/posts/:id/comments", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const text = typeof body?.body === "string" ? body.body.trim() : "";
  if (!text) return c.json({ error: "body is required" }, 400);

  const { data, error } = await c
    .get("supabase")
    .rpc("add_post_comment", { p_post_id: Number(c.req.param("id")), p_body: text });
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ comment_id: data }, 201);
});

candidates.delete("/comments/:id", async (c) => {
  const { error } = await c
    .get("supabase")
    .from("post_comments")
    .delete()
    .eq("id", c.req.param("id"))
    .eq("candidate_id", c.get("userId"));

  if (error) return c.json({ error: error.message }, 400);
  return c.body(null, 204);
});

// Who's mentioned in a post, resolved to directory-level info only — via
// post_mentions_feed (migration 0037), never more than candidate_discover
// already exposes to any candidate.
candidates.get("/posts/:id/mentions", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("post_mentions_feed")
    .select("*")
    .eq("post_id", c.req.param("id"));

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ mentions: data });
});

candidates.patch("/me/posts/:id", async (c) => {
  const body = await c.req.json();
  const update: Record<string, unknown> = {};
  for (const field of POST_FIELDS) {
    if (field in body) update[field] = typeof body[field] === "string" ? body[field].trim() : body[field];
  }
  if (typeof update.body === "string" && (!update.body || update.body.length > 8000)) {
    return c.json({ error: "body must be 1-8000 characters" }, 400);
  }
  if (Object.keys(update).length === 0) {
    return c.json({ error: "no writable fields in body" }, 400);
  }
  update.updated_at = new Date().toISOString();

  const { data, error } = await c
    .get("supabase")
    .from("candidate_posts")
    .update(update)
    .eq("id", c.req.param("id"))
    .eq("candidate_id", c.get("userId"))
    .select()
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ post: data });
});

candidates.delete("/me/posts/:id", async (c) => {
  const { error } = await c
    .get("supabase")
    .from("candidate_posts")
    .delete()
    .eq("id", c.req.param("id"))
    .eq("candidate_id", c.get("userId"));

  if (error) return c.json({ error: error.message }, 400);
  return c.body(null, 204);
});

// --- Peer feed (SPRINTS.md Sprint 22, identity model corrected Sprint 24) ---
// Reads candidate_peer_feed (migration 0026, rewritten in 0030) — a
// cross-candidate view gated by current_role_is('candidate'), added
// specifically because no path previously let one candidate see
// another's posts at all (candidate_posts_self is self-only;
// candidate_post_search is employer-only). Sprint 24 correction: within
// iCare, candidate identity (name, photo) is free-for-all, not hidden —
// that protection exists only on the employer/iRecruit side. A post is
// included here if it's public, or if the viewer holds an accepted
// connection with its author (visibility = 'connections').
candidates.get("/feed", async (c) => {
  const limit = Math.min(Number(c.req.query("limit")) || 30, 100);
  const { data, error } = await c
    .get("supabase")
    .from("candidate_peer_feed")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ posts: data });
});

// --- Network / connections (SPRINTS.md Sprint 23) ---
// LinkedIn-style: send/accept/decline. connections (migration 0027) has
// no separate 'declined' status — declining or withdrawing a pending
// request just deletes the row (either party can), same as removing an
// accepted connection later. candidate_discover (0027, reveal logic
// added in 0028) is the one source of truth for what's shown about the
// other party: anonymised fields always, full_name only once
// connections.status = 'accepted' for that pair — enforced inside the
// view itself, not trusted to this route.

candidates.get("/discover", async (c) => {
  const supabase = c.get("supabase");
  const userId = c.get("userId");
  const q = (c.req.query("q") || "").trim();

  let query = supabase.from("candidate_discover").select("*").neq("id", userId).limit(30);
  // Search by profession/town only — name isn't searchable anywhere else
  // in this product either, since it isn't visible pre-connection.
  // Stripped of PostgREST filter-syntax characters before interpolating
  // into .or() (unlike .ilike(), .or() takes a raw filter string, so an
  // unsanitised q could inject extra filter clauses) — matches this
  // codebase's existing safer pattern of parameterised .ilike() calls
  // elsewhere (see employer-chat.ts's search_candidates) as closely as a
  // multi-column OR search allows.
  const safeQ = q.replace(/[,()."*]/g, "");
  if (safeQ) query = query.or(`headline.ilike.%${safeQ}%,town.ilike.%${safeQ}%,primary_profession.ilike.%${safeQ}%`);

  const { data, error } = await query;
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ candidates: data });
});

candidates.get("/network", async (c) => {
  const supabase = c.get("supabase");
  const userId = c.get("userId");

  const { data: rows, error } = await supabase
    .from("connections")
    .select("id, requester_id, addressee_id, status, created_at, responded_at, note")
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);
  if (error) return c.json({ error: error.message }, 400);

  const otherIds = Array.from(new Set((rows || []).map((r) => (r.requester_id === userId ? r.addressee_id : r.requester_id))));
  const discoverResult = otherIds.length ? await supabase.from("candidate_discover").select("*").in("id", otherIds) : { data: [] };
  const profileById = new Map((discoverResult.data || []).map((p: { id: string }) => [p.id, p]));

  const incoming = (rows || [])
    .filter((r) => r.status === "pending" && r.addressee_id === userId)
    .map((r) => ({ connection_id: r.id, created_at: r.created_at, note: r.note, profile: profileById.get(r.requester_id) || null }));

  const outgoing = (rows || [])
    .filter((r) => r.status === "pending" && r.requester_id === userId)
    .map((r) => ({ connection_id: r.id, created_at: r.created_at, profile: profileById.get(r.addressee_id) || null }));

  const connectionsList = (rows || [])
    .filter((r) => r.status === "accepted")
    .map((r) => ({
      connection_id: r.id,
      responded_at: r.responded_at,
      profile: profileById.get(r.requester_id === userId ? r.addressee_id : r.requester_id) || null,
    }));

  return c.json({ incoming, outgoing, connections: connectionsList });
});

// --- View another member's profile — the "view another member's profile"
// gap flagged as unresolved in both handover_3.md and the Rounds/Network/
// Messages/Profile spec. One aggregate call so member.html has a single
// loading state, same shape as dashboard.html's own Promise.all but
// server-side. Every table read here goes through either a view that
// already excludes DBS/reg-number (candidate_peer_profile,
// candidate_peer_registrations — migration 0047) or a peer-read RLS
// policy scoped to published profiles (0047) — DBS itself is never
// queried on this path at all.
candidates.get("/:id/profile", async (c) => {
  const supabase = c.get("supabase");
  const targetId = c.req.param("id");

  const [profileResult, professionsResult, skillsResult, employmentResult, qualificationsResult, registrationsResult, badgesResult, postsResult, publishedResult] =
    await Promise.all([
      supabase.from("candidate_peer_profile").select("*").eq("id", targetId).single(),
      supabase.from("candidate_professions").select("profession_id, is_primary, professions(id, name, family, regulator)").eq("candidate_id", targetId),
      supabase.from("candidate_skills").select("skill_id, clinical_skills(id, label, family)").eq("candidate_id", targetId),
      supabase.from("employment_history").select("*").eq("candidate_id", targetId).order("started_on", { ascending: false }),
      supabase.from("qualifications").select("*").eq("candidate_id", targetId).order("awarded_on", { ascending: false }),
      supabase.from("candidate_peer_registrations").select("*").eq("candidate_id", targetId),
      supabase.from("candidate_badges").select("badge_code, awarded_at, expires_at, badges(code, label, grade, family, description)").eq("candidate_id", targetId),
      supabase.from("candidate_peer_feed").select("*").eq("candidate_id", targetId).order("created_at", { ascending: false }).limit(20),
      supabase.rpc("candidate_is_published", { p_candidate_id: targetId }),
    ]);

  if (profileResult.error) return c.json({ error: "Not found" }, 404);

  // Badges (e.g. a verified registration, derived years of experience) can reveal
  // exactly what the published-only rules hide for experience, qualifications and
  // registrations, and candidate_badges itself has no such rule. So an unfinished
  // (Network-discoverable but unpublished, migration 0070) profile shows no badges.
  const badges = publishedResult.data === true ? badgesResult.data || [] : [];

  return c.json({
    profile: profileResult.data,
    professions: professionsResult.data || [],
    skills: skillsResult.data || [],
    employment_history: employmentResult.data || [],
    qualifications: qualificationsResult.data || [],
    registrations: registrationsResult.data || [],
    badges,
    posts: postsResult.data || [],
  });
});

candidates.post("/network/request", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const addresseeId = typeof body?.addressee_id === "string" ? body.addressee_id : null;
  if (!addresseeId) return c.json({ error: "addressee_id is required" }, 400);
  // Optional note (migration 0034's connections.note) — the Connect flow
  // reveals a textarea before sending, not a blind request; empty/absent
  // is fine, don't require it (that would suppress low-friction connecting).
  const note = typeof body?.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null;

  const { data, error } = await c
    .get("supabase")
    .from("connections")
    .insert({ requester_id: c.get("userId"), addressee_id: addresseeId, note })
    .select()
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ connection: data }, 201);
});

candidates.post("/network/:id/accept", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("connections")
    .update({ status: "accepted", responded_at: new Date().toISOString() })
    .eq("id", c.req.param("id"))
    .eq("status", "pending")
    .select()
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ connection: data });
});

candidates.delete("/network/:id", async (c) => {
  const { error } = await c.get("supabase").from("connections").delete().eq("id", c.req.param("id"));
  if (error) return c.json({ error: error.message }, 400);
  return c.body(null, 204);
});

// --- Messages (candidate-to-candidate direct messaging) ---
// Gated to accepted connections only — enforced once, at conversation
// creation, by the get_or_create_conversation() RPC (migration 0036),
// not re-checked per message. That matches how nothing else in this
// schema unwinds access once already granted (e.g. a shortlist's
// consent isn't re-checked retroactively either): removing the
// connection later doesn't retroactively hide an existing thread.
// conversation_inbox (0037) is the query surface for the inbox list —
// same bypass-RLS-via-view pattern as candidate_discover — joining in
// the other party's name/photo and a last-message preview/unread count
// so the client doesn't need a second round trip per conversation.

candidates.get("/messages", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("conversation_inbox")
    .select("*")
    .order("last_message_at", { ascending: false, nullsFirst: false });

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ conversations: data });
});

// Lightweight check for the nav tab-bar's unread dot (see nav-shell.html) —
// avoids every page having to pull the full inbox just to know if the dot
// should show.
candidates.get("/messages/unread-count", async (c) => {
  const { data, error } = await c.get("supabase").from("conversation_inbox").select("unread_count");
  if (error) return c.json({ error: error.message }, 400);
  const unread = (data || []).reduce((sum, row) => sum + (row.unread_count || 0), 0);
  return c.json({ unread });
});

candidates.post("/messages/start", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const otherId = typeof body?.candidate_id === "string" ? body.candidate_id : null;
  if (!otherId) return c.json({ error: "candidate_id is required" }, 400);

  const { data, error } = await c.get("supabase").rpc("get_or_create_conversation", { p_other_candidate_id: otherId });
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ conversation_id: data });
});

candidates.get("/messages/:id", async (c) => {
  const conversationId = c.req.param("id");
  const supabase = c.get("supabase");
  const userId = c.get("userId");

  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
  if (error) return c.json({ error: error.message }, 400);

  // Mark the other party's messages read now that this candidate has
  // opened the thread — RLS (messages_parties_update, 0036) restricts
  // this to a conversation this candidate is actually a party to.
  await supabase
    .from("messages")
    .update({ read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .neq("sender_id", userId)
    .is("read_at", null);

  return c.json({ messages: data });
});

candidates.post("/messages/:id", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const text = typeof body?.body === "string" ? body.body.trim() : "";
  if (!text) return c.json({ error: "body is required" }, 400);
  if (text.length > 4000) return c.json({ error: "Message is too long — 4000 characters maximum" }, 400);

  const { data, error } = await c
    .get("supabase")
    .from("messages")
    .insert({ conversation_id: c.req.param("id"), sender_id: c.get("userId"), body: text })
    .select()
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ message: data }, 201);
});

// --- Incoming shortlists + consent (SPRINTS.md Sprint 9 remainder) ---
// Consent unlocks photo/video/CV specifically for that employer — name/
// job title/location are already visible pre-shortlist per non-negotiable
// #4's dated override, so this consent is scoped narrower than the
// original design. Full contact details and the DBS certificate number
// are deliberately NOT exposed by anything in this file — non-negotiable
// #7 wants those confirmed before an actual placement, not just on
// shortlist, and that placement-confirmation flow doesn't exist yet.

candidates.get("/me/shortlists", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("shortlists")
    .select("id, employer_id, job_id, job_snapshot, stage, created_at, candidate_consented_at, closed_at, decline_reason, employers(org_name)")
    .eq("candidate_id", c.get("userId"))
    .order("created_at", { ascending: false });

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ shortlists: data });
});

// Sprint 15 (2026-08-30) — workflow handover §5/§6: full profile access is
// scoped to a specific pipeline, not a standing grant, and the entire
// profile view (factual + descriptive summary) generates ONCE, at the
// moment of acceptance, frozen for that pipeline's lifetime. "Consent" here
// *is* the acceptance event — see HANDOVER.md §14.
//
// Re-scoped from :employerId to :id (the shortlist row itself) — Sprint 14
// made multiple pipelines per employer possible, so employer_id alone can
// no longer address a single pipeline's consent unambiguously (a real bug,
// fixed alongside set_shortlist_consent()'s own RPC signature — see
// migration 0023).
const POST_DESCRIPTIVE_SUMMARY_SYSTEM_PROMPT =
  "You are given a healthcare/social-care candidate's own posts from their professional profile. Write a short, factual, descriptive summary (2-3 sentences) of what they write about — topics, recurring themes, who they mention helping or mentoring. " +
  "Quote or paraphrase what's actually there. Never evaluate, rate, rank, or recommend — never say or imply they are 'dedicated', 'a strong team player', 'impressive', or similar, and never comment on whether they'd be a good hire. Describe, don't judge. " +
  "If there's nothing substantive to describe, say so plainly rather than inventing detail. Respond with only the summary, no other text.";

async function buildFrozenProfileSummary(
  supabase: SupabaseClient,
  env: Bindings,
  candidateId: string,
): Promise<{ factual: Record<string, unknown>; descriptive: string | null }> {
  const [accountResult, candidateResult, professionsResult, skillsResult, qualsResult, historyResult, promptsResult, postsResult, experienceResult] =
    await Promise.all([
      supabase.from("accounts").select("full_name").eq("id", candidateId).single(),
      supabase.from("candidates").select("headline, about, town").eq("id", candidateId).single(),
      supabase.from("candidate_professions").select("professions(name)").eq("candidate_id", candidateId),
      supabase.from("candidate_skills").select("clinical_skills(label)").eq("candidate_id", candidateId),
      supabase.from("qualifications").select("title, awarding_body, awarded_on").eq("candidate_id", candidateId),
      supabase
        .from("employment_history")
        .select("employer, job_title, setting, started_on, ended_on, is_current, description")
        .eq("candidate_id", candidateId)
        .order("started_on", { ascending: false }),
      supabase.from("candidate_prompts").select("answer, prompts(label)").eq("candidate_id", candidateId),
      supabase
        .from("candidate_posts")
        .select("title, body")
        .eq("candidate_id", candidateId)
        .eq("is_published", true)
        .eq("is_flagged", false)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase.rpc("total_experience_months", { p_candidate: candidateId }),
    ]);

  const factual = {
    full_name: accountResult.data?.full_name ?? null,
    headline: candidateResult.data?.headline ?? null,
    about: candidateResult.data?.about ?? null,
    town: candidateResult.data?.town ?? null,
    experience_months: typeof experienceResult.data === "number" ? experienceResult.data : null,
    professions: (professionsResult.data || []).map((p) => (p.professions as unknown as { name: string } | null)?.name).filter(Boolean),
    skills: (skillsResult.data || []).map((s) => (s.clinical_skills as unknown as { label: string } | null)?.label).filter(Boolean),
    qualifications: qualsResult.data || [],
    employment_history: historyResult.data || [],
    prompts: (promptsResult.data || []).map((p) => ({ label: (p.prompts as unknown as { label: string } | null)?.label, answer: p.answer })),
  };

  const posts = postsResult.data || [];
  let descriptive: string | null = null;
  if (posts.length) {
    const postsText = posts.map((p) => (p.title ? `${p.title}: ${p.body}` : p.body)).join("\n\n");
    try {
      const result = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
        messages: [
          { role: "system", content: POST_DESCRIPTIVE_SUMMARY_SYSTEM_PROMPT },
          { role: "user", content: postsText.slice(0, 4000) },
        ],
        max_tokens: 200,
      });
      const text = typeof result === "object" && result !== null && "response" in result ? (result as { response?: string }).response : undefined;
      // Same guardrail already used for who_is_summary in employer-chat.ts —
      // an evaluative response never gets frozen into the permanent record
      // just because the model didn't follow the prompt this one time.
      if (text && text.trim() && !containsEvaluativeLanguage(text)) descriptive = text.trim();
    } catch {
      // Leave descriptive null — factual data alone is still a valid,
      // honest snapshot; nothing forces a descriptive summary to exist.
    }
  }

  return { factual, descriptive };
}

candidates.post("/me/shortlists/:id/consent", async (c) => {
  const supabase = c.get("supabase");
  const userId = c.get("userId");
  const shortlistId = c.req.param("id");
  const body = await c.req.json().catch(() => ({}));
  const consent = body?.consent !== false;

  const { error } = await supabase.rpc("set_shortlist_consent", { p_shortlist_id: shortlistId, p_consent: consent });
  if (error) return c.json({ error: error.message }, 400);

  if (consent) {
    // Generate the frozen snapshot exactly once per pipeline — check first
    // rather than relying solely on the unique constraint, so a second
    // consent=true call (e.g. re-toggling) doesn't need to handle a
    // duplicate-key error path at all.
    const { data: existing } = await supabase.from("profile_summaries").select("id").eq("shortlist_id", shortlistId).maybeSingle();
    if (!existing) {
      const { data: shortlistRow } = await supabase.from("shortlists").select("employer_id").eq("id", shortlistId).single();
      if (shortlistRow) {
        const { factual, descriptive } = await buildFrozenProfileSummary(supabase, c.env, userId);
        await supabase.from("profile_summaries").insert({
          shortlist_id: shortlistId,
          employer_id: shortlistRow.employer_id,
          candidate_id: userId,
          factual,
          descriptive,
        });
      }
    }
  }

  return c.json({ consented: consent });
});

// Candidate-initiated withdrawal — workflow handover §5: closing a pipeline
// (rejected, withdrawn, or job closed) revokes access. This is the
// candidate's own half of that; the employer-side half (moving to
// Rejected) is in employer-chat.ts, and job closure cascades in jobs.ts.
//
// Sprint 18 — wireframe screen 04: a decline always sends one of a fixed
// set of reasons to the employer ("prefer not to say" is a complete answer
// on its own, but there's no way to decline with nothing shared at all).
// Covers both an outright decline (never consented) and a later withdrawal
// (consented, then changed their mind) — same column, same route; the
// candidate-facing copy is what tells the two apart, not the schema.
const DECLINE_REASONS = ["not_looking", "wrong_pattern", "too_far", "wrong_role", "accepted_elsewhere", "prefer_not_to_say"];

candidates.post("/me/shortlists/:id/withdraw", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const reason = typeof body?.reason === "string" ? body.reason : null;
  if (reason && !DECLINE_REASONS.includes(reason)) {
    return c.json({ error: "Invalid reason." }, 400);
  }

  const { data, error } = await c
    .get("supabase")
    .from("shortlists")
    .update({ closed_at: new Date().toISOString(), decline_reason: reason })
    .eq("id", c.req.param("id"))
    .eq("candidate_id", c.get("userId"))
    .is("closed_at", null)
    .select()
    .single();
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ shortlist: data });
});

// --- Badges (SPRINTS.md Sprint 5) ---
// Read-only, always — non-negotiable #2 forbids any client write path to
// candidate_badges. publish_my_profile() and refresh_experience_badges()
// (both DB-side) are the only things that ever insert here.

candidates.get("/me/badges", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("candidate_badges")
    .select("badge_code, awarded_at, expires_at, badges(code, label, grade, family, description)")
    .eq("candidate_id", c.get("userId"));

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ badges: data });
});

// --- Notifications (migration 0043) ---
// Rows are created ONLY by the four DB triggers on connections/messages/
// shortlists (connection_request, connection_accepted, message, invite) —
// there is no insert route here, deliberately, same as conversations has
// no client insert path. my_notifications (0043) joins in live actor name/
// photo/org/job title so this route can return render-ready rows without
// per-type branching or a second round trip.

candidates.get("/me/notifications", async (c) => {
  const limit = Math.min(Number(c.req.query("limit")) || 30, 50);
  const { data, error } = await c.get("supabase").from("my_notifications").select("*").limit(limit);
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ notifications: data });
});

// Lightweight check for the header bell's unread dot — same "avoid every
// page pulling the full feed just to know if the dot should show" reasoning
// as /messages/unread-count (which this supersedes: messages are now one of
// the four notification types, so the bell's dot covers what that route's
// dot never actually got wired up to show — see HANDOVER.md).
candidates.get("/me/notifications/unread-count", async (c) => {
  const { count, error } = await c
    .get("supabase")
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("candidate_id", c.get("userId"))
    .is("read_at", null);
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ unread: count || 0 });
});

candidates.post("/me/notifications/:id/read", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", c.req.param("id"))
    .is("read_at", null)
    .select()
    .maybeSingle();
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ notification: data });
});

candidates.post("/me/notifications/read-all", async (c) => {
  const { error } = await c
    .get("supabase")
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("candidate_id", c.get("userId"))
    .is("read_at", null);
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ status: "ok" });
});

// --- Account settings (SPRINTS.md Sprint 5) ---

candidates.post("/me/close-account", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const reason = typeof body?.reason === "string" ? body.reason : null;

  const { error } = await c.get("supabase").rpc("close_my_account", { p_reason: reason });
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ closed: true });
});

// --- CV import (upload a PDF, parse it into a draft, candidate reviews and
// confirms before anything is saved to their profile) ---
//
// Runs entirely on Workers AI (env.AI) rather than a metered third-party API
// — no separate vendor account or API key, and it draws from the same
// Cloudflare account's free daily Neuron allocation. Two calls:
// (1) env.AI.toMarkdown() extracts plain text from the PDF (this step alone
//     doesn't invoke a model for text-based PDFs — only embedded-image
//     description would, and that's explicitly turned off below so an
//     embedded photo is never described or reasoned about at all);
// (2) env.AI.run() on a text model (@cf/meta/llama-3.3-70b-instruct-fp8-fast)
//     extracts structured JSON from that text via JSON mode.
//
// Non-negotiable #5: AI never auto-applies a parse — this route only ever
// writes to cv_imports. The candidate's own review screen calls the SAME
// existing routes above (PATCH /me, PUT /me/professions, POST /me/
// employment-history, etc.) to actually save anything, exactly as if they'd
// typed it in by hand. mark-applied below is just a record of that having
// happened, not a write path of its own.
//
// Non-negotiable #6: the model is explicitly told never to extract DOB,
// nationality, immigration status, marital status, gender, religion,
// ethnicity, health info, or NI numbers — only to note that a category was
// present (sensitive_found), never the value. Disabling embedded-image
// conversion (above) is the same principle applied to an embedded photo.
//
// profession_ids/skill_ids/qualification type_id are listed in the prompt
// as the only allowed values, but — unlike Claude's forced tool-use with a
// strict enum-constrained schema — an open-weight model's JSON mode isn't
// guaranteed to honor that constraint. sanitizeParsed() below is the actual
// guarantee: every id the model returns is checked against the real
// reference-table ids (fetched fresh on every parse) and dropped if it
// doesn't match, so invalid/hallucinated ids can never reach cv_imports,
// regardless of what the model actually output.

const SENSITIVE_CATEGORIES = [
  "date_of_birth",
  "nationality",
  "immigration_status",
  "marital_status",
  "gender",
  "religion",
  "ethnicity",
  "health_information",
  "ni_number",
  "photo",
] as const;

const REGULATORS = ["nmc", "hcpc", "gdc", "gmc", "gphc", "swe", "goc"] as const;
const CONFIDENCE_LEVELS = ["high", "medium", "low"] as const;

function asString(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}
function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

const MONTH_NAMES: Record<string, string> = {
  january: "01", february: "02", march: "03", april: "04", may: "05", june: "06",
  july: "07", august: "08", september: "09", october: "10", november: "11", december: "12",
  jan: "01", feb: "02", mar: "03", apr: "04", jun: "06", jul: "07", aug: "08", sep: "09", sept: "09", oct: "10", nov: "11", dec: "12",
};

// The schema asks the model for strict YYYY-MM-DD, but instructing an
// open-weight model to use a format doesn't guarantee it — confirmed live
// ("January 2025", "November 2022", a bare "2012" all came back from real
// CVs) and the destination columns (employment_history.started_on etc.)
// reject anything else outright. Normalizes what the model actually
// extracted into a real date rather than guessing new information; a
// genuinely unparseable string is dropped to null, never invented.
function asDate(v: unknown): string | null {
  const s = asString(v);
  if (!s) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  let m = s.match(/^(\d{4})-(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-01`;

  m = s.match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (m) {
    const month = MONTH_NAMES[m[1].toLowerCase()];
    if (month) return `${m[2]}-${month}-01`;
  }

  m = s.match(/^(\d{1,2})[/-](\d{4})$/);
  if (m) {
    const mm = m[1].padStart(2, "0");
    if (Number(mm) >= 1 && Number(mm) <= 12) return `${m[2]}-${mm}-01`;
  }

  m = s.match(/^(\d{4})$/);
  if (m) return `${m[1]}-01-01`;

  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    const yyyy = parsed.getUTCFullYear();
    const mm = String(parsed.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(parsed.getUTCDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  return null;
}
function filterAllowedIds(v: unknown, allowed: Set<string>): string[] {
  return asArray(v).filter((id): id is string => typeof id === "string" && allowed.has(id));
}

// Defense-in-depth sanitizer — see the comment block above. Never trusts the
// model's output shape; every field is individually validated/coerced, and
// anything that doesn't hold up is dropped rather than passed through.
function sanitizeParsed(raw: Record<string, unknown>, professionIds: Set<string>, skillIds: Set<string>, qualTypeIds: Set<string>) {
  const employmentHistory = asArray(raw.employment_history)
    .map((item) => {
      if (typeof item !== "object" || item === null) return null;
      const rec = item as Record<string, unknown>;
      const employer = asString(rec.employer);
      const jobTitle = asString(rec.job_title);
      if (!employer || !jobTitle) return null;
      return {
        employer,
        job_title: jobTitle,
        setting: asString(rec.setting),
        started_on: asDate(rec.started_on),
        ended_on: asDate(rec.ended_on),
        is_current: rec.is_current === true,
        description: asString(rec.description),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const qualifications = asArray(raw.qualifications)
    .map((item) => {
      if (typeof item !== "object" || item === null) return null;
      const rec = item as Record<string, unknown>;
      const title = asString(rec.title);
      if (!title) return null;
      const typeId = asString(rec.type_id);
      return {
        type_id: typeId && qualTypeIds.has(typeId) ? typeId : null,
        title,
        awarding_body: asString(rec.awarding_body),
        awarded_on: asDate(rec.awarded_on),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  let registration: { regulator: string; reg_number: string; register_name: string | null } | null = null;
  if (raw.registration && typeof raw.registration === "object") {
    const rec = raw.registration as Record<string, unknown>;
    const regulator = asString(rec.regulator);
    const regNumber = asString(rec.reg_number);
    if (regulator && regNumber && (REGULATORS as readonly string[]).includes(regulator)) {
      registration = { regulator, reg_number: regNumber, register_name: asString(rec.register_name) };
    }
  }

  const sensitiveFound = asArray(raw.sensitive_categories_noticed).filter(
    (cat): cat is string => typeof cat === "string" && (SENSITIVE_CATEGORIES as readonly string[]).includes(cat),
  );

  const confidence = asString(raw.overall_confidence);
  const overallConfidence = confidence && (CONFIDENCE_LEVELS as readonly string[]).includes(confidence) ? confidence : "low";

  return {
    headline: asString(raw.headline),
    about: asString(raw.about),
    town: asString(raw.town),
    profession_ids: filterAllowedIds(raw.profession_ids, professionIds),
    skill_ids: filterAllowedIds(raw.skill_ids, skillIds),
    employment_history: employmentHistory,
    qualifications,
    registration,
    sensitive_categories_noticed: sensitiveFound,
    overall_confidence: overallConfidence,
  };
}

const CV_EXTRACT_SCHEMA = {
  type: "object",
  required: [
    "headline",
    "about",
    "town",
    "profession_ids",
    "skill_ids",
    "employment_history",
    "qualifications",
    "registration",
    "sensitive_categories_noticed",
    "overall_confidence",
  ],
  properties: {
    headline: { type: ["string", "null"], description: "A short professional headline, e.g. their most recent job title + years of experience. Null if not inferable." },
    about: { type: ["string", "null"], description: "A short first-person-style summary, only if the CV has a personal statement/summary section to draw from. Null otherwise — never invent one." },
    town: { type: ["string", "null"], description: "Town/city only, from any address on the CV. Never the full address or postcode." },
    profession_ids: { type: "array", items: { type: "string" }, description: "0-3 closest-matching profession ids from the allowed list below, most senior/recent first. Empty array if nothing matches reasonably." },
    skill_ids: { type: "array", items: { type: "string" }, description: "Clinical skill ids from the allowed list below that the CV clearly evidences. Empty array if none." },
    employment_history: {
      type: "array",
      description: "Every distinct role found, most recent first.",
      items: {
        type: "object",
        required: ["employer", "job_title", "setting", "started_on", "ended_on", "is_current", "description"],
        properties: {
          employer: { type: "string" },
          job_title: { type: "string" },
          setting: { type: ["string", "null"], description: "e.g. 'Nursing home', 'Hospital ward' — only if inferable." },
          started_on: { type: ["string", "null"], description: "YYYY-MM-DD. Use the 1st of the month if only month/year is given. Null if unknown." },
          ended_on: { type: ["string", "null"], description: "YYYY-MM-DD, or null if this is their current role or the end date isn't stated." },
          is_current: { type: "boolean" },
          description: { type: ["string", "null"] },
        },
      },
    },
    qualifications: {
      type: "array",
      items: {
        type: "object",
        required: ["type_id", "title", "awarding_body", "awarded_on"],
        properties: {
          type_id: { type: ["string", "null"] },
          title: { type: "string" },
          awarding_body: { type: ["string", "null"] },
          awarded_on: { type: ["string", "null"], description: "YYYY-MM-DD, null if unknown." },
        },
      },
    },
    registration: {
      type: ["object", "null"],
      description: "Only if the CV explicitly states a professional registration number (e.g. NMC PIN, HCPC number). Null otherwise — never guess a number.",
      required: ["regulator", "reg_number", "register_name"],
      properties: {
        regulator: { type: "string", enum: REGULATORS as unknown as string[] },
        reg_number: { type: "string" },
        register_name: { type: ["string", "null"] },
      },
    },
    sensitive_categories_noticed: {
      type: "array",
      items: { type: "string", enum: SENSITIVE_CATEGORIES as unknown as string[] },
      description: "Which of these categories appear ANYWHERE on the CV — list the category only, never the actual value, and never let a spotted value influence any other field above.",
    },
    overall_confidence: { type: "string", enum: CONFIDENCE_LEVELS as unknown as string[] },
  },
};

// Workers AI JSON Mode (developers.cloudflare.com/workers-ai/features/
// json-mode) takes the raw JSON Schema as `json_schema` for the model we use
// below (llama-3.3-70b-instruct-fp8-fast). The OpenAI-style {name, schema}
// wrapper was only added for glm-4.7-flash during the 2026-09-17 model switch;
// with this model it would be read as a schema with properties called "name"
// and "schema", so don't reintroduce it.
const CV_RESPONSE_FORMAT = {
  type: "json_schema" as const,
  json_schema: CV_EXTRACT_SCHEMA,
};

// Hard limits so a slow or hung model can never leave a candidate staring at a
// spinner (and a cv_imports row stuck at "parsing"). Cloudflare drops a request
// at ~100s, so the whole parse must finish well inside that.
const CV_CONVERT_TIMEOUT_MS = 20_000; // PDF -> text normally takes well under 1s
const CV_AI_ATTEMPT_TIMEOUT_MS = 50_000; // one model call
const CV_TOTAL_BUDGET_MS = 80_000; // conversion + every model attempt

candidates.post("/me/cv", async (c) => {
  // PDF or Word (.docx). Every refusal below is a complete, plain-language
  // sentence: the page shows it to the candidate exactly as written.
  const originalName = decodeFileNameHeader(c.req.header("X-File-Name"));
  const contentType = c.req.header("Content-Type");
  const kind = detectCvFile(contentType, originalName);
  if (!kind) {
    return c.json({ error: isLegacyWord(contentType, originalName) ? CV_DOC_MESSAGE : CV_UNSUPPORTED_MESSAGE }, 400);
  }

  const body = await c.req.arrayBuffer();
  if (body.byteLength === 0) return c.json({ error: "That file looks empty. Please choose your CV again." }, 400);
  if (body.byteLength > 8 * 1024 * 1024) return c.json({ error: "That file is over 8MB. Please choose a smaller file." }, 400);

  const userId = c.get("userId");
  const supabase = c.get("supabase");

  const { data: importRow, error: insertError } = await supabase
    .from("cv_imports")
    .insert({
      candidate_id: userId,
      storage_path: "",
      original_name: originalName,
      mime_type: kind.mime,
      byte_size: body.byteLength,
      status: "parsing",
    })
    .select()
    .single();
  if (insertError) return c.json({ error: insertError.message }, 400);

  const startedAt = Date.now();
  const timeLeft = () => CV_TOTAL_BUDGET_MS - (Date.now() - startedAt);

  try {
    // Saving the file is inside the try so a storage failure ends the import as
    // "failed" (friendly message) instead of leaving the row stuck at "parsing".
    const key = `candidates/${userId}/cv/${importRow.id}.${kind.ext}`;
    await c.env.MEDIA.put(key, body, { httpMetadata: { contentType: kind.mime } });
    await supabase.from("cv_imports").update({ storage_path: key }).eq("id", importRow.id);

    const conversion = await withTimeout(
      c.env.AI.toMarkdown(
        { name: nameForConverter(originalName, kind), blob: new Blob([body], { type: kind.mime }) },
        { conversionOptions: { pdf: { images: { convert: false } } } },
      ),
      CV_CONVERT_TIMEOUT_MS,
      "PDF conversion",
    );

    if (conversion.format === "error" || !conversion.data || !conversion.data.trim()) {
      // error_detail is shown to the candidate as-is (onboarding.html no
      // longer wraps it — see that file's own note on the 2026-09-16 fix
      // for why), so every value here has to already be a complete,
      // friendly sentence — never conversion.error's raw provider text
      // verbatim, same discipline as the AI.run() catch block below.
      if (conversion.format === "error") console.error("[cv-import] toMarkdown failed:", conversion.error);
      const detail =
        conversion.format === "error"
          ? "We couldn't read that file. Try a different file, or fill it in yourself."
          : "No text could be found in that file — it may be a scanned or image-only PDF. Try a different file, or fill it in yourself.";
      await supabase.from("cv_imports").update({ status: "unreadable", error_detail: detail }).eq("id", importRow.id);
      return c.json({ cv_import: { ...importRow, status: "unreadable", error_detail: detail } });
    }

    const [professionsResult, skillsResult, qualTypesResult] = await Promise.all([
      supabase.from("professions").select("id, name"),
      supabase.from("clinical_skills").select("id, label"),
      supabase.from("qualification_types").select("id, label"),
    ]);
    const professionIds = new Set((professionsResult.data || []).map((p) => p.id));
    const skillIds = new Set((skillsResult.data || []).map((s) => s.id));
    const qualTypeIds = new Set((qualTypesResult.data || []).map((q) => q.id));

    const professionCatalogue = (professionsResult.data || []).map((p) => `${p.id}: ${p.name}`).join("\n");
    const skillCatalogue = (skillsResult.data || []).map((s) => `${s.id}: ${s.label}`).join("\n");
    const qualTypeCatalogue = (qualTypesResult.data || []).map((q) => `${q.id}: ${q.label}`).join("\n");

    const systemPrompt =
      "You extract structured data from a healthcare/social-care candidate's CV for a draft the candidate will review and edit themselves before anything is saved — never treat this as final. " +
      "Extract only what the document actually states; leave a field null or an array empty rather than guessing or inferring beyond what's written. " +
      "Never fill in, estimate, or infer: date of birth, nationality, immigration/visa status, marital status, gender, religion, ethnicity, health information, National Insurance number, or a photo — if any of these appear on the CV, add the matching category to sensitive_categories_noticed and do not transcribe the value anywhere in your output, including inside free-text fields like about or description. " +
      "Only use ids from the allowed lists below for profession_ids, skill_ids, and qualification type_id — never invent one. Respond with only the JSON object, no other text.\n\n" +
      "Allowed professions (id: name):\n" + professionCatalogue + "\n\n" +
      "Allowed clinical skills (id: label):\n" + skillCatalogue + "\n\n" +
      "Allowed qualification types (id: label):\n" + qualTypeCatalogue;

    // Model history. 2026-09-17: switched from llama-3.3-70b-instruct-fp8-fast
    // (24,000-token window) to @cf/zai-org/glm-4.7-flash (131,072) because long
    // CVs overflowed the small window. 2026-12-04: switched BACK. glm-4.7-flash is
    // a REASONING model: it "thinks" before it answers, and live logs showed that
    // call hanging for ~235s and then erroring (or answering with nothing usable)
    // on every upload since 2026-09-28 — no CV had parsed since mid-September, and
    // candidates saw an endless spinner. llama-3.3-70b-instruct-fp8-fast is
    // non-reasoning, documented as supporting JSON Mode, and Cloudflare lists it
    // among the models that remain active. Its smaller window is handled below:
    // the CV text budget is computed from this window, long CVs keep their head
    // and tail, and a context-length error retries once with half the budget.
    //
    // We reserve RESPONSE_TOKENS for the response, leaving the rest for the
    // system prompt + CV text. Compute the CV-text budget from
    // systemPrompt.length instead of hardcoding it, so it always leaves real
    // headroom however large the catalogues grow. ~3 chars/token is a
    // conservative estimate for CV-style text.
    const CV_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
    const CONTEXT_WINDOW_TOKENS = 24000;
    const RESPONSE_TOKENS = 4000; // matches max_tokens below — a bit more than the old model's 3000, since a bigger input budget can genuinely surface more employment_history/qualifications entries to enumerate in the response
    const CHARS_PER_TOKEN = 3;
    const CV_WRAPPER_CHARS = 250; // "Extract this CV..." prefix + the truncation-notice suffix, both fixed strings below
    const MAX_CV_TEXT_CHARS = (CONTEXT_WINDOW_TOKENS - RESPONSE_TOKENS) * CHARS_PER_TOKEN - systemPrompt.length - CV_WRAPPER_CHARS;

    const OMITTED_MARKER = "\n\n[... middle of document omitted — too long to include in full ...]\n\n";
    // Keep both the head AND the tail rather than just the head. A pure
    // head-truncation shipped first and regressed live: a genuinely long CV
    // came back "parsed" with zero employment_history entries, because that
    // CV's work-history section fell after a long qualifications/training
    // list and got cut off entirely. Employment history can appear anywhere
    // in a CV template, so keep a majority share from the start (contact
    // info, summary, and whatever comes first) and a meaningful chunk from
    // the end (many CVs put full employment history, oldest included,
    // toward the back after a skills/training-heavy opening) rather than
    // gambling on one end.
    function truncateCvText(fullText: string, maxChars: number) {
      if (fullText.length <= maxChars) return { text: fullText, truncated: false };
      const headChars = Math.floor(maxChars * 0.6);
      const tailChars = maxChars - headChars - OMITTED_MARKER.length;
      return { text: fullText.slice(0, headChars) + OMITTED_MARKER + fullText.slice(-tailChars), truncated: true };
    }

    function buildMessages(cvText: string, cvTextTruncated: boolean) {
      return [
        { role: "system" as const, content: systemPrompt },
        {
          role: "user" as const,
          content:
            "Extract this CV into structured data:\n\n" +
            cvText +
            (cvTextTruncated ? "\n\n[Document truncated here — it continued beyond this point, but nothing after this was provided to you. Do not treat this as the end of the candidate's history.]" : ""),
        },
      ];
    }

    let { text: cvText, truncated: cvTextTruncated } = truncateCvText(conversion.data, MAX_CV_TEXT_CHARS);

    // Even a real-time-computed budget is only an estimate of the actual
    // tokenizer — a particular CV's formatting (dense tables, many short
    // lines, non-English names) can still come in denser than the 3-
    // chars/token assumption. Rather than fail outright the first time
    // that happens, retry once with the budget halved before giving up —
    // genuine resilience against the estimate being wrong, not just a
    // better guess at a fixed number.
    const callModel = (text: string, truncated: boolean) =>
      withTimeout(
        c.env.AI.run(CV_MODEL, {
          messages: buildMessages(text, truncated),
          response_format: CV_RESPONSE_FORMAT,
          max_tokens: RESPONSE_TOKENS,
        }),
        Math.min(CV_AI_ATTEMPT_TIMEOUT_MS, timeLeft()),
        "CV model call",
      );

    let result;
    try {
      result = await callModel(cvText, cvTextTruncated);
    } catch (err) {
      if (err instanceof TimeoutError) throw err; // never retry a hang: that would double the wait
      const msg = err instanceof Error ? err.message : String(err);
      if (!/maximum context length|context length|BadRequestError/i.test(msg)) throw err;
      console.error("[cv-import] first attempt exceeded context window, retrying with a smaller budget:", msg);
      ({ text: cvText, truncated: cvTextTruncated } = truncateCvText(conversion.data, Math.floor(MAX_CV_TEXT_CHARS / 2)));
      result = await callModel(cvText, cvTextTruncated);
    }
    console.log(`[cv-import] model=${CV_MODEL} ms=${Date.now() - startedAt} cvChars=${cvText.length} truncated=${cvTextTruncated}`);

    const rawResponse = typeof result === "object" && result !== null && "response" in result ? (result as { response?: unknown }).response : undefined;
    if (!rawResponse) {
      console.error("[cv-import] model returned no usable response; result keys:", typeof result === "object" && result !== null ? Object.keys(result as object) : typeof result);
      const detail = "We couldn't read that CV. Try a different file, or fill it in yourself.";
      await supabase.from("cv_imports").update({ status: "unreadable", error_detail: detail }).eq("id", importRow.id);
      return c.json({ cv_import: { ...importRow, status: "unreadable", error_detail: detail } });
    }

    // With response_format: json_schema, Workers AI returns `response` as
    // an already-parsed object, not a JSON string — confirmed by directly
    // inspecting a live call's raw output. JSON.parse()-ing it unconditionally
    // was the actual bug (stringifies the object to "[object Object]" first,
    // which then fails to parse) — every CV import was failing on this,
    // never on the model's own output. Handle both shapes defensively in
    // case that ever changes.
    let rawParsed: Record<string, unknown>;
    if (typeof rawResponse === "string") {
      try {
        rawParsed = JSON.parse(rawResponse) as Record<string, unknown>;
      } catch {
        console.error("[cv-import] model response wasn't valid JSON:", rawResponse.slice(0, 500));
        const detail = "We couldn't read that CV. Try a different file, or fill it in yourself.";
        await supabase.from("cv_imports").update({ status: "unreadable", error_detail: detail }).eq("id", importRow.id);
        return c.json({ cv_import: { ...importRow, status: "unreadable", error_detail: detail } });
      }
    } else if (typeof rawResponse === "object") {
      rawParsed = rawResponse as Record<string, unknown>;
    } else {
      console.error("[cv-import] model returned an unexpected response type:", typeof rawResponse);
      const detail = "We couldn't read that CV. Try a different file, or fill it in yourself.";
      await supabase.from("cv_imports").update({ status: "unreadable", error_detail: detail }).eq("id", importRow.id);
      return c.json({ cv_import: { ...importRow, status: "unreadable", error_detail: detail } });
    }

    const parsed = sanitizeParsed(rawParsed, professionIds, skillIds, qualTypeIds);

    const { data: updated, error: updateError } = await supabase
      .from("cv_imports")
      .update({
        status: "parsed",
        parsed,
        confidence: { overall: parsed.overall_confidence },
        sensitive_found: parsed.sensitive_categories_noticed,
        parsed_at: new Date().toISOString(),
      })
      .eq("id", importRow.id)
      .select()
      .single();
    if (updateError) return c.json({ error: updateError.message }, 400);

    return c.json({ cv_import: updated, cv_text_truncated: cvTextTruncated });
  } catch (err) {
    // Never surface a raw provider error (a Workers AI failure looks like
    // `8007: {"error":{"message":"...","type":"BadRequestError",...}}`) —
    // onboarding.html shows error_detail to the candidate verbatim. Log the
    // real detail for us, store/return a message a candidate can act on.
    const rawMessage = err instanceof Error ? err.message : String(err);
    console.error("[cv-import] parsing failed:", rawMessage);
    const message =
      err instanceof TimeoutError
        ? "This is taking longer than expected, so we've stopped. Please try again in a moment, or fill it in yourself."
        : /maximum context length|BadRequestError/i.test(rawMessage)
          ? "This CV was too long for us to process. Try a shorter file, or fill it in yourself."
          : "CV parsing failed. Please try again, or fill it in yourself.";
    await supabase.from("cv_imports").update({ status: "failed", error_detail: message }).eq("id", importRow.id);
    return c.json({ cv_import: { ...importRow, status: "failed", error_detail: message } });
  }
});

candidates.get("/me/cv/latest", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("cv_imports")
    .select("*")
    .eq("candidate_id", c.get("userId"))
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ cv_import: data });
});

candidates.post("/me/cv/:id/mark-applied", async (c) => {
  const { data, error } = await c
    .get("supabase")
    .from("cv_imports")
    .update({ status: "review_complete", applied_at: new Date().toISOString() })
    .eq("id", c.req.param("id"))
    .eq("candidate_id", c.get("userId"))
    .select()
    .single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ cv_import: data });
});

export default candidates;
