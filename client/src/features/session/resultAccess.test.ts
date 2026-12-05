import { describe, expect, it } from 'vitest';
import { getResultAccess, recordWindowEnd } from './resultAccess';
import type { Session, SessionParticipant } from './types';

const END = '2026-08-01T21:00:00Z';
const joined = { status: 'JOINED' } as SessionParticipant;

function session(overrides: Partial<Pick<Session, 'status' | 'scheduledEndAt' | 'callerParticipation'>> = {}) {
  return { status: 'ONGOING' as const, scheduledEndAt: END, callerParticipation: joined, ...overrides };
}

const at = (iso: string) => new Date(iso);

describe('getResultAccess', () => {
  it('is hidden without a result schema', () => {
    expect(getResultAccess(session(), false, at('2026-08-01T22:00:00Z'))).toEqual({ visible: false });
  });

  it.each(['PREPARING', 'CANCELLED'] as const)('is hidden for a %s session', (status) => {
    expect(getResultAccess(session({ status }), true, at('2026-08-01T22:00:00Z'))).toEqual({ visible: false });
  });

  describe('a SCHEDULED session (CLIENT-SESSION-54)', () => {
    it('is hidden when the sport has ranking off: nothing can be logged before the start', () => {
      expect(getResultAccess(session({ status: 'SCHEDULED' }), true, at('2026-08-01T10:00:00Z'), false)).toEqual({ visible: false });
      expect(getResultAccess(session({ status: 'SCHEDULED' }), true, at('2026-08-01T10:00:00Z'))).toEqual({ visible: false });
    });

    it('is visible, ranked-only and editable for a JOINED caller when the sport has ranking on', () => {
      expect(getResultAccess(session({ status: 'SCHEDULED' }), true, at('2026-08-01T10:00:00Z'), true)).toEqual({
        visible: true,
        canEdit: true,
        canRank: true,
        canConfirm: true,
        windowClosed: false,
        rankedOnly: true,
      });
    });

    it('is read-only for a caller who has not joined, and still hidden without a schema', () => {
      expect(
        getResultAccess(session({ status: 'SCHEDULED', callerParticipation: null }), true, at('2026-08-01T10:00:00Z'), true),
      ).toMatchObject({ visible: true, canEdit: false });
      expect(getResultAccess(session({ status: 'SCHEDULED' }), false, at('2026-08-01T10:00:00Z'), true)).toEqual({ visible: false });
    });

    it('does not mark an ONGOING or COMPLETED session ranked-only', () => {
      expect(getResultAccess(session({ status: 'ONGOING' }), true, at('2026-08-01T22:00:00Z'), true)).not.toHaveProperty('rankedOnly');
    });
  });

  it.each(['ONGOING', 'COMPLETED'] as const)('is visible and editable for a JOINED caller of a %s session', (status) => {
    expect(getResultAccess(session({ status }), true, at('2026-08-01T22:00:00Z'))).toEqual({
      visible: true,
      canEdit: true,
      canRank: true,
      canConfirm: true,
      windowClosed: false,
    });
  });

  it('is read-only for a caller who has not joined a standalone session (an invitee, a request, no row)', () => {
    for (const callerParticipation of [null, { status: 'INVITED' } as SessionParticipant, { status: 'REQUESTED' } as SessionParticipant]) {
      expect(getResultAccess(session({ callerParticipation }), true, at('2026-08-01T22:00:00Z'))).toEqual({
        visible: true,
        canEdit: false,
        canRank: false,
        canConfirm: false,
        windowClosed: false,
      });
    }
  });

  describe('a group member who has not joined (CLIENT-SESSION-75)', () => {
    const member = (status: 'SCHEDULED' | 'ONGOING' | 'COMPLETED') => ({ ...session({ status, callerParticipation: null }), groupId: 5 });

    it.each(['ONGOING', 'COMPLETED'] as const)('enters and confirms games of a %s group session, but cannot rank', (status) => {
      expect(getResultAccess(member(status), true, at('2026-08-01T22:00:00Z'))).toEqual({
        visible: true,
        canEdit: true,
        canRank: false,
        canConfirm: true,
        windowClosed: false,
      });
    });

    it('may only confirm before the start', () => {
      expect(getResultAccess(member('SCHEDULED'), true, at('2026-08-01T10:00:00Z'), true)).toMatchObject({
        canEdit: false,
        canRank: false,
        canConfirm: true,
        rankedOnly: true,
      });
    });

    it('has nothing once the window is closed', () => {
      expect(getResultAccess(member('COMPLETED'), true, at('2026-08-02T22:00:00Z'))).toMatchObject({
        canEdit: false,
        canRank: false,
        canConfirm: false,
        windowClosed: true,
      });
    });
  });

  it('closes 24 hours after the end: still open at +23h, closed at +25h', () => {
    expect(getResultAccess(session(), true, at('2026-08-02T20:00:00Z'))).toMatchObject({ canEdit: true, windowClosed: false });
    expect(getResultAccess(session(), true, at('2026-08-02T22:00:00Z'))).toMatchObject({ canEdit: false, windowClosed: true });
  });

  it('never closes on the client when the session has no end time', () => {
    expect(getResultAccess(session({ scheduledEndAt: null }), true, at('2030-01-01T00:00:00Z'))).toMatchObject({
      canEdit: true,
      windowClosed: false,
    });
  });
});

describe('recordWindowEnd', () => {
  it('is the end plus 24 hours', () => {
    expect(recordWindowEnd({ scheduledEndAt: END })?.toISOString()).toBe('2026-08-02T21:00:00.000Z');
  });
  it('is null for no or an unreadable end', () => {
    expect(recordWindowEnd({ scheduledEndAt: null })).toBeNull();
    expect(recordWindowEnd({ scheduledEndAt: 'not a date' })).toBeNull();
  });
});
