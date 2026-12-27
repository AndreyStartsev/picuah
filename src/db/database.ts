import Dexie, { type EntityTable } from 'dexie';
import {
  Annotation,
  AnnotationCategory,
  CloudSettings,
  LocationItem,
  MediaAttachment,
  PdfDocument,
  Project,
  RemarkTemplate
} from '../types';
import { getLocationFullLabel } from '../services/locationParser';

class PicuahDatabase extends Dexie {
  projects!: EntityTable<Project, 'id'>;
  documents!: EntityTable<PdfDocument, 'id'>;
  annotations!: EntityTable<Annotation, 'id'>;
  media!: EntityTable<MediaAttachment, 'id'>;
  templates!: EntityTable<RemarkTemplate, 'id'>;
  cloudSettings!: EntityTable<CloudSettings, 'id'>;
  locations!: EntityTable<LocationItem, 'id'>;

  constructor() {
    super('PicuahFieldSupervisionDB');
    this.version(1).stores({
      projects: 'id, updatedAt',
      documents: 'id, projectId, uploadedAt, syncState',
      annotations: 'id, projectId, documentId, pageNumber, status, category, createdAt, updatedAt, syncState',
      media: 'id, annotationId, documentId, projectId, type, createdAt, syncState',
      templates: 'id, normalizedText, category, usageCount, lastUsedAt, isPinned',
      cloudSettings: 'id'
    });
    this.version(2).stores({
      projects: 'id, updatedAt',
      documents: 'id, projectId, uploadedAt, syncState',
      annotations: 'id, projectId, documentId, pageNumber, status, category, createdAt, updatedAt, syncState',
      media: 'id, annotationId, documentId, projectId, type, createdAt, syncState',
      templates: 'id, normalizedText, category, usageCount, lastUsedAt, isPinned',
      cloudSettings: 'id',
      locations: 'id, name, createdAt'
    });
    this.version(3).stores({
      projects: 'id, updatedAt',
      documents: 'id, projectId, level, uploadedAt, syncState',
      annotations:
        'id, projectId, documentId, pageNumber, level, status, category, createdAt, updatedAt, syncState',
      media: 'id, annotationId, documentId, projectId, type, createdAt, syncState',
      templates: 'id, normalizedText, category, usageCount, lastUsedAt, isPinned',
      cloudSettings: 'id',
      locations: 'id, name, level, createdAt'
    });
    this.version(4)
      .stores({
        projects: 'id, updatedAt',
        documents: 'id, projectId, level, uploadedAt, syncState',
        annotations:
          'id, projectId, documentId, pageNumber, level, status, category, createdAt, updatedAt, syncState',
        media: 'id, annotationId, documentId, projectId, type, createdAt, syncState',
        templates: 'id, normalizedText, category, usageCount, lastUsedAt, isPinned',
        cloudSettings: 'id',
        locations: 'id, projectId, name, level, createdAt'
      })
      .upgrade(async (tx) => {
        const projectsTable = tx.table<Project, string>('projects');
        const locationsTable = tx.table<LocationItem, string>('locations');
        const allProjects = await projectsTable.toArray();
        const allLocs = await locationsTable.toArray();

        if (allProjects.length === 0) {
          await locationsTable.clear();
          return;
        }

        const oldestProject = [...allProjects].sort((a, b) => a.createdAt - b.createdAt)[0];

        for (const loc of allLocs) {
          if (loc.projectId) continue;

          const fullLabel = getLocationFullLabel(loc);
          const matchingProjects = allProjects.filter((p) => {
            const checked = p.checkedLocations || [];
            return checked.includes(fullLabel) || checked.includes(loc.name);
          });

          const targetProjects =
            matchingProjects.length > 0 ? matchingProjects : [oldestProject];

          await locationsTable.update(loc.id, { projectId: targetProjects[0].id });

          for (let i = 1; i < targetProjects.length; i++) {
            await locationsTable.put({
              ...loc,
              id: `${loc.id}_${targetProjects[i].id}`,
              projectId: targetProjects[i].id
            });
          }
        }
      });
  }
}

export const db = new PicuahDatabase();

export function normalizeRemark(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export async function recordRemarkIntoTemplates(
  text: string,
  category: AnnotationCategory,
  pinAsTemplate = false
): Promise<void> {
  const clean = text.trim();
  if (clean.length < 4) return;
  const normalized = normalizeRemark(clean);
  const existing = await db.templates.where('normalizedText').equals(normalized).first();

  if (existing) {
    await db.templates.update(existing.id, {
      usageCount: existing.usageCount + 1,
      lastUsedAt: Date.now(),
      category,
      isPinned: existing.isPinned || pinAsTemplate
    });
  } else {
    await db.templates.add({
      id: generateId('tpl'),
      text: clean,
      normalizedText: normalized,
      category,
      usageCount: 1,
      lastUsedAt: Date.now(),
      isPinned: pinAsTemplate
    });
  }
}

export interface AutocompleteSuggestion {
  id: string;
  text: string;
  category: AnnotationCategory;
  usageCount: number;
  isPinned: boolean;
  score: number;
}

/**
 * Searches both standard templates and all existing project annotations
 * so any recurring or previous remark is suggested as soon as the engineer starts typing.
 */
export async function searchRemarkSuggestions(
  query: string,
  activeCategory?: AnnotationCategory,
  limit = 6
): Promise<AutocompleteSuggestion[]> {
  const [templates, allAnnotations] = await Promise.all([
    db.templates.toArray(),
    db.annotations.toArray()
  ]);

  const byNormalized = new Map<string, AutocompleteSuggestion>();

  for (const tpl of templates) {
    byNormalized.set(tpl.normalizedText, {
      id: tpl.id,
      text: tpl.text,
      category: tpl.category,
      usageCount: tpl.usageCount,
      isPinned: tpl.isPinned,
      score: 0
    });
  }

  for (const ann of allAnnotations) {
    const clean = ann.text.trim();
    if (clean.length < 4) continue;
    const norm = normalizeRemark(clean);
    const existing = byNormalized.get(norm);
    if (!existing) {
      byNormalized.set(norm, {
        id: ann.id,
        text: clean,
        category: ann.category,
        usageCount: 1,
        isPinned: false,
        score: 0
      });
    }
  }

  const q = normalizeRemark(query);
  if (!q) return [];
  const queryTokens = q.split(' ').filter(Boolean);

  const scored: AutocompleteSuggestion[] = [];

  for (const item of byNormalized.values()) {
    const norm = normalizeRemark(item.text);

    // Don't suggest if already identical to typed string
    if (norm === q) continue;

    // Check token match: all typed tokens must appear somewhere in the suggestion
    const allTokensMatch = queryTokens.every((tok) => norm.includes(tok));
    if (!allTokensMatch) continue;

    let score = 0;
    if (norm.startsWith(q)) {
      score += 120;
    } else if (norm.split(' ').some((word) => word.startsWith(q))) {
      score += 85;
    } else {
      score += 50;
    }

    if (item.isPinned) score += 25;
    if (activeCategory && item.category === activeCategory) score += 20;
    score += Math.min(item.usageCount * 3, 35);

    scored.push({ ...item, score });
  }

  scored.sort((a, b) => b.score - a.score || b.usageCount - a.usageCount);
  return scored.slice(0, limit);
}

/**
 * Removes any legacy pre-seeded sample templates so autocomplete only suggests
 * real remarks created by the user.
 */
export async function ensureInitialTemplates(): Promise<void> {
  await db.templates.where('id').startsWith('tpl_seed_').delete();
}
