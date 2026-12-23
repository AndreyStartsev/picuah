import React, { useState } from 'react';
import { CheckSquare, MapPin, Plus, Square, Trash2 } from 'lucide-react';
import { Language, LocationItem } from '../types';
import { translations } from '../i18n/translations';
import { db, generateId } from '../db/database';
import { ModalDialog } from './ModalDialog';

interface LocationsDialogProps {
  open: boolean;
  onClose: () => void;
  allLocations: LocationItem[];
  checkedLocations: string[];
  onChangeCheckedLocations: (nextChecked: string[]) => Promise<void>;
  lang: Language;
}

export const LocationsDialog: React.FC<LocationsDialogProps> = ({
  open,
  onClose,
  allLocations,
  checkedLocations,
  onChangeCheckedLocations,
  lang
}) => {
  const t = translations[lang];
  const [newLocationInput, setNewLocationInput] = useState<string>('');

  const checkedSet = new Set(checkedLocations);

  const handleAddLocations = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = newLocationInput.trim();
    if (!raw) return;

    // Support adding either a single location or a pasted batch separated by ; or newlines
    const candidates = raw
      .split(/[;\r\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (candidates.length === 0) return;

    const existingLower = new Set(allLocations.map((l) => l.name.toLowerCase()));
    const addedNames: string[] = [];
    const now = Date.now();

    for (let i = 0; i < candidates.length; i++) {
      const name = candidates[i];
      const lower = name.toLowerCase();
      if (!existingLower.has(lower)) {
        existingLower.add(lower);
        await db.locations.add({
          id: generateId('loc'),
          name,
          createdAt: now + i
        });
      }
      if (!checkedSet.has(name)) {
        addedNames.push(name);
      }
    }

    if (addedNames.length > 0) {
      await onChangeCheckedLocations([...checkedLocations, ...addedNames]);
    }

    setNewLocationInput('');
  };

  const handleToggleOne = async (name: string) => {
    if (checkedSet.has(name)) {
      await onChangeCheckedLocations(checkedLocations.filter((n) => n !== name));
    } else {
      await onChangeCheckedLocations([...checkedLocations, name]);
    }
  };

  const handleDeletePreset = async (loc: LocationItem) => {
    await db.locations.delete(loc.id);
    if (checkedSet.has(loc.name)) {
      await onChangeCheckedLocations(checkedLocations.filter((n) => n !== loc.name));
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

        {allLocations.length > 1 && (
          <div className="locations-bulk-bar">
            <button
              type="button"
              className="btn-secondary-compact"
              onClick={() => onChangeCheckedLocations(allLocations.map((l) => l.name))}
            >
              <CheckSquare size={14} />
              <span>{t.selectAllLocations}</span>
            </button>
            <button
              type="button"
              className="btn-secondary-compact"
              onClick={() => onChangeCheckedLocations([])}
            >
              <Square size={14} />
              <span>{t.clearAllLocations}</span>
            </button>
          </div>
        )}

        {allLocations.length === 0 ? (
          <div className="empty-media-note">{t.noLocationsYet}</div>
        ) : (
          <div className="locations-checklist">
            {allLocations.map((loc) => {
              const isChecked = checkedSet.has(loc.name);
              return (
                <div key={loc.id} className={`location-check-item ${isChecked ? 'is-checked' : ''}`}>
                  <label className="location-check-label">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => handleToggleOne(loc.name)}
                    />
                    <span className="location-check-name">{loc.name}</span>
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
