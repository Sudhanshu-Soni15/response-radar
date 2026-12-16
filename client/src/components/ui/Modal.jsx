import { Button } from "./Button";

export function Modal({ title, children, onClose }) {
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

export function HelpModal({ onClose }) {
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

export function ConfirmClearModal({ onCancel, onConfirm, storage }) {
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
