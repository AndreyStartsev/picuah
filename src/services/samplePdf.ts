import { jsPDF } from 'jspdf';
import { db, ensureInitialTemplates, generateId } from '../db/database';

/**
 * Generates a realistic 2-sheet structural floor plan PDF so the engineer can test
 * multi-touch zoom, pin placement, and search right out of the box, in addition to uploading any real PDF.
 */
export function buildSampleStructuralPlanBlob(): Blob {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const drawSheet = (sheetNo: string, title: string, level: string) => {
    // Outer drawing border
    doc.setDrawColor(20, 32, 46);
    doc.setLineWidth(0.6);
    doc.rect(8, 8, 281, 194);
    doc.setLineWidth(0.25);
    doc.rect(11, 11, 275, 188);

    // Structural grid lines (Axes 1..5 and A..D)
    const xAxes = [45, 95, 145, 195, 245];
    const yAxes = [36, 78, 120, 162];
    const yLabels = ['D', 'C', 'B', 'A'];

    doc.setDrawColor(150, 168, 186);
    doc.setLineWidth(0.18);
    doc.setLineDashPattern([3, 2], 0);

    xAxes.forEach((x, idx) => {
      doc.line(x, 22, x, 174);
      doc.setLineDashPattern([], 0);
      doc.circle(x, 18, 3.8);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(20, 32, 46);
      doc.text(String(idx + 1), x, 19.1, { align: 'center' });
      doc.setLineDashPattern([3, 2], 0);
    });

    yAxes.forEach((y, idx) => {
      doc.line(28, y, 262, y);
      doc.setLineDashPattern([], 0);
      doc.circle(23, y, 3.8);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text(yLabels[idx], 23, y + 1.1, { align: 'center' });
      doc.setLineDashPattern([3, 2], 0);
    });

    doc.setLineDashPattern([], 0);

    // Slab perimeter
    doc.setDrawColor(20, 32, 46);
    doc.setLineWidth(0.75);
    doc.rect(42, 33, 206, 132);

    // Elevator / Staircase Concrete Core (MMD / Shear Core)
    doc.setFillColor(232, 237, 242);
    doc.setLineWidth(0.8);
    doc.rect(122, 66, 46, 42, 'FD');
    doc.setLineWidth(0.35);
    doc.rect(126, 70, 18, 34);
    doc.rect(146, 70, 18, 34);
    // Stair treads
    for (let sy = 73; sy <= 101; sy += 3.5) {
      doc.line(146, sy, 164, sy);
    }

    // MEP Slab Opening with diagonal cross
    doc.setLineWidth(0.45);
    doc.rect(72, 92, 16, 14);
    doc.line(72, 92, 88, 106);
    doc.line(88, 92, 72, 106);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.text('MEP SHAFT 160x140', 80, 90, { align: 'center' });

    // Structural RC Columns at intersections
    doc.setFillColor(30, 48, 68);
    xAxes.forEach((x) => {
      yAxes.forEach((y) => {
        if (x === 145 && (y === 78 || y === 120)) return;
        doc.rect(x - 2.6, y - 2.6, 5.2, 5.2, 'F');
      });
    });

    // Primary RC Beams
    doc.setDrawColor(15, 82, 186);
    doc.setLineWidth(0.35);
    doc.rect(45, 35, 200, 2);
    doc.rect(45, 161, 200, 2);

    // Dimension lines
    doc.setDrawColor(70, 88, 106);
    doc.setLineWidth(0.2);
    doc.line(45, 27, 245, 27);
    for (let i = 0; i < xAxes.length - 1; i++) {
      const mid = (xAxes[i] + xAxes[i + 1]) / 2;
      doc.setFontSize(7);
      doc.text('6000', mid, 25.8, { align: 'center' });
    }

    // Labels inside slab
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 82, 186);
    doc.text(`SLAB t=240mm | B-30 | ${level}`, 50, 46);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(55, 70, 86);
    doc.text('TOP & BOTTOM MESH Ø12@150 BOTH WAYS | COVER 30mm', 50, 51.5);
    doc.text('CORE WALLS W-1..W-4 t=300mm', 145, 113, { align: 'center' });

    // Engineering Title Block (Bottom Right)
    doc.setDrawColor(20, 32, 46);
    doc.setFillColor(248, 250, 252);
    doc.setLineWidth(0.45);
    doc.rect(188, 174, 98, 25, 'FD');
    doc.line(188, 182, 286, 182);
    doc.line(188, 190, 286, 190);
    doc.line(256, 174, 256, 199);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(20, 32, 46);
    doc.text('PICUAH STRUCTURAL SUPERVISION', 191, 179.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(title, 191, 187.2);
    doc.text('SCALE 1:100   REV. 03', 191, 195.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(sheetNo, 271, 188, { align: 'center' });
    doc.setFontSize(6.5);
    doc.text('SHEET', 271, 179, { align: 'center' });
  };

  drawSheet('S-101', 'FORMWORK & SLAB REINFORCEMENT PLAN +3.60', 'ELEV. +3.60');
  doc.addPage('a4', 'landscape');
  drawSheet('S-102', 'PARKING PODIUM WATERPROOFING & SLEEVES -2.80', 'ELEV. -2.80');

  return doc.output('blob');
}

export async function seedInitialWorkspaceIfEmpty(): Promise<string> {
  await ensureInitialTemplates();

  const existingProject = await db.projects.orderBy('updatedAt').reverse().first();
  if (existingProject) {
    return existingProject.id;
  }

  const now = Date.now();
  const projectId = generateId('proj');
  const docId = generateId('doc');

  await db.projects.add({
    id: projectId,
    name: 'Проект 1',
    code: 'PRJ-01',
    location: '',
    category: '',
    createdAt: now,
    updatedAt: now,
    cloudProvider: 'none'
  });

  const pdfBlob = buildSampleStructuralPlanBlob();
  await db.documents.add({
    id: docId,
    projectId,
    name: 'S-101_Sample_Plan.pdf',
    sheetCode: 'S-101',
    fileBlob: pdfBlob,
    fileSize: pdfBlob.size,
    pageCount: 2,
    uploadedAt: now,
    lastOpenedPage: 1,
    syncState: 'local'
  });

  return projectId;
}
