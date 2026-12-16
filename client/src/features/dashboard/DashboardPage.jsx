import { ActivityItem } from "../../components/ui/ActivityItem";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/ui/EmptyState";
import { PageHeader } from "../../components/ui/PageHeader";
import { Stat } from "../../components/ui/Stat";

export function DashboardPage({ stats, history, storage, onCompare, onView }) {
  return (
    <>
      <PageHeader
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
              <ActivityItem key={item.id} item={item} onView={onView} />
            ))}
          </div>
        ) : (
          <EmptyState
            title="No comparisons saved yet"
            text="Compare two responses to create a saved history record."
            action={<Button onClick={onCompare}>Start a comparison</Button>}
          />
        )}
      </Card>
    </>
  );
}
