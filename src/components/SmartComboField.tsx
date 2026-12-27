import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { normalizeAxisNumber } from '../services/locationParser';

interface SmartComboFieldProps {
  id?: string;
  value: string;
  options: string[];
  placeholder: string;
  customOptionLabel: string;
  className?: string;
  compact?: boolean;
  ariaLabel?: string;
  onChange: (nextVal: string) => void;
}

/**
 * Compact hybrid selector: renders a 1-tap <select> when known options exist
 * (with "+ Custom..." switching to direct input), or a direct <input> when empty.
 */
export const SmartComboField: React.FC<SmartComboFieldProps> = ({
  id,
  value,
  options,
  placeholder,
  customOptionLabel,
  className = '',
  compact = false,
  ariaLabel,
  onChange
}) => {
  const [isCustomTyping, setIsCustomTyping] = useState<boolean>(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isCustomTyping) {
      inputRef.current?.focus();
    }
  }, [isCustomTyping]);

  const hasOptions = options.length > 0;
  const valueNotInOptions = Boolean(value && !options.includes(value));

  if (!hasOptions || isCustomTyping) {
    return (
      <div className={`smart-combo-input-wrap ${className}`}>
        <input
          ref={inputRef}
          id={id}
          type="text"
          className={`field-input ${compact ? 'compact' : ''}`}
          value={value}
          placeholder={placeholder}
          aria-label={ariaLabel || placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && hasOptions) {
              e.preventDefault();
              setIsCustomTyping(false);
            } else if (e.key === 'Escape' && hasOptions) {
              e.stopPropagation();
              setIsCustomTyping(false);
            }
          }}
          onBlur={() => {
            if (hasOptions) {
              setIsCustomTyping(false);
            }
          }}
        />
        {hasOptions && (
          <button
            type="button"
            className="combo-back-select-btn"
            aria-label="List"
            onMouseDown={(e) => {
              e.preventDefault();
              setIsCustomTyping(false);
            }}
          >
            <X size={13} />
          </button>
        )}
      </div>
    );
  }

  return (
    <select
      id={id}
      className={`field-select ${compact ? 'compact' : ''} ${className}`}
      value={value}
      aria-label={ariaLabel || placeholder}
      onChange={(e) => {
        const next = e.target.value;
        if (next === '__custom_entry__') {
          setIsCustomTyping(true);
          return;
        }
        onChange(next);
      }}
    >
      <option value="">{placeholder}</option>
      {valueNotInOptions && <option value={value}>{value}</option>}
      {options.map((opt) => (
        <option key={opt} value={opt}>
          {opt}
        </option>
      ))}
      <option value="__custom_entry__">{customOptionLabel}</option>
    </select>
  );
};

interface AxesSelectPairProps {
  idPrefix?: string;
  axisLetter: string;
  axisNumber: string;
  onChangeLetter: (nextLetter: string) => void;
  onChangeNumber: (nextNumber: string) => void;
  compact?: boolean;
}

/**
 * Paired structural grid axis inputs: Letter axis (A..ZZ) and Numeric axis (01..99), both optional.
 */
export const AxesSelectPair: React.FC<AxesSelectPairProps> = ({
  idPrefix = 'axes',
  axisLetter,
  axisNumber,
  onChangeLetter,
  onChangeNumber,
  compact = false
}) => {
  return (
    <div className="axes-pair-row" dir="ltr">
      <input
        id={`${idPrefix}-letter`}
        type="text"
        inputMode="text"
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        maxLength={4}
        className={`field-input mono-text axis-code-input ${compact ? 'compact' : ''}`}
        value={axisLetter}
        placeholder="A–ZZ"
        aria-label="Axis A–ZZ"
        onChange={(e) => {
          const cleaned = e.target.value
            .replace(/[^A-Za-zА-Яа-яЁёא-ת']/g, '')
            .toUpperCase()
            .slice(0, 4);
          onChangeLetter(cleaned);
        }}
      />

      <span className="axes-sep mono-text" aria-hidden="true">
        /
      </span>

      <input
        id={`${idPrefix}-number`}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        maxLength={3}
        className={`field-input mono-text axis-code-input ${compact ? 'compact' : ''}`}
        value={axisNumber}
        placeholder="01–99"
        aria-label="Axis 01–99"
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '').slice(0, 3);
          onChangeNumber(digits);
        }}
        onBlur={() => {
          if (!axisNumber) return;
          const normalized = normalizeAxisNumber(axisNumber) || '';
          if (normalized !== axisNumber) {
            onChangeNumber(normalized);
          }
        }}
      />
    </div>
  );
};
