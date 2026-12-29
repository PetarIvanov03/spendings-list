import type { InputHTMLAttributes, Ref } from 'react';
import { pasteAmount, typeAmount } from './amount';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string; // as priceToInput writes it: "12,50"
  onChange: (value: string) => void;
  ref?: Ref<HTMLInputElement>;
};

// Every amount is typed here: digits only, the last two are the cents (amount.ts).
export function AmountInput({ value, onChange, ...rest }: Props) {
  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={value}
      onChange={(e) => onChange(typeAmount(e.target.value))}
      onPaste={(e) => {
        const pasted = pasteAmount(e.clipboardData.getData('text'));
        e.preventDefault();
        if (pasted) onChange(pasted);
      }}
      onSelect={(e) => {
        // digits come in from the right, so the cursor always stands at the end
        const el = e.currentTarget;
        const end = el.value.length;
        if (el.selectionStart === el.selectionEnd && el.selectionEnd !== end) el.setSelectionRange(end, end);
      }}
    />
  );
}
