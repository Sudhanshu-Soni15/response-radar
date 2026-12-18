import { DashboardEmptyState } from "./components/DashboardEmptyState";
import { DashboardHeader } from "./components/DashboardHeader";
import { DashboardMetrics } from "./components/DashboardMetrics";
import { DashboardSystemStatus } from "./components/DashboardSystemStatus";
import { RecentActivityTable } from "./components/RecentActivityTable";

export function DashboardPage({
  stats,
  history,
  storage,
  connection,
  database,
  onCompare,
  onLiveApi,
  onView,
}) {
  return (
    <div className="space-y-6">
      <DashboardHeader onCompare={onCompare} onLiveApi={onLiveApi} />
      <DashboardMetrics stats={stats} />
      {history.length ? (
        <RecentActivityTable history={history} onView={onView} />
      ) : (
        <DashboardEmptyState onCompare={onCompare} />
      )}
      <DashboardSystemStatus
        connection={connection}
        database={database}
        storage={storage}
      />
    </div>
  );
}
