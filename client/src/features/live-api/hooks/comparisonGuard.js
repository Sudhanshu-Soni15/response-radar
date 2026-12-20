/**
 * Synchronous sequence/token guard for asynchronous Live API baseline
 * comparisons. Prevents duplicate submissions, stale results, stale errors,
 * and cross-request loading-state interference without reusing fetch sequences.
 */
export function createComparisonGuard() {
  let sequence = 0;
  let activeToken = null;

  return {
    begin(snapshot) {
      if (activeToken !== null) return null;
      const token = ++sequence;
      activeToken = token;
      return { token, snapshot };
    },
    isCurrent(token) {
      return activeToken !== null && activeToken === token;
    },
    isLatestSequence(token) {
      return sequence === token;
    },
    isActive() {
      return activeToken !== null;
    },
    invalidate() {
      sequence += 1;
      activeToken = null;
    },
    finish(token) {
      if (activeToken !== token) return false;
      activeToken = null;
      return true;
    },
  };
}

/**
 * Executes a comparison operation under the provided guard. Only the active
 * token may invoke success, error, or loading-state callbacks.
 */
export async function runGuardedComparison({
  guard,
  snapshot,
  execute,
  onComparingChange,
  onSuccess,
  onError,
}) {
  const started = guard.begin(snapshot);
  if (!started) return { status: "ignored-duplicate" };

  const { token, snapshot: captured } = started;
  onComparingChange?.(true);

  try {
    const outcome = await execute(captured);
    if (!guard.isCurrent(token)) return { status: "stale" };
    onSuccess?.(outcome, captured, () => guard.isLatestSequence(token));
    return { status: "completed", outcome };
  } catch (error) {
    if (!guard.isCurrent(token)) return { status: "stale" };
    onError?.(error, captured);
    return { status: "failed", error };
  } finally {
    if (guard.finish(token)) {
      onComparingChange?.(false);
    }
  }
}
