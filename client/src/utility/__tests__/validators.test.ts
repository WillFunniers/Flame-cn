import {
  isAutoIcon,
  isImage,
  isSafeAutoIcon,
  isSvg,
} from '../validators';

const hash = 'a'.repeat(64);

describe('favicon icon validators', () => {
  it('accepts auto cache paths', () => {
    expect(isImage(`favicons/${hash}.png`)).toBe(true);
    expect(isImage(`favicons/${hash}.ico`)).toBe(true);
    expect(isImage(`favicons/${hash}.jpg`)).toBe(true);
    expect(isAutoIcon(`favicons/${hash}.png`)).toBe(true);
    expect(isSafeAutoIcon(`favicons/${hash}.png`)).toBe(true);
  });

  it('ignores query/hash and escapes the extension dot', () => {
    expect(isImage(`favicons/${hash}.png?t=1`)).toBe(true);
    expect(isImage('https://a.example.org/icon.png#frag')).toBe(true);
    expect(isImage('image-png')).toBe(false);
    expect(isImage('mypng')).toBe(false);
    expect(isSvg('icon.svg?t=1')).toBe(true);
    expect(isSvg('icon-svg')).toBe(false);
  });

  it('rejects malformed or unsafe auto paths', () => {
    expect(isAutoIcon(`/favicons/${hash}.png`)).toBe(false);
    expect(isAutoIcon(`favicons/../${hash}.png`)).toBe(false);
    expect(isAutoIcon(`favicons/${hash}.webp`)).toBe(false);
    expect(isAutoIcon('book-open-outline')).toBe(false);
  });
});
