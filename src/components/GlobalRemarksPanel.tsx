import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ExternalLink,
  FileDown,
  FileText,
  Layers,
  List,
  LocateFixed,
  MapPin,
  Mic,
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
import { composeLocationLabel, formatAxesLabel } from '../services/locationParser';

interface GlobalRemarksPanelProps {
  projectId: string;
  annotations: Annotation[];
  documents: PdfDocument[];
  mediaList: MediaAttachment[];
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  onLocateAnnotation: (annotation: Annotation) => void;
  onOpenAnnotation: (annotation: Annotation) => void;
  onQuickStatusChange?: (annotationId: string, nextStatus: AnnotationStatus) => void;
  onExportProjectReport: (filteredAnnotations: Annotation[], filterSummary?: string) => void;
  isExportingReport: boolean;
  lang: Language;
}

export const GlobalRemarksPanel: React.FC<GlobalRemarksPanelProps> = ({
  projectId,
  annotations,
  documents,
  mediaList,
  searchQuery,
  onSearchQueryChange,
  onLocateAnnotation,
  onOpenAnnotation,
  onQuickStatusChange,
  onExportProjectReport,
  isExportingReport,
  lang
}) => {
  const t = translations[lang];
  const locale = lang === 'he' ? 'he-IL' : lang === 'ru' ? 'ru-RU' : 'en-GB';

  const [statusFilter, setStatusFilter] = useState<AnnotationStatus | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<AnnotationCategory | 'all'>('all');
  const [onlyWithMedia, setOnlyWithMedia] = useState<boolean>(false);

  const docById = useMemo(() => {
    const m = new Map<string, PdfDocument>();
    for (const d of documents) m.set(d.id, d);
    return m;
  }, [documents]);

  const getEffectiveLevel = (ann: Annotation): string => {
    if (ann.level && ann.level.trim()) return ann.level.trim();
    if (ann.documentId) {
      const d = docById.get(ann.documentId);
      if (d?.level && d.level.trim()) return d.level.trim();
    }
    return '';
  };

  const getDisplayLocation = (ann: Annotation): string => {
    const effLevel = getEffectiveLevel(ann);
    const axes = ann.axes || formatAxesLabel(ann.axisLetter, ann.axisNumber);
    if (ann.room || effLevel || axes) {
      return composeLocationLabel({
        room: ann.room,
        level: effLevel,
        axes
      });
    }
    return (ann.location || '').trim();
  };

  const mediaByAnn = useMemo(() => {
    const m = new Map<string, MediaAttachment[]>();
    for (const item of mediaList) {
      const arr = m.get(item.annotationId) || [];
      arr.push(item);
      m.set(item.annotationId, arr);
    }
    return m;
  }, [mediaList]);

  const inlineMediaUrls = useMemo(() => {
    const m = new Map<string, string>();
    for (const item of mediaList) {
      if (item.type === 'photo' || item.type === 'audio') {
        m.set(item.id, URL.createObjectURL(item.blob));
      }
    }
    return m;
  }, [mediaList]);

  useEffect(() => {
    return () => {
      for (const url of inlineMediaUrls.values()) {
        URL.revokeObjectURL(url);
      }
    };
  }, [inlineMediaUrls]);

  const statusCounts = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let resolved = 0;
    for (const ann of annotations) {
      if (ann.status === 'open') open++;
      else if (ann.status === 'in_progress') inProgress++;
      else if (ann.status === 'resolved') resolved++;
    }
    return { total: annotations.length, open, inProgress, resolved };
  }, [annotations]);

  const availableLevels = useMemo(() => {
    const set = new Set<string>();
    for (const d of documents) {
      if (d.level && d.level.trim()) set.add(d.level.trim());
    }
    for (const ann of annotations) {
      const lvl = getEffectiveLevel(ann);
      if (lvl) set.add(lvl);
    }
    return Array.from(set).sort();
  }, [annotations, documents, docById]);

  const availableLocations = useMemo(() => {
    const set = new Set<string>();
    for (const ann of annotations) {
      const loc = getDisplayLocation(ann);
      if (loc) set.add(loc);
    }
    return Array.from(set).sort();
  }, [annotations, docById]);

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
        if (sourceFilter === '__project_notes__' && ann.documentId) return false;
        if (
          sourceFilter !== 'all' &&
          sourceFilter !== '__project_notes__' &&
          ann.documentId !== sourceFilter
        ) {
          return false;
        }
        const effLevel = getEffectiveLevel(ann);
        if (levelFilter !== 'all' && effLevel !== levelFilter) {
          return false;
        }
        const dispLoc = getDisplayLocation(ann);
        if (locationFilter !== 'all' && dispLoc !== locationFilter) {
          return false;
        }
        if (categoryFilter !== 'all' && ann.category !== categoryFilter) return false;
        const mList = mediaByAnn.get(ann.id) || [];
        if (onlyWithMedia && mList.length === 0) return false;

        if (q) {
          const doc = ann.documentId ? docById.get(ann.documentId) : undefined;
          const axes = ann.axes || formatAxesLabel(ann.axisLetter, ann.axisNumber);
          const haystack = [
            `#${ann.pinNumber}`,
            ann.text,
            dispLoc,
            ann.room || '',
            effLevel,
            axes,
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
  }, [
    annotations,
    statusFilter,
    sourceFilter,
    levelFilter,
    locationFilter,
    categoryFilter,
    onlyWithMedia,
    searchQuery,
    docById,
    mediaByAnn,
    t
  ]);

  const isFiltered =
    statusFilter !== 'all' ||
    sourceFilter !== 'all' ||
    levelFilter !== 'all' ||
    locationFilter !== 'all' ||
    categoryFilter !== 'all' ||
    onlyWithMedia ||
    searchQuery.trim().length > 0;

  const buildFilterSummary = (): string | undefined => {
    if (!isFiltered) return undefined;
    const parts: string[] = [];
    if (statusFilter !== 'all') parts.push(t.statuses[statusFilter]);
    if (sourceFilter === '__project_notes__') {
      parts.push(t.filterProjectNotesOnly);
    } else if (sourceFilter !== 'all') {
      const d = docById.get(sourceFilter);
      if (d) parts.push(`${d.sheetCode} — ${d.name}`);
    }
    if (levelFilter !== 'all') parts.push(`${t.levelLabel}: ${levelFilter}`);
    if (locationFilter !== 'all') parts.push(locationFilter);
    if (categoryFilter !== 'all') parts.push(categoryFilter);
    if (onlyWithMedia) parts.push(t.withMediaOnly);
    if (searchQuery.trim()) parts.push(`"${searchQuery.trim()}"`);
    return parts.join(' · ');
  };

  // For the "Список" HTML report button: defaults to open remarks unless user explicitly filtered to another status
  const htmlListTarget = useMemo(
    () =>
      statusFilter === 'all' ? filtered.filter((ann) => ann.status === 'open') : filtered,
    [filtered, statusFilter]
  );

  const listReportHref = useMemo(() => {
    const sp = new URLSearchParams();
    sp.set('view', 'list');
    sp.set('project', projectId);
    sp.set('lang', lang);
    sp.set('status', statusFilter === 'all' ? 'open' : statusFilter);
    if (sourceFilter !== 'all') sp.set('source', sourceFilter);
    if (levelFilter !== 'all') sp.set('level', levelFilter);
    if (locationFilter !== 'all') sp.set('loc', locationFilter);
    if (categoryFilter !== 'all') sp.set('cat', categoryFilter);
    if (onlyWithMedia) sp.set('media', '1');
    if (searchQuery.trim()) sp.set('q', searchQuery.trim());
    const base = typeof window !== 'undefined' ? window.location.pathname : './';
    return `${base}?${sp.toString()}`;
  }, [
    categoryFilter,
    lang,
    levelFilter,
    locationFilter,
    onlyWithMedia,
    projectId,
    searchQuery,
    sourceFilter,
    statusFilter
  ]);

  return (
    <section className="remarks-register-section">
      {annotations.length > 0 && (
        <div className="remarks-kpi-strip" role="group" aria-label={t.statusLabel}>
          <button
            type="button"
            className={`kpi-filter-btn ${statusFilter === 'all' ? 'is-active' : ''}`}
            onClick={() => setStatusFilter('all')}
          >
            <span>{t.summaryTotal}</span>
            <strong className="mono-text">{statusCounts.total}</strong>
          </button>
          <button
            type="button"
            className={`kpi-filter-btn is-open ${statusFilter === 'open' ? 'is-active' : ''}`}
            onClick={() => setStatusFilter(statusFilter === 'open' ? 'all' : 'open')}
          >
            <span className="kpi-dot is-open" aria-hidden="true" />
            <span>{t.statuses.open}</span>
            <strong className="mono-text">{statusCounts.open}</strong>
          </button>
          <button
            type="button"
            className={`kpi-filter-btn is-prog ${statusFilter === 'in_progress' ? 'is-active' : ''}`}
            onClick={() =>
              setStatusFilter(statusFilter === 'in_progress' ? 'all' : 'in_progress')
            }
          >
            <span className="kpi-dot is-prog" aria-hidden="true" />
            <span>{t.statuses.in_progress}</span>
            <strong className="mono-text">{statusCounts.inProgress}</strong>
          </button>
          <button
            type="button"
            className={`kpi-filter-btn is-res ${statusFilter === 'resolved' ? 'is-active' : ''}`}
            onClick={() => setStatusFilter(statusFilter === 'resolved' ? 'all' : 'resolved')}
          >
            <span className="kpi-dot is-res" aria-hidden="true" />
            <span>{t.statuses.resolved}</span>
            <strong className="mono-text">{statusCounts.resolved}</strong>
          </button>
        </div>
      )}

      <search className="remarks-filter-bar">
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

          {filtered.length > 0 && (
            <button
              type="button"
              className="btn-primary btn-export-slice"
              disabled={isExportingReport}
              onClick={() => onExportProjectReport(filtered, buildFilterSummary())}
            >
              <FileDown size={16} />
              <span>
                {isExportingReport
                  ? t.generatingReport
                  : isFiltered
                    ? `${t.exportFilteredReport} (${filtered.length})`
                    : `${t.exportReport} (${filtered.length})`}
              </span>
            </button>
          )}
        </div>

        <div className="filter-chips-row">
          <select
            className="field-select compact"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            aria-label={t.drawingsRegister}
          >
            <option value="all">{t.filterAllSources}</option>
            <option value="__project_notes__">{t.filterProjectNotesOnly}</option>
            {documents.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.sheetCode} — {doc.name}
                {doc.level ? ` (${doc.level})` : ''}
              </option>
            ))}
          </select>

          {availableLevels.length > 0 && (
            <select
              className="field-select compact"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              aria-label={t.levelLabel}
            >
              <option value="all">{t.filterAllLevels}</option>
              {availableLevels.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {t.levelLabel}: {lvl}
                </option>
              ))}
            </select>
          )}

          {availableLocations.length > 0 && (
            <select
              className="field-select compact"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              aria-label={t.noteLocationLabel}
            >
              <option value="all">{t.filterAllLocations}</option>
              {availableLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          )}

          {availableCategories.length > 1 && (
            <select
              className="field-select compact"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as AnnotationCategory | 'all')}
              aria-label={t.categoryLabel}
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

          {htmlListTarget.length > 0 && (
            <a
              className="btn-html-list-export"
              href={listReportHref}
              target="_blank"
              rel="noopener noreferrer"
            >
              <List size={15} />
              <span>
                {t.openListTab} ({htmlListTarget.length})
              </span>
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          )}
        </div>
      </search>

      {filtered.length === 0 ? (
        <div className="empty-register-box">{t.noMatchingRemarks}</div>
      ) : (
        <div className="remarks-table-list">
          {filtered.map((ann) => {
            const isProjectNote = !ann.documentId;
            const doc = ann.documentId ? docById.get(ann.documentId) : undefined;
            const effLevel = getEffectiveLevel(ann);
            const axes = ann.axes || formatAxesLabel(ann.axisLetter, ann.axisNumber);
            const hasStructuredParts = Boolean(ann.room || effLevel || axes);
            const fallbackLoc = !hasStructuredParts ? (ann.location || '').trim() : '';

            const items = mediaByAnn.get(ann.id) || [];
            const photoItems = items.filter((m) => m.type === 'photo');
            const audioItems = items.filter((m) => m.type === 'audio');
            const videos = items.filter((m) => m.type === 'video').length;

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

                    {effLevel && (
                      <span className="level-badge-tag">
                        <Layers size={11} />
                        <span>{effLevel}</span>
                      </span>
                    )}

                    {ann.room && (
                      <span className="location-badge-tag">
                        <MapPin size={12} />
                        <span>{ann.room}</span>
                      </span>
                    )}

                    {axes && <span className="axes-badge-tag mono-text">{axes}</span>}

                    {fallbackLoc && (
                      <span className="location-badge-tag">
                        <MapPin size={12} />
                        <span>{fallbackLoc}</span>
                      </span>
                    )}

                    {ann.category && <span className="category-tag">{ann.category}</span>}
                    <span className="mono-text muted-time">
                      {new Date(ann.createdAt).toLocaleString(locale)}
                    </span>
                  </div>
                  <p className="remark-row-text">{ann.text || '—'}</p>

                  {(photoItems.length > 0 || audioItems.length > 0 || videos > 0) && (
                    <div className="remark-inline-media-row">
                      {photoItems.length > 0 && (
                        <div className="remark-inline-thumbs">
                          {photoItems.slice(0, 3).map((ph) => {
                            const url = inlineMediaUrls.get(ph.id);
                            if (!url) return null;
                            return (
                              <img
                                key={ph.id}
                                src={url}
                                alt={ph.fileName}
                                width={48}
                                height={48}
                                className="remark-mini-thumb"
                              />
                            );
                          })}
                          {photoItems.length > 3 && (
                            <span className="media-mini-badge">+{photoItems.length - 3}</span>
                          )}
                        </div>
                      )}

                      {audioItems.map((aud) => {
                        const url = inlineMediaUrls.get(aud.id);
                        if (!url) return null;
                        return (
                          <div
                            key={aud.id}
                            className="remark-inline-audio-wrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Mic size={13} />
                            <audio src={url} controls className="remark-inline-audio" />
                          </div>
                        );
                      })}

                      <div className="remark-media-badges">
                        {photoItems.length > 0 && (
                          <span className="media-mini-badge">
                            <Camera size={12} /> {photoItems.length}
                          </span>
                        )}
                        {videos > 0 && (
                          <span className="media-mini-badge">
                            <Video size={12} /> {videos}
                          </span>
                        )}
                        {audioItems.length > 0 && (
                          <span className="media-mini-badge">
                            <Mic size={12} /> {audioItems.length}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="remark-row-action" onClick={(e) => e.stopPropagation()}>
                  {onQuickStatusChange && (
                    <select
                      className={`quick-status-select status-border-${ann.status} desktop-only`}
                      value={ann.status}
                      aria-label={t.statusLabel}
                      onChange={(e) =>
                        onQuickStatusChange(ann.id, e.target.value as AnnotationStatus)
                      }
                    >
                      <option value="open">{t.statuses.open}</option>
                      <option value="in_progress">{t.statuses.in_progress}</option>
                      <option value="resolved">{t.statuses.resolved}</option>
                    </select>
                  )}
                  <button
                    type="button"
                    className="btn-locate-pin"
                    onClick={() => {
                      if (isProjectNote) {
                        onOpenAnnotation(ann);
                      } else {
                        onLocateAnnotation(ann);
                      }
                    }}
                  >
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
