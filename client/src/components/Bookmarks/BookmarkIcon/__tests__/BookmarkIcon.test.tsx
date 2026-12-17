import { fireEvent, render, screen } from '@testing-library/react';
import { BookmarkIcon } from '../BookmarkIcon';

const hash = 'b'.repeat(64);

describe('BookmarkIcon', () => {
  it('renders an image for an auto cache path and falls back on error', () => {
    const { container } = render(
      <BookmarkIcon icon={`favicons/${hash}.png`} name="Example" />
    );
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toBe(`/uploads/favicons/${hash}.png`);
    expect(img.getAttribute('alt')).toBe('Example icon');

    fireEvent.error(img);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('renders MDI for an MDI name', () => {
    const { container } = render(
      <BookmarkIcon icon="book-open-outline" name="Example" />
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });
});
