import { DAY_MS } from './view-time';

export const CAMPAIGN_WINDOW_MS = 30 * 60_000;
const SOURCES = ['youtube', 'tiktok', 'instagram'] as const;
type Source = typeof SOURCES[number];

export interface CampaignReport {
  id: string;
  day: number;
  source: Source;
  campaign: string;
  landing: string;
  played: boolean;
}

const validSlug = (slug: unknown): slug is string => typeof slug === 'string' && slug.length <= 64 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(slug);
const validSource = (source: unknown): source is Source => SOURCES.some(value => value === source);
const validLanding = (path: unknown): path is string => typeof path === 'string' && path.length <= 150 && /^\/(?:popular\/|zelda-ocarina-songs\/|songs?\/[a-z0-9]+(?:-[a-z0-9]+)*\/)?$/.test(path);

export function campaignLink(url: URL, referrer: URL | null): Pick<CampaignReport, 'source' | 'campaign' | 'landing'> | null {
  if (!validLanding(url.pathname)) return null;
  const source = url.searchParams.get('utm_source');
  const campaign = url.searchParams.get('utm_campaign');
  if (source !== null || campaign !== null || url.searchParams.has('utm_medium')) {
    if (!validSource(source) || url.searchParams.get('utm_medium') !== 'organic_social' || !validSlug(campaign)) return null;
    return { source, campaign, landing: url.pathname };
  }
  const host = referrer?.hostname;
  const network = SOURCES.find(value => host === value + '.com' || host?.endsWith('.' + value + '.com'));
  return network ? { source: network, campaign: 'referral', landing: url.pathname } : null;
}

export function readCampaignReport(value: unknown, now: number): CampaignReport | null {
  if (!value || typeof value !== 'object') return null;
  const { id, day, source, campaign, landing, played } = value as Record<string, unknown>;
  const today = Math.floor(now / DAY_MS);
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)) return null;
  if (day !== today && day !== today - 1 || !validSource(source) || !validSlug(campaign) || !validLanding(landing) || typeof played !== 'boolean') return null;
  return { id, day, source, campaign, landing, played };
}
