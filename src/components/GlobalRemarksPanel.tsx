import React, { useMemo, useState } from 'react';
import {
  Camera,
  FileDown,
  FileText,
  LocateFixed,
  MapPin,
  Mic,
  Plus,
  Search,
  StickyNote,
  Video
} from 'lucide-react';
import {
  Annotation,
  AnnotationCategory,
  AnnotationStatus,
  Language,
  MediaAttachment,
  PdfDocument
} from '../types';
import { translations } from '../i18n/translations';

interface GlobalRemarksPanelProps {
  annotations: Annotation[];
  documents: PdfDocument[];
  mediaList: MediaAttachment[];
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  onLocateAnnotation: (annotation: Annotation) => void;
  onOpenAnnotation: (annotation: Annotation) => void;
  onCreateProjectNote: () => void;
  onExportProjectReport: () => void;
  isExportingReport: boolean;
  lang: Language;
}

export const GlobalRemarksPanel: React.FC<GlobalRemarksPanelProps> = ({
  annotations,
  documents,
  mediaList,
  searchQuery,
  onSearchQueryChange,
  onLocateAnnotation,
  onOpenAnnotation,
  onCreateProjectNote,
  onExportProjectReport,
  isExportingReport,
  lang
}) => {
  const t = translations[lang];
  const locale = lang === 'he' ? 'he-IL' : lang === 'ru' ? 'ru-RU' : 'en-GB';

  const [statusFilter, setStatusFilter] = useState<AnnotationStatus | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<AnnotationCategory | 'all'>('all');
  const [onlyWithMedia, setOnlyWithMedia] = useState<boolean>(false);

  const docById = useMemo(() => {
    const m = new Map<string, PdfDocument>();
    for (const d of documents) m.set(d.id, d);
    return m;
  }, [documents]);

  const mediaByAnn = useMemo(() => {
    const m = new Map<string, MediaAttachment[]>();
    for (const item of mediaList) {
      const arr = m.get(item.annotationId) || [];
      arr.push(item);
      m.set(item.annotationId, arr);
    }
    return m;
  }, [mediaList]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const ann of annotations) {
      if (ann.category && ann.category.trim()) {
        set.add(ann.category.trim());
      }
    }
    return Array.from(set).sort();
  }, [annotations]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...annotations]
      .filter((ann) => {
        if (statusFilter !== 'all' && ann.status !== statusFilter) return false;
        if (categoryFilter !== 'all' && ann.category !== categoryFilter) return false;
        const mList = mediaByAnn.get(ann.id) || [];
        if (onlyWithMedia && mList.length === 0) return false;

        if (q) {
          const doc = ann.documentId ? docById.get(ann.documentId) : undefined;
          const haystack = [
            `#${ann.pinNumber}`,
            ann.text,
            ann.location || '',
            doc?.name || '',
            doc?.sheetCode || t.projectNoteTag,
            ann.category || '',
            t.statuses[ann.status]
          ]
            .join(' ')
            .toLowerCase();
          return q.split(/\s+/).every((tok) => haystack.includes(tok));
        }
        return true;
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [annotations, statusFilter, categoryFilter, onlyWithMedia, searchQuery, docById, mediaByAnn, t]);

  return (
    <section className="remarks-register-section">
      <div className="remarks-filter-bar">
        <div className="remarks-top-search-row">
          <div className="global-search-input-wrap">
            <Search size={17} />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
            />
          </div>

          <button
            type="button"
            className="btn-primary"
            onClick={onCreateProjectNote}
          >
            <Plus size={16} />
            <span>{t.addProjectNoteBtn}</span>
          </button>
        </div>

        <div className="filter-chips-row">
          <select
            className="field-select compact"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as AnnotationStatus | 'all')}
          >
            <option value="all">{t.filterAll}</option>
            <option value="open">{t.statuses.open}</option>
            <option value="in_progress">{t.statuses.in_progress}</option>
            <option value="resolved">{t.statuses.resolved}</option>
          </select>

          {availableCategories.length > 0 && (
            <select
              className="field-select compact"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as AnnotationCategory | 'all')}
            >
              <option value="all">{t.categoryLabel}: —</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          )}

          <label className="checkbox-pill">
            <input
              type="checkbox"
              checked={onlyWithMedia}
              onChange={(e) => setOnlyWithMedia(e.target.checked)}
            />
            <span>{t.withMediaOnly}</span>
          </label>

          {annotations.length > 0 && (
            <button
              type="button"
              className="btn-secondary-compact"
              style={{ marginInlineStart: 'auto' }}
              disabled={isExportingReport}
              onClick={onExportProjectReport}
            >
              <FileDown size={15} />
              <span>{isExportingReport ? t.generatingReport : t.exportReport}</span>
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-register-box">{t.noMatchingRemarks}</div>
      ) : (
        <div className="remarks-table-list">
          {filtered.map((ann) => {
            const isProjectNote = !ann.documentId;
            const doc = ann.documentId ? docById.get(ann.documentId) : undefined;
            const items = mediaByAnn.get(ann.id) || [];
            const photos = items.filter((m) => m.type === 'photo').length;
            const videos = items.filter((m) => m.type === 'video').length;
            const audios = items.filter((m) => m.type === 'audio').length;

            return (
              <article
                key={ann.id}
                className="remark-row-item is-clickable-row"
                onClick={() => onOpenAnnotation(ann)}
              >
                <div className="remark-row-pin">
                  <span className={`pin-pill status-${ann.status}`}>#{ann.pinNumber}</span>
                </div>

                <div className="remark-row-main">
                  <div className="remark-row-meta">
                    {isProjectNote ? (
                      <span className="project-note-tag">
                        <StickyNote size={12} />
                        <span>{t.projectNoteTag}</span>
                      </span>
                    ) : (
                      <span className="sheet-tag mono-text">
                        {doc ? doc.sheetCode : 'PDF'} ({t.pageOf} {ann.pageNumber})
                      </span>
                    )}
                    {isProjectNote && ann.location && (
                      <span className="location-badge-tag">
                        <MapPin size={12} />
                        <span>{ann.location}</span>
                      </span>
                    )}
                    {ann.category && <span className="category-tag">{ann.category}</span>}
                    <span className="mono-text muted-time">
                      {new Date(ann.createdAt).toLocaleString(locale)}
                    </span>
                  </div>
                  <p className="remark-row-text">{ann.text || '—'}</p>

                  {(photos > 0 || videos > 0 || audios > 0) && (
                    <div className="remark-media-badges">
                      {photos > 0 && (
                        <span className="media-mini-badge">
                          <Camera size={12} /> {photos}
                        </span>
                      )}
                      {videos > 0 && (
                        <span className="media-mini-badge">
                          <Video size={12} /> {videos}
                        </span>
                      )}
                      {audios > 0 && (
                        <span className="media-mini-badge">
                          <Mic size={12} /> {audios}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div
                  className="remark-row-action"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isProjectNote) {
                      onOpenAnnotation(ann);
                    } else {
                      onLocateAnnotation(ann);
                    }
                  }}
                >
                  <button type="button" className="btn-locate-pin">
                    {isProjectNote ? <FileText size={15} /> : <LocateFixed size={15} />}
                    <span>{isProjectNote ? t.openNoteCardBtn : t.jumpToPin}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
