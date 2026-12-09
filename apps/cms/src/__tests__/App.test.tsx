// @vitest-environment jsdom
import '../test/setupDom';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';

describe('CMS Foundation Application', () => {
  it('renders semantic landmarks, heading, and M6.1 placeholder state at root', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();

    const skipLink = screen.getByRole('link', { name: /skip to main content/i });
    expect(skipLink).toHaveAttribute('href', '#main-content');

    const heading = screen.getByRole('heading', {
      level: 1,
      name: /portfolio studio — private cms/i,
    });
    expect(heading).toBeInTheDocument();

    expect(screen.getByText(/authentication pending m6\.2–m6\.3/i)).toBeInTheDocument();
    expect(screen.getByText(/content workflows deferred to m7–m9/i)).toBeInTheDocument();

    // Ensure no premature authentication forms exist in M6.1
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('renders accessible not-found state on unknown routes and navigates back to root', () => {
    render(
      <MemoryRouter initialEntries={['/projects/unknown-route']}>
        <App />
      </MemoryRouter>,
    );

    const notFoundHeading = screen.getByRole('heading', {
      level: 1,
      name: /cms route not available/i,
    });
    expect(notFoundHeading).toBeInTheDocument();

    const returnLink = screen.getByRole('link', { name: /return to cms foundation/i });
    expect(returnLink).toHaveAttribute('href', '/');

    fireEvent.click(returnLink);

    expect(
      screen.getByRole('heading', { level: 1, name: /portfolio studio — private cms/i }),
    ).toBeInTheDocument();
  });
});
