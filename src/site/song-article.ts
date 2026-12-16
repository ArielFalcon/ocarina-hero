import { difficultyName, type DifficultyLevel } from '../core/difficulty';
import { songPath } from '../ui/route';
import type { HubLink } from './hubs';
import { infoLinksHtml } from './info-pages';
import { guideFacts, type GuideFact, type SongGuide } from './song-guide';
import { SONG_INTROS } from './song-intros';
import { escapeHtml, type SongLink } from './song-pages';

/** What a song page states below the player. */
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

/** The song's curated introduction for under its title, whole in the markup; its checkbox only lifts the line clamp. Empty when the song has none. */
export function songIntroHtml(id: string): string {
  const intro = SONG_INTROS[id];
  return intro ? `<p class="song-intro-text">${escapeHtml(intro)}</p><label class="song-intro-more"><input type="checkbox" autocomplete="off" /><span>Read more</span></label>` : '';
}

/** What the song is, then how its arrangement is played, measured from its notes. */
export function songFacts(song: SongArticle): readonly GuideFact[] {
  return [
    ['Universe', song.universe],
    ...song.version ? [['Version', song.version] as const] : [],
    ['Difficulty', difficultyName(song.difficulty)],
    ['Notes', String(song.noteCount)],
    ['Passages', String(song.passageCount)],
    ...song.guide ? guideFacts(song.guide) : [],
  ];
}

/** Song links as cards: the title, then a line about the song. Each opens its song's page; the app tags a followed suggestion (`data-song-link`). */
export function songCardsHtml(links: readonly SongLink[], base: string): string {
  const card = (link: SongLink) => `<li><a class="song-card" href="${escapeHtml(songPath(base, link.id))}" data-song-link="${escapeHtml(link.id)}" data-astro-prefetch><span class="song-card-title">${escapeHtml(link.title)}</span><span class="song-card-meta">${escapeHtml(link.meta)}</span></a></li>`;
  return `<ul class="song-cards">${links.map(card).join('')}</ul>`;
}

/** Song links the article shows in all, and how many of them are songs players may also like when both lists have songs. */
export const RELATED_SHOWN = 8;
const ALSO_LIKE_SHOWN = 4;

/**
 * The content of a song page below the lesson, all of it open so readers and crawlers find it without opening anything:
 * the song's facts as a table, its text tab, then a short list of related songs with the links to its hub and the songbook.
 * The curated introduction is not here: it sits under the title (`songIntroHtml`).
 * The page renders it on the server; the app renders it again with the same function when another song opens.
 * `base` is the deployment base path, which ends with a slash.
 */
export function songArticleHtml(song: SongArticle, related: readonly SongLink[], base: string, alsoLike: readonly SongLink[] = [], home: HubLink | null = null): string {
  const title = escapeHtml(song.title);
  const facts = songFacts(song).map(([term, value]) => `<div><dt>${escapeHtml(term)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
  const liked = alsoLike.slice(0, related.length ? ALSO_LIKE_SHOWN : RELATED_SHOWN);
  const more = related.slice(0, RELATED_SHOWN - liked.length);
  const cards = (heading: string, links: readonly SongLink[]) => links.length ? `<h2 class="stitched-label">${heading}</h2>${songCardsHtml(links, base)}` : '';
  return `<section class="song-guide"><h2 class="stitched-label">How to play ${title}</h2><dl class="song-guide-facts">${facts}</dl></section>`
    + `<section class="song-tab"><h2 class="stitched-label">${title} ocarina tab</h2><p id="tab-text" class="tab-text">${escapeHtml(song.tab)}</p></section>`
    + `<section class="song-related">${cards('You may also like', liked)}${cards(`More ${escapeHtml(song.universe)} songs`, more)}`
    + `<p class="song-home">${home ? `<a href="${escapeHtml(base + home.path)}">All ${escapeHtml(home.name)}</a> · ` : ''}<a href="${escapeHtml(base)}" data-view-link="catalog">Every song in the Ocarina Hero songbook</a></p>`
    + `<p class="song-home info-links">${infoLinksHtml(base)}</p></section>`;
}
