import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import { verifyRazorpaySignature } from "./razorpaySignature.js";

describe("verifyRazorpaySignature", () => {
  const orderId = "order_test_123";
  const paymentId = "pay_test_456";
  const secret = "test-only-secret";
  const signature = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  it("accepts a matching signature", () => {
    assert.equal(verifyRazorpaySignature({ orderId, paymentId, signature, secret }), true);
  });

  it("rejects invalid, missing, and malformed signatures", () => {
    assert.equal(verifyRazorpaySignature({ orderId, paymentId, signature: "00", secret }), false);
    assert.equal(verifyRazorpaySignature({ orderId, paymentId, signature: "zz".repeat(32), secret }), false);
    assert.equal(verifyRazorpaySignature({ orderId, paymentId, signature, secret: "" }), false);
  });
});
