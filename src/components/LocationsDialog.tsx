import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  composeLocationLabel,
  formatAxesLabel,
  getLocationAxes,
  getLocationFullLabel,
  getLocationLevel,
  getLocationRoom,
  normalizeAxisLetter,
  normalizeAxisNumber,
  ParsedLocationEntry,
  parseLocationsFile
} from '../services/locationParser';
import { AxesSelectPair } from './SmartComboField';
import { ModalDialog } from './ModalDialog';

interface LocationsDialogProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  allLocations: LocationItem[];
  knownLevels: string[];
  knownRooms: string[];
  checkedLocations: string[];
  onChangeCheckedLocations: (nextChecked: string[]) => Promise<void>;
  onToast?: (msg: string) => void;
  lang: Language;
}

export const LocationsDialog: React.FC<LocationsDialogProps> = ({
  open,
  onClose,
  projectId,
  allLocations,
  knownLevels,
  knownRooms,
  checkedLocations,
  onChangeCheckedLocations,
  onToast,
  lang
}) => {
  const t = translations[lang];
  const [newRoom, setNewRoom] = useState<string>('');
  const [newLevel, setNewLevel] = useState<string>('');
  const [newAxisLetter, setNewAxisLetter] = useState<string>('');
  const [newAxisNumber, setNewAxisNumber] = useState<string>('');

  const [filterQuery, setFilterQuery] = useState<string>('');
  const [activeTagChip, setActiveTagChip] = useState<string>('__all__');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setNewRoom('');
    setNewLevel('');
    setNewAxisLetter('');
    setNewAxisNumber('');
    setFilterQuery('');
    setActiveTagChip('__all__');
  }, [projectId]);

  const checkedSet = useMemo(() => new Set(checkedLocations), [checkedLocations]);

  // Collect distinct filter chips across levels, buildings, zones, and custom #tags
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
      pushUnique(getLocationLevel(loc));
      pushUnique(loc.building);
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
      const room = getLocationRoom(loc);
      const level = getLocationLevel(loc);
      const axes = getLocationAxes(loc);

      if (chipLow) {
        const matchesChip =
          level.toLowerCase() === chipLow ||
          (loc.building || '').toLowerCase() === chipLow ||
          (loc.zone || '').toLowerCase() === chipLow ||
          (loc.tags || []).some((tg) => `#${tg.toLowerCase()}` === chipLow);
        if (!matchesChip) return false;
      }

      if (q) {
        const hay = [
          loc.name,
          room,
          level,
          axes,
          loc.building || '',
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
    if (entries.length === 0 || !projectId) return 0;

    const existingMap = new Map<string, LocationItem>();
    for (const loc of allLocations) {
      existingMap.set(getLocationFullLabel(loc).toLowerCase(), loc);
    }

    const nextChecked = new Set(checkedLocations);
    const now = Date.now();
    let importedCount = 0;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const fullLabel = composeLocationLabel({
        building: entry.building,
        room: entry.room,
        level: entry.level ?? entry.floor,
        axisLetter: entry.axisLetter,
        axisNumber: entry.axisNumber,
        axes: entry.axes
      });
      if (!fullLabel) continue;

      const key = fullLabel.toLowerCase();
      const existing = existingMap.get(key);

      if (existing) {
        const mergedTags = Array.from(new Set([...(existing.tags || []), ...entry.tags]));
        await db.locations.update(existing.id, {
          room: entry.room ?? existing.room,
          level: entry.level ?? entry.floor ?? existing.level,
          floor: entry.level ?? entry.floor ?? existing.floor,
          axisLetter: entry.axisLetter ?? existing.axisLetter,
          axisNumber: entry.axisNumber ?? existing.axisNumber,
          axes: entry.axes ?? existing.axes,
          building: entry.building || existing.building,
          zone: entry.zone || existing.zone,
          tags: mergedTags
        });
      } else {
        const created: LocationItem = {
          id: generateId('loc'),
          projectId,
          name: entry.room || fullLabel,
          room: entry.room,
          level: entry.level ?? entry.floor,
          floor: entry.level ?? entry.floor,
          axisLetter: entry.axisLetter,
          axisNumber: entry.axisNumber,
          axes: entry.axes,
          building: entry.building,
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

  const canAddLocation = Boolean(
    newRoom.trim() || newLevel.trim() || newAxisLetter || newAxisNumber
  );

  const handleAddStructuredLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAddLocation) return;

    const cleanRoom = newRoom.trim() || undefined;
    const cleanLevel = newLevel.trim() || undefined;
    const normLet = normalizeAxisLetter(newAxisLetter);
    const normNum = normalizeAxisNumber(newAxisNumber);
    const cleanAxes = formatAxesLabel(normLet, normNum) || undefined;
    const composed = composeLocationLabel({
      room: cleanRoom,
      level: cleanLevel,
      axisLetter: normLet,
      axisNumber: normNum,
      axes: cleanAxes
    });
    if (!composed) return;

    await upsertParsedEntries([
      {
        name: cleanRoom || composed,
        room: cleanRoom,
        level: cleanLevel,
        floor: cleanLevel,
        axisLetter: normLet,
        axisNumber: normNum,
        axes: cleanAxes,
        tags: [],
        checked: true
      }
    ]);

    setNewRoom('');
    setNewAxisLetter('');
    setNewAxisNumber('');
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
            <span>{t.uploadLocationsFileBtn}</span>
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

        {/* Collapsible Format Reference */}
        <details className="locations-format-details">
          <summary>
            <HelpCircle size={13} />
            <span>{t.locationsFormatHelpTitle}</span>
          </summary>
          <div className="format-help-body">
            <pre className="mono-text">
              Помещение;Уровень;Оси;Корпус;Зона;Теги;Выбрать{'\n'}
              Лифтовой холл;+3.60;B/04;Корпус А;МОП;отделка;1{'\n'}
              ;-2;C/12;Корпус А;Паркинг;монолит;1
            </pre>
          </div>
        </details>

        {/* Structured Optional Location Builder: Room + Level + Axes (A..ZZ / 01..99) */}
        <form onSubmit={handleAddStructuredLocation} className="structured-location-form">
          <datalist id="loc-dialog-rooms-list">
            {knownRooms.map((rm) => (
              <option key={rm} value={rm} />
            ))}
          </datalist>
          <datalist id="loc-dialog-levels-list">
            {knownLevels.map((lvl) => (
              <option key={lvl} value={lvl} />
            ))}
          </datalist>

          <div className="loc-builder-grid">
            <div className="field-group">
              <label className="field-label" htmlFor="new-loc-room">
                {t.roomLabel}
              </label>
              <input
                id="new-loc-room"
                type="text"
                list="loc-dialog-rooms-list"
                className="field-input compact"
                value={newRoom}
                onChange={(e) => setNewRoom(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="new-loc-level">
                {t.levelLabel}
              </label>
              <input
                id="new-loc-level"
                type="text"
                list="loc-dialog-levels-list"
                className="field-input compact"
                value={newLevel}
                onChange={(e) => setNewLevel(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="loc-add-axes-letter">
                {t.axesLabel}
              </label>
              <AxesSelectPair
                idPrefix="loc-add-axes"
                axisLetter={newAxisLetter}
                axisNumber={newAxisNumber}
                onChangeLetter={setNewAxisLetter}
                onChangeNumber={setNewAxisNumber}
                compact
              />
            </div>
          </div>

          <button type="submit" className="btn-primary loc-add-submit" disabled={!canAddLocation}>
            <Plus size={16} />
            <span>{t.addLocationBtn}</span>
          </button>
        </form>

        {/* Search & Filter Chips */}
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
              const fullLabel = getLocationFullLabel(loc);
              const room = getLocationRoom(loc);
              const level = getLocationLevel(loc);
              const axes = getLocationAxes(loc);
              const hasMeta = Boolean(
                room ||
                  level ||
                  axes ||
                  loc.building ||
                  loc.zone ||
                  (loc.tags && loc.tags.length > 0)
              );

              return (
                <div
                  key={loc.id}
                  className={`location-check-item ${isChecked ? 'is-checked' : ''}`}
                >
                  <label className="location-check-label">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => handleToggleOne(loc)}
                    />
                    <div className="location-check-content">
                      <span className="location-check-name">{fullLabel}</span>
                      {hasMeta && (
                        <div className="location-item-tags">
                          {room && <span className="loc-mini-tag is-zone">{room}</span>}
                          {level && <span className="loc-mini-tag is-floor">{level}</span>}
                          {axes && (
                            <span className="loc-mini-tag is-axes mono-text">{axes}</span>
                          )}
                          {loc.building && (
                            <span className="loc-mini-tag is-bldg">{loc.building}</span>
                          )}
                          {loc.zone && <span className="loc-mini-tag">{loc.zone}</span>}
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
