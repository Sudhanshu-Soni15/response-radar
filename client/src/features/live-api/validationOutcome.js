export function getValidationOutcome(validationResult) {
  if (!validationResult || typeof validationResult !== "object") {
    return null;
  }
  if (
    validationResult.status === "skipped" ||
    validationResult.configured === false ||
    validationResult.passed === null
  ) {
    return "skipped";
  }
  if (validationResult.status === "failed" || validationResult.passed === false) {
    return "failed";
  }
  if (validationResult.status === "warning" || validationResult.passed === true) {
    return "passed";
  }
  return null;
}

export function getValidationMessage(validationResult, outcome = getValidationOutcome(validationResult)) {
  if (outcome === "skipped") {
    return (
      validationResult?.message ||
      "No validation rules are configured."
    );
  }
  if (outcome === "passed") {
    return "All configured contract rules passed.";
  }
  if (outcome === "failed") {
    const failed = validationResult?.summary?.failed ?? 0;
    return `${failed} rule${failed === 1 ? "" : "s"} failed.`;
  }
  return "";
}
