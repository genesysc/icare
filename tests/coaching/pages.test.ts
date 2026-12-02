import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { COACHING_TERMS } from "../../src/coaching-terms";

const read = (p: string) => readFileSync(p, "utf8");
const landing = read("src/career-coaching.html");
const enrol = read("src/coaching-enrol.html");
const consent = read("src/coaching-consent.html");
const agreement = read("src/coaching-agreement.html");
const index = read("src/index.ts");

describe("career-coaching landing page", () => {
  it("no longer sends buyers straight to Stripe", () => {
    expect(landing).not.toContain("buy.stripe.com");
  });
  it("points every call to action at the enrol step", () => {
    expect((landing.match(/href="\/career-coaching\/enrol"/g) || []).length).toBe(3);
  });
});

describe("enrol page", () => {
  it("requires sign-in and returns here afterwards", () => {
    expect(enrol).toContain("/sign-up?next=/career-coaching/enrol");
    expect(enrol).toContain("/sign-in?next=/career-coaching/enrol");
    expect(enrol).toContain("icareIsSessionExpired");
  });
  it("loads terms, own enrolments, and posts acceptance", () => {
    expect(enrol).toContain("/coaching/terms");
    expect(enrol).toContain("/coaching/me");
    expect(enrol).toContain("/coaching/enrol");
    expect(enrol).toContain("accept:true");
  });
  it("shows the payment reference and never hard-codes bank details", () => {
    expect(enrol.toLowerCase()).toContain("payment reference");
    expect(enrol.toLowerCase()).not.toContain("sort code");
    expect(enrol.toLowerCase()).not.toContain("account number");
    expect(enrol).not.toMatch(/\b\d{2}-\d{2}-\d{2}\b/);
  });
  it("hides the card block when the server gives no card link", () => {
    expect(enrol).toContain('id="cardblock"');
    expect(enrol).toContain("cardblock");
    expect(enrol).toMatch(/el\("cardblock"\)\.hidden\s*=\s*!/);
  });
  it("states coaching is separate from job-finding", () => {
    expect(enrol).toContain("separate service from");
  });
});

describe("consent page", () => {
  it("reads the token from the path and posts start_now", () => {
    expect(consent).toContain("/coaching/consent/");
    expect(consent).toContain("start_now");
    expect(consent).toContain("accept:");
  });
  it("shows the start-now wording from the single source of truth, not a copy", () => {
    expect(consent).toContain("startConsentText");
    expect(consent).toContain("/coaching/terms");
    expect(COACHING_TERMS.startConsentText).toContain("cannot cancel or get a refund once it has been delivered");
  });
  it("sends signed-out visitors through sign-in and back", () => {
    expect(consent).toContain("/sign-in?next=");
  });
});

describe("agreement page and routes", () => {
  it("fetches the agreement and offers print", () => {
    expect(agreement).toContain("/coaching/agreement");
    expect(agreement).toContain("window.print()");
  });
  it("mounts the three pages in the worker", () => {
    expect(index).toContain('"/career-coaching/enrol"');
    expect(index).toContain('"/career-coaching/confirm/:token"');
    expect(index).toContain('"/career-coaching/agreement"');
    expect(index).toContain('"/career-coaching/terms"');
  });
});
