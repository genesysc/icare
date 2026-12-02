// Career Coaching Agreement — versioned terms (spec: docs/superpowers/specs/
// 2026-12-02-coaching-agreement-design.md). The services list is copied from
// src/career-coaching.html (a test fails if the page advertises something
// missing here). Never add or rephrase a promise without bumping the version
// and getting solicitor review: a customer's record points at exactly the
// version they agreed to.

export const COACHING_TERMS_VERSION = "v1";
export const COACHING_PRICE_PENCE = 49900;

const SERVICES = [
  // Get clear
  "Discovery session",
  "Direction plan (roles, industries, locations)",
  "Job market map",
  // Get ready
  "UK CV",
  "Cover letter template",
  "LinkedIn makeover",
  "First recorded mock interview with written notes",
  // Keep going
  "Weekly check-in and tracker",
  "Tailored CV per role type",
  "Interview coaching before every real interview",
  "Follow-up on applications you have made (with your OK)",
  "UK opportunities bulletin",
  // Land it and settle in
  "Offer and salary coaching",
  "UK workplace confidence session",
  "30 days of chat support after you start",
  // In your corner
  "Chat, Monday to Friday, 10am to 4pm UK time, same working day replies.",
  "Unlimited revisions until it sounds like you.",
  "300 minutes of one-to-one interview prep, booked in blocks.",
  "Application follow-up on the roles you have already applied for.",
  "A UK opportunities bulletin so you are not searching alone.",
  // Extras
  "Discovery session and direction plan",
  "Cover letter and LinkedIn makeover",
  "Recorded mock interview feedback",
  "Weekly plan and check-in",
  "Networking and outreach scripts",
  "Assessment centre and aptitude practice",
  "Skills gap plan",
  "Location guides",
  "Monthly group masterclass",
  "Peer community chat",
  "First 30 days support",
];

// "We will" / "We won't" lists, verbatim from the page.
const COMMITMENTS = [
  "Work hard alongside you",
  "Tell you what is realistic",
  "Coach you at every step",
  "Follow up on applications you have made, with your OK",
];

const NOT_INCLUDED = [
  "Promise a job, an interview, a salary or sponsorship",
  "Find vacancies or apply for you",
  "Give immigration or visa advice (speak to a regulated adviser)",
];

const REFUND_TERMS = [
  "Career Coaching is a separate service from any job-finding feature of the iCare platform. Buying it is optional and never affects your profile, visibility or invitations.",
  "iCare (a trading name of Genesys Consultancy Ltd) does not guarantee that you will get a job, an interview, a salary or sponsorship. Career Coaching is not a recruitment service.",
  "The price is £499 in total. Instalments may be available, subject to approval.",
  "You may ask for the service to start straight away. If you do, you accept that once the service has been fully delivered you can no longer cancel, and that we will have committed time and resources to you from the moment it starts.",
  "Once the service has been delivered, or resources have been committed to provide it, no refund will be issued. Nothing in this agreement limits any legal right you have that cannot be excluded by law.",
];

export const COACHING_TERMS = {
  version: COACHING_TERMS_VERSION,
  services: SERVICES,
  commitments: COMMITMENTS,
  notIncluded: NOT_INCLUDED,
  refundTerms: REFUND_TERMS,
  startConsentText:
    "I agree to the Career Coaching Agreement and ask for the service to start now. I understand I cannot cancel or get a refund once it has been delivered or resources have been committed to it.",
};

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderTermsHtml(): string {
  const list = (items: string[]) => `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
  return [
    `<h3>Services included (£499, terms ${COACHING_TERMS.version})</h3>`,
    list(COACHING_TERMS.services),
    `<h3>We will</h3>`,
    list(COACHING_TERMS.commitments),
    `<h3>We will not</h3>`,
    list(COACHING_TERMS.notIncluded),
    `<h3>Refunds and cancellation</h3>`,
    list(COACHING_TERMS.refundTerms),
  ].join("\n");
}

// Public page the Stripe Payment Link's terms checkbox points at, so people can
// read exactly what they are agreeing to without signing in.
export function renderTermsPage(): string {
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Career Coaching Agreement | iCare</title>
<style>body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#330072;background:#F4F1F8;margin:0;line-height:1.55}main{max-width:760px;margin:0 auto;padding:28px 20px 64px}h1{font-size:30px;margin:8px 0 12px}h3{margin:20px 0 6px}ul{padding-left:20px}.box{background:#fff;border:1px solid #D9D2E9;border-radius:16px;padding:8px 22px 16px}.stmt{background:#fff;border:1px dashed #330072;border-radius:12px;padding:14px 18px;margin-top:20px}a{color:#330072}</style>
</head>
<body><main>
<h1>Career Coaching Agreement (terms ${COACHING_TERMS.version})</h1>
<p>Between you and iCare, a trading name of Genesys Consultancy Ltd, Bolton, United Kingdom.</p>
<div class="box">${renderTermsHtml()}</div>
<p class="stmt"><strong>At payment you are asked to confirm:</strong> ${esc(COACHING_TERMS.startConsentText)}</p>
<p><a href="/career-coaching/enrol">Create your account and agree to these services</a></p>
</main></body></html>`;
}
