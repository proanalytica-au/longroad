import { describe, expect, it } from 'vitest';
import { parseZone } from '../scripts/import-broadstreet';

// The shape Broadstreet's zdisplay endpoint returns, with invented content.
const SAMPLE = `broadstreet.register('c100');broadstreet.register('a200');document.write('<span style=""><a id="x1" href="https://acme.example/?a=1&amp;b=2" data-view="https://ad.broadstreetads.com/view/200/c100/z9?preview=true&amp;" data-href="https://ad.broadstreetads.com/click/200/c100/z9" title="Acme" target="_blank" style="display:inline-block"><img src="https://cdn.example/a.jpg" alt="Alt" style="width:1068px" data-name="Acme \\'Autumn\\'"/>\\x3Cscript>track()</script></a></span>');`;

describe('Broadstreet import', () => {
  it('reads creatives out of a zone response', () => {
    expect(parseZone(SAMPLE)).toEqual([
      { ad: '200', campaign: '100', href: 'https://acme.example/?a=1&b=2', image: 'https://cdn.example/a.jpg', name: "Acme 'Autumn'" },
    ]);
  });

  it('returns nothing for an empty zone', () => {
    expect(parseZone('')).toEqual([]);
  });
});
