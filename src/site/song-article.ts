import type { DifficultyLevel } from '../core/difficulty';
import { songPath } from '../ui/route';
import type { HubLink } from './hubs';
import { infoLinksHtml } from './info-pages';
import { guideText, type SongGuide } from './song-guide';
import { SONG_INTROS } from './song-intros';
import { escapeHtml, type SongLink } from './song-pages';

/** What a song page states in words below the player. */
export interface SongArticle {
  readonly id: string;
  readonly title: string;
  readonly universe: string;
  readonly version?: string;
  readonly noteCount: number;
  readonly passageCount: number;
  readonly difficulty: DifficultyLevel;
  /** Button tab of the arrangement shown. */
  readonly tab: string;
  /** How the arrangement shown is played, measured from its notes. */
  readonly guide?: SongGuide;
}

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** One factual line built only from the song's own data. */
export function songSummary(song: SongArticle): string {
  const level = song.difficulty[0]!.toUpperCase() + song.difficulty.slice(1);
  return `${song.title}${song.version ? ` (${song.version})` : ''} from ${song.universe}: ${plural(song.noteCount, 'note')} in ${plural(song.passageCount, 'passage')}, ${level} difficulty.`;
}

/** Song links as cards: the title, then a line about the song. Each opens its song's page; the app tags a followed suggestion (`data-song-link`). */
export function songCardsHtml(links: readonly SongLink[], base: string): string {
  const card = (link: SongLink) => `<li><a class="song-card" href="${escapeHtml(songPath(base, link.id))}" data-song-link="${escapeHtml(link.id)}" data-astro-prefetch><span class="song-card-title">${escapeHtml(link.title)}</span><span class="song-card-meta">${escapeHtml(link.meta)}</span></a></li>`;
  return `<ul class="song-cards">${links.map(card).join('')}</ul>`;
}

/** The song's curated introduction, when it has one, then how to play it: a paragraph, its facts and one practice tip. */
function songGuideHtml(song: Pick<SongArticle, 'id' | 'title' | 'guide'>): string {
  const intro = SONG_INTROS[song.id];
  const about = intro ? `<p class="song-intro">${escapeHtml(intro)}</p>` : '';
  if (!song.guide) return about && `<section class="song-guide"><h2 class="stitched-label">About ${escapeHtml(song.title)}</h2>${about}</section>`;
  const { paragraph, facts, tip } = guideText(song.guide);
  const list = facts.map(([term, value]) => `<div><dt>${escapeHtml(term)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
  return `<section class="song-guide"><h2 class="stitched-label">How to play ${escapeHtml(song.title)}</h2>${about}`
    + `<p class="song-guide-text">${escapeHtml(paragraph)}</p><dl class="song-guide-facts">${list}</dl>`
    + `<p class="song-guide-tip"><strong>Practice tip:</strong> ${escapeHtml(tip)}</p></section>`;
}

/** Related songs shown as cards before the rest fold away under "Show N more". */
export const RELATED_SHOWN = 6;

/**
 * The content of a song page below the lesson: the guide to the song and its text tab stay open, so readers and crawlers
 * find them without opening anything; the related songs and the site links fold under one disclosure.
 * All of it sits after the lesson, so the staff and the controller keep their place on a phone.
 * The page renders it on the server; the app renders it again with the same function when another song opens.
 * `base` is the deployment base path, which ends with a slash.
 */
export function songArticleHtml(song: SongArticle, related: readonly SongLink[], base: string, alsoLike: readonly SongLink[] = [], home: HubLink | null = null): string {
  const cards = (links: readonly SongLink[]) => songCardsHtml(links, base);
  const rest = related.slice(RELATED_SHOWN);
  const liked = alsoLike.length ? `<h2 class="stitched-label">You may also like</h2>${cards(alsoLike)}` : '';
  const more = related.length
    ? `<h2 class="stitched-label">More ${escapeHtml(song.universe)} songs</h2>${cards(related.slice(0, RELATED_SHOWN))}`
      + (rest.length ? `<details class="song-cards-more"><summary>Show ${rest.length} more</summary>${cards(rest)}</details>` : '')
    : '';
  const linked = alsoLike.length + related.length;
  const hint = linked ? `<span class="song-about-hint">${plural(linked, 'related song')}</span>` : '';
  return `${songGuideHtml(song)}<section class="song-tab"><h2 class="stitched-label">${escapeHtml(song.title)} ocarina tab</h2>`
    + `<p class="song-summary">${escapeHtml(songSummary(song))}</p><p id="tab-text" class="tab-text">${escapeHtml(song.tab)}</p></section>`
    + `<details class="song-about"><summary><span class="song-about-title">More songs</span>${hint}</summary><div class="song-about-body">${liked}${more}`
    + `<p class="song-home">${home ? `<a href="${escapeHtml(base + home.path)}">All ${escapeHtml(home.name)}</a> · ` : ''}<a href="${escapeHtml(base)}" data-view-link="catalog">Every song in the Ocarina Hero songbook</a></p><p class="song-home info-links">${infoLinksHtml(base)}</p></div></details>`;
}
