import React, { useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Globe,
  Lightbulb,
  Menu,
  Plus,
  Search,
  Settings as SettingsIcon,
  SlidersHorizontal,
  Star,
  Tag as TagIcon,
  Trash2,
  X,
} from 'lucide-react';
import { t } from '../constants';
import type { ActiveView, Settings, Tag } from '../types';

interface SidebarProps {
  activeView: ActiveView;
  selectedTagId: string | null;
  favoriteCount?: number;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectView: (view: ActiveView, tagId?: string | null) => void;
  tags: Tag[];
  settings: Settings;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenCreateTag: () => void;
  onOpenIdea: () => void;
  onOpenSettings: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  selectedTagId,
  favoriteCount = 0,
  searchQuery,
  onSearchChange,
  onSelectView,
  tags,
  settings,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onOpenCreateTag,
  onOpenIdea,
  onOpenSettings,
}) => {
  const [tagsExpanded, setTagsExpanded] = useState(true);
  const lang = settings.language;

  const pickView = (view: ActiveView, tagId: string | null = null) => {
    onSelectView(view, tagId);
    onCloseMobile();
  };

  return (
    <>
      <div
        className={`sidebar-backdrop ${mobileOpen ? 'visible' : ''}`}
        onClick={onCloseMobile}
      />
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
        <button
          type="button"
          className="icon-btn sidebar-hamburger"
          onClick={() => {
            if (window.innerWidth <= 720) onCloseMobile();
            else onToggleCollapse();
          }}
          aria-label={mobileOpen ? 'Close menu' : 'Toggle sidebar'}
          title={mobileOpen ? 'Close menu' : 'Toggle navigation'}
        >
          {mobileOpen ? <X size={18} /> : <Menu size={18} />}
        </button>

        {!collapsed && (
          <div className="sidebar-search">
            <Search size={14} />
            <input
              type="search"
              name="vj_search_query"
              autoComplete="off"
              aria-autocomplete="none"
              data-lpignore="true"
              data-1p-ignore="true"
              placeholder={t(lang, 'search')}
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="sidebar-search-clear"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>
        )}

        <nav className="sidebar-nav">
          <button
            type="button"
            className={`nav-item ${activeView === 'entries' ? 'active' : ''}`}
            onClick={() => pickView('entries')}
            title={t(lang, 'entries')}
          >
            <SlidersHorizontal size={17} />
            {!collapsed && <span className="nav-item-label">{t(lang, 'entries')}</span>}
          </button>

          <button
            type="button"
            className={`nav-item ${activeView === 'calendar' ? 'active' : ''}`}
            onClick={() => pickView('calendar')}
            title={t(lang, 'calendar')}
          >
            <Calendar size={17} />
            {!collapsed && <span className="nav-item-label">{t(lang, 'calendar')}</span>}
          </button>

          <button
            type="button"
            className={`nav-item ${activeView === 'explore' ? 'active' : ''}`}
            onClick={() => pickView('explore')}
            title={t(lang, 'explore')}
          >
            <Globe size={17} />
            {!collapsed && <span className="nav-item-label">{t(lang, 'explore')}</span>}
          </button>

          <button
            type="button"
            className={`nav-item ${activeView === 'favorites' ? 'active' : ''}`}
            onClick={() => pickView('favorites')}
            title={t(lang, 'favorites')}
          >
            <Star
              size={17}
              fill={activeView === 'favorites' ? '#f59e0b' : 'none'}
              style={activeView === 'favorites' ? { color: '#f59e0b' } : undefined}
            />
            {!collapsed && (
              <>
                <span className="nav-item-label">{t(lang, 'favorites')}</span>
                {favoriteCount > 0 && <span className="nav-count">{favoriteCount}</span>}
              </>
            )}
          </button>

          {settings.showTags && (
            <>
              <button
                type="button"
                className={`nav-item ${activeView === 'tag' && !tagsExpanded ? 'active' : ''}`}
                onClick={() => {
                  if (collapsed) {
                    onToggleCollapse();
                    setTagsExpanded(true);
                  } else {
                    setTagsExpanded((v) => !v);
                  }
                }}
                title={t(lang, 'tags')}
              >
                <TagIcon size={17} />
                {!collapsed && (
                  <>
                    <span className="nav-item-label">{t(lang, 'tags')}</span>
                    {tagsExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </>
                )}
              </button>

              {!collapsed && tagsExpanded && (
                <div className="nav-sublist">
                  {tags.map((tag) => (
                    <button
                      key={tag.id}
                      type="button"
                      className={`nav-item nav-tag-item ${
                        activeView === 'tag' && selectedTagId === tag.id ? 'active' : ''
                      }`}
                      onClick={() => pickView('tag', tag.id)}
                    >
                      <span className="nav-tag-dot" style={{ background: tag.color }} />
                      <span className="nav-item-label">{tag.name}</span>
                      {typeof tag.entryCount === 'number' && tag.entryCount > 0 && (
                        <span className="nav-count">{tag.entryCount}</span>
                      )}
                    </button>
                  ))}
                  <button type="button" className="nav-create-tag" onClick={onOpenCreateTag}>
                    <Plus size={15} />
                    <span>{t(lang, 'createTag')}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className={`nav-item ${activeView === 'deleted' ? 'active' : ''}`}
            onClick={() => pickView('deleted')}
            title={t(lang, 'deleted')}
          >
            <Trash2 size={17} />
            {!collapsed && <span className="nav-item-label">{t(lang, 'deleted')}</span>}
          </button>

          <button
            type="button"
            className="nav-item"
            onClick={() => {
              onOpenIdea();
              onCloseMobile();
            }}
            title={t(lang, 'suggestIdea')}
          >
            <Lightbulb size={17} />
            {!collapsed && <span className="nav-item-label">{t(lang, 'suggestIdea')}</span>}
          </button>

          <button
            type="button"
            className="nav-item"
            onClick={() => {
              onOpenSettings();
              onCloseMobile();
            }}
            title={t(lang, 'settings')}
          >
            <SettingsIcon size={17} />
            {!collapsed && <span className="nav-item-label">{t(lang, 'settings')}</span>}
          </button>
        </div>
      </aside>
    </>
  );
};
