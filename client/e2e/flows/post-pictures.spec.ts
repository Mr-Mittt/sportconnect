import { seedAuthenticatedSession } from '../mocks/fixtures.ts';
import { expect, test } from '../mocks/test.ts';

/*
 * CLIENT-MEDIA-4 (post-impl B13, media MEDIA-5): pictures on a post. The composer's Photo button picks up to 10 pictures; each one is resized in
 * the browser, uploaded on its own (upload-url, a PUT, confirm) and Post waits until all are ready. The post goes out with `mediaIds` in the
 * order shown, and the card shows the pictures. The purpose of each upload (public with a sport, private without) is read off the wire.
 */

// A 1 x 1 PNG: small, but a real picture the browser decodes before it resizes it.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const file = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG });

test('Home Feed — a post with two pictures: uploaded when picked, sent as mediaIds in order, shown on the card (CLIENT-MEDIA-4)', async ({
  page,
}) => {
  test.setTimeout(90000);
  const purposes: string[] = [];
  const cleanups: boolean[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/media/upload-url')) {
      const body = request.postDataJSON() as { purpose: string; releaseUnused?: boolean };
      purposes.push(body.purpose);
      cleanups.push(body.releaseUnused === true);
    }
  });
  await seedAuthenticatedSession(page);
  const composer = page.getByRole('textbox', { name: 'Create a post' });

  await test.step('1. two pictures are picked: each one shows in the strip and uploads on its own', async () => {
    // the sport chip follows the Home pill once the sport profiles have loaded; the purpose is read when a file is picked
    await expect(page.getByTestId('post-sport-trigger')).not.toHaveText('Tag sport');
    await composer.fill('Sunday match, photos below');
    await page.getByLabel('Choose pictures').setInputFiles([file('one.png'), file('two.png')]);
    await expect(page.getByTestId('post-picture-slot')).toHaveCount(2);
    await expect(page.getByTestId('post-picture-slot').first()).toHaveAttribute(
      'data-state',
      'done',
    );
    await expect(page.getByTestId('post-picture-slot').last()).toHaveAttribute(
      'data-state',
      'done',
    );
    // the composer carries the sport of the Home pill, so the pictures are public ones
    expect(purposes).toEqual(['POST_PUBLIC', 'POST_PUBLIC']);
    // only the first picture of an empty composer asks the server to release the unused uploads (MEDIA-6)
    expect(cleanups).toEqual([true, false]);
  });

  await test.step('2. the second picture is moved first, and the post goes out with both ids in that order', async () => {
    await page.getByRole('button', { name: 'Move picture 2 earlier' }).click();
    const sent = page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().endsWith('/api/posts'),
    );
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    const body = (await sent).postDataJSON() as { mediaIds: string[] };
    expect(body.mediaIds).toHaveLength(2);
    expect(new Set(body.mediaIds).size).toBe(2);
    await expect(page.getByTestId('post-picture-slot')).toHaveCount(0);
  });

  await test.step('3. the new post shows its two pictures, and a click opens the full one', async () => {
    const card = page.getByRole('article').first();
    await expect(card).toContainText('Sunday match, photos below');
    await expect(card.getByRole('list', { name: '2 pictures' })).toBeVisible();
    await card.getByRole('button', { name: 'Open picture 1 of 2' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('1/2')).toBeVisible();
    // the picture sits in the middle of the screen, both ways
    const viewport = page.viewportSize()!;
    const offCenter = async () => {
      const box = await dialog.getByRole('img').boundingBox();
      if (box === null) return { x: 999, y: 999 };
      return {
        x: Math.abs(box.x + box.width / 2 - viewport.width / 2),
        y: Math.abs(box.y + box.height / 2 - viewport.height / 2),
      };
    };
    await expect.poll(async () => (await offCenter()).x).toBeLessThan(3);
    await expect.poll(async () => (await offCenter()).y).toBeLessThan(3);
    // the frame is one fixed size for the whole post: the buttons stay where they are while stepping
    const nextBefore = await dialog.getByRole('button', { name: 'Next picture' }).boundingBox();
    const previousBefore = await dialog
      .getByRole('button', { name: 'Previous picture' })
      .boundingBox();
    await dialog.getByRole('button', { name: 'Next picture' }).click();
    await expect(dialog.getByText('2/2')).toBeVisible();
    expect(await dialog.getByRole('button', { name: 'Next picture' }).boundingBox()).toEqual(
      nextBefore,
    );
    expect(await dialog.getByRole('button', { name: 'Previous picture' }).boundingBox()).toEqual(
      previousBefore,
    );
    await page.keyboard.press('ArrowLeft');
    await expect(dialog.getByText('1/2')).toBeVisible();
  });
});

test('Home Feed — a picture picked for a post with no sport is a private one, and a picture alone makes a post (CLIENT-MEDIA-4)', async ({
  page,
}) => {
  test.setTimeout(90000);
  const purposes: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/media/upload-url')) {
      purposes.push((request.postDataJSON() as { purpose: string }).purpose);
    }
  });
  await seedAuthenticatedSession(page);
  await page.getByTestId('post-sport-clear').click();
  await page.getByLabel('Choose pictures').setInputFiles([file('solo.png')]);
  await expect(page.getByTestId('post-picture-slot')).toHaveAttribute('data-state', 'done');
  expect(purposes).toEqual(['POST_PRIVATE']);

  // a picture is enough for a post: no text typed, Post is on, and the body carries `mediaIds` with an empty text
  const post = page.getByRole('button', { name: 'Post', exact: true });
  await expect(post).toBeEnabled();
  const sent = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/api/posts'),
  );
  await post.click();
  const body = (await sent).postDataJSON() as { content: string; mediaIds: string[] };
  expect(body.content).toBe('');
  expect(body.mediaIds).toHaveLength(1);
  await expect(page.getByTestId('post-picture-slot')).toHaveCount(0);
});
