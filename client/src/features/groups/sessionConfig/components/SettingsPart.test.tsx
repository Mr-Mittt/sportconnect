import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { SettingsPart } from './SettingsPart';

function Harness({ hint }: { hint?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <SettingsPart id="p" title="Ranking · Single" hint={hint} open={open} onOpenChange={setOpen}>
      <input aria-label="draft" />
    </SettingsPart>
  );
}

describe('SettingsPart', () => {
  it('folding a part away keeps its content mounted, so an unsaved draft survives', async () => {
    render(<Harness />);
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: 'Ranking · Single' });
    await user.click(trigger);
    await user.type(screen.getByRole('textbox', { name: 'draft' }), 'abc');
    await user.click(trigger); // fold
    expect(screen.queryByRole('textbox', { name: 'draft' })).toBeNull(); // hidden from the user and from assistive tech
    await user.click(trigger);
    expect(screen.getByRole('textbox', { name: 'draft' })).toHaveValue('abc');
  });

  it('has no hint text without a hint, and describes the button by it when there is one', () => {
    const { rerender } = render(<Harness />);
    expect(screen.getByRole('button', { name: 'Ranking · Single' })).not.toHaveAttribute(
      'aria-describedby',
    );
    rerender(<Harness hint="Shared by every board" />);
    expect(screen.getByRole('button', { name: 'Ranking · Single' })).toHaveAccessibleDescription(
      'Shared by every board',
    );
  });
});
