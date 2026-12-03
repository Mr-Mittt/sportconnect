import { Switch } from '@/shared/ui/switch';
import { useOverridableText } from '@/shared/lib/useOverridableText';

export interface ToggleFieldRowProps {
  label: string;
  description: string;
  value: boolean;
  canEdit: boolean;
  onChange: (value: boolean) => void;
  /** CLIENT-SESSION-62: "Check unsaved changes" points at this row (it holds the unsaved change). */
  blink?: boolean;
  t: ReturnType<typeof useOverridableText>;
}

/**
 * One `GroupSettings` boolean row. CLIENT-SESSION-62 (owner, 2026-12-01): every on/off of the Settings tab is a **switch** (`role="switch"`, the
 * row's label is its name and `aria-checked` says the state), no longer an "On / Off" pill. A reader who cannot edit sees the state as text.
 */
export function ToggleFieldRow({
  label,
  description,
  value,
  canEdit,
  onChange,
  blink = false,
  t,
}: ToggleFieldRowProps) {
  return (
    <div
      className={`border-hairline-t flex items-center justify-between border-border pt-3.5 ${blink ? 'settings-blink' : ''}`}
      data-blink={blink ? 'true' : undefined}
    >
      <div>
        <div className="text-2sm font-medium text-text-primary">{label}</div>
        <div className="text-2xs text-text-muted">{description}</div>
      </div>
      {canEdit ? (
        <Switch checked={value} onCheckedChange={onChange} aria-label={label} />
      ) : (
        <span className="text-2sm text-text-secondary">
          {value ? t('settings.on') : t('settings.off')}
        </span>
      )}
    </div>
  );
}
