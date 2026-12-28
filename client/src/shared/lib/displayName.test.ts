import { describe, expect, it } from 'vitest';
import { displayNameOf } from './displayName';

describe('displayNameOf', () => {
  it('joins the first and last name', () => {
    expect(displayNameOf({ firstName: 'Jane', lastName: 'Doe' })).toBe('Jane Doe');
  });

  it('shows the first name alone when the last name is empty, null or missing', () => {
    expect(displayNameOf({ firstName: 'Jane', lastName: '', username: 'jane@example.com' })).toBe(
      'Jane',
    );
    expect(displayNameOf({ firstName: 'Jane', lastName: null })).toBe('Jane');
    expect(displayNameOf({ firstName: 'Jane' })).toBe('Jane');
  });

  it('shows the last name alone when the first name is empty', () => {
    expect(displayNameOf({ firstName: ' ', lastName: 'Doe' })).toBe('Doe');
  });

  it('falls back to the username, then the email, only when there is no name', () => {
    expect(
      displayNameOf({ firstName: '', lastName: '', username: 'jane', email: 'jane@example.com' }),
    ).toBe('jane');
    expect(
      displayNameOf({ firstName: '', lastName: '', username: '', email: 'jane@example.com' }),
    ).toBe('jane@example.com');
    expect(displayNameOf({ firstName: '', lastName: '' })).toBe('');
  });
});
