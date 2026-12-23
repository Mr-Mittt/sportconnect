import { describe, expect, it } from 'vitest';
import { isFundTabVisible } from './fundTabVisible';
import type { GroupFundState } from './types';

function fund(overrides: Partial<GroupFundState>): GroupFundState {
  return {
    setUp: true,
    enabled: true,
    treasurerId: 't1',
    treasurerName: 'Tina',
    currency: 'VND',
    openingBalance: 0,
    balance: 0,
    ownerOrAdmin: false,
    treasurer: false,
    ...overrides,
  };
}

describe('isFundTabVisible', () => {
  it.each(['group_owner', 'group_admin', 'group_member'])('shows an enabled fund to a %s', (role) => {
    expect(isFundTabVisible(fund({ enabled: true }), role)).toBe(true);
  });

  it.each(['group_owner', 'group_admin'])('shows a disabled fund to the %s', (role) => {
    expect(isFundTabVisible(fund({ enabled: false }), role)).toBe(true);
  });

  it('never shows a disabled fund to a plain member', () => {
    expect(isFundTabVisible(fund({ enabled: false }), 'group_member')).toBe(false);
  });

  it('shows a disabled fund to its Treasurer even as a plain member (the payment details, CLIENT-GROUP-FUND-6)', () => {
    expect(isFundTabVisible(fund({ enabled: false, treasurer: true }), 'group_member')).toBe(true);
  });

  it('never shows a fund that was never set up to a plain member, and shows it to a manager', () => {
    const neverSetUp = fund({ setUp: false, enabled: false });
    expect(isFundTabVisible(neverSetUp, 'group_member')).toBe(false);
    expect(isFundTabVisible(neverSetUp, 'group_admin')).toBe(true);
  });

  it('hides the tab while the state is not known, for every role', () => {
    expect(isFundTabVisible(undefined, 'group_owner')).toBe(false);
    expect(isFundTabVisible(undefined, 'group_member')).toBe(false);
  });

  it('hides a disabled fund from a caller with no role', () => {
    expect(isFundTabVisible(fund({ enabled: false }), null)).toBe(false);
  });
});
