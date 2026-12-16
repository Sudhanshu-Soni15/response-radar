import { useState } from "react";
import { Button } from "../../../components/ui/Button";
import { Modal } from "../../../components/ui/Modal";

export function SuiteFormModal({ contracts, initial, onSave, onClose }) {
  const [name, setName] = useState(initial?.name || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [selected, setSelected] = useState(initial?.contractIds || []);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const toggle = (id) =>
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  const handleSave = async () => {
    if (!name.trim()) {
      setErr("Suite name is required.");
      return;
    }
    setSaving(true);
    setErr("");
    try {
      await onSave({
        name: name.trim(),
        description: description.trim(),
        contractIds: selected,
      });
    } catch (e) {
      setErr(e.message || "Could not save suite.");
      setSaving(false);
    }
  };

  return (
    <Modal
      title={initial ? "Edit suite" : "Create test suite"}
      onClose={onClose}
    >
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-500">
            Suite name <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={140}
            className="block w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-teal-400"
            placeholder="e.g. User Service Regression"
            autoFocus
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-500">
            Description{" "}
            <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={500}
            rows={2}
            className="block w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-teal-400"
            placeholder="What does this suite test?"
          />
        </div>
        <div>
          <label className="mb-2 block text-xs font-bold text-slate-500">
            Endpoints ({selected.length} selected)
          </label>
          {contracts.length === 0 ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-xs text-amber-700">
              No saved contracts found. Go to Live API to fetch an endpoint and
              save it as a baseline first.
            </p>
          ) : (
            <div className="max-h-52 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
              {contracts.map((c) => (
                <label
                  key={c.id}
                  className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(c.id)}
                    onChange={() => toggle(c.id)}
                    className="mt-0.5 accent-teal-600"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-700">
                      {c.name}
                    </p>
                    <p className="truncate text-[10px] text-slate-400">
                      {c.url}
                    </p>
                  </div>
                </label>
              ))}
            </div>
          )}
        </div>
        {err && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {err}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose}>Cancel</Button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="rounded-lg bg-gradient-to-r from-teal-600 to-sky-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
          >
            {saving ? "Saving…" : initial ? "Save changes" : "Create suite"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
