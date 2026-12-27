import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Expand,
  FileDown,
  FileText,
  Layers,
  Maximize2,
  Mic,
  Minus,
  PanelRight,
  Plus,
  Search,
  Shrink,
  StickyNote,
  Video
} from 'lucide-react';
import { Annotation, AnnotationStatus, Language, PdfDocument } from '../types';
import { translations } from '../i18n/translations';
import { SmartComboField } from './SmartComboField';

export type QuickPinAction = 'photo' | 'video' | 'audio' | 'note' | 'card';

// Configure PDF.js worker via Vite static asset bundling for full offline PWA support
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

interface PdfBlueprintViewerProps {
  document: PdfDocument;
  knownLevels: string[];
  onChangeDocumentLevel: (nextLevel: string) => void;
  annotations: Annotation[];
  mediaCountByAnnotation: Map<string, number>;
  selectedAnnotationId: string | null;
  highlightedAnnotationId: string | null;
  currentPage: number;
  onPageChange: (page: number) => void;
  onQuickPinAction: (
    action: QuickPinAction,
    pageNumber: number,
    xPercent: number,
    yPercent: number
  ) => void;
  onSelectPin: (annotation: Annotation) => void;
  onExportReport: () => void;
  isExportingReport: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  isDesktop?: boolean;
  isInspectorOpen?: boolean;
  onToggleInspector?: () => void;
  lang: Language;
}

export const PdfBlueprintViewer: React.FC<PdfBlueprintViewerProps> = ({
  document: pdfDoc,
  knownLevels,
  onChangeDocumentLevel,
  annotations,
  mediaCountByAnnotation,
  selectedAnnotationId,
  highlightedAnnotationId,
  currentPage,
  onPageChange,
  onQuickPinAction,
  onSelectPin,
  onExportReport,
  isExportingReport,
  isFullscreen,
  onToggleFullscreen,
  isDesktop = false,
  isInspectorOpen = true,
  onToggleInspector,
  lang
}) => {
  const t = translations[lang];
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfInstanceRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  const [numPages, setNumPages] = useState<number>(pdfDoc.pageCount || 1);
  const [pageSize, setPageSize] = useState<{ width: number; height: number }>({
    width: 900,
    height: 636
  });
  const [scale, setScale] = useState<number>(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [pendingQuickMenu, setPendingQuickMenu] = useState<{
    pageNumber: number;
    xPercent: number;
    yPercent: number;
    vpX: number;
    vpY: number;
  } | null>(null);
  const [sheetQuery, setSheetQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<AnnotationStatus | 'all'>('all');
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState<boolean>(false);
  const [isLoadingPdf, setIsLoadingPdf] = useState<boolean>(true);

  const gestureRef = useRef<{
    isDragging: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    originOffsetX: number;
    originOffsetY: number;
    initialPinchDist: number | null;
    initialScale: number;
    longPressTimer: number | null;
  }>({
    isDragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    originOffsetX: 0,
    originOffsetY: 0,
    initialPinchDist: null,
    initialScale: 1,
    longPressTimer: null
  });

  // Load PDF document from IndexedDB Blob
  useEffect(() => {
    let cancelled = false;
    setIsLoadingPdf(true);

    (async () => {
      try {
        const buffer = await pdfDoc.fileBlob.arrayBuffer();
        const loaded = await pdfjsLib.getDocument({ data: buffer }).promise;
        if (cancelled) {
          loaded.destroy();
          return;
        }
        pdfInstanceRef.current = loaded;
        setNumPages(loaded.numPages);
        setIsLoadingPdf(false);
      } catch (err) {
        console.error('Failed to open PDF:', err);
        if (!cancelled) setIsLoadingPdf(false);
      }
    })();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }
    };
  }, [pdfDoc.id, pdfDoc.fileBlob]);

  // Fit page neatly inside viewport
  const fitPageToViewport = useCallback((baseW: number, baseH: number) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const pad = 28;
    const availW = Math.max(240, vp.clientWidth - pad);
    const availH = Math.max(240, vp.clientHeight - pad);
    const fit = Math.min(availW / baseW, availH / baseH, 1.5);
    const nextScale = Math.max(0.15, Number(fit.toFixed(3)));
    setScale(nextScale);
    setOffset({
      x: Math.round((vp.clientWidth - baseW * nextScale) / 2),
      y: Math.round(Math.max(14, (vp.clientHeight - baseH * nextScale) / 2))
    });
  }, []);

  // Render active page onto high-DPI canvas
  useEffect(() => {
    let cancelled = false;
    const pdf = pdfInstanceRef.current;
    const canvas = canvasRef.current;
    if (!pdf || !canvas || isLoadingPdf) return;

    (async () => {
      try {
        const safePage = Math.min(Math.max(1, currentPage), pdf.numPages);
        const page = await pdf.getPage(safePage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1.5 });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const hiViewport = page.getViewport({ scale: 1.5 * dpr });

        canvas.width = Math.floor(hiViewport.width);
        canvas.height = Math.floor(hiViewport.height);
        canvas.style.width = `${Math.floor(baseViewport.width)}px`;
        canvas.style.height = `${Math.floor(baseViewport.height)}px`;

        const newW = Math.floor(baseViewport.width);
        const newH = Math.floor(baseViewport.height);
        setPageSize({ width: newW, height: newH });
        fitPageToViewport(newW, newH);

        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const task = page.render({
          canvasContext: ctx,
          viewport: hiViewport
        });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err: unknown) {
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          err.name === 'RenderingCancelledException'
        ) {
          return;
        }
        console.error('Page render error:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentPage, isLoadingPdf, fitPageToViewport]);

  // Center on highlighted pin when jumping from global search or clicking in Desktop Split-View list
  useEffect(() => {
    if (!highlightedAnnotationId) return;
    const target = annotations.find((a) => a.id === highlightedAnnotationId);
    const vp = viewportRef.current;
    if (!target || !vp || target.pageNumber !== currentPage) return;

    const targetScale = Math.max(scale, 0.95);
    const pinPxX = (target.xPercent / 100) * pageSize.width * targetScale;
    const pinPxY = (target.yPercent / 100) * pageSize.height * targetScale;
    setScale(targetScale);
    setOffset({
      x: Math.round(vp.clientWidth / 2 - pinPxX),
      y: Math.round(vp.clientHeight / 2 - pinPxY)
    });
  }, [highlightedAnnotationId]);

  const clearLongPress = () => {
    if (gestureRef.current.longPressTimer !== null) {
      window.clearTimeout(gestureRef.current.longPressTimer);
      gestureRef.current.longPressTimer = null;
    }
  };

  const clientPointToPagePercent = (
    clientX: number,
    clientY: number
  ): { x: number; y: number } | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const relX = ((clientX - rect.left) / rect.width) * 100;
    const relY = ((clientY - rect.top) / rect.height) * 100;
    if (relX < 0 || relX > 100 || relY < 0 || relY > 100) return null;
    return {
      x: Number(relX.toFixed(2)),
      y: Number(relY.toFixed(2))
    };
  };

  const dropPinAtClientPoint = (clientX: number, clientY: number) => {
    const coords = clientPointToPagePercent(clientX, clientY);
    const vpRect = viewportRef.current?.getBoundingClientRect();
    if (!coords || !vpRect) return;
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(25);
    }
    setPendingQuickMenu({
      pageNumber: currentPage,
      xPercent: coords.x,
      yPercent: coords.y,
      vpX: clientX - vpRect.left,
      vpY: clientY - vpRect.top
    });
  };

  useEffect(() => {
    if (!pendingQuickMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingQuickMenu(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingQuickMenu]);

  // Mouse pan, long-press & double-click handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-pin-marker], [data-quick-menu]')) return;
    if (pendingQuickMenu) setPendingQuickMenu(null);

    gestureRef.current.isDragging = true;
    gestureRef.current.moved = false;
    gestureRef.current.startX = e.clientX;
    gestureRef.current.startY = e.clientY;
    gestureRef.current.originOffsetX = offset.x;
    gestureRef.current.originOffsetY = offset.y;

    clearLongPress();
    const cx = e.clientX;
    const cy = e.clientY;
    gestureRef.current.longPressTimer = window.setTimeout(() => {
      if (!gestureRef.current.moved) {
        gestureRef.current.isDragging = false;
        dropPinAtClientPoint(cx, cy);
      }
    }, 520);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!gestureRef.current.isDragging) return;
    const dx = e.clientX - gestureRef.current.startX;
    const dy = e.clientY - gestureRef.current.startY;
    if (Math.hypot(dx, dy) > 5) {
      gestureRef.current.moved = true;
      clearLongPress();
    }
    if (gestureRef.current.moved) {
      setOffset({
        x: gestureRef.current.originOffsetX + dx,
        y: gestureRef.current.originOffsetY + dy
      });
    }
  };

  const handleMouseUp = () => {
    clearLongPress();
    gestureRef.current.isDragging = false;
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('[data-pin-marker], [data-quick-menu]')) return;
    clearLongPress();
    dropPinAtClientPoint(e.clientX, e.clientY);
  };

  // Touch handlers (1-finger pan + long-press to place pin + 2-finger pinch zoom)
  const handleTouchStart = (e: React.TouchEvent) => {
    if ((e.target as HTMLElement).closest('[data-pin-marker], [data-quick-menu]')) return;
    if (pendingQuickMenu) setPendingQuickMenu(null);

    if (e.touches.length === 2) {
      clearLongPress();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      gestureRef.current.initialPinchDist = Math.hypot(dx, dy);
      gestureRef.current.initialScale = scale;
      gestureRef.current.moved = true;
      return;
    }

    if (e.touches.length === 1) {
      const touch = e.touches[0];
      gestureRef.current.isDragging = true;
      gestureRef.current.moved = false;
      gestureRef.current.startX = touch.clientX;
      gestureRef.current.startY = touch.clientY;
      gestureRef.current.originOffsetX = offset.x;
      gestureRef.current.originOffsetY = offset.y;

      clearLongPress();
      const cx = touch.clientX;
      const cy = touch.clientY;
      gestureRef.current.longPressTimer = window.setTimeout(() => {
        if (!gestureRef.current.moved) {
          gestureRef.current.isDragging = false;
          dropPinAtClientPoint(cx, cy);
        }
      }, 480);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && gestureRef.current.initialPinchDist) {
      clearLongPress();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / gestureRef.current.initialPinchDist;
      const nextScale = Math.min(4.0, Math.max(0.15, gestureRef.current.initialScale * ratio));

      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      const vpRect = viewportRef.current?.getBoundingClientRect();
      if (vpRect) {
        const vx = midX - vpRect.left;
        const vy = midY - vpRect.top;
        setOffset((prev) => ({
          x: vx - ((vx - prev.x) / scale) * nextScale,
          y: vy - ((vy - prev.y) / scale) * nextScale
        }));
      }
      setScale(nextScale);
      return;
    }

    if (e.touches.length === 1 && gestureRef.current.isDragging) {
      const touch = e.touches[0];
      const dx = touch.clientX - gestureRef.current.startX;
      const dy = touch.clientY - gestureRef.current.startY;
      if (Math.hypot(dx, dy) > 7) {
        gestureRef.current.moved = true;
        clearLongPress();
      }
      if (gestureRef.current.moved) {
        setOffset({
          x: gestureRef.current.originOffsetX + dx,
          y: gestureRef.current.originOffsetY + dy
        });
      }
    }
  };

  const handleTouchEnd = () => {
    clearLongPress();
    gestureRef.current.initialPinchDist = null;
    gestureRef.current.isDragging = false;
  };

  const zoomAroundCenter = (factor: number) => {
    const vp = viewportRef.current;
    const nextScale = Math.min(4.0, Math.max(0.15, Number((scale * factor).toFixed(3))));
    if (vp) {
      const cx = vp.clientWidth / 2;
      const cy = vp.clientHeight / 2;
      setOffset((prev) => ({
        x: Math.round(cx - ((cx - prev.x) / scale) * nextScale),
        y: Math.round(cy - ((cy - prev.y) / scale) * nextScale)
      }));
    }
    setScale(nextScale);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const vpRect = viewportRef.current?.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextScale = Math.min(4.0, Math.max(0.15, scale * factor));
    if (vpRect) {
      const vx = e.clientX - vpRect.left;
      const vy = e.clientY - vpRect.top;
      setOffset((prev) => ({
        x: vx - ((vx - prev.x) / scale) * nextScale,
        y: vy - ((vy - prev.y) / scale) * nextScale
      }));
    }
    setScale(nextScale);
  };

  const hasActiveFilter = statusFilter !== 'all' || sheetQuery.trim().length > 0;

  const visiblePins = annotations.filter((ann) => {
    if (ann.pageNumber !== currentPage) return false;
    if (statusFilter !== 'all' && ann.status !== statusFilter) return false;
    if (sheetQuery.trim()) {
      const q = sheetQuery.trim().toLowerCase();
      const matchText = ann.text.toLowerCase().includes(q);
      const matchLoc = (ann.location || '').toLowerCase().includes(q);
      const matchNum = `#${ann.pinNumber}` === q || String(ann.pinNumber) === q;
      if (!matchText && !matchLoc && !matchNum) return false;
    }
    return true;
  });

  return (
    <div className="blueprint-shell">
      {/* Top Drawing Filter & Sheet Controls Strip (hidden in immersive fullscreen mode) */}
      {!isFullscreen && (
        <div className="blueprint-toolbar">
          {(isDesktop || isMobileFilterOpen || hasActiveFilter) && (
            <div className="blueprint-filter-group">
              <div className="sheet-search-box">
                <Search size={15} />
                <input
                  type="search"
                  value={sheetQuery}
                  onChange={(e) => setSheetQuery(e.target.value)}
                  placeholder={t.searchInDrawing}
                  aria-label={t.searchInDrawing}
                />
              </div>

              <select
                className="status-select-compact"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as AnnotationStatus | 'all')}
                aria-label={t.statusLabel}
              >
                <option value="all">{t.filterAll}</option>
                <option value="open">{t.statuses.open}</option>
                <option value="in_progress">{t.statuses.in_progress}</option>
                <option value="resolved">{t.statuses.resolved}</option>
              </select>
            </div>
          )}

          <div className="blueprint-sheet-controls">
            <div className="toolbar-plan-level" title={t.levelLabel}>
              <Layers size={14} className="level-icon-muted" aria-hidden="true" />
              <SmartComboField
                value={pdfDoc.level || ''}
                options={knownLevels}
                placeholder={t.levelLabel}
                customOptionLabel={t.customValueOption}
                compact
                className="toolbar-level-combo"
                onChange={onChangeDocumentLevel}
              />
            </div>

            {!isDesktop && (
              <button
                type="button"
                className={`btn-secondary-compact ${isMobileFilterOpen || hasActiveFilter ? 'is-active-tool' : ''}`}
                onClick={() => setIsMobileFilterOpen((v) => !v)}
                aria-label={t.searchInDrawing}
                aria-expanded={isMobileFilterOpen || hasActiveFilter}
              >
                <Search size={15} />
              </button>
            )}

            {numPages > 1 && (
              <div className="sheet-pager" dir="ltr">
                <button
                  type="button"
                  className="icon-tool-btn"
                  disabled={currentPage <= 1}
                  onClick={() => onPageChange(currentPage - 1)}
                  aria-label="Previous sheet"
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="mono-badge">
                  {currentPage} / {numPages}
                </span>
                <button
                  type="button"
                  className="icon-tool-btn"
                  disabled={currentPage >= numPages}
                  onClick={() => onPageChange(currentPage + 1)}
                  aria-label="Next sheet"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}

            <div className="zoom-controls" dir="ltr">
              <button
                type="button"
                className="icon-tool-btn hide-xs"
                onClick={() => zoomAroundCenter(0.84)}
                title={t.zoomOut}
                aria-label={t.zoomOut}
              >
                <Minus size={15} />
              </button>
              <span className="mono-badge">{Math.round(scale * 100)}%</span>
              <button
                type="button"
                className="icon-tool-btn hide-xs"
                onClick={() => zoomAroundCenter(1.18)}
                title={t.zoomIn}
                aria-label={t.zoomIn}
              >
                <Plus size={15} />
              </button>
              <button
                type="button"
                className="icon-tool-btn"
                onClick={() => fitPageToViewport(pageSize.width, pageSize.height)}
                title={t.resetZoom}
                aria-label={t.resetZoom}
              >
                <Maximize2 size={15} />
              </button>
            </div>

            <div className="toolbar-end-btns">
              <button
                type="button"
                className="btn-secondary-compact"
                onClick={onExportReport}
                disabled={isExportingReport}
                title={t.exportReport}
                aria-label={t.exportReport}
              >
                <FileDown size={15} />
                <span className="hide-xs">
                  {isExportingReport ? t.generatingReport : t.exportReport}
                </span>
              </button>

              <button
                type="button"
                className="btn-secondary-compact"
                onClick={onToggleFullscreen}
                title={t.enterFullscreen}
                aria-label={t.enterFullscreen}
              >
                <Expand size={15} />
                <span className="hide-xs">{t.enterFullscreen}</span>
              </button>

              {isDesktop && onToggleInspector && (
                <button
                  type="button"
                  className={`btn-secondary-compact ${isInspectorOpen ? 'is-active-tool' : ''}`}
                  onClick={onToggleInspector}
                  aria-expanded={isInspectorOpen}
                  title={t.inspectorPanelTitle}
                >
                  <PanelRight size={15} />
                  <span>
                    {t.toggleInspectorBtn} ({annotations.length})
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Exit Fullscreen Button when blueprint occupies 100% of the screen */}
      {isFullscreen && (
        <button
          type="button"
          className="btn-exit-fullscreen"
          onClick={onToggleFullscreen}
          title={t.exitFullscreen}
          aria-label={t.exitFullscreen}
        >
          <Shrink size={16} />
          <span className="hide-xs">{t.exitFullscreen}</span>
        </button>
      )}

      {/* Interactive Blueprint Viewport (always LTR coordinate space so x%/y% never mirror in RTL) */}
      <div
        ref={viewportRef}
        dir="ltr"
        className="blueprint-viewport"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onDoubleClick={handleDoubleClick}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onWheel={handleWheel}
      >
        <div
          ref={stageRef}
          className="blueprint-stage"
          style={{
            width: `${pageSize.width}px`,
            height: `${pageSize.height}px`,
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`
          }}
        >
          <canvas ref={canvasRef} className="pdf-canvas" />

          {/* Numbered Surveyor Pins Overlay */}
          {visiblePins.map((pin) => {
            const isSelected = pin.id === selectedAnnotationId;
            const isHighlighted = pin.id === highlightedAnnotationId;
            const mediaCount = mediaCountByAnnotation.get(pin.id) || 0;
            const inverseScale = Math.min(1.6, Math.max(0.62, 1 / scale));

            return (
              <button
                key={pin.id}
                type="button"
                data-pin-marker="true"
                className={`survey-pin status-${pin.status} ${isSelected ? 'is-selected' : ''} ${
                  isHighlighted ? 'is-highlighted' : ''
                }`}
                style={{
                  left: `${pin.xPercent}%`,
                  top: `${pin.yPercent}%`,
                  transform: `translate(-50%, -50%) scale(${inverseScale})`
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectPin(pin);
                }}
                title={`#${pin.pinNumber}: ${pin.text}`}
              >
                <span className="pin-num">{pin.pinNumber}</span>
                {mediaCount > 0 && <span className="pin-media-dot" aria-hidden="true" />}
              </button>
            );
          })}

          {pendingQuickMenu && pendingQuickMenu.pageNumber === currentPage && (
            <span
              className="pending-pin-target"
              style={{
                left: `${pendingQuickMenu.xPercent}%`,
                top: `${pendingQuickMenu.yPercent}%`,
                transform: `translate(-50%, -50%) scale(${Math.min(1.6, Math.max(0.62, 1 / scale))})`
              }}
              aria-hidden="true"
            />
          )}
        </div>

        {/* Quick Action Floating Menu (Photo, Video, Audio, Note, Full Card) */}
        {pendingQuickMenu && (
          <div
            data-quick-menu="true"
            dir={lang === 'he' ? 'rtl' : 'ltr'}
            className="quick-pin-menu"
            style={{
              left: `${Math.min(
                Math.max(132, pendingQuickMenu.vpX),
                Math.max(132, (viewportRef.current?.clientWidth || 360) - 132)
              )}px`,
              top: `${Math.max(56, pendingQuickMenu.vpY - 14)}px`
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="quick-pin-btn"
              onClick={() => {
                const target = pendingQuickMenu;
                setPendingQuickMenu(null);
                onQuickPinAction('photo', target.pageNumber, target.xPercent, target.yPercent);
              }}
            >
              <Camera size={15} />
              <span>{t.takePhoto}</span>
            </button>
            <button
              type="button"
              className="quick-pin-btn"
              onClick={() => {
                const target = pendingQuickMenu;
                setPendingQuickMenu(null);
                onQuickPinAction('video', target.pageNumber, target.xPercent, target.yPercent);
              }}
            >
              <Video size={15} />
              <span>{t.recordVideo}</span>
            </button>
            <button
              type="button"
              className="quick-pin-btn"
              onClick={() => {
                const target = pendingQuickMenu;
                setPendingQuickMenu(null);
                onQuickPinAction('audio', target.pageNumber, target.xPercent, target.yPercent);
              }}
            >
              <Mic size={15} />
              <span>{t.recordAudio}</span>
            </button>
            <button
              type="button"
              className="quick-pin-btn"
              onClick={() => {
                const target = pendingQuickMenu;
                setPendingQuickMenu(null);
                onQuickPinAction('note', target.pageNumber, target.xPercent, target.yPercent);
              }}
            >
              <StickyNote size={15} />
              <span>{t.quickNote}</span>
            </button>
            <button
              type="button"
              className="quick-pin-btn is-card"
              onClick={() => {
                const target = pendingQuickMenu;
                setPendingQuickMenu(null);
                onQuickPinAction('card', target.pageNumber, target.xPercent, target.yPercent);
              }}
            >
              <FileText size={15} />
              <span>{t.quickCard}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
