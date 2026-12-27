import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Copy, Mic, Printer, Search, Video } from 'lucide-react';
import {
  Annotation,
  AnnotationStatus,
  Language,
  MediaAttachment,
  PdfDocument
} from '../types';
import { translations } from '../i18n/translations';
import { db } from '../db/database';
import { seedInitialWorkspaceIfEmpty } from '../services/samplePdf';
import { composeLocationLabel, formatAxesLabel } from '../services/locationParser';
import {
  copyImageBlobToClipboard,
  copyRichHtmlAndTextToClipboard,
  photoBlobToClipboardEmbed
} from '../services/richClipboard';

let lastLiveCopyMsg = '';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const StandaloneListReportPage: React.FC = () => {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);

  const lang: Language = useMemo(() => {
    const p = params.get('lang') || localStorage.getItem('picuah_lang');
    return p === 'he' || p === 'en' || p === 'ru' ? p : 'ru';
  }, [params]);

  const initialProjectId = params.get('project') || '';
  const initialStatus = (params.get('status') || 'open') as AnnotationStatus | 'all';
  const sourceParam = params.get('source') || 'all';
  const levelParam = params.get('level') || 'all';
  const locParam = params.get('loc') || 'all';
  const catParam = params.get('cat') || 'all';
  const onlyWithMediaParam = params.get('media') === '1';

  const [query, setQuery] = useState<string>(() => params.get('q') || '');
  const [includeInProgress, setIncludeInProgress] = useState<boolean>(false);

  const t = translations[lang];
  const locale = lang === 'he' ? 'he-IL' : lang === 'ru' ? 'ru-RU' : 'en-GB';
  const timersRef = useRef<WeakMap<HTMLElement, number>>(new WeakMap());

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    void seedInitialWorkspaceIfEmpty();
  }, []);

  const projects = useLiveQuery(() => db.projects.orderBy('updatedAt').reverse().toArray(), []) || [];
  const activeProject = useMemo(
    () => projects.find((p) => p.id === initialProjectId) || projects[0] || null,
    [projects, initialProjectId]
  );

  useEffect(() => {
    if (activeProject) {
      document.title = `${activeProject.name} — ${t.openListTab}`;
    }
  }, [activeProject, t.openListTab]);

  const documents =
    useLiveQuery(
      () =>
        activeProject
          ? db.documents.where('projectId').equals(activeProject.id).toArray()
          : Promise.resolve([] as PdfDocument[]),
      [activeProject?.id]
    ) || [];

  const annotations =
    useLiveQuery(
      () =>
        activeProject
          ? db.annotations.where('projectId').equals(activeProject.id).toArray()
          : Promise.resolve([] as Annotation[]),
      [activeProject?.id]
    ) || [];

  const mediaList =
    useLiveQuery(
      () =>
        activeProject
          ? db.media.where('projectId').equals(activeProject.id).toArray()
          : Promise.resolve([] as MediaAttachment[]),
      [activeProject?.id]
    ) || [];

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
    for (const arr of m.values()) {
      arr.sort((a, b) => a.createdAt - b.createdAt);
    }
    return m;
  }, [mediaList]);

  const mediaUrls = useMemo(() => {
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
      for (const url of mediaUrls.values()) {
        URL.revokeObjectURL(url);
      }
    };
  }, [mediaUrls]);

  const inProgressCount = useMemo(
    () => annotations.filter((a) => a.status === 'in_progress').length,
    [annotations]
  );

  const flashCopyResult = (button: HTMLElement, ok: boolean) => {
    const tip = button.nextElementSibling as HTMLElement | null;
    const prevTimer = timersRef.current.get(button);
    if (prevTimer !== undefined) {
      window.clearTimeout(prevTimer);
    }
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');

    let message = ok ? t.copiedShort : t.copyFailedShort;
    if (message === lastLiveCopyMsg) {
      message += '\u00A0';
    }
    lastLiveCopyMsg = message;

    if (tip) tip.textContent = '';
    void button.offsetWidth;
    button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
    requestAnimationFrame(() => {
      if (tip) tip.textContent = message;
    });

    const timer = window.setTimeout(() => {
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      if (tip) tip.textContent = '';
    }, 1800);
    timersRef.current.set(button, timer);
  };

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();

    const matching = annotations.filter((ann) => {
      if (initialStatus === 'open') {
        if (ann.status !== 'open' && !(includeInProgress && ann.status === 'in_progress')) {
          return false;
        }
      } else if (initialStatus !== 'all' && ann.status !== initialStatus) {
        return false;
      }

      if (sourceParam === '__project_notes__' && ann.documentId) return false;
      if (
        sourceParam !== 'all' &&
        sourceParam !== '__project_notes__' &&
        ann.documentId !== sourceParam
      ) {
        return false;
      }

      const doc = ann.documentId ? docById.get(ann.documentId) : undefined;
      const effLevel = (ann.level || doc?.level || '').trim();
      if (levelParam !== 'all' && effLevel !== levelParam) return false;

      const axes = ann.axes || formatAxesLabel(ann.axisLetter, ann.axisNumber);
      const pureLoc =
        composeLocationLabel({
          room: ann.room,
          level: effLevel,
          axes
        }) || (ann.location || '').trim();

      if (locParam !== 'all' && pureLoc !== locParam) return false;
      if (catParam !== 'all' && (ann.category || '') !== catParam) return false;

      const items = mediaByAnn.get(ann.id) || [];
      if (onlyWithMediaParam && items.length === 0) return false;

      return true;
    });

    const enriched = matching.map((ann) => {
      const doc = ann.documentId ? docById.get(ann.documentId) : undefined;
      const planLabel = ann.documentId
        ? doc
          ? `${doc.sheetCode} (${t.pageOf} ${ann.pageNumber})`
          : 'PDF'
        : '';

      // Pure location ONLY (Room · Level · Axes) — NO project name and NO "Объект"
      const effLevel = (ann.level || doc?.level || '').trim();
      const axes = ann.axes || formatAxesLabel(ann.axisLetter, ann.axisNumber);
      const pureLocation =
        composeLocationLabel({
          room: ann.room,
          level: effLevel,
          axes
        }) || (ann.location || '').trim();

      const attachments = mediaByAnn.get(ann.id) || [];
      const photos = attachments.filter((m) => m.type === 'photo');
      const audios = attachments.filter((m) => m.type === 'audio');
      const videoCount = attachments.filter((m) => m.type === 'video').length;
      const bodyText = ann.text.trim() || '—';

      const plainParts = [`#${ann.pinNumber}`];
      if (planLabel) plainParts.push(planLabel);
      if (pureLocation) plainParts.push(pureLocation);
      const plainSummary = `${plainParts.join(' | ')} — ${bodyText}`;

      return {
        ann,
        doc,
        planLabel,
        pureLocation,
        photos,
        audios,
        videoCount,
        bodyText,
        plainSummary
      };
    });

    const textFiltered = q
      ? enriched.filter((r) => {
          const hay =
            `${r.plainSummary} ${r.doc?.name || ''} ${r.ann.category || ''} ${t.statuses[r.ann.status]}`.toLowerCase();
          return q.split(/\s+/).every((tok) => hay.includes(tok));
        })
      : enriched;

    return textFiltered.sort((a, b) => {
      const aHasDoc = Boolean(a.ann.documentId);
      const bHasDoc = Boolean(b.ann.documentId);
      if (aHasDoc !== bHasDoc) return aHasDoc ? -1 : 1;
      if (aHasDoc && bHasDoc) {
        const codeCmp = (a.doc?.sheetCode || '').localeCompare(b.doc?.sheetCode || '');
        if (codeCmp !== 0) return codeCmp;
        if (a.ann.pageNumber !== b.ann.pageNumber) return a.ann.pageNumber - b.ann.pageNumber;
      }
      return a.ann.pinNumber - b.ann.pinNumber;
    });
  }, [
    annotations,
    catParam,
    docById,
    includeInProgress,
    initialStatus,
    levelParam,
    locParam,
    mediaByAnn,
    onlyWithMediaParam,
    query,
    sourceParam,
    t
  ]);

  const scopeSummary = useMemo(() => {
    const parts: string[] = [];
    if (initialStatus === 'open') {
      parts.push(
        includeInProgress
          ? `${t.statuses.open} + ${t.statuses.in_progress}`
          : t.statuses.open
      );
    } else if (initialStatus !== 'all') {
      parts.push(t.statuses[initialStatus]);
    }
    if (sourceParam === '__project_notes__') {
      parts.push(t.filterProjectNotesOnly);
    } else if (sourceParam !== 'all') {
      const d = docById.get(sourceParam);
      if (d) parts.push(`${d.sheetCode} — ${d.name}`);
    }
    if (levelParam !== 'all') parts.push(`${t.levelLabel}: ${levelParam}`);
    if (locParam !== 'all') parts.push(locParam);
    if (catParam !== 'all') parts.push(catParam);
    if (onlyWithMediaParam) parts.push(t.withMediaOnly);
    return parts.join(' · ');
  }, [
    catParam,
    docById,
    includeInProgress,
    initialStatus,
    levelParam,
    locParam,
    onlyWithMediaParam,
    sourceParam,
    t
  ]);

  const handleCopySinglePhoto = async (
    button: HTMLButtonElement,
    photoItem: MediaAttachment
  ) => {
    const ok = await copyImageBlobToClipboard(photoItem.blob);
    flashCopyResult(button, ok);
  };

  const handleCopyWholeNote = async (
    button: HTMLButtonElement,
    row: (typeof rows)[number]
  ) => {
    const buildRichNoteHtml = async (): Promise<string> => {
      const embeds = await Promise.all(
        row.photos.map((ph) => photoBlobToClipboardEmbed(ph.blob, 360))
      );
      const metaBits: string[] = [`<strong>#${row.ann.pinNumber}</strong>`];
      if (row.planLabel) metaBits.push(escapeHtml(row.planLabel));
      if (row.pureLocation) {
        metaBits.push(
          `<strong>${escapeHtml(t.noteLocationLabel)}:</strong> ${escapeHtml(row.pureLocation)}`
        );
      }

      const imgsHtml = embeds
        .map(
          (em, i) =>
            `<p style="margin:8px 0;"><img src="${em.dataUrl}" width="${em.width}" height="${em.height}" style="max-width:${em.width}px;height:auto;display:block;border:1px solid #D5DCE2;" alt="Photo ${i + 1}" /></p>`
        )
        .join('');

      return `<div style="font-family:'Rubik','Segoe UI',Arial,sans-serif;color:#14202E;line-height:1.45;">
        <p style="margin:0 0 6px 0;font-size:13px;">${metaBits.join(' &nbsp;|&nbsp; ')}</p>
        <p style="margin:0 0 8px 0;font-size:14px;white-space:pre-wrap;">${escapeHtml(row.bodyText)}</p>
        ${imgsHtml}
      </div>`;
    };

    const ok = await copyRichHtmlAndTextToClipboard(buildRichNoteHtml(), row.plainSummary);
    flashCopyResult(button, ok);
  };

  const handleCopyEntireTable = async (button: HTMLButtonElement) => {
    const plainAll = rows.map((r, idx) => `${idx + 1}. ${r.plainSummary}`).join('\n');

    const buildFullTableHtml = async (): Promise<string> => {
      const rowsHtml = await Promise.all(
        rows.map(async (r) => {
          const embeds = await Promise.all(
            r.photos.map((ph) => photoBlobToClipboardEmbed(ph.blob, 260))
          );
          const imgsHtml = embeds
            .map(
              (em, i) =>
                `<img src="${em.dataUrl}" width="${em.width}" height="${em.height}" style="max-width:${em.width}px;height:auto;display:inline-block;margin:6px 6px 0 0;border:1px solid #D5DCE2;" alt="Photo ${i + 1}" />`
            )
            .join('');

          return `<tr>
            <td style="border:1px solid #C5CFD8;padding:8px 10px;vertical-align:top;font-family:monospace;font-weight:700;">
              #${r.ann.pinNumber}${
                r.planLabel
                  ? `<div style="font-weight:400;font-size:11.5px;color:#425466;margin-top:3px;">${escapeHtml(r.planLabel)}</div>`
                  : ''
              }
            </td>
            <td style="border:1px solid #C5CFD8;padding:8px 10px;vertical-align:top;">
              ${escapeHtml(r.pureLocation || '—')}
            </td>
            <td style="border:1px solid #C5CFD8;padding:8px 10px;vertical-align:top;font-size:12px;">
              <div>${escapeHtml(new Date(r.ann.createdAt).toLocaleString(locale))}</div>
              <div style="font-weight:600;margin-top:3px;">${escapeHtml(t.statuses[r.ann.status])}</div>
            </td>
            <td style="border:1px solid #C5CFD8;padding:8px 10px;vertical-align:top;">
              <div style="white-space:pre-wrap;">${escapeHtml(r.bodyText)}</div>
              ${imgsHtml ? `<div style="margin-top:6px;">${imgsHtml}</div>` : ''}
            </td>
          </tr>`;
        })
      );

      return `<table style="width:100%;border-collapse:collapse;font-family:'Rubik','Segoe UI',Arial,sans-serif;font-size:13px;color:#14202E;">
        <thead>
          <tr>
            <th style="border:1px solid #C5CFD8;background:#14202E;color:#FFFFFF;padding:8px 10px;text-align:left;width:96px;">#</th>
            <th style="border:1px solid #C5CFD8;background:#14202E;color:#FFFFFF;padding:8px 10px;text-align:left;width:170px;">${escapeHtml(t.noteLocationLabel)}</th>
            <th style="border:1px solid #C5CFD8;background:#14202E;color:#FFFFFF;padding:8px 10px;text-align:left;width:140px;">${escapeHtml(t.createdLabel)} / ${escapeHtml(t.statusLabel)}</th>
            <th style="border:1px solid #C5CFD8;background:#14202E;color:#FFFFFF;padding:8px 10px;text-align:left;">${escapeHtml(t.remarkTextLabel)}</th>
          </tr>
        </thead>
        <tbody>${rowsHtml.join('')}</tbody>
      </table>`;
    };

    const ok = await copyRichHtmlAndTextToClipboard(buildFullTableHtml(), plainAll);
    flashCopyResult(button, ok);
  };

  const nowFormatted = new Date().toLocaleString(locale);

  return (
    <main className="standalone-report-page">
      <div className="standalone-report-sheet">
        <search className="open-list-toolbar no-print">
          <div className="global-search-input-wrap compact-list-search">
            <Search size={16} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
            />
          </div>

          {initialStatus === 'open' && inProgressCount > 0 && (
            <label className="checkbox-pill">
              <input
                type="checkbox"
                checked={includeInProgress}
                onChange={(e) => setIncludeInProgress(e.target.checked)}
              />
              <span>
                {t.includeInProgress} ({inProgressCount})
              </span>
            </label>
          )}

          <div className="standalone-report-actions">
            {rows.length > 0 && (
              <span className="copy-wrap">
                <button
                  type="button"
                  id="btn-copy-all-rows"
                  className="btn-primary copy-trigger-btn is-copy-all"
                  onClick={(e) => void handleCopyEntireTable(e.currentTarget)}
                >
                  <Copy size={15} className="copy-icon-default" aria-hidden="true" />
                  <Check size={15} className="copy-icon-done" aria-hidden="true" />
                  <span>{t.copyAllBtn}</span>
                </button>
                <span className="copy-tip" role="status" />
              </span>
            )}

            <button
              type="button"
              className="btn-secondary-compact"
              onClick={() => window.print()}
            >
              <Printer size={15} />
              <span>PDF / Print</span>
            </button>
          </div>
        </search>

        {activeProject && (
          <header className="standalone-report-header">
            <div>
              <h1>
                {activeProject.name} ({activeProject.code})
              </h1>
              <div className="standalone-report-meta">
                {activeProject.location || '—'}
                {activeProject.category ? ` | ${activeProject.category}` : ''}
              </div>
              {scopeSummary && (
                <div className="standalone-report-scope">
                  {t.reportFilterScopeLabel}: {scopeSummary}
                </div>
              )}
            </div>
            <div className="standalone-report-meta is-end">
              <div>
                <strong>{t.appTitle}</strong> — {t.openListTab}
              </div>
              <div className="mono-text">{nowFormatted}</div>
              <div>
                {t.pinsCount}: <strong>{rows.length}</strong>
              </div>
            </div>
          </header>
        )}

        {rows.length === 0 ? (
          <div className="empty-register-box">{t.noOpenRemarks}</div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label={t.openListTab}
            className="report-html-table-wrap"
          >
            <table
              id="remarks-html-table"
              className="report-html-table"
              style={
                {
                  '--col-loc': `"${t.noteLocationLabel}"`,
                  '--col-text': `"${t.remarkTextLabel}"`
                } as React.CSSProperties
              }
            >
              <thead>
                <tr>
                  <th className="col-pin">#</th>
                  <th className="col-loc">{t.noteLocationLabel}</th>
                  <th className="col-time">
                    {t.createdLabel} / {t.statusLabel}
                  </th>
                  <th className="col-body">{t.remarkTextLabel}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.ann.id} className="remark-tr">
                    <th scope="row" className="cell-pin">
                      <div className="cell-pin-top">
                        <span className={`pin-pill status-${row.ann.status}`}>
                          #{row.ann.pinNumber}
                        </span>
                        {row.planLabel && (
                          <span className="cell-plan-code mono-text">{row.planLabel}</span>
                        )}
                      </div>
                    </th>

                    <td className="cell-loc col-loc-cell">{row.pureLocation || '—'}</td>

                    <td className="cell-time">
                      <div className="mono-text report-cell-date">
                        {new Date(row.ann.createdAt).toLocaleString(locale)}
                      </div>
                      <div className="report-cell-status">{t.statuses[row.ann.status]}</div>
                    </td>

                    <td className="cell-body">
                      <div className="cell-body-header">
                        <div className="report-remark-text">{row.bodyText}</div>

                        <span className="copy-wrap note-copy-wrap no-print">
                          <button
                            type="button"
                            data-copy-row="1"
                            className="copy-trigger-btn note-copy-all-btn"
                            onClick={(e) => void handleCopyWholeNote(e.currentTarget, row)}
                          >
                            <Copy size={14} className="copy-icon-default" aria-hidden="true" />
                            <Check size={14} className="copy-icon-done" aria-hidden="true" />
                            <span>{t.copyItemLabel}</span>
                          </button>
                          <span className="copy-tip" role="status" />
                        </span>
                      </div>

                      {row.photos.length > 0 && (
                        <div className="report-html-photos-grid">
                          {row.photos.map((ph) => {
                            const url = mediaUrls.get(ph.id);
                            if (!url) return null;
                            const timeStr = new Date(ph.createdAt).toLocaleString(locale);

                            return (
                              <div key={ph.id} className="report-html-photo-card">
                                <div className="report-photo-img-box">
                                  <a
                                    href={url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="report-photo-link"
                                  >
                                    <img
                                      src={url}
                                      alt={ph.fileName}
                                      width={168}
                                      height={118}
                                      className="report-html-photo-img note-photo-img"
                                    />
                                  </a>

                                  <span className="copy-wrap photo-copy-wrap no-print">
                                    <button
                                      type="button"
                                      data-copy-photo="1"
                                      className="copy-trigger-btn photo-copy-mini-btn"
                                      aria-label={t.copyPhotoLabel}
                                      title={t.copyPhotoLabel}
                                      onClick={(e) =>
                                        void handleCopySinglePhoto(e.currentTarget, ph)
                                      }
                                    >
                                      <Copy
                                        size={13}
                                        className="copy-icon-default"
                                        aria-hidden="true"
                                      />
                                      <Check
                                        size={13}
                                        className="copy-icon-done"
                                        aria-hidden="true"
                                      />
                                    </button>
                                    <span className="copy-tip" role="status" />
                                  </span>
                                </div>
                                <div className="report-photo-time mono-text">{timeStr}</div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {(row.audios.length > 0 || row.videoCount > 0) && (
                        <div className="report-extra-media-row no-print">
                          {row.audios.map((aud) => {
                            const url = mediaUrls.get(aud.id);
                            if (!url) return null;
                            return (
                              <div key={aud.id} className="remark-inline-audio-wrap">
                                <Mic size={13} />
                                <audio src={url} controls className="remark-inline-audio" />
                              </div>
                            );
                          })}
                          {row.videoCount > 0 && (
                            <span className="media-mini-badge">
                              <Video size={12} /> {row.videoCount}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
};
