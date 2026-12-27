import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  LocateFixed,
  Paperclip,
  Search
} from 'lucide-react';
import { Annotation, Language, PdfDocument } from '../types';
import { translations } from '../i18n/translations';
import { composeLocationLabel, formatAxesLabel } from '../services/locationParser';

interface OpenNotesListPanelProps {
  annotations: Annotation[];
  documents: PdfDocument[];
  mediaCountByAnnotation: Map<string, number>;
  onLocateAnnotation: (annotation: Annotation) => void;
  onOpenAnnotation: (annotation: Annotation) => void;
  lang: Language;
}

// Track last live-region announcement across copy actions so VoiceOver never skips repeats
let lastCopyAnnouncement = '';

function legacyCopyFallback(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export const OpenNotesListPanel: React.FC<OpenNotesListPanelProps> = ({
  annotations,
  documents,
  mediaCountByAnnotation,
  onLocateAnnotation,
  onOpenAnnotation,
  lang
}) => {
  const t = translations[lang];
  const containerRef = useRef<HTMLElement | null>(null);
  const timersRef = useRef<WeakMap<HTMLElement, number>>(new WeakMap());
  const labelsRef = useRef<{ ok: string; fail: string }>({
    ok: t.copiedShort,
    fail: t.copyFailedShort
  });
  labelsRef.current = { ok: t.copiedShort, fail: t.copyFailedShort };

  const [query, setQuery] = useState<string>('');
  const [showInProgress, setShowInProgress] = useState<boolean>(false);

  const docById = useMemo(() => {
    const m = new Map<string, PdfDocument>();
    for (const d of documents) m.set(d.id, d);
    return m;
  }, [documents]);

  const inProgressCount = useMemo(
    () => annotations.filter((a) => a.status === 'in_progress').length,
    [annotations]
  );

  // Declarative Invoker Commands (--copy + commandfor) with click fallback for older engines
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    const report = (button: HTMLElement, ok: boolean) => {
      const tip = button.nextElementSibling as HTMLElement | null;
      const existingTimer = timersRef.current.get(button);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
      }
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');

      let message = ok ? labelsRef.current.ok : labelsRef.current.fail;
      if (message === lastCopyAnnouncement) {
        message += '\u00A0';
      }
      lastCopyAnnouncement = message;

      if (tip) tip.textContent = '';
      void button.offsetWidth;
      button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
      requestAnimationFrame(() => {
        if (tip) tip.textContent = message;
      });

      const nextTimer = window.setTimeout(() => {
        button.removeAttribute('data-copied');
        button.removeAttribute('data-failed');
        if (tip) tip.textContent = '';
      }, 1800);
      timersRef.current.set(button, nextTimer);
    };

    const runCopy = async (button: HTMLElement, target: HTMLElement) => {
      const text =
        target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
          ? target.value.trim()
          : target.innerText.trim();
      if (!text) return;

      try {
        await navigator.clipboard.writeText(text);
        report(button, true);
      } catch {
        const ok = legacyCopyFallback(text);
        report(button, ok);
      }
    };

    if ('CommandEvent' in window) {
      const onCommand = (ev: Event) => {
        const cmdEv = ev as Event & { command?: string; source?: HTMLElement };
        if (!cmdEv.command || !cmdEv.command.startsWith('--copy')) return;
        const sourceBtn = cmdEv.source;
        const targetEl = ev.target as HTMLElement | null;
        if (!sourceBtn || !targetEl || !root.contains(sourceBtn)) return;
        void runCopy(sourceBtn, targetEl);
      };
      document.addEventListener('command', onCommand, true);
      return () => document.removeEventListener('command', onCommand, true);
    } else {
      const onClickFallback = (ev: MouseEvent) => {
        if (ev.defaultPrevented) return;
        const btn = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>(
          'button[command^="--copy"]'
        );
        if (!btn || !root.contains(btn)) return;
        const targetId = btn.getAttribute('commandfor');
        if (!targetId) return;
        const targetEl = document.getElementById(targetId);
        if (targetEl) {
          void runCopy(btn, targetEl);
        }
      };
      root.addEventListener('click', onClickFallback);
      return () => root.removeEventListener('click', onClickFallback);
    }
  }, []);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();

    const activeItems = annotations.filter((ann) => {
      if (ann.status === 'open') return true;
      if (showInProgress && ann.status === 'in_progress') return true;
      return false;
    });

    const enriched = activeItems.map((ann) => {
      const doc = ann.documentId ? docById.get(ann.documentId) : undefined;
      const sourceLabel = ann.documentId
        ? doc
          ? `${doc.sheetCode}${doc.pageCount > 1 ? ` (${t.pageOf} ${ann.pageNumber})` : ''}`
          : 'PDF'
        : t.projectNoteTag;
      const effLevel = (ann.level || doc?.level || '').trim();
      const axes = ann.axes || formatAxesLabel(ann.axisLetter, ann.axisNumber);
      const locLabel =
        composeLocationLabel({
          room: ann.room,
          level: effLevel,
          axes
        }) || (ann.location || '').trim();

      const prefixParts = [`#${ann.pinNumber}`, sourceLabel];
      if (locLabel) prefixParts.push(locLabel);
      const prefix = `[${prefixParts.join(' · ')}]`;
      const bodyText = ann.text.trim() || '—';
      const plainLine = `${prefix} ${bodyText}`;

      return {
        ann,
        doc,
        sourceLabel,
        locLabel,
        prefix,
        bodyText,
        plainLine
      };
    });

    const filtered = q
      ? enriched.filter((row) => {
          const hay = `${row.plainLine} ${row.doc?.name || ''} ${row.ann.category || ''}`.toLowerCase();
          return q.split(/\s+/).every((tok) => hay.includes(tok));
        })
      : enriched;

    // Order systematically for smooth walkthrough: Plan code -> Page -> Pin #, then Project notes by #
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
  }, [annotations, docById, query, showInProgress, t]);

  const allPlainText = useMemo(
    () => items.map((row, idx) => `${idx + 1}. ${row.plainLine}`).join('\n'),
    [items]
  );

  const invokerAttrs = (targetId: string) =>
    ({
      command: '--copy',
      commandfor: targetId
    }) as React.ButtonHTMLAttributes<HTMLButtonElement>;

  return (
    <section ref={containerRef} className="open-list-section">
      <textarea
        id="open-notes-all-buffer"
        className="sr-only"
        readOnly
        tabIndex={-1}
        aria-hidden="true"
        value={allPlainText}
      />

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

        {items.length > 0 && (
          <span className="copy-wrap copy-all-wrap">
            <button
              type="button"
              className="btn-primary copy-trigger-btn is-copy-all"
              {...invokerAttrs('open-notes-all-buffer')}
            >
              <Copy size={15} className="copy-icon-default" aria-hidden="true" />
              <Check size={15} className="copy-icon-done" aria-hidden="true" />
              <span>{t.copyAllBtn}</span>
            </button>
            <span className="copy-tip" role="status" />
          </span>
        )}
      </search>

      {items.length === 0 ? (
        <div className="empty-register-box">{t.noOpenRemarks}</div>
      ) : (
        <ol className="open-notes-plain-list">
          {items.map((row, idx) => {
            const targetId = `open-note-line-${row.ann.id}`;
            const mediaCount = mediaCountByAnnotation.get(row.ann.id) || 0;
            const isProjectNote = !row.ann.documentId;

            return (
              <li key={row.ann.id} className="open-list-row">
                <span className="open-list-index mono-text" aria-hidden="true">
                  {idx + 1}.
                </span>

                <div id={targetId} className="open-list-text-block">
                  <span className={`open-item-prefix mono-text st-${row.ann.status}`}>
                    {row.prefix}
                  </span>{' '}
                  <span className="open-item-body">{row.bodyText}</span>
                </div>

                <div className="open-list-actions">
                  {mediaCount > 0 && (
                    <span className="open-media-count mono-text" title={t.mediaSection}>
                      <Paperclip size={12} aria-hidden="true" />
                      {mediaCount}
                    </span>
                  )}

                  <span className="copy-wrap row-copy-wrap">
                    <button
                      type="button"
                      className="copy-trigger-btn row-copy-btn"
                      aria-label={`${t.copyItemLabel} #${row.ann.pinNumber}`}
                      {...invokerAttrs(targetId)}
                    >
                      <Copy size={14} className="copy-icon-default" aria-hidden="true" />
                      <Check size={14} className="copy-icon-done" aria-hidden="true" />
                    </button>
                    <span className="copy-tip" role="status" />
                  </span>

                  {!isProjectNote && (
                    <button
                      type="button"
                      className="btn-list-nav"
                      onClick={() => onLocateAnnotation(row.ann)}
                      title={t.jumpToPin}
                    >
                      <LocateFixed size={14} aria-hidden="true" />
                      <span className="hide-xxs">{t.jumpToPin}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn-list-card"
                    onClick={() => onOpenAnnotation(row.ann)}
                    aria-label={`${t.openNoteCardBtn} #${row.ann.pinNumber}`}
                    title={t.openNoteCardBtn}
                  >
                    <FileText size={14} aria-hidden="true" />
                    {isProjectNote && <span className="hide-xxs">{t.openNoteCardBtn}</span>}
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
};
