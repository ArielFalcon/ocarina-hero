import { threadIcon, type ThreadIcon } from './thread-icons';
import { bindPad, buildPad } from './features/pad';
import { bindKeyboard } from './features/keyboard';
import { bindLesson } from './features/lesson';
import { bindListening } from './features/listen';
import { bindSheet } from './features/sheet';
import { bindSongMap } from './features/song-map';
import { bindPlayback } from './features/playback';
import { bindWorkshop } from './features/workshop';
import { bindSongbook } from './features/songbook';
import { bindNavigation, restoreView } from './features/navigation';
import { bindSettings, syncLink } from './features/settings';
import { bindStaff, renderTab } from './features/staff';
import { bindScenes } from './features/scenes';
import { startCampaign } from './campaign';
import { startAds } from './ads';
import { everywhere } from './features/dom';
import { dropRetiredData } from './local-data';

/** The app's entry: the features own their parts of the page; this wires them in order. */
dropRetiredData(() => window.localStorage, () => window.sessionStorage);
startCampaign();
buildPad();
bindStaff();
bindPad();
bindKeyboard();
bindLesson();
bindListening();
bindSheet();
bindSongMap();
bindPlayback();
bindWorkshop();
bindSongbook();
bindNavigation();
for (const icon of everywhere('[data-thread-icon]')) {
  icon.innerHTML = threadIcon(icon.dataset.threadIcon as ThreadIcon);
}
bindSettings();
bindScenes();
startAds();

restoreView();
// After the route: a song page keeps its own lesson markup while the song loads (`renderTab`).
renderTab();
// After the page has loaded and gone idle, so the first paint and the song lists never wait for the drop.
const startLink = (): void => { if ('requestIdleCallback' in window) window.requestIdleCallback(syncLink); else setTimeout(syncLink, 200); };
if (document.readyState === 'complete') startLink(); else window.addEventListener('load', startLink, { once: true });
