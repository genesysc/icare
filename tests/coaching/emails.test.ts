import { describe, expect, it } from "vitest";
import { COACHING_TERMS } from "../../src/coaching-terms";
import { renderAgreementDocument, type AgreementData } from "../../src/coaching-document";
import { coachingAgreementEmail } from "../../src/emails/coaching-agreement";
import { coachingConfirmRequestEmail } from "../../src/emails/coaching-confirm-request";
import { coachingFinalEmail } from "../../src/emails/coaching-final";
import { coachingAgreeAndStartEmail } from "../../src/emails/coaching-agree-and-start";

const base: AgreementData = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  reference: "ICC-ABC234",
  termsVersion: "v1",
  acceptedAt: "2026-12-01T10:00:00Z",
  acceptedIp: "203.0.113.9",
};
const paid: AgreementData = {
  ...base,
  paidAt: "2026-12-05T09:00:00Z",
  amountPennies: 49900,
  paymentMethod: "bank_transfer",
  paymentRef: "BANKREF9",
  consentAt: "2026-12-05T12:00:00Z",
  consentSource: "email_confirmation",
};

describe("agreement document", () => {
  it("escapes HTML in customer-supplied values", () => {
    const html = renderAgreementDocument({ ...base, name: '<script>alert(1)</script>', paymentRef: '"><img src=x>' });
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain('"><img');
  });

  it("shows payment and consent as pending when unset", () => {
    const html = renderAgreementDocument(base);
    expect(html.match(/pending/gi)?.length).toBeGreaterThanOrEqual(2);
    expect(html).not.toContain("£499.00");
  });

  it("includes the full terms, version, reference and recorded acceptance", () => {
    const html = renderAgreementDocument(paid);
    expect(html).toContain("ICC-ABC234");
    expect(html).toContain("v1");
    expect(html).toContain("Interview coaching before every real interview");
    expect(html).toContain("203.0.113.9");
    expect(html).toContain(COACHING_TERMS.startConsentText);
  });
});

describe("emails", () => {
  it("final email shows £499.00, consent source and reference", () => {
    const { subject, html } = coachingFinalEmail(paid);
    expect(subject.toLowerCase()).toContain("agreement");
    expect(html).toContain("£499.00");
    expect(html).toContain("ICC-ABC234");
    expect(html).toContain("confirmed by email");
    expect(coachingFinalEmail({ ...paid, consentSource: "stripe_checkbox" }).html).toContain("ticked at payment");
  });

  it("agreement email gives the reference and no bank details", () => {
    const { html } = coachingAgreementEmail(base, "https://icareltd.com");
    expect(html).toContain("ICC-ABC234");
    expect(html.toLowerCase()).toContain("payment reference");
    expect(html.toLowerCase()).not.toContain("sort code");
    expect(html.toLowerCase()).not.toContain("account number");
    expect(html).toContain("https://icareltd.com/career-coaching/enrol");
  });

  it("confirm-request email carries the exact consent text and URL", () => {
    const url = "https://icareltd.com/career-coaching/confirm/tok123";
    const { html } = coachingConfirmRequestEmail(paid, url, false);
    expect(html).toContain(url);
    expect(html).toContain("cannot cancel or get a refund once it has been delivered");
    expect(coachingConfirmRequestEmail(paid, url, true).subject.toLowerCase()).toContain("reminder");
  });

  it("agree-and-start email asks the customer to sign in and agree", () => {
    const url = "https://icareltd.com/career-coaching/confirm/tok123";
    const { html, subject } = coachingAgreeAndStartEmail(paid, url);
    expect(subject.length).toBeGreaterThan(5);
    expect(html).toContain(url);
    expect(html.toLowerCase()).toContain("sign in");
    expect(html).toContain("agree to the services");
  });
});
