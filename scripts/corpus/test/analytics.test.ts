import { describe, expect, it } from 'vitest';

import { analyticsHtml } from '../../site-layout.js';

describe('the analytics script', () => {
  it('is off by default', () => {
    expect(analyticsHtml({})).toBe('');
  });

  it('is off when only one of the two settings is given', () => {
    expect(analyticsHtml({ FORMSCRIPT_ANALYTICS_SCRIPT_URL: 'https://a.example/s.js' })).toBe('');
    expect(analyticsHtml({ FORMSCRIPT_ANALYTICS_WEBSITE_ID: 'abc-123' })).toBe('');
  });

  it('is on when both are given', () => {
    expect(
      analyticsHtml({ FORMSCRIPT_ANALYTICS_SCRIPT_URL: 'https://a.example/s.js', FORMSCRIPT_ANALYTICS_WEBSITE_ID: 'abc-123' }),
    ).toBe('<script defer src="https://a.example/s.js" data-website-id="abc-123"></script>');
  });

  it('refuses a value that could break out of the attribute', () => {
    expect(
      analyticsHtml({ FORMSCRIPT_ANALYTICS_SCRIPT_URL: 'https://a.example/s.js"><x', FORMSCRIPT_ANALYTICS_WEBSITE_ID: 'abc' }),
    ).toBe('');
  });
});
