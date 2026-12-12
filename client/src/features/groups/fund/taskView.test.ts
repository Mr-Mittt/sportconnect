import { describe, expect, it } from 'vitest';
import { fundTask } from './fundTestData';
import {
  actCopyKey,
  inlineActions,
  lastResponse,
  menuActions,
  stepOf,
  waitingForVerifier,
} from './taskView';

describe('taskView (CLIENT-GROUP-FUND-2)', () => {
  describe('inlineActions', () => {
    it('gives the assignee of an open task done and decline', () => {
      expect(inlineActions(fundTask({ actions: ['DONE', 'DECLINE'] }))).toEqual({
        positive: 'DONE',
        negative: 'DECLINE',
      });
    });

    it('gives the author of an answered task verify and reject', () => {
      expect(
        inlineActions(fundTask({ status: 'DONE', actions: ['VERIFY', 'REJECT', 'EDIT'] })),
      ).toEqual({ positive: 'VERIFY', negative: 'REJECT' });
    });

    it('gives the Treasurer of a contribution verify and decline', () => {
      expect(
        inlineActions(
          fundTask({ kind: 'CONTRIBUTION', status: 'DONE', actions: ['DECLINE', 'VERIFY'] }),
        ),
      ).toEqual({
        positive: 'VERIFY',
        negative: 'DECLINE',
      });
    });

    it('keeps the direct verify of an open task out of the icons (it is a menu item)', () => {
      expect(
        inlineActions(
          fundTask({ status: 'OPEN', actions: ['VERIFY', 'CANCEL', 'REMIND', 'EDIT'] }),
        ),
      ).toBeNull();
    });

    it('never turns an open task into verdict icons, whatever the list holds', () => {
      expect(inlineActions(fundTask({ status: 'OPEN', actions: ['VERIFY', 'REJECT'] }))).toBeNull();
    });

    it('gives a waiting party with only remind nothing', () => {
      expect(inlineActions(fundTask({ status: 'DONE', actions: ['REMIND'] }))).toBeNull();
    });
  });

  it('leaves in the menu everything the row does not show as an icon', () => {
    expect(
      menuActions(fundTask({ status: 'DONE', actions: ['VERIFY', 'REJECT', 'EDIT'] })),
    ).toEqual(['EDIT']);
    expect(
      menuActions(fundTask({ status: 'OPEN', actions: ['VERIFY', 'CANCEL', 'REMIND', 'EDIT'] })),
    ).toEqual(['VERIFY', 'CANCEL', 'REMIND', 'EDIT']);
  });

  describe('lastResponse', () => {
    it('is empty on a fresh task', () => {
      expect(lastResponse(fundTask({ actions: ['DONE', 'DECLINE'] }))).toBeNull();
    });

    it('names the assignee who completed an InFlow, with their comment', () => {
      const task = fundTask({
        status: 'DONE',
        assigneeAction: 'DONE',
        assigneeComment: 'paid cash',
        actions: ['VERIFY', 'REJECT'],
      });
      expect(lastResponse(task)).toEqual({ key: 'done', name: 'Me Myself', comment: 'paid cash' });
    });

    it('names the assignee who declined, and a blank comment is no comment', () => {
      const task = fundTask({
        status: 'DECLINED',
        assigneeAction: 'DECLINED',
        assigneeComment: '  ',
        actions: ['VERIFY', 'REJECT'],
      });
      expect(lastResponse(task)).toEqual({ key: 'declined', name: 'Me Myself', comment: null });
    });

    it('tells the assignee of a reopened InFlow that the Treasurer has not confirmed the payment', () => {
      const task = fundTask({
        status: 'OPEN',
        assigneeAction: 'DONE',
        authorAction: 'REJECTED',
        authorComment: 'not in the account',
        actions: ['DONE', 'DECLINE'],
      });
      expect(lastResponse(task)).toEqual({
        key: 'notConfirmed',
        name: 'Tina Tran',
        comment: 'not in the account',
      });
    });

    it('tells the assignee that the Treasurer says a declined InFlow cannot be cancelled', () => {
      const task = fundTask({
        status: 'OPEN',
        assigneeAction: 'DECLINED',
        authorAction: 'REJECTED',
        actions: ['DONE', 'DECLINE'],
      });
      expect(lastResponse(task)?.key).toBe('cannotCancel');
    });

    it('tells the Treasurer a member made the request again', () => {
      const task = fundTask({
        kind: 'OUT',
        authorId: 'user-me',
        authorName: 'Me Myself',
        status: 'OPEN',
        assigneeAction: 'DECLINED',
        authorAction: 'REJECTED',
        authorComment: 'still need it',
        actions: ['DONE', 'DECLINE'],
      });
      expect(lastResponse(task)).toEqual({
        key: 'requestAgain',
        name: 'Me Myself',
        comment: 'still need it',
      });
    });

    it('shows no response for a contribution just made: its message is the row note', () => {
      const task = fundTask({
        kind: 'CONTRIBUTION',
        status: 'DONE',
        message: 'cash at the court',
        authorName: 'Me Myself',
        actions: ['VERIFY', 'DECLINE'],
      });
      expect(lastResponse(task)).toBeNull();
    });

    it('shows the reason a member sent a declined contribution back with', () => {
      const task = fundTask({
        kind: 'CONTRIBUTION',
        status: 'DONE',
        message: 'cash',
        authorAction: 'REJECTED',
        authorComment: 'I did pay',
        authorName: 'Me Myself',
        actions: ['VERIFY', 'DECLINE'],
      });
      expect(lastResponse(task)?.comment).toBe('I did pay');
    });

    it('shows the member the Treasurer declined their contribution', () => {
      const task = fundTask({
        kind: 'CONTRIBUTION',
        status: 'DECLINED',
        assigneeName: 'Tina Tran',
        assigneeAction: 'DECLINED',
        assigneeComment: 'not received',
        actions: ['VERIFY', 'REJECT'],
      });
      expect(lastResponse(task)).toEqual({
        key: 'declined',
        name: 'Tina Tran',
        comment: 'not received',
      });
    });

    it('shows nothing to the party that is only waiting', () => {
      expect(
        lastResponse(fundTask({ status: 'DONE', assigneeAction: 'DONE', actions: ['REMIND'] })),
      ).toBeNull();
    });
  });

  it('maps an action to its server step; edit is not a step', () => {
    expect(stepOf('VERIFY')).toBe('verify');
    expect(stepOf('DECLINE')).toBe('decline');
    expect(stepOf('EDIT')).toBeNull();
  });

  it('picks the specific wording of an action, and a generic one when there is none', () => {
    expect(actCopyKey(fundTask({ status: 'OPEN' }), 'DONE')).toBe('OPEN_DONE');
    expect(actCopyKey(fundTask({ status: 'DONE' }), 'VERIFY')).toBe('IN_DONE_VERIFY');
    expect(actCopyKey(fundTask({ kind: 'CONTRIBUTION', status: 'DONE' }), 'DECLINE')).toBe(
      'CONTRIBUTION_DONE_DECLINE',
    );
    expect(actCopyKey(fundTask({ status: 'OPEN' }), 'VERIFY')).toBe('GENERIC_VERIFY');
    expect(actCopyKey(fundTask({ status: 'OPEN' }), 'CANCEL')).toBe('GENERIC_CANCEL');
  });

  describe('waitingForVerifier', () => {
    it('names the author for an InFlow or a request the caller only waits on', () => {
      expect(waitingForVerifier(fundTask({ status: 'DONE', actions: ['REMIND'] }))).toBe(
        'Tina Tran',
      );
      expect(waitingForVerifier(fundTask({ status: 'DECLINED', actions: [] }))).toBe('Tina Tran');
    });

    it('names the Treasurer for a contribution the member made, and the member once the Treasurer declined it', () => {
      const made = fundTask({
        kind: 'CONTRIBUTION',
        status: 'DONE',
        authorName: 'Me Myself',
        assigneeName: 'Tina Tran',
        actions: ['CANCEL', 'REMIND', 'EDIT'],
      });
      expect(waitingForVerifier(made)).toBe('Tina Tran');
      expect(waitingForVerifier({ ...made, status: 'DECLINED', actions: [] })).toBe('Me Myself');
    });

    it('is empty for the one who verifies, and in the other statuses', () => {
      expect(
        waitingForVerifier(fundTask({ status: 'DONE', actions: ['VERIFY', 'REJECT'] })),
      ).toBeNull();
      expect(waitingForVerifier(fundTask({ status: 'OPEN', actions: [] }))).toBeNull();
      expect(waitingForVerifier(fundTask({ status: 'VERIFIED', actions: [] }))).toBeNull();
    });
  });
});
