// @vitest-environment jsdom
import '../../../test/setupDom';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { CMS_MODULES } from '../../../lib/cmsModules';
import { CmsSidebar } from '../CmsSidebar';

describe('CmsSidebar', () => {
  it('renders all expected module destinations and marks only the active route with aria-current="page"', () => {
    render(
      <MemoryRouter initialEntries={['/projects']}>
        <CmsSidebar />
      </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: /cms module navigation/i });
    expect(nav).toBeInTheDocument();

    for (const mod of CMS_MODULES) {
      const link = screen.getByRole('link', { name: new RegExp(mod.label, 'i') });
      expect(link).toHaveAttribute('href', mod.path);
      if (mod.path === '/projects') {
        expect(link).toHaveAttribute('aria-current', 'page');
      } else {
        expect(link).not.toHaveAttribute('aria-current', 'page');
      }
    }
  });
});
