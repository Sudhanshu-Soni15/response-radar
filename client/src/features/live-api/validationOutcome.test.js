import assert from "node:assert/strict";
import test from "node:test";
import { getValidationMessage, getValidationOutcome } from "./validationOutcome.js";

test("classifies skipped results without treating them as passed or failed", () => {
  const skipped = {
    success: true,
    status: "skipped",
    configured: false,
    passed: null,
    message: "No validation rules are configured.",
  };
  assert.equal(getValidationOutcome(skipped), "skipped");
  assert.equal(getValidationMessage(skipped), "No validation rules are configured.");

  assert.equal(getValidationOutcome({ configured: false }), "skipped");
  assert.equal(getValidationOutcome({ passed: null }), "skipped");
  assert.equal(getValidationMessage({ status: "skipped" }), "No validation rules are configured.");
});

test("classifies passed, warning, and failed results accurately", () => {
  assert.equal(getValidationOutcome({ status: "passed", passed: true }), "passed");
  assert.equal(getValidationMessage({ status: "passed", passed: true }), "All configured contract rules passed.");

  assert.equal(getValidationOutcome({ status: "warning", passed: true, summary: { warnings: 1 } }), "passed");
  assert.equal(getValidationOutcome({ passed: true }), "passed");

  assert.equal(getValidationOutcome({ status: "failed", passed: false, summary: { failed: 1 } }), "failed");
  assert.equal(getValidationMessage({ status: "failed", passed: false, summary: { failed: 1 } }), "1 rule failed.");
  assert.equal(getValidationMessage({ passed: false, summary: { failed: 2 } }), "2 rules failed.");
});

test("returns null for missing or non-object validation results", () => {
  assert.equal(getValidationOutcome(null), null);
  assert.equal(getValidationOutcome(undefined), null);
  assert.equal(getValidationMessage(null), "");
});
