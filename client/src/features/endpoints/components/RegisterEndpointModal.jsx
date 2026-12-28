import { useId, useState } from "react";

export function RegisterEndpointModal({ saving, onSubmit, onClose }) {
  const nameId = useId();
  const urlId = useId();
  const methodId = useId();
  const descId = useId();

  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await onSubmit({ name, url, description });
      onClose();
    } catch (err) {
      setError(err?.message || "Endpoint could not be registered.");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${nameId}-title`}
      className="fixed inset-0 z-50 grid place-items-center bg-[#17211F]/60 p-4"
      onMouseDown={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-[6px] border border-[var(--rr-graphite)] bg-[var(--rr-surface)] shadow-lg"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--rr-border)] bg-[var(--rr-signal-paper)] px-5 py-4">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#4E5751]">
              New Endpoint
            </p>
            <h2
              id={`${nameId}-title`}
              className="mt-1 text-[18px] font-semibold text-[var(--rr-graphite)]"
            >
              Register API Endpoint
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close registration modal"
            className="rounded-[4px] border border-transparent px-2 py-1 text-[18px] leading-none text-[#4E5751] transition hover:border-[#BFC2B6] hover:bg-[var(--rr-surface)] hover:text-[var(--rr-graphite)]"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label
              htmlFor={nameId}
              className="mb-1.5 block font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[#4E5751]"
            >
              Endpoint Name <span className="text-[#B84531]">*</span>
            </label>
            <input
              id={nameId}
              type="text"
              required
              maxLength={140}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Users API — Production"
              autoFocus
              className="block min-h-[42px] w-full rounded-[4px] border border-[#BFC2B6] bg-[#FAF9F3] px-3 py-2 text-[14px] text-[var(--rr-graphite)] placeholder-[#68716B] outline-none focus:border-[var(--rr-graphite)] focus:ring-1 focus:ring-[var(--rr-graphite)]"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="sm:col-span-1">
              <label
                htmlFor={methodId}
                className="mb-1.5 block font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[#4E5751]"
              >
                Method
              </label>
              <input
                id={methodId}
                type="text"
                value="GET"
                readOnly
                aria-readonly="true"
                className="block min-h-[42px] w-full cursor-not-allowed rounded-[4px] border border-[#C8C9BE] bg-[var(--rr-sunken)] px-3 py-2 font-mono text-[13px] font-semibold text-[var(--rr-graphite)]"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor={urlId}
                className="mb-1.5 block font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[#4E5751]"
              >
                Endpoint URL <span className="text-[#B84531]">*</span>
              </label>
              <input
                id={urlId}
                type="url"
                required
                maxLength={2048}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://api.example.com/users"
                className="block min-h-[42px] w-full rounded-[4px] border border-[#BFC2B6] bg-[#FAF9F3] px-3 py-2 font-mono text-[13px] text-[var(--rr-graphite)] placeholder-[#68716B] outline-none focus:border-[var(--rr-graphite)] focus:ring-1 focus:ring-[var(--rr-graphite)]"
              />
            </div>
          </div>

          <p className="text-[12px] leading-[1.45] text-[#4E5751]">
            GET is the only supported HTTP method right now. Your original URL is
            stored verbatim, including trailing slashes and query parameters. No
            baseline is required to register.
          </p>

          <div>
            <label
              htmlFor={descId}
              className="mb-1.5 block font-mono text-[12px] font-semibold uppercase tracking-[0.06em] text-[#4E5751]"
            >
              Description{" "}
              <span className="font-sans font-normal normal-case tracking-normal text-[#4E5751]">
                (optional)
              </span>
            </label>
            <textarea
              id={descId}
              rows={2}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Team owner, tenant scope, or contract notes"
              className="block w-full resize-none rounded-[4px] border border-[#BFC2B6] bg-[#FAF9F3] px-3 py-2 text-[14px] text-[var(--rr-graphite)] placeholder-[#68716B] outline-none focus:border-[var(--rr-graphite)] focus:ring-1 focus:ring-[var(--rr-graphite)]"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-[4px] border border-[#B84531]/45 bg-[#F2765B]/15 px-3.5 py-2.5 text-[13px] text-[#8F2916]"
            >
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--rr-border)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[40px] items-center rounded-[4px] border border-[#BFC2B6] bg-[var(--rr-surface)] px-4 py-2 text-[13px] font-semibold text-[var(--rr-graphite)] transition hover:bg-[var(--rr-sunken)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              aria-busy={saving}
              className="inline-flex min-h-[40px] items-center rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-graphite)] px-4 py-2 text-[13px] font-semibold text-[var(--rr-radar-lime)] transition hover:bg-[var(--rr-graphite-secondary)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? "Registering…" : "Register endpoint"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
