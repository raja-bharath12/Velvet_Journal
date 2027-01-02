import React, { useEffect, useRef } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  warning?: string | null;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  message,
  warning,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  busy = false,
  onCancel,
  onConfirm,
}) => {
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    // Focus Cancel by default so accidental Enter presses never confirm destructive actions
    cancelBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 220 }}
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        className="modal-card confirm-modal-card"
        style={{ maxWidth: 400 }}
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        aria-describedby="confirm-modal-desc"
      >
        <div className="confirm-modal-head">
          <span className={`confirm-modal-icon ${danger ? 'danger' : ''}`} aria-hidden="true">
            {danger ? <Trash2 size={20} /> : <AlertTriangle size={20} />}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="confirm-modal-title" style={{ margin: 0, fontSize: 17 }}>
              {title}
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 28, height: 28 }}
            disabled={busy}
            onClick={onCancel}
            aria-label="Close dialog"
          >
            <X size={16} />
          </button>
        </div>

        <p id="confirm-modal-desc" className="settings-desc" style={{ margin: 0, lineHeight: 1.55 }}>
          {message}
        </p>

        {warning && (
          <div className="confirm-modal-warning">
            <AlertTriangle size={14} style={{ flexShrink: 0 }} />
            <span>{warning}</span>
          </div>
        )}

        <div className="confirm-modal-actions">
          <button
            ref={cancelBtnRef}
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${danger ? 'btn-danger-solid' : 'btn-primary'}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
