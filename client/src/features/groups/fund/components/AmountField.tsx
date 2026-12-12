import { cleanDigits, groupDigits } from '../openingBalance';
import { Input } from '@/shared/ui/input';

interface AmountFieldProps {
  id: string;
  /** The digits typed so far (no separators). */
  digits: string;
  onChange: (digits: string) => void;
  invalid?: boolean;
  describedBy?: string;
}

/** CLIENT-GROUP-FUND-2: a VND amount input, digits only, a space every 3 digits, the ₫ sign as a suffix (same as the opening balance field). */
export function AmountField({
  id,
  digits,
  onChange,
  invalid = false,
  describedBy,
}: AmountFieldProps) {
  return (
    <div className="relative max-w-56">
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        value={groupDigits(digits)}
        onChange={(event) => onChange(cleanDigits(event.target.value))}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        className="pr-7"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-text-muted"
      >
        ₫
      </span>
    </div>
  );
}
