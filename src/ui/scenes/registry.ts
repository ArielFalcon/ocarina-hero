import type { SongbookEntry } from '../songbook';
import type { SceneLoader } from './scene';

/**
 * Which scene a song gets. Keys are the universe names of src/ui/songbook.ts, the owner of a
 * song's universe. Each scene is its own module: the app bundle holds only these loaders, and a
 * scene's data and art load when a song of it opens. Pieces shared by several universes belong
 * in a shared module that the scene modules import.
 */
export const SCENES_BY_UNIVERSE: Readonly<Record<string, SceneLoader>> = {
  'Aladdin': () => import('./universes/aladdin'),
  'Animal Crossing': () => import('./universes/animal-crossing'),
  'Doom': () => import('./universes/doom'),
  'Dragon Ball Z': () => import('./universes/dragon-ball-z'),
  'Final Fantasy VII': () => import('./universes/final-fantasy-vii'),
  'Frozen': () => import('./universes/frozen'),
  'Game of Thrones': () => import('./universes/game-of-thrones'),
  'Grand Theft Auto': () => import('./universes/grand-theft-auto'),
  'Hollow Knight': () => import('./universes/hollow-knight'),
  'James Bond': () => import('./universes/james-bond'),
  'Jujutsu Kaisen': () => import('./universes/jujutsu-kaisen'),
  'Jurassic Park': () => import('./universes/jurassic-park'),
  'KPop Demon Hunters': () => import('./universes/kpop-demon-hunters'),
  'Minecraft': () => import('./universes/minecraft'),
  'Mission: Impossible': () => import('./universes/mission-impossible'),
  'Moana': () => import('./universes/moana'),
  'Naruto': () => import('./universes/naruto'),
  'Neon Genesis Evangelion': () => import('./universes/evangelion'),
  'One Piece': () => import('./universes/one-piece'),
  'Peanuts': () => import('./universes/peanuts'),
  'Pirates of the Caribbean': () => import('./universes/pirates'),
  'Pokémon': () => import('./universes/pokemon'),
  'Power Rangers': () => import('./universes/power-rangers'),
  'Sonic': () => import('./universes/sonic'),
  'Spider-Man': () => import('./universes/spider-man'),
  'Star Fox': () => import('./universes/star-fox'),
  'Star Wars': () => import('./universes/star-wars'),
  'Stranger Things': () => import('./universes/stranger-things'),
  'Studio Ghibli': () => import('./universes/studio-ghibli'),
  'Super Mario': () => import('./universes/super-mario'),
  'Tetris': () => import('./universes/tetris'),
  'The Elder Scrolls': () => import('./universes/elder-scrolls'),
  'The Legend of Zelda': () => import('./universes/zelda'),
  'The Lord of the Rings': () => import('./universes/lord-of-the-rings'),
  'The Simpsons': () => import('./universes/simpsons'),
  'Titanic': () => import('./universes/titanic'),
  'Undertale': () => import('./universes/undertale'),
  'Wii': () => import('./universes/wii'),
};

/** A song whose scene differs from its universe's: Pop and Classics group real artists, so their scenes go per song. */
export const SCENES_BY_SONG: Readonly<Record<string, SceneLoader>> = {
  'catalogue-aqua-barbie-girl-verse': () => import('./universes/barbie-girl'),
  'catalogue-beat-it-bass-riff': () => import('./universes/beat-it'),
  'catalogue-lambada': () => import('./universes/lambada'),
  'catalogue-never-gonna': () => import('./universes/never-gonna'),
};

/**
 * A thematic collection whose songs share a scene though their universes differ (Christmas songs live in Pop,
 * Classics and film universes). Keys are the collection slugs of src/site/hubs.ts.
 */
export const SCENES_BY_COLLECTION: Readonly<Record<string, SceneLoader>> = {
  christmas: () => import('./universes/christmas'),
};

/** The songbook facts a scene is chosen by. */
export type SceneSong = Pick<SongbookEntry, 'id' | 'universe' | 'collections'>;

/**
 * The scene of an open song: its own, else its universe's, else its first collection's that has one; none in free
 * play or on a console without scenes.
 */
export function sceneLoaderFor(song: SceneSong | null, consoleHasScenes: boolean,
  bySong: Readonly<Record<string, SceneLoader>> = SCENES_BY_SONG): SceneLoader | null {
  if (!consoleHasScenes || song === null) return null;
  return bySong[song.id] ?? SCENES_BY_UNIVERSE[song.universe]
    ?? (song.collections ?? []).map(slug => SCENES_BY_COLLECTION[slug]).find(loader => loader !== undefined) ?? null;
}
