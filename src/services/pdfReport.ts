import * as pdfjsLib from 'pdfjs-dist';
import { Annotation, Language, MediaAttachment, PdfDocument, Project } from '../types';
import { translations } from '../i18n/translations';
import { composeLocationLabel, formatAxesLabel } from './locationParser';

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Opens a new browser tab synchronously during the user's click gesture so popup blockers
 * on Chrome, Safari (iOS/macOS), Firefox, and Edge never block the tab while async PDF/photo
 * canvases are being rendered.
 */
function openPreAllocatedTab(loadingTitle: string): Window | null {
  const win = window.open('', '_blank');
  if (win) {
    try {
      win.document.open();
      win.document.write(
        `<!doctype html><html><head><meta charset="utf-8" /><title>${escapeHtml(
          loadingTitle
        )}</title><style>body{font-family:'Rubik','Segoe UI',Arial,sans-serif;color:#14202E;background:#F5F6F7;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;font-size:15px;font-weight:600;}</style></head><body>${escapeHtml(
          loadingTitle
        )}</body></html>`
      );
      win.document.close();
    } catch {
      // Ignore if initial placeholder write is restricted
    }
  }
  return win;
}

function deliverHtmlToTabOrDownload(
  preWin: Window | null,
  htmlContent: string,
  fallbackFileName: string
): void {
  const htmlBlob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
  const htmlUrl = URL.createObjectURL(htmlBlob);
  if (preWin && !preWin.closed) {
    try {
      preWin.location.replace(htmlUrl);
      return;
    } catch {
      try {
        preWin.document.open();
        preWin.document.write(htmlContent);
        preWin.document.close();
        return;
      } catch {
        // Fall through
      }
    }
  }
  const win = window.open(htmlUrl, '_blank');
  if (!win) {
    const a = window.document.createElement('a');
    a.href = htmlUrl;
    a.download = fallbackFileName;
    a.click();
  }
}

/**
 * Renders every PDF page that has annotations (or page 1) with crisp numbered pins overlaid
 * onto high-DPI canvases, then opens a print-ready Field Supervision Report supporting Cyrillic,
 * Hebrew (RTL), and English typography plus embedded site photos.
 */
export async function exportAnnotatedSupervisionReport(params: {
  project: Project;
  document: PdfDocument;
  annotations: Annotation[];
  mediaByAnnotation: Map<string, MediaAttachment[]>;
  lang: Language;
}): Promise<void> {
  const { project, document: pdfDoc, annotations, mediaByAnnotation, lang } = params;
  const t = translations[lang];
  const isRtl = lang === 'he';
  const preWin = openPreAllocatedTab(t.generatingReport);

  try {
  const arrayBuffer = await pdfDoc.fileBlob.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

  const pagesWithPins = Array.from(
    new Set(annotations.length > 0 ? annotations.map((a) => a.pageNumber) : [1])
  ).sort((a, b) => a - b);

  const renderedPages: Array<{ pageNumber: number; dataUrl: string }> = [];

  for (const pageNo of pagesWithPins) {
    if (pageNo < 1 || pageNo > pdf.numPages) continue;
    const page = await pdf.getPage(pageNo);
    const viewport = page.getViewport({ scale: 1.8 });
    const canvas = window.document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    await page.render({ canvasContext: ctx, viewport }).promise;

    // Draw numbered pins on this page
    const pagePins = annotations.filter((a) => a.pageNumber === pageNo);
    for (const pin of pagePins) {
      const px = (pin.xPercent / 100) * canvas.width;
      const py = (pin.yPercent / 100) * canvas.height;
      const radius = Math.max(16, Math.round(Math.min(canvas.width, canvas.height) * 0.018));

      const fill =
        pin.status === 'resolved'
          ? '#157F3D'
          : pin.status === 'in_progress'
            ? '#0F52BA'
            : '#E05A00';

      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, radius + 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20, 32, 46, 0.24)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `bold ${Math.round(radius * 0.95)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(pin.pinNumber), px, py + 1);
      ctx.restore();
    }

    renderedPages.push({
      pageNumber: pageNo,
      dataUrl: canvas.toDataURL('image/jpeg', 0.88)
    });
  }

  // Convert photo attachments to data URLs for inline report display
  const photoUrlsByAnn = new Map<string, Array<{ url: string; time: string }>>();
  for (const ann of annotations) {
    const items = mediaByAnnotation.get(ann.id) || [];
    const photos: Array<{ url: string; time: string }> = [];
    for (const m of items) {
      if (m.type === 'photo') {
        const url = await blobToDataUrl(m.blob);
        photos.push({
          url,
          time: new Date(m.createdAt).toLocaleString(lang === 'he' ? 'he-IL' : lang === 'ru' ? 'ru-RU' : 'en-GB')
        });
      }
    }
    photoUrlsByAnn.set(ann.id, photos);
  }

  const locale = lang === 'he' ? 'he-IL' : lang === 'ru' ? 'ru-RU' : 'en-GB';
  const nowFormatted = new Date().toLocaleString(locale);

  const sortedAnnotations = [...annotations].sort(
    (a, b) => a.pageNumber - b.pageNumber || a.pinNumber - b.pinNumber
  );

  const reportHtml = `<!doctype html>
<html lang="${lang}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(project.name)} — ${escapeHtml(pdfDoc.name)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Rubik', 'Segoe UI', Arial, sans-serif;
      color: #14202E;
      margin: 0;
      padding: 16px;
      background: #FFFFFF;
      line-height: 1.45;
    }
    .header {
      border: 1.5px solid #14202E;
      padding: 14px 18px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      margin-bottom: 18px;
      background: #F5F6F7;
    }
    .header h1 { margin: 0 0 4px 0; font-size: 18px; }
    .meta { font-size: 12px; color: #425466; }
    .kpi-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 16px;
    }
    .kpi-chip {
      border: 1px solid #C5CFD8;
      padding: 6px 12px;
      font-size: 12px;
      background: #FAFBFD;
    }
    .sheet-block {
      margin-bottom: 20px;
      page-break-inside: avoid;
    }
    .sheet-title {
      font-size: 12.5px;
      font-weight: 600;
      margin-bottom: 5px;
      padding: 4px 8px;
      background: #14202E;
      color: #FFFFFF;
      display: inline-block;
    }
    .sheet-block img {
      width: 100%;
      border: 1px solid #D5DCE2;
      display: block;
    }
    .sheet-block {
      margin-bottom: 22px;
      page-break-inside: avoid;
    }
    .sheet-title {
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 6px;
      padding: 4px 8px;
      background: #14202E;
      color: #FFFFFF;
      display: inline-block;
    }
    .sheet-block img {
      width: 100%;
      border: 1px solid #D5DCE2;
      display: block;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
    }
    th, td {
      border: 1px solid #C5CFD8;
      padding: 9px 10px;
      vertical-align: top;
      text-align: start;
    }
    th {
      background: #14202E;
      color: #FFFFFF;
      font-weight: 600;
    }
    .pin-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 26px;
      height: 26px;
      border-radius: 999px;
      color: #FFF;
      font-weight: 700;
      font-family: monospace;
      padding: 0 7px;
    }
    .st-open { background: #E05A00; }
    .st-in_progress { background: #0F52BA; }
    .st-resolved { background: #157F3D; }
    .photos-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 8px;
    }
    .photo-card {
      width: 150px;
      border: 1px solid #D5DCE2;
      padding: 3px;
      background: #FAFBFD;
    }
    .photo-card img {
      width: 100%;
      height: 105px;
      object-fit: cover;
      display: block;
    }
    .photo-time {
      font-size: 10px;
      color: #52657A;
      margin-top: 3px;
      font-family: monospace;
    }
    .media-pills {
      margin-top: 6px;
      font-size: 11px;
      color: #0F52BA;
    }
    .print-bar {
      margin-bottom: 14px;
      display: flex;
      gap: 10px;
    }
    .print-btn {
      background: #0F52BA;
      color: #FFF;
      border: none;
      padding: 8px 16px;
      font-size: 13px;
      font-weight: 600;
      border-radius: 6px;
      cursor: pointer;
    }
    @media print {
      .print-bar { display: none; }
      body { padding: 0; }
    }
  </style>
</head>
<body>
  <div class="print-bar">
    <button class="print-btn" onclick="window.print()">🖨️ ${escapeHtml(t.exportReport)} (Print / Save as PDF)</button>
  </div>
  <div class="header">
    <div>
      <h1>${escapeHtml(project.name)} (${escapeHtml(project.code)})</h1>
      <div class="meta">${escapeHtml(project.location)} | ${escapeHtml(pdfDoc.name)}${
        pdfDoc.level ? ` | ${escapeHtml(t.levelLabel)}: ${escapeHtml(pdfDoc.level)}` : ''
      }</div>
    </div>
    <div class="meta" style="text-align: end;">
      <div><strong>${escapeHtml(t.appTitle)}</strong> — ${escapeHtml(t.appSubtitle)}</div>
      <div>${escapeHtml(nowFormatted)}</div>
      <div>${escapeHtml(t.pinsCount)}: <strong>${sortedAnnotations.length}</strong></div>
    </div>
  </div>

  ${renderedPages
    .map(
      (rp) => `
    <div class="sheet-block">
      <div class="sheet-title">${escapeHtml(t.pageOf)} ${rp.pageNumber} / ${pdfDoc.pageCount}</div>
      <img src="${rp.dataUrl}" alt="Page ${rp.pageNumber}" />
    </div>`
    )
    .join('')}

  <table>
    <thead>
      <tr>
        <th style="width: 68px;">#</th>
        <th style="width: 155px;">${escapeHtml(t.noteLocationLabel)}</th>
        <th style="width: 140px;">${escapeHtml(t.createdLabel)} / ${escapeHtml(t.statusLabel)}</th>
        <th style="width: 120px;">${escapeHtml(t.categoryLabel)}</th>
        <th>${escapeHtml(t.remarkTextLabel)} &amp; ${escapeHtml(t.mediaSection)}</th>
      </tr>
    </thead>
    <tbody>
      ${sortedAnnotations
        .map((ann) => {
          const photos = photoUrlsByAnn.get(ann.id) || [];
          const allMedia = mediaByAnnotation.get(ann.id) || [];
          const videoCount = allMedia.filter((m) => m.type === 'video').length;
          const audioCount = allMedia.filter((m) => m.type === 'audio').length;
          const effLoc =
            composeLocationLabel({
              room: ann.room,
              level: ann.level || pdfDoc.level,
              axes: ann.axes || formatAxesLabel(ann.axisLetter, ann.axisNumber)
            }) || (ann.location || '').trim();

          return `
        <tr>
          <td>
            <span class="pin-badge st-${ann.status}">#${ann.pinNumber}</span>
            <div class="meta" style="margin-top:4px;">${escapeHtml(t.pageOf)} ${ann.pageNumber}</div>
          </td>
          <td style="font-weight: 500;">${escapeHtml(effLoc || '—')}</td>
          <td>
            <div style="font-family:monospace;font-size:11.5px;">${escapeHtml(
              new Date(ann.createdAt).toLocaleString(locale)
            )}</div>
            <div style="margin-top:4px;font-weight:600;">${escapeHtml(t.statuses[ann.status])}</div>
          </td>
          <td>${escapeHtml(ann.category || '—')}</td>
          <td>
            <div style="white-space:pre-wrap;">${escapeHtml(ann.text || '—')}</div>
            ${
              videoCount > 0 || audioCount > 0
                ? `<div class="media-pills">🎥 ${t.recordVideo}: ${videoCount} | 🎙️ ${t.recordAudio}: ${audioCount}</div>`
                : ''
            }
            ${
              photos.length > 0
                ? `<div class="photos-grid">${photos
                    .map(
                      (p) => `
                  <div class="photo-card">
                    <img src="${p.url}" alt="Site photo" />
                    <div class="photo-time">${escapeHtml(p.time)}</div>
                  </div>`
                    )
                    .join('')}</div>`
                : ''
            }
          </td>
        </tr>`;
        })
        .join('')}
    </tbody>
  </table>
</body>
</html>`;

  deliverHtmlToTabOrDownload(preWin, reportHtml, `${project.code}_${pdfDoc.sheetCode}_Report.html`);
  } catch (err) {
    if (preWin && !preWin.closed) preWin.close();
    throw err;
  }
}

/**
 * Exports a project-wide Field Supervision Report covering all project-level notes
 * (not bound to a PDF sheet) as well as sheet annotations, with timestamps and embedded photos.
 */
export async function exportProjectNotesSummaryReport(params: {
  project: Project;
  documents: PdfDocument[];
  annotations: Annotation[];
  mediaByAnnotation: Map<string, MediaAttachment[]>;
  lang: Language;
  filterSummary?: string;
}): Promise<void> {
  const { project, documents, annotations, mediaByAnnotation, lang, filterSummary } = params;
  const t = translations[lang];
  const isRtl = lang === 'he';
  const locale = lang === 'he' ? 'he-IL' : lang === 'ru' ? 'ru-RU' : 'en-GB';
  const nowFormatted = new Date().toLocaleString(locale);
  const preWin = openPreAllocatedTab(t.generatingReport);

  try {
  const docById = new Map<string, PdfDocument>();
  for (const d of documents) docById.set(d.id, d);

  const openCount = annotations.filter((a) => a.status === 'open').length;
  const inProgressCount = annotations.filter((a) => a.status === 'in_progress').length;
  const resolvedCount = annotations.filter((a) => a.status === 'resolved').length;

  // Render marked-up PDF sheets for all drawings that have pins in the exported slice
  const renderedSheets: Array<{
    sheetTitle: string;
    pageNumber: number;
    pageCount: number;
    dataUrl: string;
  }> = [];

  const pinsByDoc = new Map<string, Annotation[]>();
  for (const ann of annotations) {
    if (!ann.documentId) continue;
    const arr = pinsByDoc.get(ann.documentId) || [];
    arr.push(ann);
    pinsByDoc.set(ann.documentId, arr);
  }

  for (const [docId, docPins] of pinsByDoc.entries()) {
    const pdfDoc = docById.get(docId);
    if (!pdfDoc) continue;
    try {
      const arrayBuffer = await pdfDoc.fileBlob.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      const pagesWithPins = Array.from(new Set(docPins.map((a) => a.pageNumber))).sort(
        (a, b) => a - b
      );

      for (const pageNo of pagesWithPins) {
        if (pageNo < 1 || pageNo > pdf.numPages) continue;
        const page = await pdf.getPage(pageNo);
        const viewport = page.getViewport({ scale: 1.65 });
        const canvas = window.document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        await page.render({ canvasContext: ctx, viewport }).promise;

        const pagePins = docPins.filter((a) => a.pageNumber === pageNo);
        for (const pin of pagePins) {
          const px = (pin.xPercent / 100) * canvas.width;
          const py = (pin.yPercent / 100) * canvas.height;
          const radius = Math.max(16, Math.round(Math.min(canvas.width, canvas.height) * 0.018));
          const fill =
            pin.status === 'resolved'
              ? '#157F3D'
              : pin.status === 'in_progress'
                ? '#0F52BA'
                : '#E05A00';

          ctx.save();
          ctx.beginPath();
          ctx.arc(px, py, radius + 4, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(20, 32, 46, 0.24)';
          ctx.fill();

          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#FFFFFF';
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.font = `bold ${Math.round(radius * 0.95)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(pin.pinNumber), px, py + 1);
          ctx.restore();
        }

        renderedSheets.push({
          sheetTitle: `${pdfDoc.sheetCode} — ${pdfDoc.name}${
            pdfDoc.level ? ` (${t.levelLabel}: ${pdfDoc.level})` : ''
          }`,
          pageNumber: pageNo,
          pageCount: pdfDoc.pageCount,
          dataUrl: canvas.toDataURL('image/jpeg', 0.86)
        });
      }
      await pdf.destroy();
    } catch (err) {
      console.warn('Could not render PDF sheet into summary report:', err);
    }
  }

  const photoUrlsByAnn = new Map<string, Array<{ url: string; time: string }>>();
  for (const ann of annotations) {
    const items = mediaByAnnotation.get(ann.id) || [];
    const photos: Array<{ url: string; time: string }> = [];
    for (const m of items) {
      if (m.type === 'photo') {
        const url = await blobToDataUrl(m.blob);
        photos.push({
          url,
          time: new Date(m.createdAt).toLocaleString(locale)
        });
      }
    }
    photoUrlsByAnn.set(ann.id, photos);
  }

  const sorted = [...annotations].sort((a, b) => b.createdAt - a.createdAt);

  const reportHtml = `<!doctype html>
<html lang="${lang}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(project.name)} — ${escapeHtml(t.allRemarks)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Rubik', 'Segoe UI', Arial, sans-serif;
      color: #14202E;
      margin: 0;
      padding: 16px;
      background: #FFFFFF;
      line-height: 1.45;
    }
    .header {
      border: 1.5px solid #14202E;
      padding: 14px 18px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      margin-bottom: 18px;
      background: #F5F6F7;
    }
    .header h1 { margin: 0 0 4px 0; font-size: 18px; }
    .meta { font-size: 12px; color: #425466; }
    .kpi-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 16px;
    }
    .kpi-chip {
      border: 1px solid #C5CFD8;
      padding: 6px 12px;
      font-size: 12px;
      background: #FAFBFD;
    }
    .sheet-block {
      margin-bottom: 20px;
      page-break-inside: avoid;
    }
    .sheet-title {
      font-size: 12.5px;
      font-weight: 600;
      margin-bottom: 5px;
      padding: 4px 8px;
      background: #14202E;
      color: #FFFFFF;
      display: inline-block;
    }
    .sheet-block img {
      width: 100%;
      border: 1px solid #D5DCE2;
      display: block;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
    }
    th, td {
      border: 1px solid #C5CFD8;
      padding: 9px 10px;
      vertical-align: top;
      text-align: start;
    }
    th {
      background: #14202E;
      color: #FFFFFF;
      font-weight: 600;
    }
    .pin-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 26px;
      height: 26px;
      border-radius: 999px;
      color: #FFF;
      font-weight: 700;
      font-family: monospace;
      padding: 0 7px;
    }
    .st-open { background: #E05A00; }
    .st-in_progress { background: #0F52BA; }
    .st-resolved { background: #157F3D; }
    .photos-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 8px;
    }
    .photo-card {
      width: 150px;
      border: 1px solid #D5DCE2;
      padding: 3px;
      background: #FAFBFD;
    }
    .photo-card img {
      width: 100%;
      height: 105px;
      object-fit: cover;
      display: block;
    }
    .photo-time {
      font-size: 10px;
      color: #52657A;
      margin-top: 3px;
      font-family: monospace;
    }
    .media-pills {
      margin-top: 6px;
      font-size: 11px;
      color: #0F52BA;
    }
    .print-bar { margin-bottom: 14px; }
    .print-btn {
      background: #0F52BA;
      color: #FFF;
      border: none;
      padding: 8px 16px;
      font-size: 13px;
      font-weight: 600;
      border-radius: 6px;
      cursor: pointer;
    }
    @media print {
      .print-bar { display: none; }
      body { padding: 0; }
    }
  </style>
</head>
<body>
  <div class="print-bar">
    <button class="print-btn" onclick="window.print()">🖨️ ${escapeHtml(t.exportReport)} (Print / Save as PDF)</button>
  </div>
  <div class="header">
    <div>
      <h1>${escapeHtml(project.name)} (${escapeHtml(project.code)})</h1>
      <div class="meta">${escapeHtml(project.location || '—')}${project.category ? ` | ${escapeHtml(project.category)}` : ''}</div>
      ${
        filterSummary
          ? `<div class="meta" style="margin-top:4px;color:#0F52BA;font-weight:600;">${escapeHtml(t.reportFilterScopeLabel)}: ${escapeHtml(filterSummary)}</div>`
          : ''
      }
    </div>
    <div class="meta" style="text-align: end;">
      <div><strong>${escapeHtml(t.appTitle)}</strong> — ${escapeHtml(t.allRemarks)}</div>
      <div>${escapeHtml(nowFormatted)}</div>
      <div>${escapeHtml(t.pinsCount)}: <strong>${sorted.length}</strong></div>
    </div>
  </div>

  <div class="kpi-strip">
    <div class="kpi-chip"><strong>${escapeHtml(t.summaryTotal)}:</strong> ${sorted.length}</div>
    <div class="kpi-chip" style="border-inline-start: 3px solid #E05A00;"><strong>${escapeHtml(t.statuses.open)}:</strong> ${openCount}</div>
    <div class="kpi-chip" style="border-inline-start: 3px solid #0F52BA;"><strong>${escapeHtml(t.statuses.in_progress)}:</strong> ${inProgressCount}</div>
    <div class="kpi-chip" style="border-inline-start: 3px solid #157F3D;"><strong>${escapeHtml(t.statuses.resolved)}:</strong> ${resolvedCount}</div>
  </div>

  ${renderedSheets
    .map(
      (rp) => `
    <div class="sheet-block">
      <div class="sheet-title">${escapeHtml(rp.sheetTitle)} (${escapeHtml(t.pageOf)} ${rp.pageNumber} / ${rp.pageCount})</div>
      <img src="${rp.dataUrl}" alt="Page ${rp.pageNumber}" />
    </div>`
    )
    .join('')}

  <table>
    <thead>
      <tr>
        <th style="width: 92px;">#</th>
        <th style="width: 160px;">${escapeHtml(t.noteLocationLabel)}</th>
        <th style="width: 140px;">${escapeHtml(t.createdLabel)} / ${escapeHtml(t.statusLabel)}</th>
        <th style="width: 120px;">${escapeHtml(t.categoryLabel)}</th>
        <th>${escapeHtml(t.remarkTextLabel)} &amp; ${escapeHtml(t.mediaSection)}</th>
      </tr>
    </thead>
    <tbody>
      ${sorted
        .map((ann) => {
          const doc = ann.documentId ? docById.get(ann.documentId) : undefined;
          const planLabel = ann.documentId
            ? `${doc ? doc.sheetCode : 'PDF'} (${t.pageOf} ${ann.pageNumber})`
            : '';
          const effLoc =
            composeLocationLabel({
              room: ann.room,
              level: ann.level || doc?.level,
              axes: ann.axes || formatAxesLabel(ann.axisLetter, ann.axisNumber)
            }) || (ann.location || '').trim();
          const photos = photoUrlsByAnn.get(ann.id) || [];
          const allMedia = mediaByAnnotation.get(ann.id) || [];
          const videoCount = allMedia.filter((m) => m.type === 'video').length;
          const audioCount = allMedia.filter((m) => m.type === 'audio').length;

          return `
        <tr>
          <td>
            <span class="pin-badge st-${ann.status}">#${ann.pinNumber}</span>
            ${
              planLabel
                ? `<div class="meta" style="margin-top:4px;">${escapeHtml(planLabel)}</div>`
                : ''
            }
          </td>
          <td style="font-weight: 500;">${escapeHtml(effLoc || '—')}</td>
          <td>
            <div style="font-family:monospace;font-size:11.5px;">${escapeHtml(
              new Date(ann.createdAt).toLocaleString(locale)
            )}</div>
            <div style="margin-top:4px;font-weight:600;">${escapeHtml(t.statuses[ann.status])}</div>
          </td>
          <td>${escapeHtml(ann.category || '—')}</td>
          <td>
            <div style="white-space:pre-wrap;">${escapeHtml(ann.text || '—')}</div>
            ${
              videoCount > 0 || audioCount > 0
                ? `<div class="media-pills">🎥 ${t.recordVideo}: ${videoCount} | 🎙️ ${t.recordAudio}: ${audioCount}</div>`
                : ''
            }
            ${
              photos.length > 0
                ? `<div class="photos-grid">${photos
                    .map(
                      (p) => `
                  <div class="photo-card">
                    <img src="${p.url}" alt="Site photo" />
                    <div class="photo-time">${escapeHtml(p.time)}</div>
                  </div>`
                    )
                    .join('')}</div>`
                : ''
            }
          </td>
        </tr>`;
        })
        .join('')}
    </tbody>
  </table>
</body>
</html>`;

  deliverHtmlToTabOrDownload(preWin, reportHtml, `${project.code}_Notes_Report.html`);
  } catch (err) {
    if (preWin && !preWin.closed) preWin.close();
    throw err;
  }
}

async function photoBlobToSizedJpegDataUrl(
  blob: Blob,
  displayWidthPx = 360
): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const objUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      const natW = img.naturalWidth || 800;
      const natH = img.naturalHeight || 600;
      const maxEncodeW = 1280;
      const scale = natW > maxEncodeW ? maxEncodeW / natW : 1;
      const encW = Math.max(1, Math.round(natW * scale));
      const encH = Math.max(1, Math.round(natH * scale));
      const canvas = window.document.createElement('canvas');
      canvas.width = encW;
      canvas.height = encH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas 2D unavailable'));
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, encW, encH);
      ctx.drawImage(img, 0, 0, encW, encH);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      const dispW = Math.min(displayWidthPx, encW);
      const dispH = Math.max(1, Math.round((encH / encW) * dispW));
      resolve({ dataUrl, width: dispW, height: dispH });
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objUrl);
      reject(err);
    };
    img.src = objUrl;
  });
}

/**
 * Opens a standalone interactive HTML Supervision List Report in a new browser tab
 * matching the PDF report visual structure, with a dedicated pure Location column
 * (no project name / no "Объект"), all photos visible, per-photo image clipboard copy,
 * and per-remark rich HTML+images clipboard copy.
 */
export async function openInteractiveHtmlListReport(params: {
  project: Project;
  documents: PdfDocument[];
  annotations: Annotation[];
  mediaByAnnotation: Map<string, MediaAttachment[]>;
  lang: Language;
  filterSummary?: string;
}): Promise<void> {
  const { project, documents, annotations, mediaByAnnotation, lang, filterSummary } = params;
  const t = translations[lang];
  const isRtl = lang === 'he';
  const locale = lang === 'he' ? 'he-IL' : lang === 'ru' ? 'ru-RU' : 'en-GB';
  const nowFormatted = new Date().toLocaleString(locale);
  const preWin = openPreAllocatedTab(`${project.name} — ${t.openListTab}`);

  try {
  const docById = new Map<string, PdfDocument>();
  for (const d of documents) docById.set(d.id, d);

  const sorted = [...annotations].sort((a, b) => {
    const aHasDoc = Boolean(a.documentId);
    const bHasDoc = Boolean(b.documentId);
    if (aHasDoc !== bHasDoc) return aHasDoc ? -1 : 1;
    if (aHasDoc && bHasDoc) {
      const da = docById.get(a.documentId);
      const dbDoc = docById.get(b.documentId);
      const cmp = (da?.sheetCode || '').localeCompare(dbDoc?.sheetCode || '');
      if (cmp !== 0) return cmp;
      if (a.pageNumber !== b.pageNumber) return a.pageNumber - b.pageNumber;
    }
    return a.pinNumber - b.pinNumber;
  });

  const photosByAnn = new Map<
    string,
    Array<{ id: string; dataUrl: string; width: number; height: number; time: string }>
  >();

  for (const ann of sorted) {
    const items = (mediaByAnnotation.get(ann.id) || [])
      .filter((m) => m.type === 'photo')
      .sort((a, b) => a.createdAt - b.createdAt);
    const converted: Array<{
      id: string;
      dataUrl: string;
      width: number;
      height: number;
      time: string;
    }> = [];
    for (const ph of items) {
      try {
        const sized = await photoBlobToSizedJpegDataUrl(ph.blob, 360);
        converted.push({
          id: ph.id,
          dataUrl: sized.dataUrl,
          width: sized.width,
          height: sized.height,
          time: new Date(ph.createdAt).toLocaleString(locale)
        });
      } catch {
        const fallbackUrl = await blobToDataUrl(ph.blob);
        converted.push({
          id: ph.id,
          dataUrl: fallbackUrl,
          width: 360,
          height: 250,
          time: new Date(ph.createdAt).toLocaleString(locale)
        });
      }
    }
    photosByAnn.set(ann.id, converted);
  }

  const copySvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="ic-copy" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;
  const checkSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="ic-check" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>`;

  const htmlDoc = `<!doctype html>
<html lang="${lang}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(project.name)} — ${escapeHtml(t.openListTab)} (HTML)</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Rubik', 'Segoe UI', Arial, sans-serif;
      color: #14202E;
      margin: 0;
      padding: 18px;
      background: #F5F6F7;
      line-height: 1.45;
    }
    .page-sheet {
      max-width: 1180px;
      margin: 0 auto;
      background: #FFFFFF;
      border: 1px solid #D5DCE2;
      padding: 18px;
    }
    .top-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 14px;
    }
    .search-input {
      flex: 1 1 240px;
      max-width: 420px;
      border: 1px solid #C5CFD8;
      border-radius: 6px;
      padding: 8px 11px;
      font-family: inherit;
      font-size: 14px;
      background: #FAFBFD;
    }
    .top-btns {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .btn-action {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #0F52BA;
      color: #FFFFFF;
      border: 1px solid #0F52BA;
      padding: 8px 14px;
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      border-radius: 6px;
      cursor: pointer;
    }
    .btn-action.secondary {
      background: #F5F6F7;
      color: #14202E;
      border-color: #C5CFD8;
    }
    .btn-action:hover { opacity: 0.94; }
    .header {
      border: 1.5px solid #14202E;
      padding: 13px 16px;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: 14px;
      margin-bottom: 16px;
      background: #F5F6F7;
    }
    .header h1 { margin: 0 0 4px 0; font-size: 18px; }
    .meta { font-size: 12px; color: #425466; }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    th, td {
      border: 1px solid #C5CFD8;
      padding: 10px 11px;
      vertical-align: top;
      text-align: start;
    }
    thead th {
      background: #14202E;
      color: #FFFFFF;
      font-weight: 600;
    }
    .pin-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 28px;
      height: 26px;
      border-radius: 999px;
      color: #FFF;
      font-weight: 700;
      font-family: monospace;
      padding: 0 8px;
    }
    .st-open { background: #E05A00; }
    .st-in_progress { background: #0F52BA; }
    .st-resolved { background: #157F3D; }
    .note-cell-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
    }
    .note-text {
      flex: 1 1 0;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .photos-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 10px;
    }
    .photo-card {
      width: 180px;
      max-width: 100%;
      border: 1px solid #D5DCE2;
      padding: 4px;
      background: #FAFBFD;
      border-radius: 4px;
    }
    .photo-img-wrap {
      position: relative;
      width: 100%;
    }
    .photo-card img {
      width: 100%;
      height: 124px;
      object-fit: cover;
      display: block;
      background: #14202E;
    }
    .photo-time {
      font-size: 10.5px;
      color: #52657A;
      margin-top: 4px;
      font-family: monospace;
    }
    .copy-wrap {
      position: relative;
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    }
    .photo-copy-wrap {
      position: absolute;
      top: 5px;
      inset-inline-end: 5px;
    }
    .btn-copy-note {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      background: #F5F6F7;
      color: #14202E;
      border: 1px solid #C5CFD8;
      border-radius: 6px;
      padding: 5px 9px;
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .btn-copy-note:hover { background: #E7EDF3; }
    .btn-copy-note[data-copied] {
      background: #EAF6EE;
      border-color: #9ED6B5;
      color: #157F3D;
    }
    .btn-copy-photo {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: 5px;
      border: 1px solid rgba(255,255,255,0.6);
      background: rgba(20, 32, 46, 0.84);
      color: #FFFFFF;
      padding: 0;
      cursor: pointer;
      box-shadow: 0 2px 6px rgba(20,32,46,0.35);
    }
    .btn-copy-photo:hover { background: #14202E; }
    .btn-copy-photo[data-copied] {
      background: #157F3D;
      border-color: #B7E4C7;
    }
    .ic-check { display: none; }
    [data-copied] .ic-copy { display: none; }
    [data-copied] .ic-check { display: inline-block; }
    .copy-tip {
      position: absolute;
      bottom: calc(100% + 5px);
      inset-inline-end: 0;
      background: #14202E;
      color: #FFFFFF;
      font-size: 11px;
      font-weight: 600;
      padding: 3px 7px;
      border-radius: 4px;
      white-space: nowrap;
      pointer-events: none;
      opacity: 0;
      transition: opacity 140ms ease;
      z-index: 10;
    }
    [data-copied] + .copy-tip,
    [data-failed] + .copy-tip {
      opacity: 1;
    }
    @media (max-width: 680px) {
      body { padding: 8px; }
      .page-sheet { padding: 10px; }
      table, thead, tbody, tr, th, td { display: block; }
      thead { display: none; }
      tbody tr {
        border: 1px solid #C5CFD8;
        margin-bottom: 12px;
      }
      th, td {
        border: none;
        border-bottom: 1px solid #E1E6EC;
      }
      td:last-child { border-bottom: none; }
      .col-loc-cell::before {
        content: "${escapeHtml(t.noteLocationLabel)}: ";
        font-weight: 600;
        color: #425466;
      }
      .photo-card { width: calc(50% - 5px); min-width: 130px; }
    }
    @media print {
      body { background: #FFF; padding: 0; }
      .page-sheet { border: none; padding: 0; max-width: none; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="page-sheet">
    <div class="top-actions no-print">
      <input
        id="list-filter-input"
        type="search"
        class="search-input"
        placeholder="${escapeHtml(t.searchPlaceholder)}"
        aria-label="${escapeHtml(t.searchPlaceholder)}"
      />
      <div class="top-btns">
        <span class="copy-wrap">
          <button type="button" id="btn-copy-all-rows" class="btn-action">
            ${copySvg}${checkSvg}
            <span>${escapeHtml(t.copyAllBtn)}</span>
          </button>
          <span class="copy-tip" role="status"></span>
        </span>
        <button type="button" class="btn-action secondary" onclick="window.print()">
          🖨️ PDF / Print
        </button>
      </div>
    </div>

    <div class="header">
      <div>
        <h1>${escapeHtml(project.name)} (${escapeHtml(project.code)})</h1>
        <div class="meta">${escapeHtml(project.location || '—')}${
          project.category ? ` | ${escapeHtml(project.category)}` : ''
        }</div>
        ${
          filterSummary
            ? `<div class="meta" style="margin-top:4px;color:#0F52BA;font-weight:600;">${escapeHtml(t.reportFilterScopeLabel)}: ${escapeHtml(filterSummary)}</div>`
            : ''
        }
      </div>
      <div class="meta" style="text-align: end;">
        <div><strong>${escapeHtml(t.appTitle)}</strong> — ${escapeHtml(t.openListTab)}</div>
        <div>${escapeHtml(nowFormatted)}</div>
        <div>${escapeHtml(t.pinsCount)}: <strong id="visible-count">${sorted.length}</strong></div>
      </div>
    </div>

    <table id="remarks-html-table">
      <thead>
        <tr>
          <th style="width: 96px;">#</th>
          <th style="width: 175px;">${escapeHtml(t.noteLocationLabel)}</th>
          <th style="width: 138px;">${escapeHtml(t.createdLabel)} / ${escapeHtml(t.statusLabel)}</th>
          <th>${escapeHtml(t.remarkTextLabel)}</th>
        </tr>
      </thead>
      <tbody>
        ${sorted
          .map((ann) => {
            const doc = ann.documentId ? docById.get(ann.documentId) : undefined;
            const planLabel = ann.documentId
              ? `${doc ? doc.sheetCode : 'PDF'} (${t.pageOf} ${ann.pageNumber})`
              : '';
            const pureLoc =
              composeLocationLabel({
                room: ann.room,
                level: ann.level || doc?.level,
                axes: ann.axes || formatAxesLabel(ann.axisLetter, ann.axisNumber)
              }) || (ann.location || '').trim();
            const photos = photosByAnn.get(ann.id) || [];
            const allMedia = mediaByAnnotation.get(ann.id) || [];
            const videoCount = allMedia.filter((m) => m.type === 'video').length;
            const audioCount = allMedia.filter((m) => m.type === 'audio').length;

            return `
        <tr
          class="remark-tr"
          data-pin="#${ann.pinNumber}"
          data-plan="${escapeHtml(planLabel)}"
          data-loc="${escapeHtml(pureLoc)}"
          data-text="${escapeHtml(ann.text || '—')}"
        >
          <td>
            <span class="pin-badge st-${ann.status}">#${ann.pinNumber}</span>
            ${
              planLabel
                ? `<div class="meta" style="margin-top:4px;">${escapeHtml(planLabel)}</div>`
                : ''
            }
          </td>
          <td class="col-loc-cell" style="font-weight: 500;">${escapeHtml(pureLoc || '—')}</td>
          <td>
            <div style="font-family:monospace;font-size:11.5px;">${escapeHtml(
              new Date(ann.createdAt).toLocaleString(locale)
            )}</div>
            <div style="margin-top:4px;font-weight:600;">${escapeHtml(t.statuses[ann.status])}</div>
          </td>
          <td>
            <div class="note-cell-top">
              <div class="note-text">${escapeHtml(ann.text || '—')}</div>
              <span class="copy-wrap no-print">
                <button type="button" class="btn-copy-note" data-copy-row="1">
                  ${copySvg}${checkSvg}
                  <span>${escapeHtml(t.copyItemLabel)}</span>
                </button>
                <span class="copy-tip" role="status"></span>
              </span>
            </div>
            ${
              videoCount > 0 || audioCount > 0
                ? `<div class="meta" style="margin-top:6px;color:#0F52BA;">🎥 ${escapeHtml(t.recordVideo)}: ${videoCount} | 🎙️ ${escapeHtml(t.recordAudio)}: ${audioCount}</div>`
                : ''
            }
            ${
              photos.length > 0
                ? `<div class="photos-grid">${photos
                    .map(
                      (p) => `
                  <div class="photo-card">
                    <div class="photo-img-wrap">
                      <a href="${p.dataUrl}" target="_blank" rel="noreferrer">
                        <img
                          class="note-photo-img"
                          src="${p.dataUrl}"
                          width="${p.width}"
                          height="${p.height}"
                          data-w="${p.width}"
                          data-h="${p.height}"
                          alt="Photo"
                        />
                      </a>
                      <span class="copy-wrap photo-copy-wrap no-print">
                        <button
                          type="button"
                          class="btn-copy-photo"
                          data-copy-photo="1"
                          aria-label="${escapeHtml(t.copyPhotoLabel)}"
                          title="${escapeHtml(t.copyPhotoLabel)}"
                        >
                          ${copySvg}${checkSvg}
                        </button>
                        <span class="copy-tip" role="status"></span>
                      </span>
                    </div>
                    <div class="photo-time">${escapeHtml(p.time)}</div>
                  </div>`
                    )
                    .join('')}</div>`
                : ''
            }
          </td>
        </tr>`;
          })
          .join('')}
      </tbody>
    </table>
  </div>

  <script>
    (function () {
      const MSG_OK = ${JSON.stringify(t.copiedShort)};
      const MSG_ERR = ${JSON.stringify(t.copyFailedShort)};
      const LOC_LABEL = ${JSON.stringify(t.noteLocationLabel)};
      const TEXT_LABEL = ${JSON.stringify(t.remarkTextLabel)};
      const timers = new WeakMap();
      let lastMsg = '';

      function escapeH(s) {
        return String(s || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      function flash(btn, ok) {
        const tip = btn.nextElementSibling;
        if (timers.has(btn)) clearTimeout(timers.get(btn));
        btn.removeAttribute('data-copied');
        btn.removeAttribute('data-failed');
        let msg = ok ? MSG_OK : MSG_ERR;
        if (msg === lastMsg) msg += '\\u00A0';
        lastMsg = msg;
        if (tip) tip.textContent = '';
        void btn.offsetWidth;
        btn.setAttribute(ok ? 'data-copied' : 'data-failed', '');
        requestAnimationFrame(function () {
          if (tip) tip.textContent = msg;
        });
        timers.set(
          btn,
          setTimeout(function () {
            btn.removeAttribute('data-copied');
            btn.removeAttribute('data-failed');
            if (tip) tip.textContent = '';
          }, 1800)
        );
      }

      function legacyRichCopy(html) {
        const prev = document.activeElement;
        const host = document.createElement('div');
        host.setAttribute('contenteditable', 'true');
        host.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none;';
        host.innerHTML = html;
        document.body.appendChild(host);
        const sel = window.getSelection();
        const saved = [];
        if (sel) {
          for (let i = 0; i < sel.rangeCount; i++) saved.push(sel.getRangeAt(i).cloneRange());
          sel.removeAllRanges();
          const r = document.createRange();
          r.selectNodeContents(host);
          sel.addRange(r);
        }
        try {
          return document.execCommand('copy');
        } finally {
          if (sel) {
            sel.removeAllRanges();
            for (const r of saved) sel.addRange(r);
          }
          host.remove();
          if (prev && prev.focus) prev.focus({ preventScroll: true });
        }
      }

      function imgElementToPngBlob(imgEl) {
        return new Promise(function (resolve, reject) {
          const w = imgEl.naturalWidth || 800;
          const h = imgEl.naturalHeight || 600;
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          if (!ctx) return reject(new Error('No 2d ctx'));
          ctx.drawImage(imgEl, 0, 0, w, h);
          c.toBlob(function (b) {
            if (b) resolve(b);
            else reject(new Error('toBlob failed'));
          }, 'image/png');
        });
      }

      async function copyPhoto(btn) {
        const card = btn.closest('.photo-card');
        const img = card ? card.querySelector('img.note-photo-img') : null;
        if (!img) return flash(btn, false);
        if (navigator.clipboard && navigator.clipboard.write && typeof ClipboardItem !== 'undefined') {
          try {
            await navigator.clipboard.write([
              new ClipboardItem({ 'image/png': imgElementToPngBlob(img) })
            ]);
            return flash(btn, true);
          } catch (_) {
            try {
              const png = await imgElementToPngBlob(img);
              await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
              return flash(btn, true);
            } catch (_e) {}
          }
        }
        const w = img.getAttribute('data-w') || '360';
        const h = img.getAttribute('data-h') || '250';
        flash(btn, legacyRichCopy('<img src="' + img.src + '" width="' + w + '" height="' + h + '" />'));
      }

      async function writeRichHtmlAndText(html, plain) {
        if (navigator.clipboard && navigator.clipboard.write && typeof ClipboardItem !== 'undefined') {
          try {
            await navigator.clipboard.write([
              new ClipboardItem({
                'text/html': new Blob([html], { type: 'text/html' }),
                'text/plain': new Blob([plain], { type: 'text/plain' })
              })
            ]);
            return true;
          } catch (_) {}
        }
        if (legacyRichCopy(html)) return true;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          try {
            await navigator.clipboard.writeText(plain);
            return true;
          } catch (_) {}
        }
        return false;
      }

      function buildRowPayload(tr) {
        const pin = tr.getAttribute('data-pin') || '';
        const plan = tr.getAttribute('data-plan') || '';
        const loc = tr.getAttribute('data-loc') || '';
        const txt = tr.getAttribute('data-text') || '—';
        const imgs = Array.from(tr.querySelectorAll('img.note-photo-img'));

        const plainBits = [pin];
        if (plan) plainBits.push(plan);
        if (loc) plainBits.push(loc);
        const plain = plainBits.join(' | ') + ' — ' + txt;

        const metaHtml = ['<strong>' + escapeH(pin) + '</strong>'];
        if (plan) metaHtml.push(escapeH(plan));
        if (loc) metaHtml.push('<strong>' + escapeH(LOC_LABEL) + ':</strong> ' + escapeH(loc));

        const imgsHtml = imgs
          .map(function (im, idx) {
            const w = im.getAttribute('data-w') || '360';
            const h = im.getAttribute('data-h') || '250';
            return (
              '<p style="margin:8px 0;"><img src="' +
              im.src +
              '" width="' +
              w +
              '" height="' +
              h +
              '" style="max-width:' +
              w +
              'px;height:auto;display:block;border:1px solid #D5DCE2;" alt="Photo ' +
              (idx + 1) +
              '" /></p>'
            );
          })
          .join('');

        const html =
          '<div style="font-family:Rubik,Segoe UI,Arial,sans-serif;color:#14202E;line-height:1.45;">' +
          '<p style="margin:0 0 6px 0;font-size:13px;">' +
          metaHtml.join(' &nbsp;|&nbsp; ') +
          '</p>' +
          '<p style="margin:0 0 8px 0;font-size:14px;white-space:pre-wrap;">' +
          escapeH(txt) +
          '</p>' +
          imgsHtml +
          '</div>';

        return { html: html, plain: plain, pin: pin, plan: plan, loc: loc, txt: txt, imgs: imgs };
      }

      document.addEventListener('click', function (ev) {
        const photoBtn = ev.target.closest('[data-copy-photo]');
        if (photoBtn) {
          copyPhoto(photoBtn);
          return;
        }
        const rowBtn = ev.target.closest('[data-copy-row]');
        if (rowBtn) {
          const tr = rowBtn.closest('tr.remark-tr');
          if (!tr) return;
          const p = buildRowPayload(tr);
          writeRichHtmlAndText(p.html, p.plain).then(function (ok) {
            flash(rowBtn, ok);
          });
        }
      });

      const copyAllBtn = document.getElementById('btn-copy-all-rows');
      if (copyAllBtn) {
        copyAllBtn.addEventListener('click', function () {
          const visibleRows = Array.from(document.querySelectorAll('tr.remark-tr')).filter(
            function (tr) {
              return tr.style.display !== 'none';
            }
          );
          const payloads = visibleRows.map(buildRowPayload);
          const plainAll = payloads
            .map(function (p, i) {
              return i + 1 + '. ' + p.plain;
            })
            .join('\\n');

          const trsHtml = payloads
            .map(function (p) {
              const imgsHtml = p.imgs
                .map(function (im, idx) {
                  const w = Math.min(260, Number(im.getAttribute('data-w') || 260));
                  const origW = Number(im.getAttribute('data-w') || 360);
                  const origH = Number(im.getAttribute('data-h') || 250);
                  const h = Math.max(1, Math.round((origH / origW) * w));
                  return (
                    '<img src="' +
                    im.src +
                    '" width="' +
                    w +
                    '" height="' +
                    h +
                    '" style="max-width:' +
                    w +
                    'px;height:auto;display:inline-block;margin:6px 6px 0 0;border:1px solid #D5DCE2;" alt="Photo ' +
                    (idx + 1) +
                    '" />'
                  );
                })
                .join('');
              return (
                '<tr>' +
                '<td style="border:1px solid #C5CFD8;padding:8px 10px;vertical-align:top;font-family:monospace;font-weight:700;">' +
                escapeH(p.pin) +
                (p.plan
                  ? '<div style="font-weight:400;font-size:11.5px;color:#425466;margin-top:3px;">' +
                    escapeH(p.plan) +
                    '</div>'
                  : '') +
                '</td>' +
                '<td style="border:1px solid #C5CFD8;padding:8px 10px;vertical-align:top;">' +
                escapeH(p.loc || '—') +
                '</td>' +
                '<td style="border:1px solid #C5CFD8;padding:8px 10px;vertical-align:top;">' +
                '<div style="white-space:pre-wrap;">' +
                escapeH(p.txt) +
                '</div>' +
                (imgsHtml ? '<div style="margin-top:6px;">' + imgsHtml + '</div>' : '') +
                '</td>' +
                '</tr>'
              );
            })
            .join('');

          const tableHtml =
            '<table style="width:100%;border-collapse:collapse;font-family:Rubik,Segoe UI,Arial,sans-serif;font-size:13px;color:#14202E;">' +
            '<thead><tr>' +
            '<th style="border:1px solid #C5CFD8;background:#14202E;color:#FFF;padding:8px 10px;text-align:left;width:96px;">#</th>' +
            '<th style="border:1px solid #C5CFD8;background:#14202E;color:#FFF;padding:8px 10px;text-align:left;width:170px;">' +
            escapeH(LOC_LABEL) +
            '</th>' +
            '<th style="border:1px solid #C5CFD8;background:#14202E;color:#FFF;padding:8px 10px;text-align:left;">' +
            escapeH(TEXT_LABEL) +
            '</th>' +
            '</tr></thead><tbody>' +
            trsHtml +
            '</tbody></table>';

          writeRichHtmlAndText(tableHtml, plainAll).then(function (ok) {
            flash(copyAllBtn, ok);
          });
        });
      }

      const filterInput = document.getElementById('list-filter-input');
      const countEl = document.getElementById('visible-count');
      if (filterInput) {
        filterInput.addEventListener('input', function () {
          const q = filterInput.value.trim().toLowerCase();
          const tokens = q ? q.split(/\\s+/) : [];
          let shown = 0;
          document.querySelectorAll('tr.remark-tr').forEach(function (tr) {
            const hay = (
              (tr.getAttribute('data-pin') || '') +
              ' ' +
              (tr.getAttribute('data-plan') || '') +
              ' ' +
              (tr.getAttribute('data-loc') || '') +
              ' ' +
              (tr.getAttribute('data-text') || '')
            ).toLowerCase();
            const ok =
              tokens.length === 0 ||
              tokens.every(function (tk) {
                return hay.indexOf(tk) !== -1;
              });
            tr.style.display = ok ? '' : 'none';
            if (ok) shown++;
          });
          if (countEl) countEl.textContent = String(shown);
        });
      }
    })();
  </script>
</body>
</html>`;

  deliverHtmlToTabOrDownload(preWin, htmlDoc, `${project.code}_Open_List.html`);
  } catch (err) {
    if (preWin && !preWin.closed) preWin.close();
    throw err;
  }
}
