import { LocationItem } from '../types';

export interface ParsedLocationEntry {
  name: string;
  building?: string;
  floor?: string;
  zone?: string;
  tags: string[];
  /** true = check for active inspection, false = keep unchecked, undefined = default check */
  checked?: boolean;
}

/**
 * Formats the full self-contained location string stored on an annotation
 * so identical room names on different floors/buildings stay unambiguous in reports.
 */
export function getLocationFullLabel(loc: Pick<LocationItem, 'name' | 'building' | 'floor'>): string {
  const prefixParts = [loc.building?.trim(), loc.floor?.trim()].filter(Boolean);
  if (prefixParts.length === 0) return loc.name.trim();
  return `${prefixParts.join(' · ')} — ${loc.name.trim()}`;
}

export function getLocationGroupLabel(loc: Pick<LocationItem, 'building' | 'floor' | 'zone'>): string {
  const parts = [loc.building?.trim(), loc.floor?.trim()].filter(Boolean);
  if (parts.length > 0) return parts.join(' · ');
  if (loc.zone?.trim()) return loc.zone.trim();
  return '';
}

/**
 * Decodes file bytes as UTF-8 first, falling back to Windows-1251 so CSV files
 * saved by Russian Excel on Windows open cleanly without mojibake.
 */
export async function decodeTextFileSmart(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Strip UTF-8 BOM if present
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('windows-1251').decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

/**
 * Parses a single human-typed line supporting rich inline syntax:
 *   [x] Лифтовой холл | Корпус А | Этаж 3 | #МОП #отделка
 *   [ ] Машинное отделение #кровля #ОВ
 *   Паркинг сектор Б | корп:1 | эт:-2 | зона:Паркинг
 */
export function parseSingleLocationLine(rawLine: string): ParsedLocationEntry | null {
  let line = rawLine.trim();
  if (!line || line.startsWith('//')) return null;
  // Pure comment line (starts with '# ' with space, not a hashtag inside a location)
  if (/^#\s+/.test(line)) return null;

  let checked: boolean | undefined;
  const checkMatch = line.match(/^(\[[xX✓+\s]\]|[+-])\s+/);
  if (checkMatch) {
    const token = checkMatch[1];
    checked = token === '+' || /\[[xX✓+]\]/.test(token);
    line = line.slice(checkMatch[0].length).trim();
  }

  const tags: string[] = [];
  // Extract inline #hashtags (supports multi-word tags via underscore, e.g. #мокрая_зона)
  line = line
    .replace(/#([\p{L}\p{N}_/-]+)/gu, (_full, tagVal: string) => {
      const cleanTag = tagVal.replace(/_/g, ' ').trim();
      if (cleanTag && !tags.includes(cleanTag)) {
        tags.push(cleanTag);
      }
      return '';
    })
    .trim();

  const segments = line
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 0) return null;

  let name = '';
  let building: string | undefined;
  let floor: string | undefined;
  let zone: string | undefined;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const kvMatch = seg.match(/^([\p{L}_]+)\s*:\s*(.+)$/u);
    if (kvMatch) {
      const key = kvMatch[1].toLowerCase();
      const val = kvMatch[2].trim();
      if (['корп', 'корпус', 'блок', 'секция', 'здание', 'bldg', 'building', 'block', 'מבנה', 'בניין'].includes(key)) {
        building = val;
        continue;
      }
      if (['эт', 'этаж', 'уровень', 'отм', 'floor', 'level', 'lvl', 'קומה'].includes(key)) {
        floor = val;
        continue;
      }
      if (['зона', 'тип', 'zone', 'type', 'אזור'].includes(key)) {
        zone = val;
        continue;
      }
      if (['тег', 'теги', 'tag', 'tags', 'תגיות'].includes(key)) {
        for (const t of val.split(',').map((x) => x.trim()).filter(Boolean)) {
          if (!tags.includes(t)) tags.push(t);
        }
        continue;
      }
    }

    if (i === 0) {
      name = seg;
    } else if (i === 1 && !building) {
      building = seg;
    } else if (i === 2 && !floor) {
      floor = seg;
    } else if (i === 3 && !zone) {
      zone = seg;
    } else {
      for (const t of seg.split(',').map((x) => x.trim()).filter(Boolean)) {
        if (!tags.includes(t)) tags.push(t);
      }
    }
  }

  if (!name) return null;

  return {
    name,
    building,
    floor,
    zone,
    tags,
    checked
  };
}

function splitCsvRow(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseBoolFlag(raw: string | undefined): boolean | undefined {
  if (!raw) return undefined;
  const v = raw.trim().toLowerCase();
  if (!v) return undefined;
  if (['1', 'true', 'yes', 'y', 'да', '+', 'x', 'v', '✓', 'כן'].includes(v)) return true;
  if (['0', 'false', 'no', 'n', 'нет', '-', 'לא'].includes(v)) return false;
  return undefined;
}

/**
 * Parses uploaded .json, .csv, .tsv, .txt, or .md location files.
 */
export async function parseLocationsFile(file: File): Promise<ParsedLocationEntry[]> {
  const content = (await decodeTextFileSmart(file)).trim();
  if (!content) return [];

  const lowerName = file.name.toLowerCase();

  // 1. JSON format
  if (lowerName.endsWith('.json') || content.startsWith('[') || content.startsWith('{')) {
    try {
      const parsed = JSON.parse(content);
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed.locations) ? parsed.locations : [];
      const out: ParsedLocationEntry[] = [];
      for (const item of arr) {
        if (typeof item === 'string') {
          const entry = parseSingleLocationLine(item);
          if (entry) out.push(entry);
        } else if (item && typeof item === 'object' && typeof item.name === 'string' && item.name.trim()) {
          out.push({
            name: item.name.trim(),
            building: typeof item.building === 'string' ? item.building.trim() || undefined : undefined,
            floor:
              typeof item.floor === 'string' || typeof item.floor === 'number'
                ? String(item.floor).trim() || undefined
                : undefined,
            zone: typeof item.zone === 'string' ? item.zone.trim() || undefined : undefined,
            tags: Array.isArray(item.tags)
              ? item.tags.map((x: unknown) => String(x).replace(/^#/, '').trim()).filter(Boolean)
              : typeof item.tags === 'string'
                ? item.tags.split(/[,;#]+/).map((x: string) => x.trim()).filter(Boolean)
                : [],
            checked: typeof item.checked === 'boolean' ? item.checked : undefined
          });
        }
      }
      return out;
    } catch {
      // Fall through to line/CSV parsing if invalid JSON
    }
  }

  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^#\s+/.test(l) && !l.startsWith('//'));

  if (lines.length === 0) return [];

  // 2. Detect CSV / TSV tabular format by header or consistent delimiter
  const firstLine = lines[0];
  const counts = {
    '\t': (firstLine.match(/\t/g) || []).length,
    ';': (firstLine.match(/;/g) || []).length,
    ',': (firstLine.match(/,/g) || []).length
  };
  const bestDelim =
    counts['\t'] > 0 ? '\t' : counts[';'] > 0 ? ';' : lowerName.endsWith('.csv') && counts[','] > 0 ? ',' : '';

  if (bestDelim && !firstLine.includes('|')) {
    const firstCols = splitCsvRow(firstLine, bestDelim).map((c) => c.toLowerCase());
    const nameKeywords = ['name', 'location', 'название', 'локация', 'помещение', 'место', 'מיקום', 'שם'];
    const buildingKeywords = ['building', 'block', 'section', 'корпус', 'секция', 'блок', 'здание', 'מבנה', 'בניין'];
    const floorKeywords = ['floor', 'level', 'этаж', 'уровень', 'отметка', 'קומה'];
    const zoneKeywords = ['zone', 'type', 'area', 'зона', 'тип', 'раздел', 'אזור'];
    const tagsKeywords = ['tags', 'tag', 'labels', 'теги', 'метки', 'тег', 'תגיות'];
    const checkKeywords = ['checked', 'active', 'select', 'выбрать', 'активна', 'галочка', 'проверка', 'פעיל', 'בדיקה'];

    const hasHeader = firstCols.some((col) =>
      [...nameKeywords, ...buildingKeywords, ...floorKeywords, ...zoneKeywords, ...tagsKeywords].includes(col)
    );

    const colIdx = {
      name: hasHeader ? firstCols.findIndex((c) => nameKeywords.includes(c)) : 0,
      building: hasHeader ? firstCols.findIndex((c) => buildingKeywords.includes(c)) : 1,
      floor: hasHeader ? firstCols.findIndex((c) => floorKeywords.includes(c)) : 2,
      zone: hasHeader ? firstCols.findIndex((c) => zoneKeywords.includes(c)) : 3,
      tags: hasHeader ? firstCols.findIndex((c) => tagsKeywords.includes(c)) : 4,
      checked: hasHeader ? firstCols.findIndex((c) => checkKeywords.includes(c)) : 5
    };
    if (colIdx.name === -1) colIdx.name = 0;

    const startRow = hasHeader ? 1 : 0;
    const out: ParsedLocationEntry[] = [];

    for (let r = startRow; r < lines.length; r++) {
      const cols = splitCsvRow(lines[r], bestDelim);
      const rawName = cols[colIdx.name]?.trim();
      if (!rawName) continue;

      const rawTags = colIdx.tags >= 0 ? cols[colIdx.tags] || '' : '';
      const parsedTags = rawTags
        .split(/[,|#]+/)
        .map((t) => t.trim())
        .filter(Boolean);

      out.push({
        name: rawName,
        building: colIdx.building >= 0 ? cols[colIdx.building]?.trim() || undefined : undefined,
        floor: colIdx.floor >= 0 ? cols[colIdx.floor]?.trim() || undefined : undefined,
        zone: colIdx.zone >= 0 ? cols[colIdx.zone]?.trim() || undefined : undefined,
        tags: parsedTags,
        checked: colIdx.checked >= 0 ? parseBoolFlag(cols[colIdx.checked]) : undefined
      });
    }
    return out;
  }

  // 3. Plain text / Markdown lines with inline | and #tags
  const out: ParsedLocationEntry[] = [];
  for (const line of lines) {
    const entry = parseSingleLocationLine(line);
    if (entry) out.push(entry);
  }
  return out;
}

/**
 * Generates an Excel-friendly UTF-8 BOM CSV file either from existing locations
 * or as a ready-to-fill template showing all supported columns & tags.
 */
export function buildLocationsCsvFile(locations: LocationItem[], checkedSet: Set<string>): File {
  const header = 'Название;Корпус;Этаж;Зона;Теги;Выбрать';
  const escapeCsv = (val: string | undefined) => {
    const s = (val || '').trim();
    if (s.includes(';') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  let rows: string[];
  if (locations.length > 0) {
    rows = locations.map((loc) => {
      const fullLabel = getLocationFullLabel(loc);
      const isChecked = checkedSet.has(fullLabel) || checkedSet.has(loc.name);
      return [
        escapeCsv(loc.name),
        escapeCsv(loc.building),
        escapeCsv(loc.floor),
        escapeCsv(loc.zone),
        escapeCsv((loc.tags || []).join(', ')),
        isChecked ? '1' : '0'
      ].join(';');
    });
  } else {
    rows = [
      'Лифтовой холл;Корпус А;Этаж 1;МОП;отделка, пожарка;1',
      'Паркинг сектор В;Корпус А;-2;Паркинг;гидроизоляция, бетон;1',
      'Венткамера;Корпус Б;Кровля;Техпомещение;ОВ, этап 1;0'
    ];
  }

  const csvContent = '\uFEFF' + [header, ...rows].join('\r\n');
  const fileName = locations.length > 0 ? 'picuah_locations.csv' : 'picuah_locations_template.csv';
  return new File([csvContent], fileName, { type: 'text/csv;charset=utf-8' });
}
