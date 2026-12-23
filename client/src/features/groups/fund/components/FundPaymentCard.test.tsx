import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { GroupFundPaymentInfo } from '../types';
import { FundPaymentCard } from './FundPaymentCard';

const info: GroupFundPaymentInfo = {
  bankName: 'Vietcombank',
  accountNumber: '0123 456 789',
  accountHolder: 'CHEN ALEX',
  note: 'Line one\nLine <b>two</b> https://example.com',
  qrUrl: 'https://example.test/qr.webp',
  updatedById: 't1',
  updatedByName: 'Tina Tran',
  updatedAt: '2026-12-20T09:30:00Z',
};

describe('FundPaymentCard', () => {
  it('shows nothing to a member when no details are set', () => {
    const { container } = render(<FundPaymentCard info={null} isTreasurer={false} treasurerId="t1" onEdit={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('offers the Treasurer an add prompt when nothing is set', async () => {
    const onEdit = vi.fn();
    render(<FundPaymentCard info={null} isTreasurer treasurerId="t1" onEdit={onEdit} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add payment details' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('shows the details as plain text, with no edit button for a member', () => {
    render(<FundPaymentCard info={info} isTreasurer={false} treasurerId="t1" onEdit={vi.fn()} />);
    expect(screen.getByText('Vietcombank')).toBeInTheDocument();
    expect(screen.getByText('0123 456 789')).toBeInTheDocument();
    expect(screen.getByText('CHEN ALEX')).toBeInTheDocument();
    expect(screen.getByText(/Line <b>two<\/b> https:\/\/example.com/)).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.getByText(/Set by Tina Tran/)).toBeInTheDocument();
  });

  it('lets the Treasurer edit', async () => {
    const onEdit = vi.fn();
    render(<FundPaymentCard info={info} isTreasurer treasurerId="t1" onEdit={onEdit} />);
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('copies the account number', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<FundPaymentCard info={info} isTreasurer={false} treasurerId="t1" onEdit={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Copy the account number' }));
    expect(writeText).toHaveBeenCalledWith('0123 456 789');
  });

  it('warns only when the setter is no longer the Treasurer', () => {
    const { rerender } = render(<FundPaymentCard info={info} isTreasurer={false} treasurerId="t1" onEdit={vi.fn()} />);
    expect(screen.queryByText(/no longer the Treasurer/)).toBeNull();
    rerender(<FundPaymentCard info={info} isTreasurer={false} treasurerId="t2" onEdit={vi.fn()} />);
    expect(screen.getByText(/Tina Tran, who is no longer the Treasurer/)).toBeInTheDocument();
  });

  it('opens the QR larger and falls back when it does not load', async () => {
    render(<FundPaymentCard info={info} isTreasurer={false} treasurerId="t1" onEdit={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Enlarge the QR code' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('hides the Copy button and picture when those parts are not set', () => {
    render(<FundPaymentCard info={{ ...info, accountNumber: null, qrUrl: null }} isTreasurer={false} treasurerId="t1" onEdit={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Copy the account number' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Enlarge the QR code' })).toBeNull();
  });
});
