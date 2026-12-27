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

  const reportBlob = new Blob([reportHtml], { type: 'text/html;charset=utf-8' });
  const reportUrl = URL.createObjectURL(reportBlob);
  const win = window.open(reportUrl, '_blank');
  if (!win) {
    // Fallback download on strict mobile webviews
    const a = window.document.createElement('a');
    a.href = reportUrl;
    a.download = `${project.code}_${pdfDoc.sheetCode}_Report.html`;
    a.click();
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

  const reportBlob = new Blob([reportHtml], { type: 'text/html;charset=utf-8' });
  const reportUrl = URL.createObjectURL(reportBlob);
  const win = window.open(reportUrl, '_blank');
  if (!win) {
    const a = window.document.createElement('a');
    a.href = reportUrl;
    a.download = `${project.code}_Notes_Report.html`;
    a.click();
  }
}
