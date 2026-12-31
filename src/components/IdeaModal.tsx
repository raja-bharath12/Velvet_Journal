import React, { useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { api } from '../api';

interface IdeaModalProps {
  open: boolean;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const IdeaModal: React.FC<IdeaModalProps> = ({ open, onClose, onNotify }) => {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleSave = async () => {
    const trimmed = message.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await api.createIdea({ message: trimmed, category: 'idea' });
      setMessage('');
      onNotify('Idea saved locally. Thank you for sharing!');
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save idea', true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Lightbulb size={20} style={{ color: 'var(--accent)' }} />
          <h2>Suggest an idea</h2>
        </div>
        <p className="settings-desc">
          Share a feature request or note. Ideas are stored directly in your local diary database.
        </p>
        <textarea
          className="pd-textarea"
          placeholder="Describe your idea… (Ctrl+Enter to send)"
          autoFocus
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') void handleSave();
            if (e.key === 'Escape') onClose();
          }}
        />
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!message.trim() || busy}
            onClick={() => void handleSave()}
          >
            Send idea
          </button>
        </div>
      </div>
    </div>
  );
};
