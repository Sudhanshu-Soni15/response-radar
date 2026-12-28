import { useState } from "react";
import { ActivityItem } from "../../components/ui/ActivityItem";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/ui/EmptyState";
import { ConfirmClearModal } from "../../components/ui/Modal";
import { PageHeader } from "../../components/ui/PageHeader";
import { clearAtlasComparisons } from "./api";
import { CheckRunsSection } from "./components/CheckRunsSection";

export function HistoryPage({
  history,
  storage,
  database,
  onView,
  onHistoryCleared,
  onClearError,
}) {
  const [confirmClear, setConfirmClear] = useState(false);

  const handleConfirmClear = async () => {
    if (storage === "MongoDB Atlas") {
      try {
        await clearAtlasComparisons();
        onHistoryCleared();
      } catch {
        onClearError(
          "Atlas history could not be cleared. No local records were removed.",
        );
      }
    } else {
      onHistoryCleared();
    }
    setConfirmClear(false);
  };

  return (
    <>
      <PageHeader
        eyebrow="SAVED COMPARISONS"
        title="Comparison history"
        text={`Records are currently stored in ${storage}.`}
        action={
          history.length ? (
            <Button danger onClick={() => setConfirmClear(true)}>
              Clear history
            </Button>
          ) : null
        }
      />
      {history.length ? (
        <Card className="overflow-hidden">
          <div className="divide-y divide-slate-100">
            {history.map((item) => (
              <ActivityItem key={item.id} item={item} onView={onView} />
            ))}
          </div>
        </Card>
      ) : (
        <Card>
          <EmptyState
            title="No saved comparisons"
            text="Successful comparisons will appear here."
          />
        </Card>
      )}
      <CheckRunsSection database={database} />
      {confirmClear && (
        <ConfirmClearModal
          onCancel={() => setConfirmClear(false)}
          onConfirm={handleConfirmClear}
          storage={storage}
        />
      )}
    </>
  );
}
