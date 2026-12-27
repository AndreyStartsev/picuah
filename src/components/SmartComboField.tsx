import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  DOUBLE_LETTER_AXIS_GROUPS,
  NUMERIC_AXES,
  SINGLE_LETTER_AXES
} from '../services/locationParser';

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
 * Paired structural grid axis selectors: Letter axis (A..ZZ) and Numeric axis (01..99), both optional.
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
      <select
        id={`${idPrefix}-letter`}
        className={`field-select mono-text ${compact ? 'compact' : ''}`}
        value={axisLetter}
        aria-label="Axis A–ZZ"
        onChange={(e) => onChangeLetter(e.target.value)}
      >
        <option value="">A–ZZ</option>
        <optgroup label="A–Z">
          {SINGLE_LETTER_AXES.map((ax) => (
            <option key={ax} value={ax}>
              {ax}
            </option>
          ))}
        </optgroup>
        {DOUBLE_LETTER_AXIS_GROUPS.map((grp) => (
          <optgroup key={grp.label} label={grp.label}>
            {grp.items.map((ax) => (
              <option key={ax} value={ax}>
                {ax}
              </option>
            ))}
          </optgroup>
        ))}
      </select>

      <span className="axes-sep mono-text" aria-hidden="true">
        /
      </span>

      <select
        id={`${idPrefix}-number`}
        className={`field-select mono-text ${compact ? 'compact' : ''}`}
        value={axisNumber}
        aria-label="Axis 01–99"
        onChange={(e) => onChangeNumber(e.target.value)}
      >
        <option value="">01–99</option>
        {NUMERIC_AXES.map((num) => (
          <option key={num} value={num}>
            {num}
          </option>
        ))}
      </select>
    </div>
  );
};
