import { CAMPAIGN_WINDOW_MS, campaignLink, readCampaignReport, type CampaignReport } from '../core/campaign';
import { DAY_MS } from '../core/view-time';
import { documentArrival } from './arrival';
import { readStored, sessionStore, writeStored, type StorageLike } from './storage';

export const CAMPAIGN_STORAGE = 'ocarina.campaign.v1';
interface Attribution extends CampaignReport { started: number; delivered: boolean }

export function trackCampaign(options: {
  url: URL; referrer: URL | null; navigation: string; storage: StorageLike | null;
  now(): number; id(): string; send(report: CampaignReport): Promise<boolean>;
}) {
  const { url, referrer, storage, navigation, now } = options;
  function read(value: unknown): Attribution | null {
    const report = readCampaignReport(value, now());
    if (!report) return null;
    const { started, delivered } = value as Attribution;
    if (!Number.isFinite(started) || started > now() || now() - started >= CAMPAIGN_WINDOW_MS) return null;
    return { ...report, started, delivered: delivered === true };
  }
  const stored = () => readStored(CAMPAIGN_STORAGE, read, storage);
  let current = stored().value;
  const freshEntry = navigation === 'navigate' && referrer?.origin !== url.origin;
  let persistent = storage !== null;
  let retryAfter = 0;
  if (freshEntry) {
    const link = campaignLink(url, referrer);
    const started = now();
    const previous = current;
    current = link ? { ...link, id: options.id(), day: Math.floor(started / DAY_MS), started, played: false, delivered: false } : null;
    if (previous || current) persistent = writeStored(CAMPAIGN_STORAGE, current, storage);
  }
  const pending = new Set<boolean>();
  function active(): Attribution | null {
    if (!current || now() - current.started >= CAMPAIGN_WINDOW_MS) return null;
    if (!persistent) return current;
    const latest = stored();
    if (latest.readable && latest.value?.id !== current.id) return null;
    return latest.value ?? current;
  }
  function save(next: Attribution): void {
    current = next;
    persistent = writeStored(CAMPAIGN_STORAGE, next, storage);
  }
  async function flush(): Promise<void> {
    const entry = active();
    if (!entry || entry.delivered || pending.has(entry.played)) return;
    pending.add(entry.played);
    const { started, delivered, ...report } = entry;
    let sent = false;
    try { sent = await options.send(report); } catch { /* Retry on the next play or page lifecycle event. */ }
    pending.delete(entry.played);
    const latest = active();
    if (latest?.id !== report.id || latest.played !== report.played) return;
    if (sent) save({ ...latest, delivered: true });
    else retryAfter = now() + 5_000;
  }
  return {
    flush,
    restore() {
      if (persistent) {
        const latest = stored();
        if (latest.readable) current = latest.value;
      }
      void flush();
    },
    play() {
      if (!current || (current.played && (current.delivered || now() < retryAfter))) return;
      const entry = active();
      if (!entry) return;
      if (!entry.played) save({ ...entry, played: true, delivered: false });
      void flush();
    },
  };
}

let tracking: ReturnType<typeof trackCampaign> | undefined;
export function startCampaign(): void {
  if (!import.meta.env.PROD || tracking) return;
  tracking = trackCampaign({
    url: new URL(location.href), referrer: document.referrer ? new URL(document.referrer) : null,
    navigation: documentArrival(), storage: sessionStore() ?? null, now: Date.now, id: () => crypto.randomUUID(),
    send: async campaign => (await fetch('/api/view-time', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaign }), keepalive: true,
    })).ok,
  });
  void tracking.flush();
  window.addEventListener('online', () => void tracking?.flush());
  window.addEventListener('pagehide', () => void tracking?.flush());
  window.addEventListener('pageshow', event => { if (event.persisted) tracking?.restore(); });
}

export function campaignPlayed(): void { tracking?.play(); }
