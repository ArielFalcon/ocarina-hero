import assert from 'node:assert/strict';
import test from 'node:test';
import { adsTxt, CONTACT_PAGE, INFO_LINKS, INFO_PAGES, infoHead, infoLinksHtml } from '../src/site/info-pages';
import { sitemapXml } from '../src/site/song-pages';

const SITE = 'https://ocarinahero.app/';
const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map(match => match[1]);

test('ads.txt authorizes Google with the publisher id of the AdSense client id', () => {
  assert.equal(adsTxt('ca-pub-4029856009856639'), 'google.com, pub-4029856009856639, DIRECT, f08c47fec0942fa0\n');
});

test('the sitemap lists each information page once after the earlier entries', () => {
  const ids = ['catalogue-megalovania'];
  const before = locs(sitemapXml(SITE, ids));
  const after = locs(sitemapXml(SITE, ids, new Map(), [], INFO_PAGES.map(page => page.path)));
  assert.deepEqual(after.slice(0, before.length), before);
  assert.deepEqual(after.slice(before.length), INFO_PAGES.map(page => SITE + page.path));
});

test('information pages have their own canonical address and no em or en dashes in visible text', () => {
  const urls = INFO_PAGES.map(page => infoHead(page, SITE).url);
  assert.equal(new Set(urls).size, INFO_PAGES.length);
  for (const page of INFO_PAGES) {
    const text = [page.title, page.h1, page.description, ...page.sections.flatMap(section => [section.heading, ...section.paragraphs])].join(' ');
    assert.doesNotMatch(text, /[—–]/, page.path);
  }
});

test('the contact link of every page opens its own contact page, which the sitemap lists', () => {
  assert.equal(INFO_LINKS.find(link => link.label === 'Contact')?.path, CONTACT_PAGE.path);
  assert.match(infoLinksHtml('/'), /<a href="\/contact\/">Contact<\/a>/);
  assert.ok(INFO_PAGES.includes(CONTACT_PAGE));
});

test('the footer links every information page, so none is reachable only from the sitemap', () => {
  assert.deepEqual(INFO_LINKS.map(link => link.path).sort(), INFO_PAGES.map(page => page.path).sort());
});
