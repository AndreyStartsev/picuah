import React, { useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  Download,
  FileUp,
  HelpCircle,
  MapPin,
  Plus,
  Search,
  Square,
  Trash2
} from 'lucide-react';
import { Language, LocationItem } from '../types';
import { translations } from '../i18n/translations';
import { db, generateId } from '../db/database';
import {
  buildLocationsCsvFile,
  getLocationFullLabel,
  ParsedLocationEntry,
  parseLocationsFile,
  parseSingleLocationLine
} from '../services/locationParser';
import { ModalDialog } from './ModalDialog';

interface LocationsDialogProps {
  open: boolean;
  onClose: () => void;
  allLocations: LocationItem[];
  checkedLocations: string[];
  onChangeCheckedLocations: (nextChecked: string[]) => Promise<void>;
  onToast?: (msg: string) => void;
  lang: Language;
}

export const LocationsDialog: React.FC<LocationsDialogProps> = ({
  open,
  onClose,
  allLocations,
  checkedLocations,
  onChangeCheckedLocations,
  onToast,
  lang
}) => {
  const t = translations[lang];
  const [newLocationInput, setNewLocationInput] = useState<string>('');
  const [filterQuery, setFilterQuery] = useState<string>('');
  const [activeTagChip, setActiveTagChip] = useState<string>('__all__');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const checkedSet = useMemo(() => new Set(checkedLocations), [checkedLocations]);

  // Collect distinct filter tags across buildings, floors, zones, and custom #tags
  const availableTagChips = useMemo(() => {
    const chips: string[] = [];
    const seen = new Set<string>();
    const pushUnique = (val: string | undefined) => {
      const clean = (val || '').trim();
      if (!clean) return;
      const low = clean.toLowerCase();
      if (!seen.has(low)) {
        seen.add(low);
        chips.push(clean);
      }
    };

    for (const loc of allLocations) {
      pushUnique(loc.building);
      pushUnique(loc.floor);
      pushUnique(loc.zone);
      for (const tg of loc.tags || []) {
        pushUnique(`#${tg}`);
      }
    }
    return chips;
  }, [allLocations]);

  const filteredLocations = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    const chipLow = activeTagChip === '__all__' ? '' : activeTagChip.toLowerCase();

    return allLocations.filter((loc) => {
      if (chipLow) {
        const matchesChip =
          (loc.building || '').toLowerCase() === chipLow ||
          (loc.floor || '').toLowerCase() === chipLow ||
          (loc.zone || '').toLowerCase() === chipLow ||
          (loc.tags || []).some((tg) => `#${tg.toLowerCase()}` === chipLow);
        if (!matchesChip) return false;
      }

      if (q) {
        const hay = [
          loc.name,
          loc.building || '',
          loc.floor || '',
          loc.zone || '',
          ...(loc.tags || []).map((tg) => `#${tg}`)
        ]
          .join(' ')
          .toLowerCase();
        return q.split(/\s+/).every((tok) => hay.includes(tok));
      }
      return true;
    });
  }, [allLocations, filterQuery, activeTagChip]);

  const isFiltered = activeTagChip !== '__all__' || filterQuery.trim().length > 0;

  const upsertParsedEntries = async (entries: ParsedLocationEntry[]) => {
    if (entries.length === 0) return 0;

    const existingMap = new Map<string, LocationItem>();
    for (const loc of allLocations) {
      existingMap.set(getLocationFullLabel(loc).toLowerCase(), loc);
    }

    const nextChecked = new Set(checkedLocations);
    const now = Date.now();
    let importedCount = 0;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const fullLabel = getLocationFullLabel(entry);
      const key = fullLabel.toLowerCase();
      const existing = existingMap.get(key);

      if (existing) {
        const mergedTags = Array.from(new Set([...(existing.tags || []), ...entry.tags]));
        await db.locations.update(existing.id, {
          building: entry.building || existing.building,
          floor: entry.floor || existing.floor,
          zone: entry.zone || existing.zone,
          tags: mergedTags
        });
      } else {
        const created: LocationItem = {
          id: generateId('loc'),
          name: entry.name,
          building: entry.building,
          floor: entry.floor,
          zone: entry.zone,
          tags: entry.tags,
          createdAt: now + i
        };
        await db.locations.add(created);
        existingMap.set(key, created);
      }

      if (entry.checked === false) {
        nextChecked.delete(fullLabel);
      } else {
        nextChecked.add(fullLabel);
      }
      importedCount++;
    }

    await onChangeCheckedLocations(Array.from(nextChecked));
    return importedCount;
  };

  const handleAddLocations = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = newLocationInput.trim();
    if (!raw) return;

    const lines = raw
      .split(/[;\r\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const parsed: ParsedLocationEntry[] = [];
    for (const line of lines) {
      const p = parseSingleLocationLine(line);
      if (p) parsed.push(p);
    }

    await upsertParsedEntries(parsed);
    setNewLocationInput('');
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const entries = await parseLocationsFile(file);
      const count = await upsertParsedEntries(entries);
      if (count > 0 && onToast) {
        onToast(`${t.locationsImportedToast}: ${count}`);
      }
    } catch (err) {
      console.error('Failed to parse locations file:', err);
      alert('Не удалось прочитать файл локаций (.csv / .txt / .json).');
    }
  };

  const handleDownloadCsv = () => {
    const file = buildLocationsCsvFile(allLocations, checkedSet);
    const url = URL.createObjectURL(file);
    const a = window.document.createElement('a');
    a.href = url;
    a.download = file.name;
    window.document.body.appendChild(a);
    a.click();
    window.document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 2500);
  };

  const isLocChecked = (loc: LocationItem) => {
    const full = getLocationFullLabel(loc);
    return checkedSet.has(full) || checkedSet.has(loc.name);
  };

  const handleToggleOne = async (loc: LocationItem) => {
    const full = getLocationFullLabel(loc);
    if (isLocChecked(loc)) {
      await onChangeCheckedLocations(
        checkedLocations.filter((n) => n !== full && n !== loc.name)
      );
    } else {
      await onChangeCheckedLocations([...checkedLocations, full]);
    }
  };

  const handleBulkToggleShown = async (check: boolean) => {
    const shownFullLabels = new Set(filteredLocations.map((l) => getLocationFullLabel(l)));
    const shownShortNames = new Set(filteredLocations.map((l) => l.name));

    if (check) {
      const next = new Set(checkedLocations);
      for (const lbl of shownFullLabels) next.add(lbl);
      await onChangeCheckedLocations(Array.from(next));
    } else {
      await onChangeCheckedLocations(
        checkedLocations.filter((n) => !shownFullLabels.has(n) && !shownShortNames.has(n))
      );
    }
  };

  const handleDeletePreset = async (loc: LocationItem) => {
    const full = getLocationFullLabel(loc);
    await db.locations.delete(loc.id);
    if (isLocChecked(loc)) {
      await onChangeCheckedLocations(
        checkedLocations.filter((n) => n !== full && n !== loc.name)
      );
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      titleId="locations-dialog-title"
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
          <MapPin size={17} />
          <span>{t.locationsModalTitle}</span>
        </span>
      }
      closeLabel={t.close}
    >
      <div className="locations-modal-stack">
        <p className="provider-hint">{t.locationsModalHint}</p>

        {/* File Import & CSV Template / Export Toolbar */}
        <div className="locations-file-bar">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.tsv,.txt,.md,.json,text/csv,text/plain,application/json"
            hidden
            onChange={handleUploadFile}
          />
          <button
            type="button"
            className="btn-secondary-compact"
            onClick={() => fileInputRef.current?.click()}
          >
            <FileUp size={15} />
            <span>{t.uploadLocationsFileBtn} (.csv / .txt / .json)</span>
          </button>

          <button
            type="button"
            className="btn-secondary-compact"
            onClick={handleDownloadCsv}
          >
            <Download size={15} />
            <span>
              {allLocations.length > 0 ? t.exportLocationsCsvBtn : t.downloadLocationsTemplateBtn}
            </span>
          </button>
        </div>

        {/* Collapsible Format & Tags Reference */}
        <details className="locations-format-details">
          <summary>
            <HelpCircle size={13} />
            <span>{t.locationsFormatHelpTitle}</span>
          </summary>
          <div className="format-help-body">
            <div>
              <strong>Excel / CSV (колонки через <code>;</code> или <code>,</code>):</strong>
              <pre className="mono-text">Название;Корпус;Этаж;Зона;Теги;Выбрать{'\n'}Лифтовой холл;Корпус А;Этаж 3;МОП;отделка,пожарка;1</pre>
            </div>
            <div>
              <strong>Текст (.txt) — построчно с тегами:</strong>
              <pre className="mono-text">[x] Лифтовой холл | Корпус А | Этаж 3 | #МОП #отделка{'\n'}[ ] Насосная | Корпус Б | -2 | #техпомещение #ВК</pre>
            </div>
          </div>
        </details>

        {/* Quick Manual / Inline Tagged Entry */}
        <form onSubmit={handleAddLocations} className="location-add-form">
          <input
            type="text"
            className="field-input"
            value={newLocationInput}
            onChange={(e) => setNewLocationInput(e.target.value)}
            placeholder={t.addLocationPlaceholder}
            aria-label={t.addLocationPlaceholder}
          />
          <button type="submit" className="btn-primary" disabled={!newLocationInput.trim()}>
            <Plus size={16} />
            <span>{t.addLocationBtn}</span>
          </button>
        </form>

        {/* Search & Interactive Tag Filter Chips */}
        {allLocations.length > 3 && (
          <div className="sheet-search-box" style={{ maxInlineSize: 'none' }}>
            <Search size={14} />
            <input
              type="search"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder={t.locationsFilterPlaceholder}
            />
          </div>
        )}

        {availableTagChips.length > 0 && (
          <div className="location-tag-chips-bar">
            <button
              type="button"
              className={`loc-tag-chip ${activeTagChip === '__all__' ? 'is-active' : ''}`}
              onClick={() => setActiveTagChip('__all__')}
            >
              {t.locationsTagAll}
            </button>
            {availableTagChips.map((chip) => (
              <button
                key={chip}
                type="button"
                className={`loc-tag-chip ${activeTagChip === chip ? 'is-active' : ''}`}
                onClick={() => setActiveTagChip((prev) => (prev === chip ? '__all__' : chip))}
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        {filteredLocations.length > 1 && (
          <div className="locations-bulk-bar">
            <button
              type="button"
              className="btn-secondary-compact"
              onClick={() => handleBulkToggleShown(true)}
            >
              <CheckSquare size={14} />
              <span>{isFiltered ? t.selectFilteredLocations : t.selectAllLocations}</span>
            </button>
            <button
              type="button"
              className="btn-secondary-compact"
              onClick={() => handleBulkToggleShown(false)}
            >
              <Square size={14} />
              <span>{isFiltered ? t.clearFilteredLocations : t.clearAllLocations}</span>
            </button>
          </div>
        )}

        {allLocations.length === 0 ? (
          <div className="empty-media-note">{t.noLocationsYet}</div>
        ) : filteredLocations.length === 0 ? (
          <div className="empty-media-note">{t.noMatchingRemarks}</div>
        ) : (
          <div className="locations-checklist">
            {filteredLocations.map((loc) => {
              const isChecked = isLocChecked(loc);
              const hasMeta = Boolean(
                loc.building || loc.floor || loc.zone || (loc.tags && loc.tags.length > 0)
              );

              return (
                <div key={loc.id} className={`location-check-item ${isChecked ? 'is-checked' : ''}`}>
                  <label className="location-check-label">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => handleToggleOne(loc)}
                    />
                    <div className="location-check-content">
                      <span className="location-check-name">{loc.name}</span>
                      {hasMeta && (
                        <div className="location-item-tags">
                          {loc.building && <span className="loc-mini-tag is-bldg">{loc.building}</span>}
                          {loc.floor && <span className="loc-mini-tag is-floor">{loc.floor}</span>}
                          {loc.zone && <span className="loc-mini-tag is-zone">{loc.zone}</span>}
                          {(loc.tags || []).map((tg) => (
                            <span key={tg} className="loc-mini-tag">
                              #{tg}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </label>
                  <button
                    type="button"
                    className="icon-danger-btn"
                    onClick={() => handleDeletePreset(loc)}
                    aria-label={t.delete}
                    title={t.delete}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="dialog-form-actions">
          <button type="button" className="btn-primary" onClick={onClose}>
            {t.close}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
};
