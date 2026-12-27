import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  LocateFixed,
  Mic,
  Search,
  Video
} from 'lucide-react';
import { Annotation, Language, MediaAttachment, PdfDocument } from '../types';
import { translations } from '../i18n/translations';
import { composeLocationLabel, formatAxesLabel } from '../services/locationParser';
import {
  copyImageBlobToClipboard,
  copyRichHtmlAndTextToClipboard,
  photoBlobToClipboardEmbed
} from '../services/richClipboard';

interface OpenNotesListPanelProps {
  annotations: Annotation[];
  documents: PdfDocument[];
  mediaList: MediaAttachment[];
  onLocateAnnotation: (annotation: Annotation) => void;
  onOpenAnnotation: (annotation: Annotation) => void;
  lang: Language;
}

// Keep VoiceOver repeat announcements distinct across consecutive copies
let lastLiveCopyMsg = '';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const OpenNotesListPanel: React.FC<OpenNotesListPanelProps> = ({
  annotations,
  documents,
  mediaList,
  onLocateAnnotation,
  onOpenAnnotation,
  lang
}) => {
  const t = translations[lang];
  const locale = lang === 'he' ? 'he-IL' : lang === 'ru' ? 'ru-RU' : 'en-GB';
  const timersRef = useRef<WeakMap<HTMLElement, number>>(new WeakMap());

  const [query, setQuery] = useState<string>('');
  const [showInProgress, setShowInProgress] = useState<boolean>(false);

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

  // Create revocable Blob URLs for all visible photos (and audio clips)
  const photoUrls = useMemo(() => {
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
      for (const url of photoUrls.values()) {
        URL.revokeObjectURL(url);
      }
    };
  }, [photoUrls]);

  const inProgressCount = useMemo(
    () => annotations.filter((a) => a.status === 'in_progress').length,
    [annotations]
  );

  // Accessible visual + screen-reader feedback on any copy button (modern-web-guidance copy-button)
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

    const activeItems = annotations.filter((ann) => {
      if (ann.status === 'open') return true;
      if (showInProgress && ann.status === 'in_progress') return true;
      return false;
    });

    const enriched = activeItems.map((ann) => {
      const doc = ann.documentId ? docById.get(ann.documentId) : undefined;
      const planLabel = ann.documentId
        ? doc
          ? `${doc.sheetCode} (${t.pageOf} ${ann.pageNumber})`
          : 'PDF'
        : '';

      // Pure location ONLY (Room · Level · Axes) — never project name or "Объект"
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

    const filtered = q
      ? enriched.filter((r) => {
          const hay =
            `${r.plainSummary} ${r.doc?.name || ''} ${r.ann.category || ''}`.toLowerCase();
          return q.split(/\s+/).every((tok) => hay.includes(tok));
        })
      : enriched;

    return filtered.sort((a, b) => {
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
  }, [annotations, docById, mediaByAnn, query, showInProgress, t]);

  // Copy a single photo image (image/png) to clipboard
  const handleCopySinglePhoto = async (
    button: HTMLButtonElement,
    photoItem: MediaAttachment
  ) => {
    const ok = await copyImageBlobToClipboard(photoItem.blob);
    flashCopyResult(button, ok);
  };

  // Copy an entire single note (text + pure location + all embedded photos together!)
  const handleCopyWholeNote = async (
    button: HTMLButtonElement,
    row: (typeof rows)[number]
  ) => {
    const buildRichNoteHtml = async (): Promise<string> => {
      const embeds = await Promise.all(
        row.photos.map((ph) => photoBlobToClipboardEmbed(ph.blob, 380))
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

  // Copy the ENTIRE HTML report table (all open notes + separate Location column + all photos!)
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
            <th style="border:1px solid #C5CFD8;background:#14202E;color:#FFFFFF;padding:8px 10px;text-align:left;">${escapeHtml(t.remarkTextLabel)}</th>
          </tr>
        </thead>
        <tbody>${rowsHtml.join('')}</tbody>
      </table>`;
    };

    const ok = await copyRichHtmlAndTextToClipboard(buildFullTableHtml(), plainAll);
    flashCopyResult(button, ok);
  };

  return (
    <section className="open-list-section">
      <search className="open-list-toolbar">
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

        {inProgressCount > 0 && (
          <label className="checkbox-pill">
            <input
              type="checkbox"
              checked={showInProgress}
              onChange={(e) => setShowInProgress(e.target.checked)}
            />
            <span>
              {t.includeInProgress} ({inProgressCount})
            </span>
          </label>
        )}

        {rows.length > 0 && (
          <span className="copy-wrap copy-all-wrap">
            <button
              type="button"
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
      </search>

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
                <th className="col-body">{t.remarkTextLabel}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const isProjectNote = !row.ann.documentId;

                return (
                  <tr key={row.ann.id}>
                    <th scope="row" className="cell-pin">
                      <div className="cell-pin-top">
                        <span className={`pin-pill status-${row.ann.status}`}>
                          #{row.ann.pinNumber}
                        </span>
                        {row.planLabel && (
                          <span className="cell-plan-code mono-text">{row.planLabel}</span>
                        )}
                      </div>

                      <div className="cell-pin-nav">
                        {!isProjectNote && (
                          <button
                            type="button"
                            className="btn-list-nav"
                            onClick={() => onLocateAnnotation(row.ann)}
                            title={t.jumpToPin}
                          >
                            <LocateFixed size={13} aria-hidden="true" />
                            <span>{t.jumpToPin}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-list-card"
                          onClick={() => onOpenAnnotation(row.ann)}
                          aria-label={`${t.openNoteCardBtn} #${row.ann.pinNumber}`}
                          title={t.openNoteCardBtn}
                        >
                          <FileText size={13} aria-hidden="true" />
                          <span>{t.openNoteCardBtn}</span>
                        </button>
                      </div>
                    </th>

                    <td className="cell-loc">{row.pureLocation || '—'}</td>

                    <td className="cell-body">
                      <div className="cell-body-header">
                        <div className="report-remark-text">{row.bodyText}</div>

                        <span className="copy-wrap note-copy-wrap">
                          <button
                            type="button"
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
                            const url = photoUrls.get(ph.id);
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
                                      className="report-html-photo-img"
                                    />
                                  </a>

                                  <span className="copy-wrap photo-copy-wrap">
                                    <button
                                      type="button"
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
                        <div className="report-extra-media-row">
                          {row.audios.map((aud) => {
                            const url = photoUrls.get(aud.id);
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
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
