import type { Page } from '@playwright/test';
import { pickSportPill, seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-GROUP-FUND-2: the fund's tasks, history and dialogs. `mockGroup` ("Friday Night Football") has its fund on with Treasurer Alex Chen, so the test user
 * is a plain member there; the mock seeds a fresh InFlow Alex asked of them and a request of theirs that Alex already marked done (answer one, judge the other,
 * contribute, request, edit, cancel). In `mockOwnedGroup` ("Weekend Tennis Ladder") the test user turns the fund on and is the Treasurer themselves: their own
 * InFlow is done and verified in one step, a direct expense lowers the balance, and the history follows.
 */

const OWNED = 'Weekend Tennis Ladder';
const MEMBER = 'Friday Night Football';

async function openFund(page: Page, groupName: string) {
  await seedAuthenticatedSession(page, '/groups');
  if (groupName === OWNED) await pickSportPill(page, 'Pickleball'); // CLIENT-SESSION-42: no "All" pill
  await page.getByRole('group', { name: 'Group filter' }).getByRole('button', { name: new RegExp(groupName) }).click();
  if (groupName === OWNED) {
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Group fund', exact: true }).click();
    await page.getByRole('combobox', { name: 'Choose the Treasurer' }).fill('jordan');
    await page.getByRole('option', { name: /Jordan Lee/ }).click();
    await page.getByLabel('Opening balance (optional)').fill('500000');
    await page.getByRole('button', { name: 'Turn on the fund' }).click();
    await expect(page.getByRole('switch', { name: 'Group fund', checked: true })).toBeVisible();
  }
  await page.getByRole('tab', { name: 'Fund' }).click();
}

test('Group fund tasks — a member answers, judges, contributes, edits, cancels and asks the fund for money', async ({ page }) => {
  await openFund(page, MEMBER);
  const tasks = page.getByTestId('fund-section-assignee');
  const requests = page.getByTestId('fund-section-author');

  // The InFlow Alex asked: fresh, so no response line; done, it waits for Alex to verify.
  const inflow = tasks.getByTestId('fund-task-row');
  await expect(inflow).toContainText('Collection');
  await expect(inflow).toContainText('Note: Court fee');
  await expect(inflow.getByTestId('fund-task-response')).toHaveCount(0);
  await inflow.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
  await expect(inflow).toContainText('Done');
  await expect(inflow.getByTestId('fund-task-waiting')).toHaveText('Waiting for Alex Chen to verify');

  // The request Alex marked done: the response line, then "Not received" with a reason puts it back to open.
  const request = requests.getByTestId('fund-task-row').filter({ hasText: 'Shuttlecocks' });
  await expect(request.getByTestId('fund-task-response')).toContainText('Alex Chen marked it as done (handed over at the court)');
  await request.getByRole('button', { name: 'Not received' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Reason/).fill('only 3 tubes');
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(request).toContainText('Open');
  await expect(request.getByTestId('fund-task-response')).toHaveCount(0);

  // Alex has answered it, so its amount and message are frozen: the edit is refused with the owner's wording.
  await request.getByTestId('fund-task-menu').click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Amount').fill('50000');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('alert')).toHaveText("This transaction is in progress and can't be edited. Complete or cancel it, then create another one.");
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  // A contribution is made DONE for the Treasurer: no response line, edit and cancel while Alex has not answered.
  await page.getByRole('button', { name: 'Make a contribution' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Amount').fill('50000');
  await dialog.getByLabel('Message (optional)').fill('cash at the court');
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(dialog).toBeHidden();
  const contribution = requests.getByTestId('fund-task-row').filter({ hasText: 'Contribution' });
  await expect(contribution).toContainText('50 000 ₫');
  await expect(contribution).toContainText('Note: cash at the court');
  await expect(contribution.getByTestId('fund-task-response')).toHaveCount(0);
  await expect(contribution.getByTestId('fund-task-waiting')).toHaveText('Waiting for Alex Chen to verify');

  await contribution.getByTestId('fund-task-menu').click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Amount').fill('60000');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(contribution).toContainText('60 000 ₫');

  await contribution.getByTestId('fund-task-menu').click();
  await page.getByRole('menuitem', { name: 'Cancel' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Confirm you cancel it?')).toBeVisible();
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(requests.getByTestId('fund-task-row').filter({ hasText: 'Contribution' })).toHaveCount(0);

  // A request to the fund.
  await page.getByRole('button', { name: 'Make a request' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Amount').fill('30000');
  await dialog.getByLabel('Message (optional)').fill('new balls');
  await dialog.getByRole('button', { name: 'Send request' }).click();
  await expect(requests.getByTestId('fund-task-row').filter({ hasText: 'new balls' })).toContainText('Withdrawal');

  // Nothing moved the money yet.
  await page.getByRole('button', { name: 'Show history' }).click();
  await expect(page.getByText('No money has moved yet.')).toBeVisible();
});

test('Group fund tasks — the Treasurer\'s own InFlow is done and verified at once, an expense lowers the balance, and the history follows', async ({ page }) => {
  await openFund(page, OWNED);
  await expect(page.getByText('500 000 ₫')).toBeVisible();

  await page.getByRole('button', { name: 'Create InFlow' }).click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Create' })).toBeDisabled();
  await dialog.getByPlaceholder('Search members…').fill('jordan');
  await dialog.getByRole('checkbox', { name: 'Jordan Lee' }).click();
  await dialog.getByLabel('Amount').fill('200000');
  await dialog.getByLabel('Message (optional)').fill('December fee');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toBeHidden();

  const tasks = page.getByTestId('fund-section-assignee');
  await expect(tasks.getByTestId('fund-task-row')).toContainText('Collection');
  await expect(tasks.getByTestId('fund-task-row')).toContainText('Note: December fee');
  await expect(tasks.getByTestId('fund-task-response')).toHaveCount(0); // fresh: no response yet
  await expect(page.getByTestId('fund-section-author').getByTestId('fund-task-row')).toHaveCount(0); // a task given to oneself is listed once, as the assignee's

  // Nobody else can judge it: Done is Done + Verify, the money moves and the task leaves the open lists.
  await tasks.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('700 000 ₫')).toBeVisible();
  await expect(tasks.getByTestId('fund-task-row')).toHaveCount(0);

  // Declining one's own task is also accepting the decline: it is cancelled at once and the balance does not move.
  await page.getByRole('button', { name: 'Create InFlow' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder('Search members…').fill('jordan');
  await dialog.getByRole('checkbox', { name: 'Jordan Lee' }).click();
  await dialog.getByLabel('Amount').fill('90000');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(tasks.getByTestId('fund-task-row')).toContainText('90 000 ₫');
  await tasks.getByRole('button', { name: 'Decline' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
  await expect(tasks.getByTestId('fund-task-row')).toHaveCount(0);
  await expect(page.getByText('700 000 ₫')).toBeVisible();

  // A direct expense lowers the balance at once, and needs its message.
  await page.getByRole('button', { name: 'Record expense' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Amount').fill('30000');
  await expect(dialog.getByRole('button', { name: 'Record' })).toBeDisabled();
  await dialog.getByLabel('What was it for?').fill('shuttlecocks');
  await dialog.getByRole('button', { name: 'Record' }).click();
  await expect(page.getByText('670 000 ₫')).toBeVisible();

  await page.getByRole('button', { name: 'Show history' }).click();
  const entries = page.getByTestId('fund-history-entry');
  await expect(entries).toHaveCount(2);
  await expect(entries.nth(0)).toContainText('Jordan Lee withdrew');
  await expect(entries.nth(0)).toContainText('-30 000 ₫');
  await expect(entries.nth(1)).toContainText('Jordan Lee contributed');
  await expect(entries.nth(1)).toContainText('+200 000 ₫');
});
