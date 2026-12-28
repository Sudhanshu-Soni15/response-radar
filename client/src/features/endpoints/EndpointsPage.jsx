import { useMemo, useState } from "react";
import {
  buildDuplicateCounts,
  filterEndpoints,
  getEndpointBaselineStatusCode,
  getEndpointId,
  getEndpointMethod,
  hasApprovedBaseline,
  isDuplicateEndpoint,
  isEndpointArchived,
} from "../../utils/endpointRegistry";
import { formatDate } from "../../utils/formatters";
import { EndpointStatusConfirmModal } from "./components/EndpointStatusConfirmModal";
import { RegisterEndpointModal } from "./components/RegisterEndpointModal";
import { useEndpoints } from "./hooks/useEndpoints";

export function EndpointsPage({ database, onOpenInLiveApi }) {
  const {
    dbConnected,
    endpoints,
    loading,
    error,
    setError,
    feedback,
    setFeedback,
    saving,
    updatingId,
    refresh,
    registerEndpoint,
    setEndpointStatus,
  } = useEndpoints(database);

  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [pendingStatusChange, setPendingStatusChange] = useState(null);

  const duplicateCounts = useMemo(
    () => buildDuplicateCounts(endpoints),
    [endpoints],
  );
  const archivedCount = useMemo(
    () => endpoints.filter((item) => isEndpointArchived(item)).length,
    [endpoints],
  );
  const activeCount = endpoints.length - archivedCount;
  const visibleEndpoints = useMemo(
    () => filterEndpoints(endpoints, { search, showArchived }),
    [endpoints, search, showArchived],
  );

  const handleConfirmStatus = async () => {
    if (!pendingStatusChange) return;
    try {
      await setEndpointStatus(
        pendingStatusChange.endpoint,
        pendingStatusChange.targetStatus,
      );
      setPendingStatusChange(null);
    } catch {
      // Error surfaced via `error` banner
      setPendingStatusChange(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-[var(--rr-border)] pb-6 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.08em] text-[#4E5751]">
            ENDPOINT REGISTRY
          </p>
          <h1 className="mt-2 text-[32px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--rr-graphite)] sm:text-[36px]">
            Endpoints
          </h1>
          <p className="mt-2 max-w-2xl text-[15px] leading-[1.55] text-[#4E5751] sm:text-[16px]">
            Register API endpoints before capturing a baseline, distinguish shared
            URLs by ID, and manage active or archived status safely.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <div className="inline-flex items-center gap-2 rounded-[4px] border border-[#C8C9BE] bg-[var(--rr-surface)] px-3 py-2 font-mono text-[12px] text-[#4E5751]">
            <span
              aria-hidden="true"
              className={`inline-block size-2 shrink-0 ${
                dbConnected
                  ? "rounded-full border border-[var(--rr-graphite)] bg-[var(--rr-radar-lime)]"
                  : "rotate-45 bg-[#B84531]"
              }`}
            />
            <span>{dbConnected ? "MongoDB Atlas" : "LocalStorage"}</span>
          </div>

          <button
            type="button"
            onClick={() => setRegisterOpen(true)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-graphite)] px-4 py-2 text-[14px] font-semibold text-[var(--rr-radar-lime)] transition hover:bg-[var(--rr-graphite-secondary)]"
          >
            <span>+ Register endpoint</span>
          </button>
        </div>
      </header>

      {feedback && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#96B332] bg-[#EEF5D3] px-4 py-3 text-[13.5px] text-[#253404]"
        >
          <span className="font-medium">{feedback.message}</span>
          <div className="flex items-center gap-3">
            {feedback.endpoint && !isEndpointArchived(feedback.endpoint) && (
              <button
                type="button"
                onClick={() => onOpenInLiveApi(feedback.endpoint)}
                className="inline-flex min-h-[34px] items-center rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-graphite)] px-3 py-1 text-[12.5px] font-semibold text-[var(--rr-radar-lime)] transition hover:bg-[var(--rr-graphite-secondary)]"
              >
                Open in Live API →
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Dismiss notification"
              className="text-[16px] leading-none text-[#2B3D05] hover:opacity-70"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-[6px] border border-[#B84531]/45 bg-[#F2765B]/15 px-4 py-3 text-[13.5px] text-[#8F2916]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Dismiss error"
            className="text-[16px] leading-none text-[#8F2916] hover:opacity-70"
          >
            ×
          </button>
        </div>
      )}

      {/* Search & Status Toolbar */}
      <div className="flex flex-col gap-3 rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1 sm:max-w-md">
            <label htmlFor="endpoint-search" className="sr-only">
              Search endpoints by name or URL
            </label>
            <input
              id="endpoint-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by endpoint name, URL, description, or ID…"
              className="block min-h-[40px] w-full rounded-[4px] border border-[#BFC2B6] bg-[#FAF9F3] px-3 py-2 text-[13.5px] text-[var(--rr-graphite)] placeholder-[#68716B] outline-none focus:border-[var(--rr-graphite)] focus:ring-1 focus:ring-[var(--rr-graphite)]"
            />
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-[4px] border border-[#D8D9CF] bg-[var(--rr-signal-paper)] px-3 py-2 text-[13px] font-medium text-[var(--rr-graphite)]">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="size-4 accent-[#17211F]"
            />
            <span>Show archived ({archivedCount})</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[12px] text-[#4E5751]">
          <span>
            Showing{" "}
            <strong className="text-[var(--rr-graphite)] tabular-nums">
              {visibleEndpoints.length}
            </strong>{" "}
            of{" "}
            <strong className="text-[var(--rr-graphite)] tabular-nums">
              {showArchived ? endpoints.length : activeCount}
            </strong>{" "}
            {showArchived ? "total" : "active"}
          </span>
          {dbConnected && (
            <button
              type="button"
              onClick={refresh}
              disabled={loading}
              className="rounded-[4px] border border-[#BFC2B6] bg-[var(--rr-surface)] px-2.5 py-1 font-mono text-[12px] font-semibold text-[var(--rr-graphite)] transition hover:bg-[var(--rr-sunken)] disabled:opacity-50"
            >
              {loading ? "Loading…" : "Refresh"}
            </button>
          )}
        </div>
      </div>

      {/* Registry Table / Empty / Loading */}
      {loading && endpoints.length === 0 ? (
        <div className="rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)] px-6 py-12 text-center font-mono text-[13px] text-[#4E5751]">
          Loading registered endpoints…
        </div>
      ) : visibleEndpoints.length === 0 ? (
        <div className="rounded-[6px] border border-dashed border-[#BFC2B6] bg-[var(--rr-surface)] px-6 py-12 text-center">
          <h2 className="text-[17px] font-semibold text-[var(--rr-graphite)]">
            {endpoints.length === 0
              ? "No registered endpoints yet"
              : "No matching endpoints"}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-[14px] leading-[1.5] text-[#4E5751]">
            {endpoints.length === 0
              ? "Register your first API endpoint without needing a baseline, then open it in Live API to capture one."
              : search
                ? "Try clearing your search filter or enabling Show archived."
                : "All registered endpoints are currently archived. Enable Show archived to view or restore them."}
          </p>
          {endpoints.length === 0 && (
            <button
              type="button"
              onClick={() => setRegisterOpen(true)}
              className="mt-4 inline-flex min-h-[40px] items-center rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-graphite)] px-4 py-2 text-[13.5px] font-semibold text-[var(--rr-radar-lime)] transition hover:bg-[var(--rr-graphite-secondary)]"
            >
              + Register endpoint
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-[6px] border border-[#C8C9BE] bg-[var(--rr-surface)]">
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[980px] border-collapse text-left">
              <thead className="border-b border-[var(--rr-border)] bg-[var(--rr-sunken)]/70 font-mono text-[11px] uppercase tracking-[0.07em] text-[#4E5751]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Name &amp; ID</th>
                  <th className="px-3 py-3 font-semibold">Method</th>
                  <th className="px-3 py-3 font-semibold">URL</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold">Baseline</th>
                  <th className="px-3 py-3 font-semibold">Description</th>
                  <th className="px-3 py-3 font-semibold">Updated</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--rr-border)]">
                {visibleEndpoints.map((endpoint) => {
                  const id = getEndpointId(endpoint);
                  const archived = isEndpointArchived(endpoint);
                  const approved = hasApprovedBaseline(endpoint);
                  const httpCode = getEndpointBaselineStatusCode(endpoint);
                  const duplicate = isDuplicateEndpoint(endpoint, duplicateCounts);
                  const busy = updatingId === id;

                  return (
                    <tr
                      key={id}
                      className={`align-top transition-colors ${
                        archived
                          ? "bg-[var(--rr-sunken)]/35"
                          : "hover:bg-[var(--rr-signal-paper)]/65"
                      }`}
                    >
                      <td className="max-w-[220px] px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="break-words text-[14px] font-semibold text-[var(--rr-graphite)]">
                            {endpoint.name}
                          </span>
                          {duplicate && (
                            <span
                              title="Multiple endpoints share this method and normalized URL"
                              className="rounded-[3px] border border-[#D97706]/50 bg-[#FEF3C7] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#78350F]"
                            >
                              Duplicate URL
                            </span>
                          )}
                        </div>
                        <span
                          title={id}
                          className="mt-1 block break-all font-mono text-[11px] text-[#68716B]"
                        >
                          {id}
                        </span>
                      </td>

                      <td className="px-3 py-3.5">
                        <span className="inline-flex rounded-[3px] border border-[var(--rr-graphite)] bg-[var(--rr-graphite)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--rr-radar-lime)]">
                          {getEndpointMethod(endpoint)}
                        </span>
                      </td>

                      <td className="max-w-[240px] px-3 py-3.5">
                        <code
                          title={endpoint.url}
                          className="block break-all font-mono text-[12px] text-[var(--rr-graphite)]"
                        >
                          {endpoint.url}
                        </code>
                      </td>

                      <td className="px-3 py-3.5">
                        <span
                          className={`inline-flex rounded-[3px] border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${
                            archived
                              ? "border-[#BFC2B6] bg-[var(--rr-sunken)] text-[#4E5751]"
                              : "border-[#96B332] bg-[#EEF5D3] text-[#2B3D05]"
                          }`}
                        >
                          {archived ? "Archived" : "Active"}
                        </span>
                      </td>

                      <td className="px-3 py-3.5">
                        {approved ? (
                          <span className="inline-flex flex-col font-mono text-[12px] text-[#2B3D05]">
                            <span className="font-semibold">Approved</span>
                            {httpCode != null && (
                              <span className="text-[11px] text-[#4E5751]">
                                HTTP {httpCode}
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="inline-flex rounded-[3px] border border-[#D8D9CF] bg-[var(--rr-signal-paper)] px-2 py-0.5 font-mono text-[11px] text-[#4E5751]">
                            No baseline captured
                          </span>
                        )}
                      </td>

                      <td className="max-w-[180px] px-3 py-3.5 text-[13px] text-[#4E5751]">
                        {endpoint.description ? (
                          <span className="line-clamp-2">{endpoint.description}</span>
                        ) : (
                          <span className="text-[#88918B]">—</span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 font-mono text-[12px] text-[#4E5751]">
                        {endpoint.updatedAt || endpoint.savedAt
                          ? formatDate(endpoint.updatedAt || endpoint.savedAt)
                          : "—"}
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        <div className="flex flex-wrap justify-end gap-2">
                          {!archived && (
                            <button
                              type="button"
                              onClick={() => onOpenInLiveApi(endpoint)}
                              className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-graphite)] px-2.5 py-1 text-[12px] font-semibold text-[var(--rr-radar-lime)] transition hover:bg-[var(--rr-graphite-secondary)]"
                            >
                              Open in Live API →
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              setPendingStatusChange({
                                endpoint,
                                targetStatus: archived ? "active" : "archived",
                              })
                            }
                            className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-[4px] border border-[#BFC2B6] bg-[var(--rr-surface)] px-2.5 py-1 text-[12px] font-semibold text-[var(--rr-graphite)] transition hover:border-[var(--rr-graphite)] hover:bg-[var(--rr-sunken)] disabled:opacity-50"
                          >
                            {archived ? "Restore" : "Archive"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Cards */}
          <div className="divide-y divide-[var(--rr-border)] lg:hidden">
            {visibleEndpoints.map((endpoint) => {
              const id = getEndpointId(endpoint);
              const archived = isEndpointArchived(endpoint);
              const approved = hasApprovedBaseline(endpoint);
              const httpCode = getEndpointBaselineStatusCode(endpoint);
              const duplicate = isDuplicateEndpoint(endpoint, duplicateCounts);
              const busy = updatingId === id;

              return (
                <article
                  key={id}
                  className={`space-y-3 p-4 ${archived ? "bg-[var(--rr-sunken)]/35" : ""}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-[15px] font-semibold text-[var(--rr-graphite)]">
                          {endpoint.name}
                        </h3>
                        {duplicate && (
                          <span className="rounded-[3px] border border-[#D97706]/50 bg-[#FEF3C7] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#78350F]">
                            Duplicate URL
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 break-all font-mono text-[11px] text-[#68716B]">
                        {id}
                      </p>
                    </div>
                    <span
                      className={`inline-flex rounded-[3px] border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase ${
                        archived
                          ? "border-[#BFC2B6] bg-[var(--rr-sunken)] text-[#4E5751]"
                          : "border-[#96B332] bg-[#EEF5D3] text-[#2B3D05]"
                      }`}
                    >
                      {archived ? "Archived" : "Active"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-[3px] border border-[var(--rr-graphite)] bg-[var(--rr-graphite)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--rr-radar-lime)]">
                      {getEndpointMethod(endpoint)}
                    </span>
                    <code className="break-all font-mono text-[12px] text-[var(--rr-graphite)]">
                      {endpoint.url}
                    </code>
                  </div>

                  {endpoint.description && (
                    <p className="text-[13px] text-[#4E5751]">
                      {endpoint.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#4E5751]">
                    <span className="font-mono">
                      Baseline:{" "}
                      {approved
                        ? `Approved${httpCode != null ? ` (HTTP ${httpCode})` : ""}`
                        : "No baseline captured"}
                    </span>
                    <span className="font-mono">
                      {endpoint.updatedAt || endpoint.savedAt
                        ? formatDate(endpoint.updatedAt || endpoint.savedAt)
                        : "—"}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {!archived && (
                      <button
                        type="button"
                        onClick={() => onOpenInLiveApi(endpoint)}
                        className="inline-flex min-h-[38px] items-center rounded-[4px] border border-[var(--rr-graphite)] bg-[var(--rr-graphite)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--rr-radar-lime)]"
                      >
                        Open in Live API →
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setPendingStatusChange({
                          endpoint,
                          targetStatus: archived ? "active" : "archived",
                        })
                      }
                      className="inline-flex min-h-[38px] items-center rounded-[4px] border border-[#BFC2B6] bg-[var(--rr-surface)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--rr-graphite)] disabled:opacity-50"
                    >
                      {archived ? "Restore" : "Archive"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {registerOpen && (
        <RegisterEndpointModal
          saving={saving}
          onSubmit={registerEndpoint}
          onClose={() => setRegisterOpen(false)}
        />
      )}

      {pendingStatusChange && (
        <EndpointStatusConfirmModal
          endpoint={pendingStatusChange.endpoint}
          targetStatus={pendingStatusChange.targetStatus}
          busy={updatingId === getEndpointId(pendingStatusChange.endpoint)}
          onConfirm={handleConfirmStatus}
          onCancel={() => setPendingStatusChange(null)}
        />
      )}
    </div>
  );
}
