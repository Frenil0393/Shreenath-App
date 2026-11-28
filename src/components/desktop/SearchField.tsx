import { useRef, type RefObject } from 'react';
import { Search, X } from 'lucide-react';

export default function SearchField({
  value,
  onChange,
  inputRef,
  label,
  placeholder = 'Search…',
  onFocus,
  onBlur,
}: {
  value: string;
  onChange: (value: string) => void;
  inputRef?: RefObject<HTMLInputElement>;
  label: string;
  placeholder?: string;
  onFocus?: () => void;
  onBlur?: () => void;
}) {
  const localRef = useRef<HTMLInputElement>(null);
  const fieldRef = inputRef ?? localRef;
  return (
    <div className="glass-search" data-filled={Boolean(value)}>
      <Search size={17} aria-hidden="true" />
      <input
        ref={fieldRef}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label}
        onFocus={onFocus}
        onBlur={onBlur}
      />
      <button
        type="button"
        className="search-clear"
        data-visible={Boolean(value)}
        tabIndex={value ? 0 : -1}
        aria-hidden={!value}
        aria-label="Clear search"
        onClick={() => {
          onChange('');
          fieldRef.current?.focus({ preventScroll: true });
        }}
      >
        <X size={15} />
      </button>
    </div>
  );
}
