import React, { useEffect, useState } from 'react';
import { TAG_COLORS } from '../constants';
import type { Tag } from '../types';

interface TagModalProps {
  open: boolean;
  editingTag?: Tag | null;
  onClose: () => void;
  onSave: (payload: { name: string; color: string }, id?: string) => Promise<void>;
}

export const TagModal: React.FC<TagModalProps> = ({ open, editingTag, onClose, onSave }) => {
  const [name, setName] = useState('');
  const [color, setColor] = useState(TAG_COLORS[0]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setName(editingTag?.name || '');
      setColor(editingTag?.color || TAG_COLORS[0]);
      setError('');
      setBusy(false);
    }
  }, [open, editingTag]);

  if (!open) return null;

  const handleConfirm = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    setError('');
    try {
      await onSave({ name: trimmed, color }, editingTag?.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save tag');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <h2>{editingTag ? 'Edit tag' : 'Add tag'}</h2>
        <input
          type="text"
          className="pd-input"
          placeholder="Name"
          autoFocus
          maxLength={48}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleConfirm();
            if (e.key === 'Escape') onClose();
          }}
        />
        <div className="tag-color-grid">
          {TAG_COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              className={`tag-color-swatch ${color === hex ? 'active' : ''}`}
              style={{ background: hex }}
              onClick={() => setColor(hex)}
              aria-label={`Select color ${hex}`}
            >
              Aa
            </button>
          ))}
        </div>
        {error && <p className="error-text">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!name.trim() || busy}
            onClick={handleConfirm}
          >
            {editingTag ? 'Save' : 'Create'}
          </button>
        </div>
      </div>
    </div>
  );
};
