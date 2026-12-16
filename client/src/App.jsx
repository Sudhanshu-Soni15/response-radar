import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const API_URL = "http://localhost:5000";
const HISTORY_KEY = "responseradar.comparisons.v1";
const CONTRACTS_KEY = "responseradar.contracts.v1";
const baselineDemo = {
  user: {
    id: 42,
    name: "Aarav Sharma",
    email: "aarav@acme.dev",
    profile: { plan: "pro", price: 25 },
  },
  projects: [{ id: "prj_1", name: "ResponseRadar", active: true }],
  meta: { version: "2024-10" },
};
const latestDemo = {
  user: {
    id: 42,
    name: "Aarav Sharma",
    profile: { plan: "pro", price: "25", region: "ap-south-1" },
  },
  projects: [
    {
      id: "prj_1",
      name: "ResponseRadar",
      active: true,
      lastDeployedAt: "2026-10-12T12:00:00Z",
    },
  ],
  meta: { version: "2024-10" },
  requestId: "req_demo_9af2",
};
const pretty = (value) => JSON.stringify(value, null, 2);
const formatDate = (value) =>
  new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
const titleFor = () => `Response comparison · ${formatDate(new Date())}`;

function safeHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(saved)
      ? saved.filter(
          (item) => item?.baseline && item?.latest && item?.result?.summary,
        )
      : [];
  } catch {
    return [];
  }
}
function App() {
  const [page, setPage] = useState("Dashboard");
  const [baseline, setBaseline] = useState(pretty(baselineDemo));
  const [latest, setLatest] = useState(pretty(latestDemo));
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState(safeHistory);
  const [storage, setStorage] = useState("localStorage fallback");
  const [connection, setConnection] = useState("Checking");
  const [database, setDatabase] = useState("Unavailable");
  const [inputSource, setInputSource] = useState("Demo");
  const [compareSource, setCompareSource] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const loadLocal = () => {
    setStorage("localStorage fallback");
    setHistory(safeHistory());
  };
  const loadAtlas = async () => {
    const response = await fetch(`${API_URL}/api/comparisons`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    setStorage("MongoDB Atlas");
    setHistory(data.comparisons);
  };
  const checkConnection = async () => {
    setConnection("Checking");
    try {
      const response = await fetch(`${API_URL}/api/health`);
      const data = await response.json();
      if (!response.ok) throw new Error();
      setConnection("Backend Connected");
      if (data.database?.connected) {
        setDatabase("Database Connected");
        try {
          await loadAtlas();
        } catch {
          setDatabase("Unavailable");
          loadLocal();
        }
      } else {
        setDatabase("Unavailable");
        loadLocal();
      }
    } catch {
      setConnection("Unavailable");
      setDatabase("Unavailable");
      loadLocal();
    }
  };
  useEffect(() => {
    let cancelled = false;
    fetch(`${API_URL}/api/health`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error();
        if (cancelled) return;
        setConnection("Backend Connected");
        if (data.database?.connected) {
          setDatabase("Database Connected");
          try {
            const saved = await fetch(`${API_URL}/api/comparisons`);
            const savedData = await saved.json();
            if (!saved.ok) throw new Error();
            if (!cancelled) {
              setStorage("MongoDB Atlas");
              setHistory(savedData.comparisons);
            }
          } catch {
            if (!cancelled) {
              setDatabase("Unavailable");
              loadLocal();
            }
          }
        } else {
          setDatabase("Unavailable");
          loadLocal();
        }
      })
      .catch(() => {
        if (!cancelled) {
          setConnection("Unavailable");
          setDatabase("Unavailable");
          loadLocal();
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (storage === "localStorage fallback")
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  }, [history, storage]);
  const stats = useMemo(
    () => ({
      total: history.length,
      breaking: history.reduce(
        (sum, item) => sum + (item.result.summary.breaking || 0),
        0,
      ),
      added: history.reduce(
        (sum, item) => sum + (item.result.summary.added || 0),
        0,
      ),
    }),
    [history],
  );
  const goCompare = () => {
    setPage("Compare");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const localRecord = (nextResult, source) => ({
    id: `local-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    name: titleFor(),
    title: titleFor(),
    timestamp: new Date().toISOString(),
    baseline,
    latest,
    result: nextResult,
    source,
  });
  const addLocal = (nextResult, source) => {
    const record = localRecord(nextResult, source);
    setStorage("localStorage fallback");
    setHistory((items) => [record, ...items].slice(0, 50));
    return record;
  };
  const compare = async () => {
    setLoading(true);
    setError("");
    try {
      JSON.parse(baseline);
      JSON.parse(latest);
    } catch (parseError) {
      setResult(null);
      setError(`Invalid JSON: ${parseError.message}`);
      setLoading(false);
      return;
    }
    try {
      if (database === "Database Connected") {
        const response = await fetch(`${API_URL}/api/comparisons`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: titleFor(),
            baseline,
            latest,
            source: inputSource,
          }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        setResult(data.comparison.result);
        setCompareSource("Saved to Atlas");
        setHistory((items) => [data.comparison, ...items]);
        return;
      }
      const response = await fetch(`${API_URL}/api/compare`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseline, latest }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const comparisonResult = { changes: data.changes, summary: data.summary };
      setResult(comparisonResult);
      addLocal(comparisonResult, "API comparison");
      setCompareSource("Saved locally — Atlas unavailable");
    } catch (err) {
      setResult(null);
      setError(
        err instanceof TypeError
          ? "Backend server is unavailable. Start it with 'npm run dev' in the server directory."
          : err.message || "Comparison failed.",
      );
    } finally {
      setLoading(false);
    }
  };
  const setDemo = (changed) => {
    setBaseline(pretty(baselineDemo));
    setLatest(pretty(changed ? latestDemo : baselineDemo));
    setInputSource(changed ? "Simulated demo" : "Demo");
    setResult(null);
    setError("");
    setCompareSource("");
  };
  const reset = () => {
    setBaseline("{\n  \n}");
    setLatest("{\n  \n}");
    setInputSource("Manual input");
    setResult(null);
    setError("");
    setCompareSource("");
  };
  const view = (item) => {
    setBaseline(
      typeof item.baseline === "string" ? item.baseline : pretty(item.baseline),
    );
    setLatest(
      typeof item.latest === "string" ? item.latest : pretty(item.latest),
    );
    setResult(item.result);
    setCompareSource(
      storage === "MongoDB Atlas"
        ? "Loaded from Atlas"
        : "Loaded from local history",
    );
    goCompare();
  };
  const clear = async () => {
    if (storage === "MongoDB Atlas") {
      try {
        const response = await fetch(`${API_URL}/api/comparisons`, {
          method: "DELETE",
        });
        if (!response.ok) throw new Error();
        setHistory([]);
      } catch {
        setError(
          "Atlas history could not be cleared. No local records were removed.",
        );
      }
    } else {
      setHistory([]);
    }
    setConfirmClear(false);
  };
  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      <Sidebar
        page={page}
        setPage={setPage}
        connection={connection}
        database={database}
        onHelp={() => setHelpOpen(true)}
      />
      <main className="min-w-0 flex-1 px-4 py-7 sm:px-7 lg:ml-60 lg:px-12 lg:py-11">
        {page === "Dashboard" && (
          <Dashboard
            stats={stats}
            history={history}
            storage={storage}
            onCompare={goCompare}
            onView={view}
          />
        )}{" "}
        {page === "Compare" && (
          <Compare
            {...{
              baseline,
              latest,
              setBaseline,
              setLatest,
              result,
              error,
              loading,
              compareSource,
              compare,
              reset,
            }}
            onDemo={() => setDemo(false)}
            onSimulate={() => setDemo(true)}
          />
        )}{" "}
        {page === "Live API" && (
          <LiveAPI
            database={database}
            setStorage={setStorage}
            setHistory={setHistory}
          />
        )}{" "}
        {page === "History" && (
          <History
            history={history}
            storage={storage}
            onView={view}
            onAskClear={() => setConfirmClear(true)}
          />
        )}{" "}
        {page === "Settings" && (
          <Settings
            connection={connection}
            database={database}
            storage={storage}
            onCheck={checkConnection}
          />
        )}
        {page === "Test Suites" && (
          <TestSuites database={database} />
        )}
        {page === "Performance" && <PerformancePage />}
      </main>
      {helpOpen && <Help onClose={() => setHelpOpen(false)} />}{" "}
      {confirmClear && (
        <Confirm
          onCancel={() => setConfirmClear(false)}
          onConfirm={clear}
          storage={storage}
        />
      )}
    </div>
  );
}
function Sidebar({ page, setPage, connection, database, onHelp }) {
  const items = [
    ["Dashboard", "▦"],
    ["Compare", "⌘"],
    ["Live API", "↗"],
    ["Test Suites", "▶"],
    ["Performance", "◴"],
    ["History", "◷"],
    ["Settings", "⚙"],
  ];
  return (
    <aside className="bg-[#102b43] px-3 py-4 text-slate-300 lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-60 lg:flex-col lg:px-4 lg:py-7">
      <div className="flex items-center justify-between lg:block">
        <button
          onClick={() => setPage("Dashboard")}
          className="flex items-center gap-2 px-2 text-lg font-bold text-white"
        >
          <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-teal-300 to-sky-500 text-xl">
            ⌁
          </span>
          Response<span className="-ml-2 text-teal-300">Radar</span>
        </button>
        <span className="text-xs text-slate-400 lg:hidden">{connection}</span>
      </div>
      <nav className="mt-4 flex gap-1 overflow-x-auto lg:mt-9 lg:block">
        <span className="hidden px-3 pb-2 text-[10px] font-extrabold tracking-[.16em] text-slate-500 lg:block">
          WORKSPACE
        </span>
        {items.map(([label, icon]) => (
          <button
            key={label}
            onClick={() => setPage(label)}
            className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${page === label ? "bg-[#1c425d] text-white shadow-[inset_3px_0_0_#36d4c8]" : "hover:bg-[#173850] hover:text-white"}`}
          >
            <span className="w-4 text-center">{icon}</span>
            {label}
          </button>
        ))}
      </nav>
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-600/40 pt-3 lg:mt-auto lg:block lg:border-0">
        <div className="hidden rounded-lg border border-[#28506a] bg-[#173850] p-3 lg:block">
          <strong className="block text-[11px] text-white">{connection}</strong>
          <small className="block pt-1 text-[10px] text-slate-400">
            {database}
          </small>
        </div>
        <button
          onClick={onHelp}
          className="text-sm text-slate-400 hover:text-white"
        >
          ? <span className="ml-1">Need help?</span>
        </button>
      </div>
    </aside>
  );
}
function Header({ eyebrow, title, text, action }) {
  return (
    <header className="mb-7 flex flex-col justify-between gap-4 sm:flex-row">
      <div>
        <div className="mb-2 text-[10px] font-extrabold tracking-[.16em] text-teal-600">
          {eyebrow}
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#17324a] sm:text-[28px]">
          {title}
        </h1>
        <p className="mt-2 text-sm text-slate-500">{text}</p>
      </div>
      {action}
    </header>
  );
}
function Card({ children, className = "" }) {
  return (
    <section
      className={`rounded-xl border border-slate-200 bg-white shadow-[0_8px_24px_rgba(38,77,103,.06)] ${className}`}
    >
      {children}
    </section>
  );
}
function Button({ children, onClick, danger = false }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-lg border px-3 py-2 text-xs font-bold ${danger ? "border-rose-200 text-rose-600 hover:bg-rose-50" : "border-slate-200 text-slate-600 hover:border-teal-400 hover:bg-teal-50"}`}
    >
      {children}
    </button>
  );
}
function Dashboard({ stats, history, storage, onCompare, onView }) {
  return (
    <>
      <Header
        eyebrow="WORKSPACE OVERVIEW"
        title="Your response contracts at a glance"
        text={`History storage: ${storage}.`}
        action={
          <button
            onClick={onCompare}
            className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2.5 text-xs font-bold text-white"
          >
            Compare responses →
          </button>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Stat label="Total comparisons" value={stats.total} />
        <Stat label="Breaking changes" value={stats.breaking} />
        <Stat label="Fields added" value={stats.added} />
      </div>
      <Card className="mt-6 overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-5">
          <h2 className="font-bold text-[#1c3951]">Recent activity</h2>
        </div>
        {history.length ? (
          <div className="divide-y divide-slate-100">
            {history.slice(0, 5).map((item) => (
              <Activity key={item.id} item={item} onView={onView} />
            ))}
          </div>
        ) : (
          <Empty
            title="No comparisons saved yet"
            text="Compare two responses to create a saved history record."
            action={<Button onClick={onCompare}>Start a comparison</Button>}
          />
        )}
      </Card>
    </>
  );
}
function Stat({ label, value }) {
  return (
    <Card className="p-5">
      <span className="text-xs font-bold text-slate-500">{label}</span>
      <strong className="mt-2 block text-2xl text-teal-600">{value}</strong>
    </Card>
  );
}
function Activity({ item, onView }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div>
        <p className="text-sm font-semibold text-slate-700">
          {item.name || item.title}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          {formatDate(item.timestamp)} · {item.result.summary.breaking} breaking
          · {item.result.summary.added} added
        </p>
      </div>
      <Button onClick={() => onView(item)}>View result</Button>
    </div>
  );
}
function Compare({
  baseline,
  latest,
  setBaseline,
  setLatest,
  result,
  error,
  loading,
  compareSource,
  compare,
  reset,
  onDemo,
  onSimulate,
}) {
  const changes = result?.changes || [];
  return (
    <>
      <Header
        eyebrow="RESPONSE COMPARISON"
        title="Inspect API changes with confidence"
        text="Structural changes only; ordinary values are ignored."
        action={<Button onClick={reset}>Reset</Button>}
      />
      <Card className="p-4 sm:p-6">
        <div className="mb-5 flex flex-wrap justify-between gap-3">
          <div>
            <h2 className="font-bold text-[#1c3951]">Compare responses</h2>
            <p className="mt-1 text-xs text-slate-500">
              Demo data is simulated, never a live API result.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={onDemo}>Load Demo</Button>
            <Button onClick={onSimulate}>Simulate API Change</Button>
            <button
              onClick={compare}
              disabled={loading}
              className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
            >
              {loading ? "Comparing…" : "Compare Responses →"}
            </button>
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Editor
            title="Baseline Response"
            value={baseline}
            onChange={setBaseline}
            tone="border-t-blue-500"
          />
          <Editor
            title="Latest Response"
            value={latest}
            onChange={setLatest}
            tone="border-t-teal-500"
          />
        </div>
        {error && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            {error}
          </div>
        )}
      </Card>
      <div className="mb-4 mt-8">
        <h2 className="font-bold text-[#1c3951]">Change overview</h2>
        <p className="mt-1 text-xs text-slate-500">
          {result
            ? `${changes.length} structural changes · ${compareSource}`
            : "Run a comparison to inspect your response contract."}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat
          label="Breaking changes"
          value={result?.summary.breaking ?? "—"}
        />
        <Stat label="Fields added" value={result?.summary.added ?? "—"} />
        <Stat
          label="Structure status"
          value={
            result ? (result.summary.unchanged ? "Stable" : "Changed") : "—"
          }
        />
      </div>
      <Card className="mt-6 overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-5">
          <h2 className="font-bold text-[#1c3951]">Detailed differences</h2>
        </div>
        {!result ? (
          <Empty
            title="Your results will appear here"
            text="Load a demo or paste two JSON responses, then compare."
          />
        ) : !changes.length ? (
          <Empty
            title="No structural changes detected"
            text="Fields and types match."
          />
        ) : (
          <Diff changes={changes} />
        )}
      </Card>
    </>
  );
}
function Editor({ title, value, onChange, tone }) {
  return (
    <div
      className={`overflow-hidden rounded-lg border border-slate-200 border-t-[3px] ${tone}`}
    >
      <div className="border-b border-slate-200 px-3 py-2">
        <b className="text-xs text-slate-700">{title}</b>
      </div>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={title}
        spellCheck="false"
        className="block h-60 w-full resize-y bg-slate-50 p-4 font-mono text-xs leading-6 text-slate-700 outline-none"
      />
    </div>
  );
}
function Diff({ changes }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[700px] text-left text-xs">
        <thead className="bg-slate-50 text-[10px] text-slate-400">
          <tr>
            <th className="px-5 py-3">PATH</th>
            <th className="px-5 py-3">PREVIOUS</th>
            <th className="px-5 py-3">NEW</th>
            <th className="px-5 py-3">SEVERITY</th>
          </tr>
        </thead>
        <tbody>
          {changes.map((change, i) => (
            <tr
              key={`${change.path}-${i}`}
              className="border-t border-slate-100"
            >
              <td className="px-5 py-4">
                <code className="rounded bg-teal-50 px-1.5 py-1 text-teal-700">
                  {change.path}
                </code>
                <small className="mt-2 block text-slate-400">
                  {change.message}
                </small>
              </td>
              <Value value={change.previousValue} />
              <Value value={change.newValue} />
              <td className="px-5 py-4">
                <span
                  className={
                    change.severity === "breaking"
                      ? "text-rose-600"
                      : "text-emerald-700"
                  }
                >
                  {change.severity}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Value({ value }) {
  const text =
    value === undefined
      ? "—"
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
  return (
    <td className="max-w-52 px-5 py-4">
      <code className="block truncate text-slate-600">{text}</code>
    </td>
  );
}
function History({ history, storage, onView, onAskClear }) {
  return (
    <>
      <Header
        eyebrow="SAVED COMPARISONS"
        title="Comparison history"
        text={`Records are currently stored in ${storage}.`}
        action={
          history.length ? (
            <Button danger onClick={onAskClear}>
              Clear history
            </Button>
          ) : null
        }
      />
      {history.length ? (
        <Card className="overflow-hidden">
          <div className="divide-y divide-slate-100">
            {history.map((item) => (
              <Activity key={item.id} item={item} onView={onView} />
            ))}
          </div>
        </Card>
      ) : (
        <Card>
          <Empty
            title="No saved comparisons"
            text="Successful comparisons will appear here."
          />
        </Card>
      )}
    </>
  );
}
function Settings({ connection, database, storage, onCheck }) {
  return (
    <>
      <Header
        eyebrow="APPLICATION SETTINGS"
        title="Connection & configuration"
        text="Live status is read from the backend health endpoint."
      />
      <div className="grid max-w-3xl gap-5">
        <Card className="p-5">
          <h2 className="font-bold text-[#1c3951]">Service status</h2>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <Info label="Backend" value={connection} />
            <Info label="Database" value={database} />
            <Info label="Active history storage" value={storage} />
            <Info
              label="MongoDB claim"
              value={
                database === "Database Connected"
                  ? "Verified by backend health"
                  : "Not connected"
              }
            />
          </dl>
          <Button onClick={onCheck}>Check connection</Button>
        </Card>
        <Card className="p-5">
          <h2 className="font-bold text-[#1c3951]">Endpoints</h2>
          <p className="mt-3 text-xs text-slate-500">
            GET {API_URL}/api/health · POST {API_URL}/api/live-request ·
            POST/GET/DELETE {API_URL}/api/comparisons · GET/POST {API_URL}
            /api/contracts · PUT/DELETE {API_URL}/api/contracts/:id
          </p>
        </Card>
      </div>
    </>
  );
}
function Info({ label, value }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <dt className="text-[10px] font-bold text-slate-400">{label}</dt>
      <dd className="mt-1 text-xs font-medium text-slate-700">{value}</dd>
    </div>
  );
}
function Empty({ title, text, action }) {
  return (
    <div className="p-10 text-center">
      <h3 className="text-sm font-bold text-slate-700">{title}</h3>
      <p className="mt-2 text-xs text-slate-500">{text}</p>
      <div className="mt-4">{action}</div>
    </div>
  );
}
function Help({ onClose }) {
  return (
    <Modal title="How ResponseRadar works" onClose={onClose}>
      <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-600">
        <li>Paste baseline and latest JSON responses.</li>
        <li>Compare detects additions, removals, and type changes.</li>
        <li>Atlas saves only when the backend verifies it is connected.</li>
        <li>Otherwise history is saved locally in this browser.</li>
      </ol>
    </Modal>
  );
}
function Confirm({ onCancel, onConfirm, storage }) {
  return (
    <Modal title="Clear saved history?" onClose={onCancel}>
      <p className="text-sm text-slate-600">
        This will remove all records from {storage}. This action cannot be
        undone.
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <Button onClick={onCancel}>Cancel</Button>
        <button
          onClick={onConfirm}
          className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white"
        >
          Clear history
        </button>
      </div>
    </Modal>
  );
}
function Modal({ title, children, onClose }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-4"
      onMouseDown={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex justify-between">
          <h2 className="font-bold text-[#17324a]">{title}</h2>
          <button onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
function normalizeUrl(value) {
  if (!value || typeof value !== "string") return "";
  const trimmed = value.trim();
  try {
    const parsed = new URL(trimmed);
    let href = parsed.href;
    if (href.endsWith("/") && parsed.pathname.length > 1) {
      href = href.slice(0, -1);
    }
    return href;
  } catch {
    return trimmed.replace(/\/+$/, "");
  }
}

function LiveAPI({ database, setStorage, setHistory }) {
  const inFlightController = useRef(null);
  const liveRequestSequence = useRef(0);
  const [url, setLiveUrl] = useState(
    "https://jsonplaceholder.typicode.com/users/1",
  );
  const [endpointName, setEndpointName] = useState("");
  const [loading, setLoading] = useState(false);
  const [resp, setResp] = useState(null);
  const [liveError, setLiveError] = useState("");
  const [liveBaseline, setLiveBaseline] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [jsonCollapsed, setJsonCollapsed] = useState(false);
  const [headersOpen, setHeadersOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [contracts, setContracts] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CONTRACTS_KEY) || "[]");

      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  // Contract Validator state
  const [showValidator, setShowValidator] = useState(false);
  const [validationResult, setValidationResult] = useState(null);
  const [validating, setValidating] = useState(false);
  const [validationError, setValidationError] = useState("");
  const [savingRules, setSavingRules] = useState(false);
  const [rulesSaved, setRulesSaved] = useState(false);
  const [localRules, setLocalRules] = useState(null);

  useEffect(() => {
    return () => {
      if (inFlightController.current) {
        inFlightController.current.abort();
        inFlightController.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (database !== "Database Connected") return;
    let cancelled = false;
    fetch(`${API_URL}/api/contracts`)
      .then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not load contracts"); return data; })
      .then((data) => { if (!cancelled && data.success && Array.isArray(data.contracts)) setContracts(data.contracts); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [database]);

  // When a contract is loaded, populate its validation rules into the editor
  const loadValidationRulesFromContract = (c) => {
    if (Array.isArray(c.validationRules) && c.validationRules.length > 0) {
      setLocalRules(c.validationRules);
      setRulesSaved(true);
    } else {
      setLocalRules(null);
      setRulesSaved(false);
    }
    setValidationResult(null);
    setValidationError("");
  };

  const handleUrlChange = (newUrl) => {
    setLiveUrl(newUrl);

    if (inFlightController.current) {
      inFlightController.current.abort();
      inFlightController.current = null;
    }
    ++liveRequestSequence.current;
    setLoading(false);

    setResp(null);
    setComparison(null);
    setValidationResult(null);
    setValidationError("");
    setLiveError("");

    const matchingContract = contracts.find(
      (c) => normalizeUrl(c.url) === normalizeUrl(newUrl),
    );
    if (matchingContract) {
      setEndpointName(matchingContract.name);
      setLiveBaseline({
        name: matchingContract.name,
        url: matchingContract.url,
        body: matchingContract.baseline,
        status: matchingContract.baselineStatus,
        savedAt: matchingContract.updatedAt || matchingContract.savedAt,
        id: matchingContract.id,
        contractId: matchingContract.id?.startsWith("local-") ? null : matchingContract.id,
        storage: matchingContract.id?.startsWith("local-")
          ? "Local"
          : database === "Database Connected"
            ? "MongoDB Atlas"
            : "Local",
        isJson: true,
      });
      loadValidationRulesFromContract(matchingContract);
    } else {
      setLocalRules(null);
      setRulesSaved(false);
    }
  };

  const send = async () => {
    const requestUrl = url.trim();
    if (!requestUrl) { setLiveError("Enter a URL to test."); return; }
    const requestEndpointName = endpointName.trim();

    if (inFlightController.current) {
      inFlightController.current.abort();
    }
    const controller = new AbortController();
    inFlightController.current = controller;

    const requestSequence = ++liveRequestSequence.current;
    setLoading(true); setLiveError(""); setResp(null); setComparison(null);
    setValidationResult(null); setValidationError("");
    try {
      const r = await fetch(`${API_URL}/api/live-request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: requestUrl }),
        signal: controller.signal,
      });
      const d = await r.json();
      if (requestSequence !== liveRequestSequence.current) return;
      if (!r.ok) throw new Error(d.error || "Request failed.");
      let parsed = null,
        isJson = false;
      try {
        parsed = JSON.parse(d.body);
        isJson = true;
      } catch {
        // A non-JSON response is displayed as plain text.
        parsed = null;
        isJson = false;
      }
      setResp({
        ...d,
        parsed,
        isJson,
        url: requestUrl,
        endpointName: requestEndpointName,
      });
    } catch (e) {
      if (e.name === "AbortError" || requestSequence !== liveRequestSequence.current) {
        return;
      }
      setLiveError(
        e instanceof TypeError
          ? "Backend server is unavailable. Start it with 'npm run dev' in the server directory."
          : e.message || "Request failed.",
      );
    } finally {
      if (requestSequence === liveRequestSequence.current) {
        setLoading(false);
        inFlightController.current = null;
      }
    }
  };

  const sameSelectedUrl = Boolean(
    liveBaseline?.url &&
    resp?.url &&
    normalizeUrl(liveBaseline.url) === normalizeUrl(resp.url),
  );

  const saveAsBaseline = async () => {
    if (!resp || !resp.url) return;
    setSaving(true);
    setLiveError("");
    const responseUrl = resp.url.trim();
    const responseName = resp.endpointName || endpointName.trim() || responseUrl;
    const entry = {
      name: responseName,
      url: responseUrl,
      body: resp.isJson ? resp.parsed : resp.body,
      status: resp.status,
      savedAt: new Date().toISOString(),
      isJson: resp.isJson,
    };
    const isSameUrl = Boolean(
      liveBaseline?.url &&
      normalizeUrl(liveBaseline.url) === normalizeUrl(responseUrl),
    );

    try {
      if (database === "Database Connected") {
        // A selected contract only represents this endpoint while its URL still
        // matches. Editing the URL creates a separate contract instead.
        const contractId = isSameUrl ? liveBaseline?.contractId : null;
        const method = contractId ? "PUT" : "POST";
        const ep = contractId
          ? `${API_URL}/api/contracts/${contractId}`
          : `${API_URL}/api/contracts`;
        const r = await fetch(ep, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: entry.name,
            url: entry.url,
            baseline: entry.body,
            baselineStatus: entry.status,
          }),
        });
        const d = await r.json();
        if (!r.ok || !d.success || !d.contract?.id) {
          throw new Error(d.error || "Baseline could not be saved.");
        }
        entry.contractId = d.contract.id;
        entry.storage = "MongoDB Atlas";
        // Merge the confirmed saved record immediately, retaining every other
        // contract while a full backend refresh is in progress.
        setContracts((current) => [
          d.contract,
          ...current.filter((contract) => contract.id !== d.contract.id),
        ]);
        setLiveBaseline({ ...entry, contractId: d.contract.id });
        setComparison(null);
        try {
          const listResponse = await fetch(`${API_URL}/api/contracts`);
          const listData = await listResponse.json();
          if (!listResponse.ok || !listData.success || !Array.isArray(listData.contracts)) {
            throw new Error("Contract list refresh failed");
          }
          setContracts(listData.contracts);
        } catch {
          setLiveError("Baseline saved, but the contract list could not be refreshed.");
        }
      } else {
        entry.storage = "Local";
        const localId = isSameUrl ? liveBaseline?.id : null;
        const saved = {
          id: localId || `local-${Date.now()}`,
          ...entry,
          baseline: entry.body,
          updatedAt: entry.savedAt,
        };
        const next = [saved, ...contracts.filter((contract) => contract.id !== saved.id)].slice(0, 20);
        localStorage.setItem(CONTRACTS_KEY, JSON.stringify(next));
        setContracts(next);
        setLiveBaseline({ ...entry, id: saved.id });
      }
    } catch (error) {
      setLiveError(error.message || "Baseline could not be saved. Please retry.");
    } finally {
      setSaving(false);
    }
  };

  const compareWithBaseline = async () => {
    if (!liveBaseline?.isJson || !resp?.isJson) return;
    if (normalizeUrl(liveBaseline.url) !== normalizeUrl(resp.url)) {
      setLiveError("Cannot compare: selected baseline belongs to a different URL than the response.");
      return;
    }
    setLiveError("");
    const recordName = `Live API: ${resp.endpointName || endpointName.trim() || liveBaseline.name}`;
    const payload = {
      name: recordName,
      source: "Live API comparison",
      baseline: liveBaseline.body,
      latest: resp.parsed,
      validationRules: localRules || undefined,
    };

    if (database === "Database Connected") {
      try {
        const r = await fetch(`${API_URL}/api/comparisons`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const d = await r.json();
        if (!r.ok || !d.success || !d.comparison?.result) {
          setComparison(null);
          throw new Error(d.error || "Comparison failed.");
        }
        const backendResult = d.comparison.result;
        setComparison(backendResult);
        setHistory((items) => [d.comparison, ...items]);
        if (liveBaseline.contractId) {
          fetch(`${API_URL}/api/contracts/${liveBaseline.contractId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lastComparisonResult: backendResult }),
          }).catch(() => {
            setLiveError(
              "Comparison saved, but contract metadata could not be updated.",
            );
          });
        }
        return;
      } catch (err) {
        setComparison(null);
        setLiveError(
          err instanceof TypeError
            ? "Backend server is unavailable. Start it with 'npm run dev' in the server directory."
            : err.message || "Comparison failed.",
        );
        return;
      }
    }

    try {
      const r = await fetch(`${API_URL}/api/compare`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await r.json();
      if (!r.ok || !d.success) {
        setComparison(null);
        throw new Error(d.error || "Comparison failed.");
      }
      const backendResult = { changes: d.changes, summary: d.summary };
      setComparison(backendResult);
      const record = {
        id: `live-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        name: recordName,
        baseline: liveBaseline.body,
        latest: resp.parsed,
        result: backendResult,
        source: "Live API comparison",
        timestamp: new Date().toISOString(),
      };
      setStorage("localStorage fallback");
      setHistory((items) => [record, ...items].slice(0, 50));
      if (liveBaseline.contractId) {
        fetch(`${API_URL}/api/contracts/${liveBaseline.contractId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lastComparisonResult: backendResult }),
        }).catch(() => {});
      }
    } catch (err) {
      setComparison(null);
      setLiveError(
        err instanceof TypeError
          ? "Backend server is unavailable. Start it with 'npm run dev' in the server directory."
          : err.message || "Comparison failed.",
      );
    }
  };

  const loadContract = (c) => {
    if (inFlightController.current) {
      inFlightController.current.abort();
      inFlightController.current = null;
    }
    ++liveRequestSequence.current;
    setLoading(false);

    setLiveUrl(c.url);
    setEndpointName(c.name);
    setLiveBaseline({ name: c.name, url: c.url, body: c.baseline, status: c.baselineStatus, savedAt: c.updatedAt || c.savedAt, id: c.id, contractId: c.id?.startsWith("local-") ? null : c.id, storage: c.id?.startsWith("local-") ? "Local" : database === "Database Connected" ? "MongoDB Atlas" : "Local", isJson: true });
    setResp(null); setComparison(null); setLiveError("");
    loadValidationRulesFromContract(c);
  };

  const deleteContract = async (c) => {
    if (database === "Database Connected") {
      try {
        const response = await fetch(`${API_URL}/api/contracts/${c.id}`, {
          method: "DELETE",
        });

        if (!response.ok) {
          throw new Error("Atlas deletion failed");
        }
      } catch {
        setLiveError("Could not delete the contract from Atlas. Please retry.");
        return;
      }
    } else {
      const next = contracts.filter((x) => x.id !== c.id);

      localStorage.setItem(CONTRACTS_KEY, JSON.stringify(next));
    }

    setContracts((items) => items.filter((x) => x.id !== c.id));

    if (liveBaseline?.contractId === c.id || liveBaseline?.id === c.id) {
      setLiveBaseline(null);
      setLocalRules(null);
      setRulesSaved(false);
    }
  };

  const copyBody = () => {
    if (!resp) return;
    navigator.clipboard.writeText(
      resp.isJson ? JSON.stringify(resp.parsed, null, 2) : resp.body,
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const sColor = (s) => s >= 200 && s < 300 ? "text-emerald-600" : s >= 300 && s < 400 ? "text-amber-600" : "text-rose-600";
  const fmtSize = (b) => (b < 1024 ? `${b} B` : `${(b / 1024).toFixed(1)} KB`);

  // ── Contract Validator helpers ──────────────────────────────────────────
  const generateSchemaFromResp = async () => {
    if (!resp?.isJson) return;
    try {
      const r = await fetch(`${API_URL}/api/generate-schema`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sample: resp.parsed }) });
      const d = await r.json();
      if (d.success) { setLocalRules(d.rules); setValidationResult(null); setRulesSaved(false); setValidationError(""); }
      else setValidationError(d.error || "Schema generation failed.");
    } catch { setValidationError("Backend unavailable. Schema generation failed."); }
  };

  const runValidation = async () => {
    if (!resp?.isJson || !localRules) return;
    setValidating(true); setValidationError("");
    try {
      const r = await fetch(`${API_URL}/api/validate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ response: resp.parsed, rules: localRules }) });
      const d = await r.json();
      if (d.success) setValidationResult(d);
      else setValidationError(d.error || "Validation failed.");
    } catch { setValidationError("Backend unavailable. Could not validate."); }
    setValidating(false);
  };

  const saveRulesToContract = async () => {
    if (!localRules || !liveBaseline?.contractId || !sameSelectedUrl) return;
    setSavingRules(true);
    try {
      const r = await fetch(`${API_URL}/api/contracts/${liveBaseline.contractId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ validationRules: localRules }) });
      const d = await r.json();
      if (d.success) {
        setRulesSaved(true);
        setContracts((cs) => cs.map((c) => c.id === liveBaseline.contractId ? { ...c, validationRules: localRules } : c));
      } else setValidationError(d.error || "Rules could not be saved.");
    } catch { setValidationError("Backend unavailable. Rules could not be saved."); }
    setSavingRules(false);
  };

  const updateRule = (index, field, value) => {
    setLocalRules((prev) => prev.map((r, i) => i === index ? { ...r, [field]: value } : r));
    setRulesSaved(false);
  };

  return (
    <>
      <Header
        eyebrow="LIVE API TESTING"
        title="Test and monitor API endpoints"
        text="Fetch live responses, save baselines, and detect structural drift."
      />
      {contracts.length > 0 && (
        <Card className="mb-6 p-4 sm:p-5">
          <h3 className="mb-3 text-[10px] font-extrabold tracking-[.16em] text-slate-500">
            SAVED CONTRACTS
          </h3>
          <div className="flex flex-wrap gap-2">
            {contracts.map((c) => (
              <div key={c.id} className="group relative">
                <button
                  onClick={() => loadContract(c)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-left text-xs transition hover:border-teal-400 hover:bg-teal-50"
                >
                  <strong className="block text-slate-700">{c.name}</strong>
                  <span className="block max-w-48 truncate text-[10px] text-slate-400">
                    {c.url}
                  </span>
                </button>
                <button
                  onClick={() => deleteContract(c)}
                  className="absolute -right-1.5 -top-1.5 hidden size-5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white group-hover:flex"
                  title="Delete contract"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}
      <Card className="p-4 sm:p-6">
        <h2 className="mb-4 font-bold text-[#1c3951]">Send a request</h2>
        <div className="mb-4">
          <label className="mb-1.5 block text-xs font-bold text-slate-500">
            Endpoint name{" "}
            <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <input
            type="text"
            value={endpointName}
            onChange={(e) => setEndpointName(e.target.value)}
            placeholder="e.g. User Profile API"
            className="block w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-teal-400"
          />
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="flex-1">
            <label className="mb-1.5 block text-xs font-bold text-slate-500">
              API endpoint URL
            </label>
            <input
              type="url"
              value={url}
              onChange={(e) => handleUrlChange(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send()}
              placeholder="https://api.example.com/endpoint"
              className="block w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-sm text-slate-700 outline-none transition focus:border-teal-400"
            />
          </div>
          <div className="flex items-end">
            <button
              onClick={send}
              disabled={loading}
              className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:shadow-md whitespace-nowrap disabled:opacity-60"
            >
              {loading ? "Sending…" : "Send GET Request →"}
            </button>
          </div>
        </div>
        {liveError && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
            {liveError}
          </div>
        )}
      </Card>
      {resp && (
        <Card className="mt-6 overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-[#1c3951]">Response</h2>
                {resp.url && (
                  <p className="mt-0.5 max-w-md truncate font-mono text-[11px] text-slate-400">
                    {resp.endpointName ? `${resp.endpointName} · ` : ""}{resp.url}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span className={`font-bold ${sColor(resp.status)}`}>
                  {resp.status} {resp.statusText}
                </span>
                <span className="text-slate-400">{resp.elapsed} ms</span>
                <span className="text-slate-400">{fmtSize(resp.size)}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-500">
                  {(resp.contentType || "").split(";")[0]}
                </span>
              </div>
            </div>
          </div>
          <div className="border-b border-slate-100 px-5 py-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[10px] font-extrabold tracking-[.16em] text-slate-500">
                RESPONSE BODY
              </span>
              <div className="flex gap-2">
                {resp.isJson && (
                  <button
                    onClick={() => setJsonCollapsed((v) => !v)}
                    className="rounded border border-slate-200 px-2 py-1 text-[10px] text-slate-500 transition hover:bg-slate-50"
                  >
                    {jsonCollapsed ? "Expand" : "Collapse"}
                  </button>
                )}
                <button
                  onClick={copyBody}
                  className="rounded border border-slate-200 px-2 py-1 text-[10px] text-slate-500 transition hover:bg-slate-50"
                >
                  {copied ? "Copied ✓" : "Copy"}
                </button>
              </div>
            </div>
            <pre
              className={`overflow-auto rounded-lg bg-slate-50 p-4 font-mono text-xs leading-6 text-slate-700 transition-all ${jsonCollapsed ? "max-h-24" : "max-h-96"}`}
            >
              {resp.isJson ? JSON.stringify(resp.parsed, null, 2) : resp.body}
            </pre>
          </div>
          <div className="px-5 py-4">
            <button
              onClick={() => setHeadersOpen((v) => !v)}
              className="flex items-center gap-2 text-[10px] font-extrabold tracking-[.16em] text-slate-500 transition hover:text-slate-700"
            >
              <span>{headersOpen ? "▾" : "▸"}</span>RESPONSE HEADERS (
              {Object.keys(resp.headers).length})
            </button>
            {headersOpen && (
              <div className="mt-3 rounded-lg bg-slate-50 p-3 font-mono text-xs">
                {Object.entries(resp.headers).map(([k, v]) => (
                  <div key={k} className="flex gap-3 py-1">
                    <span className="shrink-0 font-bold text-teal-700">
                      {k}
                    </span>
                    <span className="truncate text-slate-500">{String(v)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      )}
      {resp && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            onClick={saveAsBaseline}
            disabled={saving || !resp.isJson}
            className="rounded-lg border border-teal-500 bg-teal-50 px-4 py-2.5 text-xs font-bold text-teal-700 transition hover:bg-teal-100 disabled:opacity-40"
          >
            {saving
              ? "Saving…"
              : sameSelectedUrl
                ? "Update Baseline"
                : "Save as Baseline"}
          </button>
          <Button onClick={send}>Fetch Again</Button>
          {liveBaseline && resp.isJson && liveBaseline.isJson && (
            sameSelectedUrl ? (
              <button
                onClick={compareWithBaseline}
                className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:shadow-md"
              >
                Compare with Baseline →
              </button>
            ) : (
              <span className="flex items-center rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
                Selected baseline is for a different URL ({liveBaseline.url}). Comparison requires matching endpoints.
              </span>
            )
          )}
          {!resp.isJson && (
            <span className="flex items-center rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
              Non-JSON response — structural comparison is not available.
            </span>
          )}
        </div>
      )}
      {liveBaseline && (
        <Card className="mt-6 p-4 sm:p-5">
          <h3 className="mb-2 text-[10px] font-extrabold tracking-[.16em] text-slate-500">
            BASELINE STATUS
          </h3>
          <p className="text-sm text-slate-700">
            Baseline saved for{" "}
            <strong className="text-teal-700">
              &quot;{liveBaseline.name}&quot;
            </strong>
            <span className="ml-2 text-xs text-slate-400">
              · {liveBaseline.storage}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-400">
            HTTP {liveBaseline.status} · Saved{" "}
            {formatDate(liveBaseline.savedAt)}
          </p>
          {resp?.url && normalizeUrl(liveBaseline.url) !== normalizeUrl(resp.url) && (
            <p className="mt-2 text-xs font-medium text-amber-700">
              Selected baseline is for <span className="font-mono">{liveBaseline.url}</span>, which differs from the current response URL (<span className="font-mono">{resp.url}</span>).
            </p>
          )}
        </Card>
      )}
      {comparison && (
        <>
          <div className="mb-4 mt-8">
            <h2 className="font-bold text-[#1c3951]">Comparison results</h2>
            <p className="mt-1 text-xs text-slate-500">
              {comparison.changes.length} structural change
              {comparison.changes.length !== 1 ? "s" : ""} detected between baseline and latest response.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Breaking changes" value={comparison.summary.breaking} />
            <Stat label="Fields added" value={comparison.summary.added} />
            <Stat label="Structure status" value={comparison.summary.unchanged ? "Stable" : "Changed"} />
          </div>
          <Card className="mt-6 overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-5">
              <h2 className="font-bold text-[#1c3951]">Detailed differences</h2>
            </div>
            {comparison.changes.length === 0 ? (
              <Empty title="No structural changes detected" text="The response structure matches the baseline exactly." />
            ) : (<Diff changes={comparison.changes} />)}
          </Card>
        </>
      )}

      {/* ── Contract Validator ──────────────────────────────────────────── */}
      {resp?.isJson && (
        <div className="mt-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-[#1c3951]">Contract Validator</h2>
              <p className="mt-1 text-xs text-slate-500">Define rules for this endpoint and validate live responses against them.</p>
            </div>
            <button onClick={() => setShowValidator((v) => !v)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:border-teal-400 hover:bg-teal-50">
              {showValidator ? "Hide validator" : "Open validator"}
            </button>
          </div>
          {showValidator && (
            <ContractValidator
              localRules={localRules}
              updateRule={updateRule}
              setLocalRules={setLocalRules}
              validationResult={validationResult}
              validationError={validationError}
              validating={validating}
              rulesSaved={rulesSaved}
              savingRules={savingRules}
              hasContract={Boolean(sameSelectedUrl && liveBaseline?.contractId)}
              database={database}
              onGenerate={generateSchemaFromResp}
              onValidate={runValidation}
              onSaveRules={saveRulesToContract}
              onClearResult={() => setValidationResult(null)}
            />
          )}
        </div>
      )}
    </>
  );
}
// ── Test Suites ───────────────────────────────────────────────────────────────

const STATUS_BG = {
  passed: "bg-emerald-50 border-emerald-200 text-emerald-700",
  failed: "bg-rose-50 border-rose-200 text-rose-700",
  warning: "bg-amber-50 border-amber-200 text-amber-700",
  skipped: "bg-slate-50 border-slate-200 text-slate-500",
  running: "bg-sky-50 border-sky-200 text-sky-700",
};
const STATUS_ICON = { passed: "✓", failed: "✗", warning: "⚠", skipped: "—", running: "…" };

function StatusBadge({ status }) {
  return (
    <span className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_BG[status] || STATUS_BG.skipped}`}>
      {STATUS_ICON[status] || "?"} {status}
    </span>
  );
}

function SuiteFormModal({ contracts, initial, onSave, onClose }) {
  const [name, setName] = useState(initial?.name || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [selected, setSelected] = useState(initial?.contractIds || []);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const toggle = (id) => setSelected((prev) =>
    prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
  );

  const handleSave = async () => {
    if (!name.trim()) { setErr("Suite name is required."); return; }
    setSaving(true); setErr("");
    try { await onSave({ name: name.trim(), description: description.trim(), contractIds: selected }); }
    catch (e) { setErr(e.message || "Could not save suite."); setSaving(false); }
  };

  return (
    <Modal title={initial ? "Edit suite" : "Create test suite"} onClose={onClose}>
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-500">Suite name <span className="text-rose-500">*</span></label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={140}
            className="block w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-teal-400"
            placeholder="e.g. User Service Regression" autoFocus />
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-500">Description <span className="text-slate-400 font-normal">(optional)</span></label>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={2}
            className="block w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-teal-400"
            placeholder="What does this suite test?" />
        </div>
        <div>
          <label className="mb-2 block text-xs font-bold text-slate-500">Endpoints ({selected.length} selected)</label>
          {contracts.length === 0 ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-xs text-amber-700">
              No saved contracts found. Go to Live API to fetch an endpoint and save it as a baseline first.
            </p>
          ) : (
            <div className="max-h-52 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
              {contracts.map((c) => (
                <label key={c.id} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 hover:bg-slate-50">
                  <input type="checkbox" checked={selected.includes(c.id)} onChange={() => toggle(c.id)} className="mt-0.5 accent-teal-600" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-700 truncate">{c.name}</p>
                    <p className="text-[10px] text-slate-400 truncate">{c.url}</p>
                  </div>
                </label>
              ))}
            </div>
          )}
        </div>
        {err && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{err}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose}>Cancel</Button>
          <button onClick={handleSave} disabled={saving}
            className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
            {saving ? "Saving…" : initial ? "Save changes" : "Create suite"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function EndpointResultRow({ result }) {
  const [open, setOpen] = useState(false);
  const changes = result.structuralChanges?.changes || [];
  const issues = result.validationResult?.issues || [];

  return (
    <>
      <tr className={`border-t border-slate-100 cursor-pointer hover:bg-slate-50/60 ${open ? "bg-slate-50" : ""}`} onClick={() => setOpen((v) => !v)}>
        <td className="px-4 py-3 text-xs">
          <span className="font-semibold text-slate-700">{result.contractName}</span>
          <span className="mt-0.5 block text-[10px] font-mono text-slate-400">{result.contractId || "Unknown contract ID"}</span>
          <span className="ml-1 text-[10px] text-slate-400">{open ? "▾" : "▸"}</span>
        </td>
        <td className="px-4 py-3"><StatusBadge status={result.status} /></td>
        <td className="px-4 py-3 text-xs">
          {result.httpStatus
            ? <span className={result.httpStatus >= 200 && result.httpStatus < 300 ? "font-bold text-emerald-600" : "font-bold text-rose-600"}>{result.httpStatus}</span>
            : <span className="text-slate-300">—</span>}
          <span className="mt-1 block"><StatusBadge status={result.requestStatus || "skipped"} /></span>
        </td>
        <td className="px-4 py-3 text-xs text-slate-500">{result.responseTimeMs != null ? `${result.responseTimeMs} ms` : "—"}</td>
        <td className="px-4 py-3"><StatusBadge status={result.validationStatus} /></td>
        <td className="px-4 py-3"><StatusBadge status={result.structuralStatus} /></td>
      </tr>
      {open && (
        <tr className="border-t border-slate-100 bg-slate-50">
          <td colSpan={6} className="px-5 py-4">
            <div className="space-y-4 text-xs">
              <div className="grid gap-2 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <dt className="text-[10px] font-bold text-slate-400">URL</dt>
                  <dd className="mt-1 truncate font-mono text-slate-600">{result.url || "Unavailable"}</dd>
                  <dd className="mt-1 truncate text-[10px] text-slate-400">{result.contractName} · {result.contractId || "Unknown contract ID"}</dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <dt className="text-[10px] font-bold text-slate-400">Content-Type</dt>
                  <dd className="mt-1 text-slate-600">{result.contentType || "—"}</dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <dt className="text-[10px] font-bold text-slate-400">Checks available</dt>
                  <dd className="mt-1 space-y-0.5">
                    <span className={`block ${result.hasBaseline ? "text-teal-700" : "text-slate-400"}`}>
                      {result.hasBaseline ? "✓" : "—"} Baseline
                    </span>
                    <span className={`block ${result.hasValidationRules ? "text-teal-700" : "text-slate-400"}`}>
                      {result.hasValidationRules ? "✓" : "—"} Validation rules
                    </span>
                  </dd>
                </div>
              </div>

              {result.requestError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
                  <strong className="block text-[10px] font-bold uppercase text-rose-500 mb-1">Endpoint error</strong>
                  {result.requestError}
                </div>
              )}

              {result.structuralChanges && changes.length > 0 && (
                <div>
                  <h4 className="mb-2 text-[10px] font-bold uppercase text-slate-500">Structural changes ({changes.length})</h4>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[480px] text-[11px]">
                      <thead className="bg-slate-100 text-[10px] text-slate-400">
                        <tr><th className="px-3 py-2 text-left">PATH</th><th className="px-3 py-2 text-left">KIND</th><th className="px-3 py-2 text-left">SEVERITY</th></tr>
                      </thead>
                      <tbody>
                        {changes.map((c, i) => (
                          <tr key={i} className="border-t border-slate-100">
                            <td className="px-3 py-2"><code className="rounded bg-teal-50 px-1 text-teal-700">{c.path}</code></td>
                            <td className="px-3 py-2 text-slate-500">{c.message}</td>
                            <td className="px-3 py-2">
                              <span className={c.severity === "breaking" ? "font-bold text-rose-600" : "text-emerald-600"}>{c.severity}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {result.structuralChanges && changes.length === 0 && (
                <p className="text-emerald-700">✓ No structural changes detected.</p>
              )}

              {issues.length > 0 && (
                <div>
                  <h4 className="mb-2 text-[10px] font-bold uppercase text-slate-500">Validation issues ({issues.length})</h4>
                  <div className="space-y-1">
                    {issues.map((issue, i) => (
                      <div key={i} className={`rounded border px-3 py-2 ${issue.severity === "error" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}>
                        <span className="font-bold">[{issue.rule}]</span> <code>{issue.path}</code>: {issue.explanation}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {result.hasValidationRules && issues.length === 0 && result.validationStatus === "passed" && (
                <p className="text-emerald-700">✓ All validation rules passed.</p>
              )}

              {!result.hasBaseline && !result.hasValidationRules && !result.requestError && (
                <p className="text-slate-400">
                  No baseline or validation rules configured for this endpoint. Only the HTTP request was executed.
                  To enable structural comparison or validation, save a baseline and configure rules on the Live API page.
                </p>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function RunResultsView({ run, onClose }) {
  if (!run) return null;
  const results = run.results || [];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-[#1c3951]">Run results — {run.suiteName}</h2>
          <p className="mt-1 text-xs text-slate-500">
            Completed in {run.durationMs} ms · {run.summary?.total} endpoint{run.summary?.total !== 1 ? "s" : ""} · {new Date(run.createdAt).toLocaleString()}
          </p>
        </div>
        <div className="flex gap-2 items-center">
          <StatusBadge status={run.status} />
          <Button onClick={onClose}>← Back to suites</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5 mb-6">
        {[
          { label: "Total", value: run.summary?.total ?? 0, color: "text-slate-700" },
          { label: "Passed", value: run.summary?.passed ?? 0, color: "text-emerald-600" },
          { label: "Failed", value: run.summary?.failed ?? 0, color: "text-rose-600" },
          { label: "Warning", value: run.summary?.warning ?? 0, color: "text-amber-600" },
          { label: "Skipped", value: run.summary?.skipped ?? 0, color: "text-slate-400" },
        ].map(({ label, value, color }) => (
          <Card key={label} className="p-4 text-center">
            <span className="text-[10px] font-bold text-slate-500">{label}</span>
            <strong className={`mt-1 block text-2xl ${color}`}>{value}</strong>
          </Card>
        ))}
      </div>

      <Card className="mb-5 p-4">
        <p className="text-[11px] text-slate-500">
          <strong className="text-slate-600">Status precedence: </strong>
          <span className="text-rose-600 font-semibold">failed</span> &gt; <span className="text-amber-600 font-semibold">warning</span> &gt; <span className="text-emerald-600 font-semibold">passed</span> &gt; <span className="text-slate-400 font-semibold">skipped</span>.
          An HTTP 200 alone does not make an endpoint pass — structural and validation checks must also pass when configured.
          Endpoints with no usable checks are marked <em>skipped</em>, even when the HTTP request succeeds.
        </p>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="font-bold text-[#1c3951]">Endpoint results</h3>
          <p className="mt-0.5 text-xs text-slate-400">Click any row to expand details, structural changes, and validation issues.</p>
        </div>
        {results.length === 0 ? (
          <Empty title="No endpoints in this run" text="Add contracts to the suite and run it again." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left">
              <thead className="bg-slate-50 text-[10px] text-slate-400">
                <tr>
                  <th className="px-4 py-3">ENDPOINT</th>
                  <th className="px-4 py-3">RESULT</th>
                  <th className="px-4 py-3">HTTP</th>
                  <th className="px-4 py-3">TIME</th>
                  <th className="px-4 py-3">VALIDATION</th>
                  <th className="px-4 py-3">SCHEMA</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r, i) => <EndpointResultRow key={i} result={r} />)}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

const SUITES_KEY = "responseradar.suites.v1";
function safeSuites() {
  try { const s = JSON.parse(localStorage.getItem(SUITES_KEY) || "[]"); return Array.isArray(s) ? s : []; } catch { return []; }
}

async function performanceJson(url) {
  const response = await fetch(url);
  let data;
  try { data = await response.json(); }
  catch { throw Object.assign(new Error("The performance API returned an unreadable response."), { status: response.status }); }
  if (!response.ok || !data?.success) {
    throw Object.assign(new Error(data?.error || "Performance data could not be loaded."), { status: response.status });
  }
  return data;
}

const PERFORMANCE_COLORS = ["#0f9b8e", "#0284c7", "#d97706", "#7c3aed", "#e11d48", "#4f46e5"];

function PerformancePage() {
  const [contracts, setContracts] = useState([]);
  const [suites, setSuites] = useState([]);
  const [filters, setFilters] = useState({ contractId: "", suiteId: "", slowThresholdMs: 1000, regressionPercent: 50 });
  const [contractFilter, setContractFilter] = useState("");
  const [suiteFilter, setSuiteFilter] = useState("");
  const [slowThresholdDraft, setSlowThresholdDraft] = useState("1000");
  const [regressionDraft, setRegressionDraft] = useState("50");
  const [refreshKey, setRefreshKey] = useState(0);
  const [analytics, setAnalytics] = useState(null);
  const [measurements, setMeasurements] = useState(null);
  const [loading, setLoading] = useState(true);
  const [databaseUnavailable, setDatabaseUnavailable] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ limit: "500" });
    if (filters.contractId) params.set("contractId", filters.contractId);
    if (filters.suiteId) params.set("suiteId", filters.suiteId);
    const analyticsParams = new URLSearchParams(params);
    analyticsParams.set("slowThresholdMs", String(filters.slowThresholdMs));
    analyticsParams.set("regressionPercent", String(filters.regressionPercent));

    Promise.all([
      performanceJson(`${API_URL}/api/performance/history?${params}`),
      performanceJson(`${API_URL}/api/performance/analytics?${analyticsParams}`),
      performanceJson(`${API_URL}/api/contracts`),
      performanceJson(`${API_URL}/api/suites`),
    ]).then(([historyData, analyticsData, contractData, suiteData]) => {
      if (!active) return;
      if (!Array.isArray(historyData.measurements) || !Array.isArray(analyticsData.endpoints) ||
        !Array.isArray(contractData.contracts) || !Array.isArray(suiteData.suites)) {
        throw new Error("The performance API returned an unexpected data shape.");
      }
      setMeasurements(historyData.measurements);
      setAnalytics(analyticsData);
      setContracts(contractData.contracts);
      setSuites(suiteData.suites);
      setError("");
      setDatabaseUnavailable(false);
    }).catch((requestError) => {
      if (!active) return;
      setAnalytics(null);
      setMeasurements(null);
      setDatabaseUnavailable(requestError.status === 503);
      setError(requestError.status === 503
        ? "Performance history is unavailable while Atlas is disconnected. Reconnect the database in Settings, then refresh."
        : requestError instanceof TypeError
          ? "The backend could not be reached. Check that ResponseRadar's server is running, then refresh."
          : requestError.message || "Performance data could not be loaded.");
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [filters, refreshKey]);

  const beginRefresh = () => {
    setLoading(true);
    setError("");
    setDatabaseUnavailable(false);
    setAnalytics(null);
    setMeasurements(null);
    setRefreshKey((current) => current + 1);
  };

  const applyFilters = (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    setDatabaseUnavailable(false);
    setAnalytics(null);
    setMeasurements(null);
    setFilters({
      contractId: contractFilter,
      suiteId: suiteFilter,
      slowThresholdMs: Number(slowThresholdDraft),
      regressionPercent: Number(regressionDraft),
    });
    setRefreshKey((current) => current + 1);
  };

  const endpoints = analytics?.endpoints || [];
  const chartMeasurements = (measurements || []).filter((item) =>
    Number.isFinite(item.responseTimeMs) && item.responseTimeMs >= 0 &&
    Number.isInteger(item.httpStatus) && item.httpStatus >= 100 && item.httpStatus <= 599 &&
    Number.isFinite(Date.parse(item.timestamp)));
  const totalSamples = endpoints.reduce((sum, endpoint) => sum + endpoint.sampleCount, 0);
  const meanLatency = totalSamples > 0
    ? endpoints.reduce((sum, endpoint) => sum + (endpoint.meanResponseTimeMs || 0) * endpoint.sampleCount, 0) / totalSamples
    : null;
  const slowCount = endpoints.filter((endpoint) => endpoint.recentWindow?.status === "slow").length;
  const regressionCount = endpoints.filter((endpoint) => endpoint.regression?.status === "regression").length;
  const insufficientCount = endpoints.filter((endpoint) => endpoint.regression?.status === "insufficient_data").length;

  return (
    <>
      <Header
        eyebrow="PERFORMANCE MONITORING"
        title="Performance regression dashboard"
        text="Review persisted API response times and possible changes across Test Suite runs."
        action={<Button onClick={beginRefresh}>{loading ? "Refreshing…" : "Refresh data"}</Button>}
      />
      <div className="mb-5 rounded-lg border border-sky-100 bg-sky-50 px-4 py-3 text-xs leading-5 text-sky-800">
        Regression flags indicate possible performance degradation, not definitive proof of a problem. They are based on the recent and reference sample windows shown below.
      </div>

      <Card className="mb-6 p-4 sm:p-5">
        <form onSubmit={applyFilters} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5 xl:items-end">
          <label className="block text-xs font-semibold text-slate-600">
            Contract
            <select value={contractFilter} onChange={(event) => setContractFilter(event.target.value)} className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700">
              <option value="">All contracts</option>
              {contracts.map((contract) => <option key={contract.id} value={contract.id}>{contract.name} · {contract.id}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Test Suite
            <select value={suiteFilter} onChange={(event) => setSuiteFilter(event.target.value)} className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700">
              <option value="">All suites</option>
              {suites.map((suite) => <option key={suite.id} value={suite.id}>{suite.name}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Slow threshold (ms)
            <input type="number" min="1" max="60000" step="1" required value={slowThresholdDraft} onChange={(event) => setSlowThresholdDraft(event.target.value)} className="mt-1.5 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-700" />
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Regression threshold (%)
            <input type="number" min="1" max="1000" step="1" required value={regressionDraft} onChange={(event) => setRegressionDraft(event.target.value)} className="mt-1.5 block w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-700" />
          </label>
          <button type="submit" disabled={loading} className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-60">
            Apply filters
          </button>
        </form>
        <p className="mt-3 text-[11px] text-slate-400">Analysis uses the newest 500 matching endpoint records at most. Filters and thresholds are applied when you submit.</p>
      </Card>

      {error && (
        <div role="alert" className={`mb-5 rounded-lg border px-4 py-3 text-xs ${databaseUnavailable ? "border-amber-200 bg-amber-50 text-amber-800" : "border-rose-200 bg-rose-50 text-rose-700"}`}>
          {error}
        </div>
      )}

      {loading ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading persisted performance history…</Card>
      ) : !databaseUnavailable && !error && analytics && measurements ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <PerformanceStat label="Endpoints analyzed" value={endpoints.length} note={`${totalSamples} valid HTTP samples`} />
            <PerformanceStat label="Mean HTTP latency" value={meanLatency === null ? "—" : `${meanLatency.toFixed(1)} ms`} note={`${chartMeasurements.length} response measurements`} />
            <PerformanceStat label="Slow endpoints" value={slowCount} note={`Recent median ≥ ${filters.slowThresholdMs} ms`} tone="rose" />
            <PerformanceStat label="Possible regressions" value={regressionCount} note={`Recent median ≥ ${filters.regressionPercent}% above reference`} tone="amber" />
            <PerformanceStat label="Insufficient history" value={insufficientCount} note="Need 3 samples in both windows" tone="slate" />
          </div>

          {analytics.measurementCount === 0 ? (
            <Card className="mt-6 p-8 text-center">
              <h2 className="font-bold text-[#1c3951]">No performance history yet</h2>
              <p className="mt-2 text-sm text-slate-500">Run a saved Test Suite to record actual endpoint measurements. Nothing is simulated here.</p>
            </Card>
          ) : (
            <>
              <PerformanceChart measurements={chartMeasurements} />
              <section className="mt-7">
                <div className="mb-3">
                  <h2 className="font-bold text-[#1c3951]">Contract performance</h2>
                  <p className="mt-1 text-xs text-slate-500">Statistics use HTTP responses only. Failed requests without an HTTP response are counted separately.</p>
                </div>
                {!endpoints.length ? (
                  <Card className="p-6 text-sm text-slate-500">No endpoint records match these filters.</Card>
                ) : (
                  <div className="grid gap-4 xl:grid-cols-2">
                    {endpoints.map((endpoint) => <PerformanceEndpoint key={endpoint.contractId || `${endpoint.contractName}-${endpoint.url}`} endpoint={endpoint} />)}
                  </div>
                )}
              </section>
            </>
          )}
        </>
      ) : !databaseUnavailable && !error ? (
        <Card className="p-8 text-center text-sm text-slate-500">Performance data is not available yet.</Card>
      ) : null}
    </>
  );
}

function PerformanceStat({ label, value, note, tone = "teal" }) {
  const color = tone === "rose" ? "text-rose-600" : tone === "amber" ? "text-amber-600" : tone === "slate" ? "text-slate-600" : "text-teal-600";
  return (
    <Card className="p-4">
      <span className="text-xs font-bold text-slate-500">{label}</span>
      <strong className={`mt-2 block text-2xl ${color}`}>{value}</strong>
      <span className="mt-1 block text-[10px] text-slate-400">{note}</span>
    </Card>
  );
}

function PerformanceChart({ measurements }) {
  if (!measurements.length) {
    return <Card className="mt-6 p-8 text-center">
      <h2 className="font-bold text-[#1c3951]">No HTTP response measurements to chart</h2>
      <p className="mt-2 text-sm text-slate-500">The selected history has no records with both an HTTP status and a measured response time.</p>
    </Card>;
  }
  const width = 960;
  const height = 280;
  const left = 64;
  const right = 22;
  const top = 18;
  const bottom = 42;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const times = measurements.map((item) => Date.parse(item.timestamp));
  const minTime = Math.min(...times);
  const maxTime = Math.max(...times);
  const maxLatency = Math.max(1, ...measurements.map((item) => item.responseTimeMs));
  const identity = (item) => item.contractId || `${item.contractName || "Unknown contract"} · ${item.url || "No URL"}`;
  const ids = [...new Set(measurements.map(identity))];
  const x = (time) => left + ((time - minTime) / Math.max(1, maxTime - minTime)) * plotWidth;
  const y = (value) => top + plotHeight - (value / maxLatency) * plotHeight;

  return (
    <Card className="mt-6 overflow-hidden">
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 className="font-bold text-[#1c3951]">Response time history</h2>
        <p className="mt-1 text-xs text-slate-500">Each point is a persisted HTTP response measurement, colored by contract.</p>
      </div>
      <div className="overflow-x-auto px-3 py-4 sm:px-5">
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Historical HTTP response times by contract and timestamp" className="h-64 min-w-[680px] w-full">
          {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
            const value = maxLatency * fraction;
            const lineY = y(value);
            return <g key={fraction}>
              <line x1={left} x2={width - right} y1={lineY} y2={lineY} stroke="#e2e8f0" strokeDasharray="3 4" />
              <text x={left - 10} y={lineY + 4} textAnchor="end" fontSize="10" fill="#94a3b8">{Math.round(value)} ms</text>
            </g>;
          })}
          <line x1={left} x2={width - right} y1={top + plotHeight} y2={top + plotHeight} stroke="#cbd5e1" />
          <text x={left} y={height - 12} fontSize="10" fill="#94a3b8">{new Date(minTime).toLocaleString()}</text>
          <text x={width - right} y={height - 12} textAnchor="end" fontSize="10" fill="#94a3b8">{new Date(maxTime).toLocaleString()}</text>
          {measurements.map((item, index) => {
            const contractIndex = ids.indexOf(identity(item));
            const pointX = x(Date.parse(item.timestamp));
            const pointY = y(item.responseTimeMs);
            return <circle key={`${item.contractId}-${item.timestamp}-${index}`} cx={pointX} cy={pointY} r="4.5" fill={PERFORMANCE_COLORS[contractIndex % PERFORMANCE_COLORS.length]} stroke="white" strokeWidth="1.5">
              <title>{`${item.contractName || "Contract"} (${item.contractId || "ID unavailable"}) · ${item.responseTimeMs} ms · ${new Date(item.timestamp).toLocaleString()} · HTTP ${item.httpStatus}`}</title>
            </circle>;
          })}
        </svg>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-100 px-5 py-3">
        {ids.map((id, index) => {
          const sample = measurements.find((item) => identity(item) === id);
          return <span key={id} className="flex min-w-0 items-center gap-2 text-[11px] text-slate-500">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: PERFORMANCE_COLORS[index % PERFORMANCE_COLORS.length] }} />
            <span className="max-w-72 truncate">{sample?.contractName ? `${sample.contractName} · ${sample.contractId || "ID unavailable"}` : sample?.contractId || "Unknown contract"}</span>
          </span>;
        })}
      </div>
    </Card>
  );
}

function PerformanceEndpoint({ endpoint }) {
  const badgeStyles = {
    slow: "bg-rose-100 text-rose-700",
    regression: "bg-amber-100 text-amber-700",
    insufficient_data: "bg-slate-100 text-slate-600",
    normal: "bg-teal-100 text-teal-700",
  };
  const status = endpoint.status || "insufficient_data";
  const statusLabel = status === "regression" ? "Possible regression" : status.replaceAll("_", " ");
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words font-bold text-[#1c3951]">{endpoint.contractName || "Unnamed contract"}</h3>
          <p className="mt-1 break-all text-[11px] text-slate-400">{endpoint.url || "URL unavailable"}</p>
          <p className="mt-1 text-[10px] text-slate-400">Contract ID: {endpoint.contractId || "Unavailable"}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold capitalize ${badgeStyles[status] || badgeStyles.insufficient_data}`}>{statusLabel}</span>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <PerformanceMetric label="Samples" value={endpoint.sampleCount} />
        <PerformanceMetric label="Latest" value={endpoint.latestResponseTimeMs === null ? "—" : `${endpoint.latestResponseTimeMs} ms`} />
        <PerformanceMetric label="Mean / median" value={endpoint.meanResponseTimeMs === null ? "—" : `${endpoint.meanResponseTimeMs} / ${endpoint.medianResponseTimeMs} ms`} />
        <PerformanceMetric label="p95" value={!endpoint.p95Available ? "Unavailable" : `${endpoint.p95ResponseTimeMs} ms`} />
      </div>
      <div className="mt-4 rounded-lg bg-slate-50 px-3 py-3 text-[11px] leading-5 text-slate-600">
        <p>Recent median: {endpoint.recentWindow?.medianResponseTimeMs === null ? "Unavailable" : `${endpoint.recentWindow?.medianResponseTimeMs} ms`} across {endpoint.recentWindow?.sampleCount ?? 0} of 5 samples · slow at {endpoint.recentWindow?.slowThresholdMs ?? "—"} ms.</p>
        <p className="mt-1">Regression: {endpoint.regression?.status === "regression" ? `${endpoint.regression.increasePercent}% above reference` : endpoint.regression?.status === "no_regression" ? "not detected" : "insufficient data"}; {endpoint.regression?.recentSampleCount ?? 0}/5 recent and {endpoint.regression?.referenceSampleCount ?? 0}/5 reference samples.</p>
        <p className="mt-1">{endpoint.failedBeforeHttpResponseCount || 0} failed before HTTP response · {endpoint.excludedMeasurementCount || 0} incomplete or excluded measurements.</p>
        {endpoint.latestTimestamp && <p className="mt-1 text-slate-400">Latest sample: {new Date(endpoint.latestTimestamp).toLocaleString()}</p>}
      </div>
    </Card>
  );
}

function PerformanceMetric({ label, value }) {
  return <div>
    <span className="block text-[10px] font-semibold text-slate-400">{label}</span>
    <strong className="mt-1 block break-words text-sm text-slate-700">{value}</strong>
  </div>;
}

function TestSuites({ database }) {
  const dbUp = database === "Database Connected";
  const [localSuites, setLocalSuites] = useState(safeSuites);
  const [remoteSuites, setRemoteSuites] = useState(null);
  const suites = dbUp && remoteSuites ? remoteSuites : localSuites;
  const [contracts, setContracts] = useState([]);
  const [activeView, setActiveView] = useState("list");
  const [activeRun, setActiveRun] = useState(null);
  const [runHistory, setRunHistory] = useState({});
  const [runTotals, setRunTotals] = useState({});
  const [selectedSuiteId, setSelectedSuiteId] = useState(null);
  const [historyErrors, setHistoryErrors] = useState({});
  const [showForm, setShowForm] = useState(false);
  const [editSuite, setEditSuite] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [running, setRunning] = useState(null);
  const [error, setError] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(null);
  const historyRequestSeq = useRef(0);

  useEffect(() => {
    if (!dbUp) return;
    fetch(`${API_URL}/api/suites`)
      .then((r) => r.json())
      .then((d) => { if (d.success) setRemoteSuites(d.suites); else setRemoteSuites(null); })
      .catch(() => setRemoteSuites(null));
  }, [dbUp]);

  useEffect(() => {
    if (!dbUp) return;
    fetch(`${API_URL}/api/contracts`)
      .then((r) => r.json())
      .then((d) => { if (d.success) setContracts(d.contracts); })
      .catch(() => {});
  }, [dbUp]);

  useEffect(() => {
    if (suites.length > 0) {
      setSelectedSuiteId((curr) => (curr && suites.some((s) => s.id === curr) ? curr : suites[0].id));
    } else {
      setSelectedSuiteId(null);
    }
  }, [suites]);

  const persist = (updated) => {
    setLocalSuites(updated);
    if (!dbUp) localStorage.setItem(SUITES_KEY, JSON.stringify(updated));
  };

  const loadHistory = useCallback(async (suiteOrId) => {
    const suiteId = typeof suiteOrId === "object" && suiteOrId !== null ? suiteOrId.id : suiteOrId;
    if (!dbUp || !suiteId) return;
    const seq = ++historyRequestSeq.current;
    setLoadingHistory(suiteId);
    try {
      const r = await fetch(`${API_URL}/api/suites/${suiteId}/runs`);
      const d = await r.json();
      if (seq !== historyRequestSeq.current) return;
      if (!r.ok || !d.success) throw new Error(d.error || "Could not load suite run history.");
      setRunHistory((prev) => ({ ...prev, [suiteId]: d.runs }));
      setRunTotals((prev) => ({ ...prev, [suiteId]: typeof d.total === "number" ? d.total : d.runs.length }));
      setHistoryErrors((prev) => {
        const next = { ...prev };
        delete next[suiteId];
        return next;
      });
    } catch (e) {
      if (seq !== historyRequestSeq.current) return;
      setRunHistory((prev) => ({ ...prev, [suiteId]: [] }));
      setRunTotals((prev) => ({ ...prev, [suiteId]: 0 }));
      setHistoryErrors((prev) => ({ ...prev, [suiteId]: e.message || "Could not load suite run history." }));
    } finally {
      if (seq === historyRequestSeq.current) {
        setLoadingHistory(null);
      }
    }
  }, [dbUp]);

  useEffect(() => {
    if (selectedSuiteId && dbUp) {
      loadHistory(selectedSuiteId);
    }
  }, [selectedSuiteId, dbUp, loadHistory]);

  const handleSaveSuite = async ({ name, description, contractIds }) => {
    if (!dbUp) {
      const suite = { id: `local-${Date.now()}`, name, description, contractIds, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      const updated = editSuite ? suites.map((s) => s.id === editSuite.id ? { ...suite, id: editSuite.id } : s) : [suite, ...suites];
      persist(updated); setShowForm(false); setEditSuite(null); return;
    }
    const url = editSuite ? `${API_URL}/api/suites/${editSuite.id}` : `${API_URL}/api/suites`;
    const r = await fetch(url, { method: editSuite ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, description, contractIds }) });
    const d = await r.json();
    if (!d.success) throw new Error(d.error || "Could not save suite.");
    setRemoteSuites((prev) => editSuite ? (prev || []).map((s) => s.id === editSuite.id ? d.suite : s) : [d.suite, ...(prev || [])]);
    setShowForm(false); setEditSuite(null);
  };

  const handleDelete = async (suite) => {
    if (!dbUp) {
      const nextSuites = suites.filter((s) => s.id !== suite.id);
      persist(nextSuites);
      setConfirmDelete(null);
      return;
    }
    const r = await fetch(`${API_URL}/api/suites/${suite.id}`, { method: "DELETE" });
    const d = await r.json();
    if (!d.success) { setError(d.error || "Could not delete suite."); setConfirmDelete(null); return; }
    setRemoteSuites((prev) => (prev || []).filter((s) => s.id !== suite.id));
    setRunHistory((prev) => { const next = { ...prev }; delete next[suite.id]; return next; });
    setRunTotals((prev) => { const next = { ...prev }; delete next[suite.id]; return next; });
    setHistoryErrors((prev) => { const next = { ...prev }; delete next[suite.id]; return next; });
    setConfirmDelete(null);
  };

  const handleRun = async (suite) => {
    if (!dbUp) { setError("Running suites requires a database connection. Please connect to MongoDB Atlas in Settings."); return; }
    if (running) return;
    setRunning(suite.id); setError("");
    try {
      const r = await fetch(`${API_URL}/api/suites/${suite.id}/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const d = await r.json();
      if (!d.success) { setError(d.error || "Suite run failed."); return; }
      setActiveRun(d.run); setActiveView("run-result");
      setRunHistory((prev) => ({ ...prev, [suite.id]: [d.run, ...(prev[suite.id] || [])] }));
      setRunTotals((prev) => ({ ...prev, [suite.id]: (prev[suite.id] ?? 0) + 1 }));
      loadHistory(suite.id);
    } catch (e) { setError(e.message || "Suite run failed."); }
    finally { setRunning(null); }
  };

  if (activeView === "run-result") {
    return <RunResultsView run={activeRun} onClose={() => setActiveView("list")} />;
  }

  const totalEndpoints = suites.reduce((sum, s) => sum + (s.contractIds?.length || 0), 0);
  const selectedSuite = suites.find((s) => s.id === selectedSuiteId) || null;
  const completedRunsCount = selectedSuiteId ? (runTotals[selectedSuiteId] ?? 0) : 0;
  const selectedRuns = selectedSuiteId ? (runHistory[selectedSuiteId] || []) : [];

  return (
    <>
      <Header
        eyebrow="TEST SUITES"
        title="Automated API test suites"
        text="Group saved contracts into suites and run them together to detect regressions."
        action={
          <button onClick={() => { setEditSuite(null); setShowForm(true); }}
            className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:shadow-md transition">
            + Create suite
          </button>
        }
      />

      {!dbUp && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
          <strong className="block font-bold">Atlas required for suite runs.</strong>
          Suite definitions are saved locally when Atlas is unavailable. Connect to MongoDB Atlas in Settings to run suites and persist history.
        </div>
      )}

      {error && (
        <div className="mb-5 flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
          <button onClick={() => setError("")} className="ml-3 text-rose-400 hover:text-rose-700 text-base leading-none">×</button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3 mb-7">
        <Stat label="Total suites" value={suites.length} />
        <Stat label="Total endpoints" value={totalEndpoints} />
        <Stat label="Completed runs" value={completedRunsCount} />
      </div>

      {selectedSuite && (
        <Card className="mb-6 overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-[#1c3951]">Recent runs</h2>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  {selectedSuite.name}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                {completedRunsCount} completed run{completedRunsCount !== 1 ? "s" : ""} recorded
              </p>
            </div>
            {dbUp && (
              <button
                onClick={() => loadHistory(selectedSuite.id)}
                disabled={loadingHistory === selectedSuite.id}
                className="text-xs text-teal-600 hover:underline disabled:opacity-50"
              >
                {loadingHistory === selectedSuite.id ? "Loading…" : "Refresh history"}
              </button>
            )}
          </div>
          {loadingHistory === selectedSuite.id && selectedRuns.length === 0 ? (
            <div className="px-5 py-6 text-center text-xs text-slate-400">Loading run history…</div>
          ) : historyErrors[selectedSuite.id] ? (
            <div className="px-5 py-4 bg-rose-50 text-xs text-rose-600">
              {historyErrors[selectedSuite.id]}
            </div>
          ) : selectedRuns.length === 0 ? (
            <div className="px-5 py-6 text-center text-xs text-slate-400">
              No runs yet — click Run suite to execute.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {selectedRuns.slice(0, 5).map((run) => (
                <div key={run.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-700">{run.suiteName}</p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {new Date(run.createdAt).toLocaleString()} · {run.durationMs} ms · {run.summary?.total} endpoints
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={run.status} />
                    <Button onClick={() => { setActiveRun(run); setActiveView("run-result"); }}>View results</Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {suites.length > 1 && (
        <div className="mb-4 flex items-center gap-2">
          <label htmlFor="suite-select" className="text-xs font-bold text-slate-500">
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
          <Empty
            title="No test suites yet"
            text="Create a suite to group your saved API contracts and run them together as a single test."
            action={
              <button onClick={() => { setEditSuite(null); setShowForm(true); }}
                className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2 text-xs font-bold text-white">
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
                  suite.id === selectedSuiteId ? "border-teal-400 ring-2 ring-teal-400/20" : ""
                }`}
              >
                <div className="px-5 py-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 cursor-pointer" onClick={() => setSelectedSuiteId(suite.id)}>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-[#1c3951] truncate">{suite.name}</h3>
                        {suite.id === selectedSuiteId && (
                          <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-700">
                            Selected
                          </span>
                        )}
                        {lastRun && <StatusBadge status={lastRun.status} />}
                      </div>
                      {suite.description && <p className="mt-1 text-xs text-slate-500">{suite.description}</p>}
                      <p className="mt-1.5 text-[11px] text-slate-400">
                        {suite.contractIds?.length || 0} endpoint{suite.contractIds?.length !== 1 ? "s" : ""}
                        {lastRun && ` · Last run ${new Date(lastRun.createdAt).toLocaleString()} · ${lastRun.durationMs} ms`}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 items-center">
                      <button
                        type="button"
                        onClick={() => setSelectedSuiteId(suite.id)}
                        className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                          suite.id === selectedSuiteId
                            ? "bg-teal-50 text-teal-700 border border-teal-300"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {suite.id === selectedSuiteId ? "✓ Selected" : "Select suite"}
                      </button>
                      <button onClick={() => handleRun(suite)} disabled={isRunning || !!running}
                        className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2 text-xs font-bold text-white shadow-sm disabled:opacity-50 hover:shadow-md transition">
                        {isRunning ? "Running…" : "▶ Run suite"}
                      </button>
                      <Button onClick={() => { setEditSuite(suite); setShowForm(true); }}>Edit</Button>
                      <Button danger onClick={() => setConfirmDelete(suite)}>Delete</Button>
                    </div>
                  </div>

                  {suite.contractIds?.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {suite.contractIds.map((cid) => {
                        const contract = contracts.find((c) => c.id === cid);
                        return (
                          <span key={cid} className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] text-slate-600">
                            {contract ? contract.name : cid}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-400">RUN HISTORY</span>
                      {dbUp && (
                        <button onClick={(e) => { e.stopPropagation(); loadHistory(suite.id); }} disabled={loadingHistory === suite.id}
                          className="text-[10px] text-teal-600 hover:underline disabled:opacity-50">
                          {loadingHistory === suite.id ? "Loading…" : "Refresh"}
                        </button>
                      )}
                    </div>
                    {loadingHistory === suite.id && history.length === 0 ? (
                      <p className="mt-2 text-[11px] text-slate-400">Loading run history…</p>
                    ) : historyErrors[suite.id] ? (
                      <p className="mt-2 text-[11px] text-rose-500">{historyErrors[suite.id]}</p>
                    ) : history.length === 0 ? (
                      <p className="mt-2 text-[11px] text-slate-400">No runs yet — click Run suite to execute.</p>
                    ) : (
                      <div className="mt-2 space-y-1.5">
                        {history.slice(0, 3).map((run) => (
                          <div key={run.id} className="flex items-center justify-between text-[11px]">
                            <div className="flex items-center gap-2">
                              <StatusBadge status={run.status} />
                              <span className="text-slate-500">{new Date(run.createdAt).toLocaleString()}</span>
                              <span className="text-slate-400">{run.durationMs} ms · {run.summary?.total} endpoints</span>
                            </div>
                            <button onClick={(e) => { e.stopPropagation(); setActiveRun(run); setActiveView("run-result"); }}
                              className="text-teal-600 hover:underline text-[10px]">View</button>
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
          onClose={() => { setShowForm(false); setEditSuite(null); }}
        />
      )}

      {confirmDelete && (
        <Modal title="Delete suite?" onClose={() => setConfirmDelete(null)}>
          <p className="text-sm text-slate-600">
            Delete <strong>"{confirmDelete.name}"</strong> and its run history? This cannot be undone.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => setConfirmDelete(null)}>Cancel</Button>
            <button onClick={() => handleDelete(confirmDelete)}
              className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white">Delete suite</button>
          </div>
        </Modal>
      )}
    </>
  );
}

const SEVERITY_STYLES = { error: "bg-rose-100 text-rose-700", warning: "bg-amber-100 text-amber-700" };
const TYPE_OPTIONS = ["string", "number", "boolean", "object", "array", "null", "any"];
const ADDITIONAL_OPTIONS = ["allow", "warn", "error"];

function ContractValidator({ localRules, updateRule, setLocalRules, validationResult, validationError, validating, rulesSaved, savingRules, hasContract, database, onGenerate, onValidate, onSaveRules, onClearResult }) {
  const canSave = hasContract && database === "Database Connected" && localRules && !rulesSaved;

  return (
    <div className="space-y-5">
      {/* Action bar */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-[#1c3951]">Validation rules</h3>
            <p className="mt-1 text-[11px] text-slate-500">
              Generate a draft from the current response, then adjust rules before validating.
              A single sample cannot determine every field's true optionality — review carefully.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={onGenerate} className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-700 transition hover:bg-sky-100">
              ⚡ Generate from response
            </button>
            {localRules && (
              <>
                <button onClick={onValidate} disabled={validating} className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:shadow-md disabled:opacity-60">
                  {validating ? "Validating…" : "Validate Response →"}
                </button>
                {canSave && (
                  <button onClick={onSaveRules} disabled={savingRules} className="rounded-lg border border-teal-500 bg-teal-50 px-3 py-2 text-xs font-bold text-teal-700 transition hover:bg-teal-100 disabled:opacity-50">
                    {savingRules ? "Saving…" : "Save rules to contract"}
                  </button>
                )}
                {rulesSaved && <span className="flex items-center rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">✓ Rules saved</span>}
                {!hasContract && localRules && <span className="flex items-center rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">Save baseline first to persist rules</span>}
              </>
            )}
          </div>
        </div>
        {validationError && <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">{validationError}</div>}
      </Card>

      {/* Rule editor */}
      {localRules ? (
        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4 flex items-center justify-between">
            <span className="text-[10px] font-extrabold tracking-[.16em] text-slate-500">FIELD RULES ({localRules.length})</span>
            <button onClick={() => { setLocalRules(null); onClearResult(); }} className="text-[10px] text-slate-400 hover:text-rose-600">Clear rules</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] text-slate-400">
                <tr>
                  <th className="px-4 py-3">FIELD PATH</th>
                  <th className="px-4 py-3">TYPE</th>
                  <th className="px-4 py-3">REQUIRED</th>
                  <th className="px-4 py-3">ALLOWED VALUES</th>
                  <th className="px-4 py-3">EXTRA FIELDS</th>
                </tr>
              </thead>
              <tbody>
                {localRules.map((rule, i) => (
                  <tr key={`${rule.path}-${i}`} className="border-t border-slate-100 hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <code className="rounded bg-teal-50 px-1.5 py-1 text-[11px] text-teal-700">{rule.path || "(root)"}</code>
                    </td>
                    <td className="px-4 py-3">
                      <select value={rule.type || "any"} onChange={(e) => updateRule(i, "type", e.target.value)} className="rounded border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-teal-400">
                        {TYPE_OPTIONS.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input type="checkbox" checked={!!rule.required} onChange={(e) => updateRule(i, "required", e.target.checked)} className="accent-teal-600" />
                        <span className={rule.required ? "text-teal-700 font-bold" : "text-slate-400"}>
                          {rule.required ? "Required" : "Optional"}
                        </span>
                      </label>
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="text"
                        placeholder='e.g. "active","inactive"'
                        value={Array.isArray(rule.allowedValues) ? rule.allowedValues.map((v) => JSON.stringify(v)).join(", ") : ""}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          if (!raw) { updateRule(i, "allowedValues", null); return; }
                          try { const parsed = JSON.parse(`[${raw}]`); updateRule(i, "allowedValues", parsed); } catch { /* keep as-is while user is typing */ }
                        }}
                        className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-mono outline-none focus:border-teal-400"
                      />
                    </td>
                    <td className="px-4 py-3">
                      {rule.type === "object" ? (
                        <select value={rule.additionalFields || "allow"} onChange={(e) => updateRule(i, "additionalFields", e.target.value)} className="rounded border border-slate-200 bg-white px-2 py-1 text-xs outline-none focus:border-teal-400">
                          {ADDITIONAL_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                        </select>
                      ) : <span className="text-slate-300">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card>
          <Empty
            title="No rules configured"
            text={'Click \u201cGenerate from response\u201d to create a draft schema, or load a saved contract that already has validation rules.'}
          />
        </Card>
      )}

      {/* Validation result */}
      {validationResult && (
        <>
          <div className="mt-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-[#1c3951]">Validation result</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {validationResult.passed
                    ? "✓ All rules passed — the response conforms to the contract."
                    : `✗ ${validationResult.summary.failed} rule${validationResult.summary.failed !== 1 ? "s" : ""} failed.`}
                  {validationResult.summary.warnings > 0 && ` · ${validationResult.summary.warnings} warning${validationResult.summary.warnings !== 1 ? "s" : ""}.`}
                </p>
              </div>
              <button onClick={onClearResult} className="text-xs text-slate-400 hover:text-slate-600">Dismiss</button>
            </div>

            {/* Summary badges */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { label: "Rules checked", value: validationResult.summary.total, color: "text-slate-700" },
                { label: "Passed", value: validationResult.summary.passed, color: "text-emerald-600" },
                { label: "Failed", value: validationResult.summary.failed, color: "text-rose-600" },
                { label: "Warnings", value: validationResult.summary.warnings, color: "text-amber-600" },
              ].map(({ label, value, color }) => (
                <Card key={label} className="p-4 text-center">
                  <span className="text-[10px] font-bold text-slate-500">{label}</span>
                  <strong className={`mt-1 block text-2xl ${color}`}>{value}</strong>
                </Card>
              ))}
            </div>

            {/* Overall badge */}
            <div className={`mt-4 flex items-center gap-3 rounded-xl border px-5 py-4 ${validationResult.passed ? "border-emerald-200 bg-emerald-50" : "border-rose-200 bg-rose-50"}`}>
              <span className={`text-2xl ${validationResult.passed ? "text-emerald-600" : "text-rose-600"}`}>{validationResult.passed ? "✓" : "✗"}</span>
              <div>
                <strong className={`block text-sm ${validationResult.passed ? "text-emerald-800" : "text-rose-800"}`}>
                  Contract {validationResult.passed ? "PASSED" : "FAILED"}
                </strong>
                <span className="text-xs text-slate-500">
                  {validationResult.passed
                    ? "The response satisfies all configured validation rules."
                    : `${validationResult.summary.failed} error${validationResult.summary.failed !== 1 ? "s" : ""} must be resolved.`}
                </span>
              </div>
            </div>
          </div>

          {/* Issues table */}
          {validationResult.issues.length > 0 && (
            <Card className="mt-5 overflow-hidden">
              <div className="border-b border-slate-100 px-5 py-4">
                <h3 className="font-bold text-[#1c3951]">Validation issues</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] text-slate-400">
                    <tr>
                      <th className="px-5 py-3">SEVERITY</th>
                      <th className="px-5 py-3">PATH</th>
                      <th className="px-5 py-3">EXPECTED</th>
                      <th className="px-5 py-3">ACTUAL</th>
                      <th className="px-5 py-3">EXPLANATION</th>
                    </tr>
                  </thead>
                  <tbody>
                    {validationResult.issues.map((issue, i) => (
                      <tr key={`${issue.path}-${issue.rule}-${i}`} className="border-t border-slate-100">
                        <td className="px-5 py-3">
                          <span className={`rounded px-2 py-1 text-[10px] font-bold uppercase ${SEVERITY_STYLES[issue.severity] || "bg-slate-100 text-slate-600"}`}>{issue.severity}</span>
                        </td>
                        <td className="px-5 py-3"><code className="rounded bg-teal-50 px-1.5 py-1 text-teal-700">{issue.path}</code></td>
                        <td className="max-w-40 px-5 py-3 text-slate-500 truncate">{issue.expected}</td>
                        <td className="max-w-40 px-5 py-3 text-slate-500 truncate">{issue.actual}</td>
                        <td className="px-5 py-3 text-slate-600">{issue.explanation}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {validationResult.issues.length === 0 && (
            <Card className="mt-5">
              <Empty title="No issues found" text="The response satisfies all configured validation rules." />
            </Card>
          )}
        </>
      )}
    </div>
  );
}
export default App;
