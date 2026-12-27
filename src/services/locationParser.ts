import { LocationItem } from '../types';

// ============================================================================
// Structural Grid Axes Generators: A..ZZ (702) and 01..99 (99)
// ============================================================================

export const SINGLE_LETTER_AXES: string[] = Array.from({ length: 26 }, (_, i) =>
  String.fromCharCode(65 + i)
);

export const DOUBLE_LETTER_AXIS_GROUPS: Array<{ label: string; items: string[] }> =
  SINGLE_LETTER_AXES.map((first) => ({
    label: `${first}A–${first}Z`,
    items: SINGLE_LETTER_AXES.map((second) => `${first}${second}`)
  }));

export const NUMERIC_AXES: string[] = Array.from({ length: 99 }, (_, i) =>
  String(i + 1).padStart(2, '0')
);

const VALID_LETTER_SET = new Set<string>([
  ...SINGLE_LETTER_AXES,
  ...DOUBLE_LETTER_AXIS_GROUPS.flatMap((g) => g.items)
]);

export function normalizeAxisLetter(raw?: string): string | undefined {
  const clean = (raw || '').trim().toUpperCase();
  if (!clean) return undefined;
  return VALID_LETTER_SET.has(clean) ? clean : undefined;
}

export function normalizeAxisNumber(raw?: string | number): string | undefined {
  const clean = String(raw ?? '').trim();
  if (!clean || !/^\d{1,2}$/.test(clean)) return undefined;
  const num = Number(clean);
  if (num < 1 || num > 99) return undefined;
  return String(num).padStart(2, '0');
}

export function formatAxesLabel(axisLetter?: string, axisNumber?: string): string {
  const letPart = normalizeAxisLetter(axisLetter);
  const numPart = normalizeAxisNumber(axisNumber);
  if (letPart && numPart) return `${letPart}/${numPart}`;
  if (letPart) return letPart;
  if (numPart) return numPart;
  return '';
}

export function parseAxesString(raw?: string): {
  axisLetter?: string;
  axisNumber?: string;
  axes?: string;
} {
  const s = (raw || '').trim().toUpperCase();
  if (!s) return {};

  const match = s.match(/^([A-Z]{1,2})?(?:\s*[/\-:,·\s]\s*)?(\d{1,2})?$/);
  if (!match) return {};

  const axisLetter = normalizeAxisLetter(match[1]);
  const axisNumber = normalizeAxisNumber(match[2]);
  const axes = formatAxesLabel(axisLetter, axisNumber);
  if (!axes) return {};
  return { axisLetter, axisNumber, axes };
}

// ============================================================================
// Composite Location Helpers: Room + Level + Axes (all optional)
// ============================================================================

export function getLocationRoom(
  loc: Pick<LocationItem, 'name' | 'room' | 'level' | 'floor' | 'axisLetter' | 'axisNumber' | 'axes'>
): string {
  if (typeof loc.room === 'string') return loc.room.trim();
  // Legacy items stored room in `name`
  const fallback = (loc.name || '').trim();
  const composedWithoutRoom = composeLocationLabel({
    level: loc.level ?? loc.floor,
    axisLetter: loc.axisLetter,
    axisNumber: loc.axisNumber,
    axes: loc.axes
  });
  if (fallback && fallback === composedWithoutRoom) return '';
  return fallback;
}

export function getLocationLevel(loc: Pick<LocationItem, 'level' | 'floor'>): string {
  return (loc.level ?? loc.floor ?? '').trim();
}

export function getLocationAxes(
  loc: Pick<LocationItem, 'axisLetter' | 'axisNumber' | 'axes'>
): string {
  if (loc.axisLetter || loc.axisNumber) {
    return formatAxesLabel(loc.axisLetter, loc.axisNumber);
  }
  return (loc.axes || '').trim();
}

export function composeLocationLabel(parts: {
  room?: string;
  level?: string;
  axisLetter?: string;
  axisNumber?: string;
  axes?: string;
  building?: string;
}): string {
  const building = (parts.building || '').trim();
  const room = (parts.room || '').trim();
  const level = (parts.level || '').trim();
  const axes = (parts.axes || formatAxesLabel(parts.axisLetter, parts.axisNumber)).trim();

  const segments: string[] = [];
  if (building) segments.push(building);
  if (room) segments.push(room);
  if (level) segments.push(level);
  if (axes) segments.push(axes);
  return segments.join(' · ');
}

export interface ParsedLocationEntry {
  name: string;
  room?: string;
  level?: string;
  axisLetter?: string;
  axisNumber?: string;
  axes?: string;
  building?: string;
  floor?: string;
  zone?: string;
  tags: string[];
  checked?: boolean;
}

/**
 * Formats the full self-contained location string stored on an annotation
 * composed of optional Room, Level, and Axes (plus optional Building if present).
 */
export function getLocationFullLabel(
  loc: Pick<
    LocationItem,
    'name' | 'room' | 'level' | 'floor' | 'axisLetter' | 'axisNumber' | 'axes' | 'building'
  >
): string {
  const room = getLocationRoom(loc);
  const level = getLocationLevel(loc);
  const axes = getLocationAxes(loc);
  const composed = composeLocationLabel({
    building: loc.building,
    room,
    level,
    axes
  });
  return composed || (loc.name || '').trim();
}

export function getLocationGroupLabel(
  loc: Pick<LocationItem, 'building' | 'level' | 'floor' | 'zone'>
): string {
  const level = getLocationLevel(loc);
  const parts = [loc.building?.trim(), level].filter(Boolean);
  if (parts.length > 0) return parts.join(' · ');
  if (loc.zone?.trim()) return loc.zone.trim();
  return '';
}

/**
 * Decodes file bytes as UTF-8 first, falling back to Windows-1251 for Russian Excel CSVs.
 */
export async function decodeTextFileSmart(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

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

export function parseSingleLocationLine(rawLine: string): ParsedLocationEntry | null {
  let line = rawLine.trim();
  if (!line || line.startsWith('//')) return null;
  if (/^#\s+/.test(line)) return null;

  let checked: boolean | undefined;
  const checkMatch = line.match(/^(\[[xX✓+\s]\]|[+-])\s+/);
  if (checkMatch) {
    const token = checkMatch[1];
    checked = token === '+' || /\[[xX✓+]\]/.test(token);
    line = line.slice(checkMatch[0].length).trim();
  }

  const tags: string[] = [];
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

  let room: string | undefined;
  let building: string | undefined;
  let level: string | undefined;
  let axisLetter: string | undefined;
  let axisNumber: string | undefined;
  let axes: string | undefined;
  let zone: string | undefined;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const kvMatch = seg.match(/^([\p{L}_]+)\s*:\s*(.+)$/u);
    if (kvMatch) {
      const key = kvMatch[1].toLowerCase();
      const val = kvMatch[2].trim();
      if (['пом', 'помещение', 'комната', 'room', 'space', 'חדר'].includes(key)) {
        room = val;
        continue;
      }
      if (['ур', 'уровень', 'эт', 'этаж', 'отм', 'floor', 'level', 'lvl', 'קומה', 'מפלס'].includes(key)) {
        level = val;
        continue;
      }
      if (['оси', 'ось', 'axes', 'axis', 'grid', 'צירים', 'ציר'].includes(key)) {
        const parsedAx = parseAxesString(val);
        axisLetter = parsedAx.axisLetter;
        axisNumber = parsedAx.axisNumber;
        axes = parsedAx.axes || val;
        continue;
      }
      if (['корп', 'корпус', 'блок', 'секция', 'здание', 'bldg', 'building', 'block', 'מבנה', 'בניין'].includes(key)) {
        building = val;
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

    // Auto-recognize explicit axis intersection like B/04 or AA/12
    if (!axes && /^[A-Za-z]{1,2}\s*\/\s*\d{1,2}$/.test(seg)) {
      const parsedAx = parseAxesString(seg);
      if (parsedAx.axes) {
        axisLetter = parsedAx.axisLetter;
        axisNumber = parsedAx.axisNumber;
        axes = parsedAx.axes;
        continue;
      }
    }

    if (i === 0 && !room) {
      room = seg;
    } else if (i === 1 && !level) {
      level = seg;
    } else if (i === 2 && !axes) {
      const parsedAx = parseAxesString(seg);
      if (parsedAx.axes) {
        axisLetter = parsedAx.axisLetter;
        axisNumber = parsedAx.axisNumber;
        axes = parsedAx.axes;
      } else if (!building) {
        building = seg;
      }
    } else if (i === 3 && !zone) {
      zone = seg;
    } else {
      for (const t of seg.split(',').map((x) => x.trim()).filter(Boolean)) {
        if (!tags.includes(t)) tags.push(t);
      }
    }
  }

  const composed = composeLocationLabel({ building, room, level, axisLetter, axisNumber, axes });
  if (!composed) return null;

  return {
    name: room || composed,
    room,
    level,
    floor: level,
    axisLetter,
    axisNumber,
    axes: axes || formatAxesLabel(axisLetter, axisNumber) || undefined,
    building,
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

export async function parseLocationsFile(file: File): Promise<ParsedLocationEntry[]> {
  const content = (await decodeTextFileSmart(file)).trim();
  if (!content) return [];

  const lowerName = file.name.toLowerCase();

  // 1. JSON format
  if (lowerName.endsWith('.json') || content.startsWith('[') || content.startsWith('{')) {
    try {
      const parsed = JSON.parse(content);
      const arr = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.locations)
          ? parsed.locations
          : [];
      const out: ParsedLocationEntry[] = [];
      for (const item of arr) {
        if (typeof item === 'string') {
          const entry = parseSingleLocationLine(item);
          if (entry) out.push(entry);
        } else if (item && typeof item === 'object') {
          const room =
            typeof item.room === 'string'
              ? item.room.trim() || undefined
              : typeof item.name === 'string'
                ? item.name.trim() || undefined
                : undefined;
          const level =
            typeof item.level === 'string' || typeof item.level === 'number'
              ? String(item.level).trim() || undefined
              : typeof item.floor === 'string' || typeof item.floor === 'number'
                ? String(item.floor).trim() || undefined
                : undefined;
          const parsedAx = parseAxesString(
            typeof item.axes === 'string'
              ? item.axes
              : formatAxesLabel(item.axisLetter, item.axisNumber)
          );
          const building =
            typeof item.building === 'string' ? item.building.trim() || undefined : undefined;
          const composed = composeLocationLabel({
            building,
            room,
            level,
            axisLetter: parsedAx.axisLetter,
            axisNumber: parsedAx.axisNumber,
            axes: parsedAx.axes
          });
          if (!composed) continue;

          out.push({
            name: room || composed,
            room,
            level,
            floor: level,
            axisLetter: parsedAx.axisLetter,
            axisNumber: parsedAx.axisNumber,
            axes: parsedAx.axes,
            building,
            zone: typeof item.zone === 'string' ? item.zone.trim() || undefined : undefined,
            tags: Array.isArray(item.tags)
              ? item.tags.map((x: unknown) => String(x).replace(/^#/, '').trim()).filter(Boolean)
              : typeof item.tags === 'string'
                ? item.tags
                    .split(/[,;#]+/)
                    .map((x: string) => x.trim())
                    .filter(Boolean)
                : [],
            checked: typeof item.checked === 'boolean' ? item.checked : undefined
          });
        }
      }
      return out;
    } catch {
      // Fall through to CSV / text parsing
    }
  }

  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^#\s+/.test(l) && !l.startsWith('//'));

  if (lines.length === 0) return [];

  // 2. CSV / TSV tabular format
  const firstLine = lines[0];
  const counts = {
    '\t': (firstLine.match(/\t/g) || []).length,
    ';': (firstLine.match(/;/g) || []).length,
    ',': (firstLine.match(/,/g) || []).length
  };
  const bestDelim =
    counts['\t'] > 0
      ? '\t'
      : counts[';'] > 0
        ? ';'
        : lowerName.endsWith('.csv') && counts[','] > 0
          ? ','
          : '';

  if (bestDelim && !firstLine.includes('|')) {
    const firstCols = splitCsvRow(firstLine, bestDelim).map((c) => c.toLowerCase());
    const roomKeywords = [
      'room',
      'name',
      'location',
      'помещение',
      'название',
      'локация',
      'место',
      'חדר',
      'מיקום',
      'שם'
    ];
    const levelKeywords = ['level', 'floor', 'уровень', 'этаж', 'отметка', 'מפלס', 'קומה'];
    const axesKeywords = ['axes', 'axis', 'grid', 'оси', 'ось', 'צירים', 'ציר'];
    const axisLetterKeywords = ['axis_letter', 'axisletter', 'ось_букв', 'буквенная ось'];
    const axisNumKeywords = ['axis_number', 'axisnumber', 'ось_цифр', 'цифровая ось'];
    const buildingKeywords = [
      'building',
      'block',
      'section',
      'корпус',
      'секция',
      'блок',
      'здание',
      'מבנה',
      'בניין'
    ];
    const zoneKeywords = ['zone', 'type', 'area', 'зона', 'тип', 'раздел', 'אזור'];
    const tagsKeywords = ['tags', 'tag', 'labels', 'теги', 'метки', 'тег', 'תגיות'];
    const checkKeywords = [
      'checked',
      'active',
      'select',
      'выбрать',
      'активна',
      'галочка',
      'проверка',
      'פעיל',
      'בדיקה'
    ];

    const hasHeader = firstCols.some((col) =>
      [
        ...roomKeywords,
        ...levelKeywords,
        ...axesKeywords,
        ...buildingKeywords,
        ...zoneKeywords,
        ...tagsKeywords
      ].includes(col)
    );

    const colIdx = {
      room: hasHeader ? firstCols.findIndex((c) => roomKeywords.includes(c)) : 0,
      level: hasHeader ? firstCols.findIndex((c) => levelKeywords.includes(c)) : 1,
      axes: hasHeader ? firstCols.findIndex((c) => axesKeywords.includes(c)) : 2,
      axisLetter: hasHeader ? firstCols.findIndex((c) => axisLetterKeywords.includes(c)) : -1,
      axisNumber: hasHeader ? firstCols.findIndex((c) => axisNumKeywords.includes(c)) : -1,
      building: hasHeader ? firstCols.findIndex((c) => buildingKeywords.includes(c)) : 3,
      zone: hasHeader ? firstCols.findIndex((c) => zoneKeywords.includes(c)) : 4,
      tags: hasHeader ? firstCols.findIndex((c) => tagsKeywords.includes(c)) : 5,
      checked: hasHeader ? firstCols.findIndex((c) => checkKeywords.includes(c)) : 6
    };

    const startRow = hasHeader ? 1 : 0;
    const out: ParsedLocationEntry[] = [];

    for (let r = startRow; r < lines.length; r++) {
      const cols = splitCsvRow(lines[r], bestDelim);
      const room = colIdx.room >= 0 ? cols[colIdx.room]?.trim() || undefined : undefined;
      const level = colIdx.level >= 0 ? cols[colIdx.level]?.trim() || undefined : undefined;

      const rawAxes = colIdx.axes >= 0 ? cols[colIdx.axes]?.trim() || '' : '';
      const explicitLet =
        colIdx.axisLetter >= 0 ? normalizeAxisLetter(cols[colIdx.axisLetter]) : undefined;
      const explicitNum =
        colIdx.axisNumber >= 0 ? normalizeAxisNumber(cols[colIdx.axisNumber]) : undefined;
      const parsedAx = rawAxes
        ? parseAxesString(rawAxes)
        : {
            axisLetter: explicitLet,
            axisNumber: explicitNum,
            axes: formatAxesLabel(explicitLet, explicitNum) || undefined
          };

      const building =
        colIdx.building >= 0 ? cols[colIdx.building]?.trim() || undefined : undefined;
      const zone = colIdx.zone >= 0 ? cols[colIdx.zone]?.trim() || undefined : undefined;

      const composed = composeLocationLabel({
        building,
        room,
        level,
        axisLetter: parsedAx.axisLetter,
        axisNumber: parsedAx.axisNumber,
        axes: parsedAx.axes || (rawAxes || undefined)
      });
      if (!composed) continue;

      const rawTags = colIdx.tags >= 0 ? cols[colIdx.tags] || '' : '';
      const parsedTags = rawTags
        .split(/[,|#]+/)
        .map((t) => t.trim())
        .filter(Boolean);

      out.push({
        name: room || composed,
        room,
        level,
        floor: level,
        axisLetter: parsedAx.axisLetter,
        axisNumber: parsedAx.axisNumber,
        axes: parsedAx.axes || (rawAxes || undefined),
        building,
        zone,
        tags: parsedTags,
        checked: colIdx.checked >= 0 ? parseBoolFlag(cols[colIdx.checked]) : undefined
      });
    }
    return out;
  }

  // 3. Plain text / Markdown lines
  const out: ParsedLocationEntry[] = [];
  for (const line of lines) {
    const entry = parseSingleLocationLine(line);
    if (entry) out.push(entry);
  }
  return out;
}

export function buildLocationsCsvFile(locations: LocationItem[], checkedSet: Set<string>): File {
  const header = 'Помещение;Уровень;Оси;Корпус;Зона;Теги;Выбрать';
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
        escapeCsv(getLocationRoom(loc)),
        escapeCsv(getLocationLevel(loc)),
        escapeCsv(getLocationAxes(loc)),
        escapeCsv(loc.building),
        escapeCsv(loc.zone),
        escapeCsv((loc.tags || []).join(', ')),
        isChecked ? '1' : '0'
      ].join(';');
    });
  } else {
    rows = [
      'Лифтовой холл;+3.60;B/04;Корпус А;МОП;отделка;1',
      ';-2;C/12;Корпус А;Паркинг;монолит;1',
      'Венткамера;Кровля;D/08;Корпус Б;Техпомещение;ОВ;0'
    ];
  }

  const csvContent = '\uFEFF' + [header, ...rows].join('\r\n');
  const fileName =
    locations.length > 0 ? 'picuah_locations.csv' : 'picuah_locations_template.csv';
  return new File([csvContent], fileName, { type: 'text/csv;charset=utf-8' });
}
