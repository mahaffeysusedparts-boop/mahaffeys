import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '../..');

describe('iPad and iPhone safe-area layout', () => {
  it('keeps viewport-fit cover and a translucent status bar for the home-screen app', () => {
    const html = readFileSync(resolve(root, 'index.html'), 'utf8');
    expect(html).toContain('viewport-fit=cover');
    expect(html).toContain('apple-mobile-web-app-status-bar-style" content="black-translucent"');
  });

  it('pads top chrome from a shared safe-area variable and keeps the status bar solid', () => {
    const css = readFileSync(resolve(root, 'src/globals.css'), 'utf8');
    expect(css).toContain('--app-safe-area-top: env(safe-area-inset-top, 0px)');
    expect(css).toContain('.app-status-bar-fill');
    expect(css).toContain('.staff-navbar');
    expect(css).toContain('#root:has(.staff-chrome:not(:empty)) .staff-navbar');
    expect(css).toContain('padding-bottom: calc(4.75rem + env(safe-area-inset-bottom))');
  });
});
