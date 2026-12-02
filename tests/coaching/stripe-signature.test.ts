import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { verifyStripeSignature } from "../../src/stripe-signature";

const secret = "whsec_test";
const body = '{"id":"evt_1","type":"checkout.session.completed"}';
const sign = (t: number, b = body, s = secret) => `t=${t},v1=${createHmac("sha256", s).update(`${t}.${b}`).digest("hex")}`;
const NOW = 1_800_000_000;

describe("verifyStripeSignature", () => {
  it("accepts a correct, fresh signature", async () => {
    expect(await verifyStripeSignature(body, sign(NOW), secret, NOW)).toBe(true);
  });
  it("accepts when one of several v1 values matches", async () => {
    expect(await verifyStripeSignature(body, `${sign(NOW)},v1=deadbeef`, secret, NOW)).toBe(true);
  });
  it("rejects a tampered body", async () => {
    expect(await verifyStripeSignature(body + " ", sign(NOW), secret, NOW)).toBe(false);
  });
  it("rejects the wrong secret", async () => {
    expect(await verifyStripeSignature(body, sign(NOW, body, "other"), secret, NOW)).toBe(false);
  });
  it("rejects a stale timestamp", async () => {
    expect(await verifyStripeSignature(body, sign(NOW - 301), secret, NOW)).toBe(false);
  });
  it("rejects a missing or malformed header", async () => {
    expect(await verifyStripeSignature(body, undefined, secret, NOW)).toBe(false);
    expect(await verifyStripeSignature(body, "garbage", secret, NOW)).toBe(false);
    expect(await verifyStripeSignature(body, `t=${NOW}`, secret, NOW)).toBe(false);
  });
});
