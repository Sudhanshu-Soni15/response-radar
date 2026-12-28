import { getEndpointId } from "../../../utils/endpointRegistry";

export function EndpointStatusConfirmModal({
  endpoint,
  targetStatus,
  busy,
  onConfirm,
  onCancel,
}) {
  if (!endpoint) return null;
  const archiving = targetStatus === "archived";
  const endpointId = getEndpointId(endpoint);

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={archiving ? "Confirm archive endpoint" : "Confirm restore endpoint"}
      className="fixed inset-0 z-50 grid place-items-center bg-[#17211F]/60 p-4"
      onMouseDown={onCancel}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-[6px] border border-[var(--rr-graphite)] bg-[var(--rr-surface)] shadow-lg"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="border-b border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-5 py-4">
          <h2 className="text-[17px] font-semibold text-[var(--rr-graphite)]">
            {archiving ? "Archive endpoint?" : "Restore endpoint?"}
          </h2>
          <p className="mt-1 truncate font-mono text-[12px] text-[#4E5751]">
            {endpoint.name} · {endpointId}
          </p>
        </div>

        <div className="space-y-3 p-5 text-[13.5px] leading-[1.55] text-[#333D37]">
          {archiving ? (
            <>
              <p>
                <strong>{endpoint.name}</strong> will be hidden from the default
                active registry, Live API selection, and new Test Suite choices.
              </p>
              <p>
                Existing Test Suites keep this reference and report it as{" "}
                <span className="font-mono font-semibold">skipped</span>{" "}
                (<em>Endpoint is archived</em>) without sending requests. Saved
                baselines, validation rules, comparisons, and performance
                history remain intact.
              </p>
            </>
          ) : (
            <p>
              <strong>{endpoint.name}</strong> will return to active status and
              become available again in Live API selection, new Test Suites, and
              existing suite executions.
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--rr-border)] bg-[var(--rr-signal-paper)]/60 px-5 py-3.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="inline-flex min-h-[38px] items-center rounded-[4px] border border-[#BFC2B6] bg-[var(--rr-surface)] px-3.5 py-1.5 text-[13px] font-semibold text-[var(--rr-graphite)] transition hover:bg-[var(--rr-sunken)] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            aria-busy={busy}
            className={`inline-flex min-h-[38px] items-center rounded-[4px] border px-4 py-1.5 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
              archiving
                ? "border-[#8F2916] bg-[#B84531] text-[#FAF9F3] hover:bg-[#9D3725]"
                : "border-[var(--rr-graphite)] bg-[var(--rr-radar-lime)] text-[var(--rr-graphite)] hover:bg-[#CCE85E]"
            }`}
          >
            {busy
              ? archiving
                ? "Archiving…"
                : "Restoring…"
              : archiving
                ? "Confirm Archive"
                : "Confirm Restore"}
          </button>
        </div>
      </div>
    </div>
  );
}
