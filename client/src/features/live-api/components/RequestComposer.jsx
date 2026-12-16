import { Card } from "../../../components/ui/Card";

export function RequestComposer({
  endpointName,
  onEndpointNameChange,
  url,
  onUrlChange,
  loading,
  liveError,
  onSend,
}) {
  return (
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
          onChange={(e) => onEndpointNameChange(e.target.value)}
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
            onChange={(e) => onUrlChange(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onSend()}
            placeholder="https://api.example.com/endpoint"
            className="block w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-sm text-slate-700 outline-none transition focus:border-teal-400"
          />
        </div>
        <div className="flex items-end">
          <button
            onClick={onSend}
            disabled={loading}
            className="whitespace-nowrap rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:shadow-md disabled:opacity-60"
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
  );
}
