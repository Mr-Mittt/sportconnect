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

  it('leaves another site as plain text', () => {
    render(
      <MemoryRouter>
        <p>
          <LinkifiedText text="https://example.com/posts/7" />
        </p>
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('is plain text outside a Router', () => {
    render(
      <p>
        <LinkifiedText text={`${O}/posts/1`} />
      </p>,
    );
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText(`${O}/posts/1`)).toBeInTheDocument();
  });
});
