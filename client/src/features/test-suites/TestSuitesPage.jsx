import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/ui/EmptyState";
import { Modal } from "../../components/ui/Modal";
import { PageHeader } from "../../components/ui/PageHeader";
import { Stat } from "../../components/ui/Stat";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { isEndpointArchived } from "../../utils/endpointRegistry";
import { RunResultsView } from "./components/RunResultsView";
import { SuiteFormModal } from "./components/SuiteFormModal";
import { useTestSuites } from "./hooks/useTestSuites";

export function TestSuitesPage({ database }) {
  const {
    dbUp,
    suites,
    contracts,
    activeView,
    setActiveView,
    activeRun,
    setActiveRun,
    runHistory,
    runTotals,
    selectedSuiteId,
    setSelectedSuiteId,
    historyErrors,
    showForm,
    setShowForm,
    editSuite,
    setEditSuite,
    confirmDelete,
    setConfirmDelete,
    running,
    error,
    setError,
    loadingHistory,
    loadHistory,
    handleSaveSuite,
    handleDelete,
    handleRun,
  } = useTestSuites(database);

  if (activeView === "run-result") {
    return (
      <RunResultsView
        run={activeRun}
        onClose={() => setActiveView("list")}
      />
    );
  }

  const totalEndpoints = suites.reduce(
    (sum, s) => sum + (s.contractIds?.length || 0),
    0,
  );
  const selectedSuite = suites.find((s) => s.id === selectedSuiteId) || null;
  const completedRunsCount = selectedSuiteId
    ? (runTotals[selectedSuiteId] ?? 0)
    : 0;
  const selectedRuns = selectedSuiteId
    ? runHistory[selectedSuiteId] || []
    : [];

  return (
    <>
      <PageHeader
        eyebrow="TEST SUITES"
        title="Automated API test suites"
        text="Group saved contracts into suites and run them together to detect regressions."
        action={
          <button
            onClick={() => {
              setEditSuite(null);
              setShowForm(true);
            }}
            className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:shadow-md"
          >
            + Create suite
          </button>
        }
      />

      {!dbUp && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
          <strong className="block font-bold">
            Atlas required for suite runs.
          </strong>
          Suite definitions are saved locally when Atlas is unavailable. Connect
          to MongoDB Atlas in Settings to run suites and persist history.
        </div>
      )}

      {error && (
        <div className="mb-5 flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
          <button
            onClick={() => setError("")}
            className="ml-3 text-base leading-none text-rose-400 hover:text-rose-700"
          >
            ×
          </button>
        </div>
      )}

      <div className="mb-7 grid gap-4 sm:grid-cols-3">
        <Stat label="Total suites" value={suites.length} />
        <Stat label="Total endpoints" value={totalEndpoints} />
        <Stat label="Completed runs" value={completedRunsCount} />
      </div>

      {selectedSuite && (
        <Card className="mb-6 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-[#1c3951]">Recent runs</h2>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  {selectedSuite.name}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                {completedRunsCount} completed run
                {completedRunsCount !== 1 ? "s" : ""} recorded
              </p>
            </div>
            {dbUp && (
              <button
                onClick={() => loadHistory(selectedSuite.id)}
                disabled={loadingHistory === selectedSuite.id}
                className="text-xs text-teal-600 hover:underline disabled:opacity-50"
              >
                {loadingHistory === selectedSuite.id
                  ? "Loading…"
                  : "Refresh history"}
              </button>
            )}
          </div>
          {loadingHistory === selectedSuite.id && selectedRuns.length === 0 ? (
            <div className="px-5 py-6 text-center text-xs text-slate-400">
              Loading run history…
            </div>
          ) : historyErrors[selectedSuite.id] ? (
            <div className="bg-rose-50 px-5 py-4 text-xs text-rose-600">
              {historyErrors[selectedSuite.id]}
            </div>
          ) : selectedRuns.length === 0 ? (
            <div className="px-5 py-6 text-center text-xs text-slate-400">
              No runs yet — click Run suite to execute.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {selectedRuns.slice(0, 5).map((run) => (
                <div
                  key={run.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-700">
                      {run.suiteName}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {new Date(run.createdAt).toLocaleString()} ·{" "}
                      {run.durationMs} ms · {run.summary?.total} endpoints
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={run.status} />
                    <Button
                      onClick={() => {
                        setActiveRun(run);
                        setActiveView("run-result");
                      }}
                    >
                      View results
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {suites.length > 1 && (
        <div className="mb-4 flex items-center gap-2">
          <label
            htmlFor="suite-select"
            className="text-xs font-bold text-slate-500"
          >
            Selected suite:
          </label>
          <select
            id="suite-select"
            value={selectedSuiteId || ""}
            onChange={(e) => setSelectedSuiteId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-teal-500"
          >
            {suites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {suites.length === 0 ? (
        <Card>
          <EmptyState
            title="No test suites yet"
            text="Create a suite to group your saved API contracts and run them together as a single test."
            action={
              <button
                onClick={() => {
                  setEditSuite(null);
                  setShowForm(true);
                }}
                className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2 text-xs font-bold text-white"
              >
                Create your first suite
              </button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {suites.map((suite) => {
            const history = runHistory[suite.id] || [];
            const lastRun = history[0] || null;
            const isRunning = running === suite.id;

            return (
              <Card
                key={suite.id}
                className={`overflow-hidden transition ${
                  suite.id === selectedSuiteId
                    ? "border-teal-400 ring-2 ring-teal-400/20"
                    : ""
                }`}
              >
                <div className="px-5 py-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div
                      className="min-w-0 cursor-pointer"
                      onClick={() => setSelectedSuiteId(suite.id)}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-base font-bold text-[#1c3951]">
                          {suite.name}
                        </h3>
                        {suite.id === selectedSuiteId && (
                          <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-700">
                            Selected
                          </span>
                        )}
                        {lastRun && <StatusBadge status={lastRun.status} />}
                      </div>
                      {suite.description && (
                        <p className="mt-1 text-xs text-slate-500">
                          {suite.description}
                        </p>
                      )}
                      <p className="mt-1.5 text-[11px] text-slate-400">
                        {suite.contractIds?.length || 0} endpoint
                        {suite.contractIds?.length !== 1 ? "s" : ""}
                        {lastRun &&
                          ` · Last run ${new Date(lastRun.createdAt).toLocaleString()} · ${lastRun.durationMs} ms`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedSuiteId(suite.id)}
                        className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                          suite.id === selectedSuiteId
                            ? "border border-teal-300 bg-teal-50 text-teal-700"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {suite.id === selectedSuiteId
                          ? "✓ Selected"
                          : "Select suite"}
                      </button>
                      <button
                        onClick={() => handleRun(suite)}
                        disabled={isRunning || !!running}
                        className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:shadow-md disabled:opacity-50"
                      >
                        {isRunning ? "Running…" : "▶ Run suite"}
                      </button>
                      <Button
                        onClick={() => {
                          setEditSuite(suite);
                          setShowForm(true);
                        }}
                      >
                        Edit
                      </Button>
                      <Button danger onClick={() => setConfirmDelete(suite)}>
                        Delete
                      </Button>
                    </div>
                  </div>

                  {suite.contractIds?.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {suite.contractIds.map((cid) => {
                        const contract = contracts.find((c) => c.id === cid);
                        const archived = contract && isEndpointArchived(contract);
                        return (
                          <span
                            key={cid}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] ${
                              archived
                                ? "border-slate-300 bg-slate-100 text-slate-500"
                                : "border-slate-200 bg-slate-50 text-slate-600"
                            }`}
                          >
                            <span>{contract ? contract.name : cid}</span>
                            {archived && (
                              <span className="rounded bg-slate-200 px-1 text-[9px] font-bold uppercase text-slate-600">
                                Archived
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-400">
                        RUN HISTORY
                      </span>
                      {dbUp && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            loadHistory(suite.id);
                          }}
                          disabled={loadingHistory === suite.id}
                          className="text-[10px] text-teal-600 hover:underline disabled:opacity-50"
                        >
                          {loadingHistory === suite.id
                            ? "Loading…"
                            : "Refresh"}
                        </button>
                      )}
                    </div>
                    {loadingHistory === suite.id && history.length === 0 ? (
                      <p className="mt-2 text-[11px] text-slate-400">
                        Loading run history…
                      </p>
                    ) : historyErrors[suite.id] ? (
                      <p className="mt-2 text-[11px] text-rose-500">
                        {historyErrors[suite.id]}
                      </p>
                    ) : history.length === 0 ? (
                      <p className="mt-2 text-[11px] text-slate-400">
                        No runs yet — click Run suite to execute.
                      </p>
                    ) : (
                      <div className="mt-2 space-y-1.5">
                        {history.slice(0, 3).map((run) => (
                          <div
                            key={run.id}
                            className="flex items-center justify-between text-[11px]"
                          >
                            <div className="flex items-center gap-2">
                              <StatusBadge status={run.status} />
                              <span className="text-slate-500">
                                {new Date(run.createdAt).toLocaleString()}
                              </span>
                              <span className="text-slate-400">
                                {run.durationMs} ms · {run.summary?.total}{" "}
                                endpoints
                              </span>
                            </div>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveRun(run);
                                setActiveView("run-result");
                              }}
                              className="text-[10px] text-teal-600 hover:underline"
                            >
                              View
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {showForm && (
        <SuiteFormModal
          contracts={contracts}
          initial={editSuite}
          onSave={handleSaveSuite}
          onClose={() => {
            setShowForm(false);
            setEditSuite(null);
          }}
        />
      )}

      {confirmDelete && (
        <Modal title="Delete suite?" onClose={() => setConfirmDelete(null)}>
          <p className="text-sm text-slate-600">
            Delete <strong>&quot;{confirmDelete.name}&quot;</strong> and its run
            history? This cannot be undone.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => setConfirmDelete(null)}>Cancel</Button>
            <button
              onClick={() => handleDelete(confirmDelete)}
              className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white"
            >
              Delete suite
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
