import React, { useState } from 'react';
import { parseAmount } from '../utils/parseAmount';

interface AmountInputProps {
  value: number | '';
  onChange: (value: number | '') => void;
  placeholder: string;
  className: string;
}

/**
 * Number field that accepts Swiss number formats. It is a text field, because it depends on the
 * browser and its language whether a number field lets the user type a comma or an apostrophe.
 */
export const AmountInput: React.FC<AmountInputProps> = ({ value, onChange, placeholder, className }) => {
  // What the user typed for `value`. It is kept as typed, or "99." would lose its point again.
  const [typed, setTyped] = useState<{ text: string; value: number | '' } | null>(null);

  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={typed && typed.value === value ? typed.text : String(value || '')}
      onChange={(e) => {
        const amount = parseAmount(e.target.value);
        setTyped({ text: e.target.value, value: amount });
        onChange(amount);
      }}
      // Clears text that counts as zero
      onBlur={() => !value && setTyped(null)}
      placeholder={placeholder}
      className={className}
    />
  );
};
