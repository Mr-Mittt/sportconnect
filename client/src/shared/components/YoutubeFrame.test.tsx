import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LinkifiedText } from './LinkifiedText';
import { setPlayingVideo } from '@/shared/lib/playingVideo';

const ID_A = 'dQw4w9WgXcQ';
const ID_B = 'aqz-KE-bpKQ';
const ORIGIN = 'https://www.youtube-nocookie.com';

function renderText(text: string) {
  return render(
    <MemoryRouter>
      <p>
        <LinkifiedText text={text} />
      </p>
    </MemoryRouter>,
  );
}

/** What YouTube's player posts to the page when its state changes. */
function playerSays(frame: HTMLIFrameElement, state: number) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ event: 'onStateChange', info: state }),
        origin: ORIGIN,
        source: frame.contentWindow,
      }),
    );
  });
}

function spyOnPosts(frame: HTMLIFrameElement) {
  const post = vi.fn();
  Object.defineProperty(frame, 'contentWindow', {
    value: { postMessage: post },
    configurable: true,
  });
  return post;
}

afterEach(() => {
  act(() => setPlayingVideo(null, 'x'));
});

describe('a YouTube link (CLIENT-UI-3)', () => {
  it('shows the frame under the link by default, on the nocookie host, sandboxed', () => {
    renderText(`watch https://youtu.be/${ID_A} now`);
    const frame = screen.getByTitle('YouTube video');
    expect(frame.tagName).toBe('IFRAME');
    expect(frame).toHaveAttribute('src', expect.stringContaining(`${ORIGIN}/embed/${ID_A}`));
    expect(frame).toHaveAttribute('sandbox', expect.stringContaining('allow-scripts'));
    expect(frame.getAttribute('sandbox')).not.toContain('allow-top-navigation');
    expect(screen.getByRole('link', { name: `https://youtu.be/${ID_A}` })).toHaveAttribute(
      'href',
      `https://youtu.be/${ID_A}`,
    );
  });

  it('puts the Hide button right after the link with no space, in italic inside parentheses, and the frame after it', () => {
    const { container } = renderText(`https://youtu.be/${ID_A}`);
    const link = screen.getByRole('link');
    const button = screen.getByRole('button', { name: 'Hide video' });
    expect(link.nextElementSibling?.textContent).toBe('(');
    expect(link.nextElementSibling?.nextElementSibling).toBe(button);
    expect(button.nextElementSibling?.textContent).toBe(')');
    expect(button).toHaveClass('italic');
    expect(container.querySelector('p')?.textContent).toContain(`${ID_A}(Hide video)`);
    expect(button.nextElementSibling?.nextElementSibling?.querySelector('iframe')).not.toBeNull();
  });

  it('puts the button after the cut address when the link is long', () => {
    renderText(
      `https://www.youtube.com/watch?v=${ID_A}&feature=share&utm_source=a-long-tracking-value`,
    );
    const link = screen.getByRole('link');
    expect(link.textContent?.endsWith('…')).toBe(true);
    expect(link.nextElementSibling?.nextElementSibling).toBe(
      screen.getByRole('button', { name: 'Hide video' }),
    );
  });

  it('Hide removes the frame and Show brings it back', async () => {
    const user = userEvent.setup();
    renderText(`https://youtu.be/${ID_A}`);
    await user.click(screen.getByRole('button', { name: 'Hide video' }));
    expect(screen.queryByTitle('YouTube video')).toBeNull();
    const show = screen.getByRole('button', { name: 'Show video' });
    expect(show).toHaveAttribute('aria-expanded', 'false');
    await user.click(show);
    expect(screen.getByTitle('YouTube video')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide video' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('keeps each link’s own state when two videos are in one text', async () => {
    const user = userEvent.setup();
    renderText(`https://youtu.be/${ID_A} and https://youtu.be/${ID_B}`);
    expect(screen.getAllByTitle('YouTube video')).toHaveLength(2);
    await user.click(screen.getAllByRole('button', { name: 'Hide video' })[0]);
    expect(screen.getAllByTitle('YouTube video')).toHaveLength(1);
    expect(screen.getByTitle('YouTube video')).toHaveAttribute(
      'src',
      expect.stringContaining(ID_B),
    );
  });

  it('a Shorts address gets the tall frame', () => {
    const { container } = renderText(`https://www.youtube.com/shorts/${ID_A}`);
    expect(container.querySelector('iframe')?.parentElement?.className).toContain('aspect-[9/16]');
  });

  it('the frame wrapper is a span, so it is valid inside the paragraph', () => {
    const { container } = renderText(`https://youtu.be/${ID_A}`);
    expect(container.querySelector('p div')).toBeNull();
  });

  it('another site, a playlist and an unreadable id get no button and no frame', () => {
    renderText(
      'https://example.com/a https://www.youtube.com/playlist?list=PL12345 https://youtu.be/short',
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByTitle('YouTube video')).toBeNull();
  });

  it('asks the player to send its state once it has loaded', () => {
    renderText(`https://youtu.be/${ID_A}`);
    const frame = screen.getByTitle('YouTube video') as HTMLIFrameElement;
    const post = spyOnPosts(frame);
    fireEvent.load(frame);
    expect(post).toHaveBeenCalledWith(expect.stringContaining('"event":"listening"'), ORIGIN);
  });

  it('only one video plays: a second one starting pauses the first', () => {
    renderText(`https://youtu.be/${ID_A} https://youtu.be/${ID_B}`);
    const [first, second] = screen.getAllByTitle('YouTube video') as HTMLIFrameElement[];
    const postFirst = spyOnPosts(first);
    const postSecond = spyOnPosts(second);

    playerSays(first, 1);
    expect(postFirst).not.toHaveBeenCalled();

    playerSays(second, 1);
    expect(postFirst).toHaveBeenCalledWith(expect.stringContaining('"func":"pauseVideo"'), ORIGIN);
    expect(postSecond).not.toHaveBeenCalled();
  });

  it('a paused video is not paused again when another one starts', () => {
    renderText(`https://youtu.be/${ID_A} https://youtu.be/${ID_B}`);
    const [first, second] = screen.getAllByTitle('YouTube video') as HTMLIFrameElement[];
    const postFirst = spyOnPosts(first);
    spyOnPosts(second);
    playerSays(first, 1);
    playerSays(first, 2);
    playerSays(second, 1);
    expect(postFirst).not.toHaveBeenCalled();
  });

  it('ignores a message that is not from the player (wrong origin or wrong window)', () => {
    renderText(`https://youtu.be/${ID_A} https://youtu.be/${ID_B}`);
    const [first, second] = screen.getAllByTitle('YouTube video') as HTMLIFrameElement[];
    const postFirst = spyOnPosts(first);
    spyOnPosts(second);
    playerSays(first, 1);
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: JSON.stringify({ event: 'onStateChange', info: 1 }),
          origin: 'https://evil.example',
          source: second.contentWindow,
        }),
      );
    });
    expect(postFirst).not.toHaveBeenCalled();
  });
});
