import React from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { t } from '../constants';
import type { GalleryImage, Settings } from '../types';

interface GalleryViewProps {
  images: GalleryImage[];
  settings: Settings;
  onPreviewImage: (url: string) => void;
  onOpenEntry: (entryId: string) => void;
}

export const GalleryView: React.FC<GalleryViewProps> = ({
  images,
  settings,
  onPreviewImage,
  onOpenEntry,
}) => {
  const lang = settings.language;
  return (
    <div className="main-surface">
      <div className="main-header">
        <div className="main-header-left">
          <h1>{t(lang, 'gallery')}</h1>
          {images.length > 0 && (
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              {images.length} photo{images.length === 1 ? '' : 's'}
            </span>
          )}
        </div>
      </div>

      {images.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <ImageIcon size={48} strokeWidth={1.6} />
          </div>
          <h2>{t(lang, 'noImages')}</h2>
          <p>{t(lang, 'noImagesDesc')}</p>
        </div>
      ) : (
        <div className="gallery-scroll">
          <div className="gallery-grid">
            {images.map((img) => (
              <button
                key={img.id}
                type="button"
                className="gallery-tile"
                onClick={() => onPreviewImage(img.url)}
                onDoubleClick={() => onOpenEntry(img.entryId)}
                title="Click to preview • Double-click to open entry"
              >
                <img src={img.url} alt={img.originalName} loading="lazy" />
                <div className="gallery-tile-overlay">
                  <div className="gallery-tile-title">{img.entryTitle || img.originalName}</div>
                  <div className="gallery-tile-date">{img.entryDate.slice(0, 10)}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
