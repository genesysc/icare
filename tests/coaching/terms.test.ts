import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  COACHING_PRICE_PENCE,
  COACHING_TERMS,
  COACHING_TERMS_VERSION,
  renderTermsHtml,
  renderTermsPage,
} from "../../src/coaching-terms";

const page = readFileSync("src/career-coaching.html", "utf8");
const decode = (s: string) => s.replace(/&amp;/g, "&").trim();

describe("coaching terms", () => {
  it("exports version v1 and the 49900 pence price", () => {
    expect(COACHING_TERMS_VERSION).toBe("v1");
    expect(COACHING_TERMS.version).toBe("v1");
    expect(COACHING_PRICE_PENCE).toBe(49900);
  });

  it("lists every service the career-coaching page advertises", () => {
    const lis = [...page.matchAll(/<li><svg[^>]*><use[^>]*><\/svg>\s*([^<]+)<\/li>/g)].map((m) => decode(m[1]));
    const plain = [...page.matchAll(/<li>([^<]+)<\/li>/g)].map((m) => decode(m[1]));
    const extras = [...page.matchAll(/<div class="extra">.*?<span>([^<]+)<\/span>/g)].map((m) => decode(m[1]));
    const corners = [...page.matchAll(/<div class="corner"><h3>[^<]+<\/h3><p>([^<]+)<\/p>/g)].map((m) => decode(m[1]));
    const expected = [...plain, ...lis, ...extras, ...corners].filter((t) => t.length > 8);
    expect(expected.length).toBeGreaterThan(15);
    const everything = [...COACHING_TERMS.services, ...COACHING_TERMS.commitments, ...COACHING_TERMS.notIncluded];
    for (const item of expected) {
      expect(everything, item).toContain(item);
    }
    expect(COACHING_TERMS.services).toContain("Interview coaching before every real interview");
    expect(COACHING_TERMS.services).toContain("UK opportunities bulletin");
  });

  it("states there is no job guarantee and that coaching is not recruitment", () => {
    const html = renderTermsHtml();
    expect(html).toContain("does not guarantee");
    expect(html).toContain("job, an interview, a salary or sponsorship");
    expect(html).toContain("not a recruitment service");
  });

  it("has the exact start-now consent text with loss of cancellation", () => {
    expect(COACHING_TERMS.startConsentText).toBe(
      "I agree to the Career Coaching Agreement and ask for the service to start now. I understand I cannot cancel or get a refund once it has been delivered or resources have been committed to it."
    );
    expect(renderTermsHtml()).toContain("£499");
  });

  it("renders a public terms page showing the services, refund terms and the start-now statement", () => {
    const html = renderTermsPage();
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain("Career Coaching Agreement");
    expect(html).toContain("Interview coaching before every real interview");
    expect(html).toContain("no refund will be issued");
    expect(html).toContain(COACHING_TERMS.startConsentText);
  });
});
