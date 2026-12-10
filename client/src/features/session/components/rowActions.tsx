import { IconCopy } from '@tabler/icons-react';
import type { ReactNode } from 'react';

export interface RowAction {
  key: string;
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  /** Shown but not selectable (a game that can never be ranked says why through its label). */
  disabled?: boolean;
  /** The item opens a dialog or a popover that takes the focus: the menu does not give the focus back to its button when it closes. */
  opensOverlay?: boolean;
  /** `danger` colours the item (decline). */
  tone?: 'default' | 'success' | 'danger';
}

/** What a row's menu needs to offer "copy the record's id" (the id `:upd` and `:del` take); the label is the item's text. */
export interface CopyRecordId {
  recordId: number;
  label: string;
}

/** The menu item that puts a record's real id on the clipboard; a browser that refuses clipboard access changes nothing. */
export function copyRecordIdAction({ recordId, label }: CopyRecordId): RowAction {
  return {
    key: 'copy',
    label,
    icon: <IconCopy className="size-3.5" aria-hidden="true" />,
    onSelect: () => {
      void navigator.clipboard?.writeText(String(recordId)).catch(() => undefined);
    },
  };
}
