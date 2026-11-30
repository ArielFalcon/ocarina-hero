import { suggestSongs, type Suggestion, type SuggestionContext, type SuggestionReason } from '../core/suggestions';
import { GAME_SONG_IDS } from './featured';
import { universeLabel, type SongbookEntry } from './songbook';

/**
 * Hand-picked pairs of songs whose players are likely to enjoy each other, across universes: the same
 * composer or meme wave, the same mood or instrument, a shared fandom. Same-franchise and same-artist
 * songs need no pair; the suggestion score already links them. Pairs work both ways.
 * Chosen first for the songs visitors land on most (Search Console and the TikTok promos).
 */
export const CURATED_PAIRS: readonly (readonly [string, string])[] = [
  // Toby Fox, and the internet's favourite boss theme among the other meme anthems.
  ['catalogue-megalovania', 'catalogue-deltarune-dark-sanctuary'],
  ['catalogue-megalovania', 'catalogue-sandstorm'],
  // Meme songs.
  ['catalogue-we-are-charlie-kirk', 'catalogue-never-gonna'],
  ['catalogue-we-are-charlie-kirk', 'catalogue-caramelldansen'],
  ['catalogue-never-gonna', 'catalogue-all-star'],
  // Cozy home-town themes.
  ['littleroot', 'catalogue-animal-crossing-8-am'],
  ['littleroot', 'catalogue-stardew-valley-overture'],
  // 1980s synth pop and arena rock.
  ['catalogue-take-on-me', 'catalogue-never-gonna'],
  ['catalogue-take-on-me', 'catalogue-everybody-wants-to-rule-the-world'],
  ['catalogue-take-on-me', 'catalogue-final-countdown'],
  // Alternative rock around Linkin Park.
  ['v1', 'catalogue-mr-brightside'],
  ['v1', 'catalogue-smells-like-teen-spirit'],
  // Sad anime themes; Tapion plays his melody on an ocarina.
  ['catalogue-tapion', 'catalogue-naruto'],
  ['catalogue-tapion', 'lullaby-trigger'],
  ['catalogue-naruto', 'catalogue-l-theme'],
  ['catalogue-naruto', 'catalogue-lilium'],
  // Lullabies.
  ['lullaby-trigger', 'catalogue-brahms-lullaby'],
  // Pirates.
  ['catalogue-one-piece-binks-sake', 'catalogue-pirate'],
  ['catalogue-one-piece-binks-sake', 'catalogue-hobbit-misty-mountains'],
  // Forest themes.
  ['catalogue-oot-sarias-song', 'catalogue-path-of-the-wind-totoro'],
  // Iconic Nintendo melodies everyone hums.
  ['catalogue-oot-song-of-storms', 'catalogue-mii-channel'],
  // Anime openings.
  ['catalogue-evangelion', 'catalogue-moonlight'],
  ['catalogue-evangelion', 'catalogue-shinzou'],
  ['catalogue-blue-bird', 'catalogue-one-piece-we-are'],
  ['catalogue-blue-bird', 'catalogue-shinzou'],
  // Christmas pop.
  ['catalogue-all-i-want-for-christmas-is-you', 'catalogue-last-christmas'],
  ['catalogue-jingle-bells', 'catalogue-jingle-bell-rock'],
  // K-pop.
  ['catalogue-golden', 'catalogue-bts-butter-chorus'],
  // John Williams.
  ['catalogue-imperial-march', 'catalogue-raiders-march'],
  ['catalogue-hedwig', 'catalogue-jurassic-park'],
  // Rocky.
  ['catalogue-gonna-fly-now', 'catalogue-eye-of-the-tiger'],
  // Spy themes.
  ['catalogue-pink-panther', 'catalogue-mission-impossible'],
  ['catalogue-james-bond', 'catalogue-mission-impossible'],
  // Romantic standards and piano favourites.
  ['catalogue-moon-river', 'catalogue-cant-help-falling-in-love'],
  ['catalogue-fur-elise', 'catalogue-yiruma-river-flows-in-you-theme'],
  // Platformer classics.
  ['catalogue-green-hill', 'catalogue-smw-overworld'],
];

/** Songs to play after `context.currentId`, with the curated pairs and the game's song order; the app and the static pages share it. */
export function songSuggestions<T extends SongbookEntry>(entries: readonly T[], context: Omit<SuggestionContext, 'pairs' | 'sequences'>, count?: number): Suggestion<T>[] {
  return suggestSongs(entries, { ...context, pairs: CURATED_PAIRS, sequences: [GAME_SONG_IDS] }, count);
}

/** A suggestion as a song card: the title, then why. A title several songs share also names the universe, unless the reason does. */
export function suggestionLink(pick: Suggestion<SongbookEntry>, entries: readonly SongbookEntry[]): { id: string; title: string; meta: string } {
  const reason = reasonText(pick.reason, entries);
  const sharedTitle = entries.some(entry => entry !== pick.song && entry.title === pick.song.title);
  return { id: pick.song.id, title: pick.song.title, meta: sharedTitle && pick.reason.kind !== 'franchise' ? `${reason} · ${universeLabel(pick.song.universe)}` : reason };
}

const CATEGORY_TEXT: Readonly<Record<string, string>> = {
  Games: 'More game music', Anime: 'More anime', Film: 'More film and TV', Pop: 'More pop', Classics: 'More classics',
};

/** Why a song is suggested, in a few words for its card. */
export function reasonText(reason: SuggestionReason, entries: readonly Pick<SongbookEntry, 'id' | 'title'>[]): string {
  switch (reason.kind) {
    case 'franchise': return `More ${universeLabel(reason.universe)}`;
    case 'artist': return `More ${reason.artist}`;
    case 'pair': {
      const anchor = entries.find(entry => entry.id === reason.anchorId);
      return anchor ? `Fans of ${anchor.title} play this` : 'Something different';
    }
    case 'category': return CATEGORY_TEXT[reason.category] ?? 'Something different';
    case 'christmas': return 'Christmas pick';
    case 'popular': return 'Popular now';
    case 'harder': return 'A step up';
    case 'easier': return 'A bit easier';
    case 'different': return 'Something different';
  }
}
