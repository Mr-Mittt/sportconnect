import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { LinkifiedText } from './LinkifiedText';

const O = window.location.origin;

describe('LinkifiedText', () => {
  it('turns our own link into a router link and leaves the rest as text', () => {
    render(
      <MemoryRouter>
        <p>
          <LinkifiedText text={`join ${O}/sessions/7. ok`} />
        </p>
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: `${O}/sessions/7` });
    expect(link).toHaveAttribute('href', '/sessions/7');
  });

  it('turns another site into a link that opens in a new tab without an opener', () => {
    render(
      <MemoryRouter>
        <p>
          <LinkifiedText text="read https://example.com/posts/7. ok" />
        </p>
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: 'https://example.com/posts/7' });
    expect(link).toHaveAttribute('href', 'https://example.com/posts/7');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow ugc');
  });

  it('shows a long address cut with an ellipsis, with the full address as its tooltip and href', () => {
    const long = `https://example.com/${'a'.repeat(80)}`;
    render(
      <MemoryRouter>
        <p>
          <LinkifiedText text={long} />
        </p>
      </MemoryRouter>,
    );
    const link = screen.getByRole('link');
    expect(link).toHaveTextContent(`${long.slice(0, 50)}…`);
    expect(link).toHaveAttribute('title', long);
    expect(link).toHaveAttribute('href', long);
  });

  it('keeps a hashtag button for the plain text around an address, and a # inside the address stays in it', () => {
    render(
      <MemoryRouter>
        <p>
          <LinkifiedText text="#fun https://example.com/a#part" renderText={(plain) => <b>{plain}</b>} />
        </p>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://example.com/a#part');
    expect(screen.getByText('#fun')).toBeInTheDocument();
  });

  it('outside a Router our own address is an ordinary link too (no router to navigate with)', () => {
    render(
      <p>
        <LinkifiedText text={`${O}/posts/1 https://example.com/x`} />
      </p>,
    );
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([`${O}/posts/1`, 'https://example.com/x']);
  });
});
