import { Switch } from '@/shared/ui/switch';

interface SportStatisticsSwitchProps {
  /** The saved state of the sport's `statisticsEnabled` (absent on the server reads as off). */
  enabled: boolean;
  /** True while the save is in flight: the switch is disabled so a second click cannot race the first. */
  isSaving: boolean;
  /** The server's own text for a failed save; the switch keeps showing the saved state. */
  errorMessage: string | null;
  /** On but the record schema lists no `record.scoreboard.columns`: the server would collect nothing. */
  showNoColumnsNote: boolean;
  /** The admin asked for this state. Turning on is saved at once by the parent; turning off opens its confirmation. */
  onRequestChange: (next: boolean) => void;
}

/**
 * SPORT-19: the sport's one switch for statistics and ranking, drawn at the top of the "Record schema"
 * section of the admin sport detail. Presentational and controlled: it shows the saved state it is given
 * and reports the state the admin asked for; the page decides what to send. It saves on its own, apart
 * from the schema editor below it (which has its own Save and unsaved-changes guard).
 *
 * Admin screens are English-only (CLIENT-I18N-6), so the copy is in the component. There is no live
 * "Saved" status here on purpose: the sport detail already has one status region per form.
 */
export function SportStatisticsSwitch({
  enabled,
  isSaving,
  errorMessage,
  showNoColumnsNote,
  onRequestChange,
}: SportStatisticsSwitchProps) {
  return (
    <div className="border-hairline-b mb-3 border-border pb-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-2sm font-medium text-text-primary">Statistics and ranking</span>
        <Switch
          aria-label="Statistics and ranking"
          checked={enabled}
          disabled={isSaving}
          onCheckedChange={onRequestChange}
        />
      </div>
      <p className="mt-1.5 text-2sm text-text-muted">
        When on, the server counts finished sessions and allows ranking games for this sport, using only the
        stats listed in the schema&rsquo;s <code>record.scoreboard.columns</code>. A group&rsquo;s own statistics
        switch only works while this one is on. Saved as soon as you switch it.
      </p>
      {showNoColumnsNote ? (
        <p
          role="note"
          className="mt-2 rounded-lg bg-amber-50 px-2.5 py-2 text-2sm text-amber-800"
        >
          The record schema below has no <code>record.scoreboard.columns</code>, so the server collects nothing
          (<code>STATISTICS_NOT_CONFIGURED</code>) until it lists some.
        </p>
      ) : null}
      {errorMessage ? (
        <p role="alert" className="mt-2 text-2sm text-text-danger">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
