import { Card } from "../../../components/ui/Card";

const PERFORMANCE_COLORS = [
  "#0f9b8e",
  "#0284c7",
  "#d97706",
  "#7c3aed",
  "#e11d48",
  "#4f46e5",
];

export function PerformanceChart({ measurements }) {
  if (!measurements.length) {
    return (
      <Card className="mt-6 p-8 text-center">
        <h2 className="font-bold text-[#1c3951]">
          No HTTP response measurements to chart
        </h2>
        <p className="mt-2 text-sm text-slate-500">
          The selected history has no records with both an HTTP status and a
          measured response time.
        </p>
      </Card>
    );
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
  const maxLatency = Math.max(
    1,
    ...measurements.map((item) => item.responseTimeMs),
  );
  const identity = (item) =>
    item.contractId ||
    `${item.contractName || "Unknown contract"} · ${item.url || "No URL"}`;
  const ids = [...new Set(measurements.map(identity))];
  const x = (time) =>
    left + ((time - minTime) / Math.max(1, maxTime - minTime)) * plotWidth;
  const y = (value) =>
    top + plotHeight - (value / maxLatency) * plotHeight;

  return (
    <Card className="mt-6 overflow-hidden">
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 className="font-bold text-[#1c3951]">Response time history</h2>
        <p className="mt-1 text-xs text-slate-500">
          Each point is a persisted HTTP response measurement, colored by
          contract.
        </p>
      </div>
      <div className="overflow-x-auto px-3 py-4 sm:px-5">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Historical HTTP response times by contract and timestamp"
          className="h-64 min-w-[680px] w-full"
        >
          {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
            const value = maxLatency * fraction;
            const lineY = y(value);
            return (
              <g key={fraction}>
                <line
                  x1={left}
                  x2={width - right}
                  y1={lineY}
                  y2={lineY}
                  stroke="#e2e8f0"
                  strokeDasharray="3 4"
                />
                <text
                  x={left - 10}
                  y={lineY + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="#94a3b8"
                >
                  {Math.round(value)} ms
                </text>
              </g>
            );
          })}
          <line
            x1={left}
            x2={width - right}
            y1={top + plotHeight}
            y2={top + plotHeight}
            stroke="#cbd5e1"
          />
          <text x={left} y={height - 12} fontSize="10" fill="#94a3b8">
            {new Date(minTime).toLocaleString()}
          </text>
          <text
            x={width - right}
            y={height - 12}
            textAnchor="end"
            fontSize="10"
            fill="#94a3b8"
          >
            {new Date(maxTime).toLocaleString()}
          </text>
          {measurements.map((item, index) => {
            const contractIndex = ids.indexOf(identity(item));
            const pointX = x(Date.parse(item.timestamp));
            const pointY = y(item.responseTimeMs);
            return (
              <circle
                key={`${item.contractId}-${item.timestamp}-${index}`}
                cx={pointX}
                cy={pointY}
                r="4.5"
                fill={
                  PERFORMANCE_COLORS[contractIndex % PERFORMANCE_COLORS.length]
                }
                stroke="white"
                strokeWidth="1.5"
              >
                <title>{`${item.contractName || "Contract"} (${item.contractId || "ID unavailable"}) · ${item.responseTimeMs} ms · ${new Date(item.timestamp).toLocaleString()} · HTTP ${item.httpStatus}`}</title>
              </circle>
            );
          })}
        </svg>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-100 px-5 py-3">
        {ids.map((id, index) => {
          const sample = measurements.find((item) => identity(item) === id);
          return (
            <span
              key={id}
              className="flex min-w-0 items-center gap-2 text-[11px] text-slate-500"
            >
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{
                  backgroundColor:
                    PERFORMANCE_COLORS[index % PERFORMANCE_COLORS.length],
                }}
              />
              <span className="max-w-72 truncate">
                {sample?.contractName
                  ? `${sample.contractName} · ${sample.contractId || "ID unavailable"}`
                  : sample?.contractId || "Unknown contract"}
              </span>
            </span>
          );
        })}
      </div>
    </Card>
  );
}
