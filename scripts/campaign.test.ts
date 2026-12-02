import assert from 'node:assert/strict';
import test from 'node:test';
import { CAMPAIGN_WINDOW_MS, campaignLink, type CampaignReport } from '../src/core/campaign';
import { trackCampaign } from '../src/ui/campaign';

const tagged = new URL('https://ocarinahero.app/songs/anime/?utm_source=youtube&utm_medium=organic_social&utm_campaign=ten-anime-songs');
const song = new URL('https://ocarinahero.app/song/catalogue-evangelion/');
const id = '11111111-2222-4333-8444-555555555555';

test('a tagged collection credits its first song across documents and reloads, until a fresh untagged entry', async () => {
  let value: string | null = null;
  let clock = Date.UTC(2026, 11, 2);
  const reports: CampaignReport[] = [];
  const common = {
    storage: { getItem: () => value, setItem: (_: string, next: string) => { value = next; } },
    now: () => clock, id: () => id, send: async (r: CampaignReport) => { reports.push(r); return true; },
  };
  const page = (url: URL, referrer: URL | null, navigation = 'navigate') => trackCampaign({ ...common, url, referrer, navigation });
  await page(tagged, null).flush();
  await page(tagged, null, 'reload').flush();
  const next = page(song, tagged);
  next.play(); next.play();
  await Promise.resolve();
  page(song, null, 'reload').play();
  assert.deepEqual(reports.map(r => [r.id, r.landing, r.played]), [[id, '/songs/anime/', false], [id, '/songs/anime/', true]]);
  const olderTab = page(tagged, null);
  await page(song, null).flush();
  olderTab.play();
  const expired = page(tagged, null);
  clock += CAMPAIGN_WINDOW_MS;
  expired.play();
  assert.equal(reports.length, 2);
});

test('missing referrers and lookalike domains stay unattributed; social referrals carry no invented film', () => {
  assert.deepEqual(campaignLink(song, new URL('https://l.instagram.com/private?value=hidden')), {
    source: 'instagram', campaign: 'referral', landing: song.pathname,
  });
  assert.equal(campaignLink(song, null), null);
  assert.equal(campaignLink(song, new URL('https://fakeinstagram.com')), null);
  const invalid = new URL(tagged);
  invalid.searchParams.set('utm_campaign', 'name@example.com');
  assert.equal(campaignLink(invalid, new URL('https://www.youtube.com')), null);
});

test('a restored page adopts the active landing and retries a failed conversion on a later play', async () => {
  let value: string | null = null;
  let clock = Date.UTC(2026, 11, 2);
  const sent: boolean[] = [];
  const common = {
    storage: { getItem: () => value, setItem: (_: string, next: string) => { value = next; } },
    now: () => clock, id: () => id, navigation: 'navigate', referrer: null,
    send: async (r: CampaignReport) => { sent.push(r.played); return sent.length !== 2; },
  };
  const old = trackCampaign({ ...common, url: song });
  await trackCampaign({ ...common, url: tagged }).flush();
  old.restore();
  old.play();
  await Promise.resolve();
  clock += 5_000;
  old.play();
  await Promise.resolve();
  assert.deepEqual(sent, [false, true, true]);
});
