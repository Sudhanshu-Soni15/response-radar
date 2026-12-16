import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { PageHeader } from "../../components/ui/PageHeader";
import { API_URL } from "../../services/apiClient";

function Info({ label, value }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <dt className="text-[10px] font-bold text-slate-400">{label}</dt>
      <dd className="mt-1 text-xs font-medium text-slate-700">{value}</dd>
    </div>
  );
}

export function SettingsPage({ connection, database, storage, onCheck }) {
  return (
    <>
      <PageHeader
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
