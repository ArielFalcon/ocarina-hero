import { CONTACT_EMAIL, SITE_OWNER } from './config';
import { websiteNode, type PageHead } from './site';

/** A plain information page: about, privacy, terms. Paragraphs are trusted markup written here, never user input. */
export interface InfoPage {
  readonly path: string;
  readonly title: string;
  readonly h1: string;
  readonly description: string;
  readonly sections: readonly { readonly heading: string; readonly id?: string; readonly paragraphs: readonly string[] }[];
}

const contact = `<a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>`;
const UPDATED = '16 December 2026';

export const ABOUT_PAGE: InfoPage = {
  path: 'about/',
  title: 'About Ocarina Hero and contact',
  h1: 'About Ocarina Hero',
  description: 'Who makes Ocarina Hero, the free website of button tabs for the ocarina of Zelda: Ocarina of Time, how its songs are made and how to get in touch.',
  sections: [
    { heading: 'What it is', paragraphs: [
      'Ocarina Hero is a free website for playing songs on the ocarina of The Legend of Zelda: Ocarina of Time, in the original game, its 3D version and the 2026 remake. Every song is written as the buttons you press: you listen to it, practice it one passage at a time with a controller, a keyboard or the touch screen, then play it in the game.',
      'The songbook holds hundreds of melodies: the songs of the game itself, other video game and anime themes, film music, classics and pop hits that fit the ocarina\'s range.',
    ] },
    { heading: 'How the songs are made', paragraphs: [
      'Every song on Ocarina Hero is an original button arrangement of the song\'s main melody for the ocarina of Ocarina of Time. It starts from an existing transcription, a MIDI file or a score, from which the melody line is selected note by note, apart from the harmony and accompaniment. Its notes and rhythm are then compared with a second, independent source, such as another score or the game\'s own music data, and disagreements are resolved before it is published.',
      'The arrangement holds the complete melody of the section chosen, such as a main theme, a verse or a chorus, not a short excerpt of it. That melody is moved up or down as a whole to fit the ocarina, or section by section where the original changes key, so every interval stays as in the original. A song whose recognizable phrase does not fit the ocarina\'s range is left out rather than rewritten note by note.',
      'An arrangement is a list of buttons to press, not a recording. Ocarina Hero hosts no audio of the original songs: the sound of a lesson is generated in your browser from the notes of the tab.',
    ] },
    { heading: 'Song rights and removal requests', id: 'rights', paragraphs: [
      'The songs belong to their composers and publishers, and the names of games, series and characters to their owners. Ocarina Hero is a free fan resource for learning to play them on a video game instrument, with no accounts and nothing to buy.',
      `If you hold rights to a song and want its arrangement changed or removed, write to ${contact} with the address of its page and the work it belongs to. Valid requests are handled promptly and the content is removed.`,
    ] },
    { heading: 'Who makes it', paragraphs: [
      `Ocarina Hero is an independent project made by ${SITE_OWNER}. It is not affiliated with, endorsed by or sponsored by Nintendo. The Legend of Zelda and Ocarina of Time are trademarks of Nintendo.`,
      'The code is open source: <a href="https://github.com/ArielFalcon/ocarina-hero" rel="noopener">source code on GitHub</a>.',
    ] },
    { heading: 'Contact', id: 'contact', paragraphs: [
      `Song requests, corrections, questions and rights requests: write to ${contact}, or see the <a href="../contact/">contact page</a> for what to include.`,
    ] },
  ],
};

export const CONTACT_PAGE: InfoPage = {
  path: 'contact/',
  title: 'Contact Ocarina Hero',
  h1: 'Contact',
  description: 'How to reach the person who makes Ocarina Hero: song requests, corrections to a tab, questions about the site and requests from rights holders.',
  sections: [
    { heading: 'Email', paragraphs: [
      `Write to ${contact}. Every message is read by ${SITE_OWNER}, who makes the site alone, so there is no ticket system and no automatic reply.`,
    ] },
    { heading: 'Request a song', paragraphs: [
      'Name the song and where it comes from (the game, series, film or artist), and if you can, link a recording of the exact version you mean: a game often has several tracks with the same name. Say which part you want to play, such as the chorus or the opening theme, when the song is long.',
      'A song is added only if its melody fits the range of Link\'s ocarina and can be transcribed faithfully, so some requests cannot be made. Requests are also welcome in the comments of the videos on <a href="https://www.tiktok.com/@ocarinahero.app" rel="noopener">TikTok</a> and <a href="https://www.instagram.com/ocarinahero.app/" rel="noopener">Instagram</a>.',
    ] },
    { heading: 'Report a wrong note', paragraphs: [
      'Send the address of the song page, the number of the passage (the Passage selector of the lesson shows it) and what sounds wrong: a missing note, a wrong pitch or a rhythm that does not match the original. Mention which look you had chosen in Settings (2026 remake, 2011 handheld or 1998 original), because the buttons in the tab follow it.',
    ] },
    { heading: 'Rights holders', paragraphs: [
      'If you hold rights to a melody shown on the site and want it changed or removed, send the address of its page, the work it belongs to and your relation to it. See the <a href="../terms/">terms of use</a> for how the songs are presented.',
    ] },
    { heading: 'Problems with the site', paragraphs: [
      'For a bug, say what you did, what happened and which device and browser you used; for a controller that is not recognized, include its name. The code is public, so you can also open an issue on <a href="https://github.com/ArielFalcon/ocarina-hero/issues" rel="noopener">GitHub</a>.',
    ] },
  ],
};

export const PRIVACY_PAGE: InfoPage = {
  path: 'privacy/',
  title: 'Privacy policy · Ocarina Hero',
  h1: 'Privacy policy',
  description: 'What data Ocarina Hero keeps, what it sends, which services it uses (Cloudflare, Google AdSense) and the choices you have.',
  sections: [
    { heading: 'Summary', paragraphs: [
      `Ocarina Hero has no accounts and asks for no personal data. Your progress stays in your browser. The site counts plays and time on screen anonymously to improve the songbook. This policy was last updated on 16 December 2026. The site is run by ${SITE_OWNER}, who you can reach at ${contact}.`,
    ] },
    { heading: 'Data kept in your browser', paragraphs: [
      'Your progress per song, saved songs, settings, theme and songs played that are waiting to be counted are kept in your browser\'s local storage. While you browse, the current visit (the songs opened in it and a random number used to vary suggestions) is kept in session storage and is deleted when you close the tab. This data never leaves your device except as described below. You can delete it at any time with "Clear local data" in Settings.',
    ] },
    { heading: 'Microphone', paragraphs: [
      'Practice can listen to your own game through your microphone when you switch on Listen to my game. The browser asks your permission first. The sound is analysed in your browser to recognise the note you play; it is never recorded, stored or sent anywhere, and the microphone is released as soon as you switch it off, leave Practice or leave the page.',
    ] },
    { heading: 'Anonymous usage counts', paragraphs: [
      'To rank the most played songs, decide which songs to add and improve the song suggestions, the site sends: a count of plays per song; the text of searches that found no song (emails and long numbers are discarded); for each screen you view, a random identifier made for that screen alone, the kind of screen and its song, the screen width as one of three ranges (under 800, 800 to 1099, or 1100 and above CSS pixels), how it was reached (from another site or from a page of this one), how many seconds it stayed visible, how far it was scrolled, the suggestion test group of the visit, the mobile banner test group and whether playback or practice began on that screen, and the day; and daily totals per song and test group of the suggestions shown and followed, how far a followed song was played, the moves from one song to another, and per visit the songs viewed, played, practiced and completed. None of this includes your name, your IP address or any identifier of you or your device. Screen records are deleted after 35 days and the daily totals after 120 days; play counts and searches are kept as totals.',
    ] },
    { heading: 'Social links', paragraphs: [
      'When you arrive through a tagged social link or a recognized social website, we count the landing and whether you play a catalogue song within 30 minutes. We store the platform, campaign label, landing page, UTC day and first-play flag for 35 days. A random identifier for that arrival prevents duplicate counts. It is kept in tab session storage. We do not store the referring URL or other query parameters in these records.',
    ] },
    { heading: 'Hosting, security and analytics', paragraphs: [
      'The site is served by Cloudflare, which processes your IP address and browser details to deliver the pages, block abuse and limit request rates. Cloudflare Web Analytics measures page views and loading speed without cookies and without identifying visitors. See the <a href="https://www.cloudflare.com/privacypolicy/" rel="noopener">Cloudflare privacy policy</a>.',
    ] },
    { heading: 'Advertising', id: 'advertising', paragraphs: [
      'Ocarina Hero uses Google AdSense to show ads. Third party vendors, including Google, use cookies to serve ads based on your prior visits to this website or other websites.',
      'Google\'s use of advertising cookies enables it and its partners to serve ads to you based on your visit to this site and/or other sites on the Internet. You may opt out of personalized advertising by visiting <a href="https://www.google.com/settings/ads" rel="noopener">Google Ads Settings</a>. You can also opt out of some third party vendors\' use of cookies for personalized advertising at <a href="https://www.aboutads.info/choices/" rel="noopener">www.aboutads.info</a> or, in Europe, <a href="https://www.youronlinechoices.eu/" rel="noopener">www.youronlinechoices.eu</a>.',
      'Learn more in <a href="https://policies.google.com/technologies/partner-sites" rel="noopener">How Google uses information from sites that use its services</a>. While ads are shown, visitors in the European Economic Area, the United Kingdom and Switzerland are asked for consent before personalized ads or advertising cookies are used, and can change their choice at any time.',
    ] },
    { heading: 'United States privacy rights', id: 'us-privacy', paragraphs: [
      'Residents of US states with consumer privacy laws, such as California, may opt out of the sale or sharing of personal information for targeted advertising. Ocarina Hero does not sell personal information for money; advertising cookies set through Google AdSense may count as sharing under those laws. While ads are shown, use the "Do Not Sell or Share My Personal Information" link in the site\'s privacy message to opt out, and your browser\'s Global Privacy Control signal is honored where the law requires it.',
      `You may also ask to know, correct or delete personal information by writing to ${contact}. Ocarina Hero will not treat you differently for using these rights.`,
    ] },
    { heading: 'Children', paragraphs: [
      'Ocarina Hero is made for a general audience of video game players. It is not directed at children under 13 and does not knowingly collect personal information from them.',
    ] },
    { heading: 'Your rights', paragraphs: [
      `You can ask what data about you exists, ask for it to be corrected or deleted, or object to its use, by writing to ${contact}. Because the site keeps no data that identifies you, there is usually nothing on our side to find; the data in your browser is yours to delete. You can also complain to the data protection authority of your country.`,
    ] },
    { heading: 'Changes', paragraphs: [
      'If this policy changes, the new version is published on this page with its date.',
    ] },
  ],
};

export const TERMS_PAGE: InfoPage = {
  path: 'terms/',
  title: 'Terms of use · Ocarina Hero',
  h1: 'Terms of use',
  description: 'The terms for using Ocarina Hero, the free website of ocarina button tabs, including song rights and how rights holders can ask for removal.',
  sections: [
    { heading: 'Use of the site', paragraphs: [
      `Ocarina Hero is free to use for personal practice and entertainment. You may not copy the songbook in bulk, resell it, or use automated tools to load the site in a way that harms it. These terms were last updated on ${UPDATED}.`,
    ] },
    { heading: 'Songs and rights', paragraphs: [
      'The songs shown on Ocarina Hero belong to their composers and publishers. Each one appears as an original button arrangement of its main melody for practice on a video game instrument: the complete melody of the section chosen, written as the buttons to press. The site hosts no recordings of the songs and sells nothing; the sound of a lesson is generated in your browser from the notes of the tab.',
      `If you hold rights to a song and want its arrangement changed or removed, write to ${contact} with the address of its page and the work it belongs to. Valid requests are handled promptly and the content is removed.`,
    ] },
    { heading: 'Trademarks', paragraphs: [
      'Ocarina Hero is not affiliated with, endorsed by or sponsored by Nintendo. The Legend of Zelda, Ocarina of Time and other names are trademarks of their owners, used only to say which game the tabs are for.',
    ] },
    { heading: 'No warranty', paragraphs: [
      'The site is offered as it is, without warranty. Ocarina Hero is not liable for damages arising from its use, to the extent the law allows.',
    ] },
    { heading: 'Contact', paragraphs: [
      `Questions about these terms: ${contact}.`,
    ] },
  ],
};

export const GUIDE_PAGE: InfoPage = {
  path: 'how-to-play/',
  title: 'How to Play Songs on the Ocarina of Time Ocarina',
  h1: 'How to play songs on the ocarina',
  description: 'A guide to the button tabs of Ocarina Hero: the five notes of Link’s ocarina on each version of Ocarina of Time, how bends reach the notes in between, how to read a tab and how to practice a song until you can play it in the game.',
  sections: [
    { heading: 'The five notes', paragraphs: [
      'The ocarina in The Legend of Zelda: Ocarina of Time has five note buttons, which play D, F, A, B and the D above it. Each version of the game puts them on different buttons: L, R, A, Y and X on the 2026 Switch 2 remake, L, R, Y, X and A on the 2011 Nintendo 3DS version, and A, C-Down, C-Right, C-Left and C-Up on the 1998 Nintendo 64 original, in that order from the lowest note to the highest.',
      'The Look setting shows the lessons with the buttons of the version you play, so the buttons you learn here are the ones you press in the game. On a computer keyboard the five notes start on Q, E, D, A and W, and any of them can be moved to another key in Settings.',
    ] },
    { heading: 'Bends: the notes in between', paragraphs: [
      'Five notes are not enough for most melodies, so the ocarina can bend a note while you hold a control. A semitone bend moves the note one half step: D-pad up or down on the remake and the 3DS version, R up or Z down on the Nintendo 64. A whole-tone bend moves it two half steps with the stick, or the Circle Pad on the 3DS.',
      'With bends the ocarina reaches every note from the C a whole tone below its low D to the E a whole tone above its high D, sixteen half steps in all. That is why a song only enters the songbook when its whole melody fits inside that span. On the keyboard, the right and left arrows bend a semitone up and down, and the up and down arrows a whole tone.',
    ] },
    { heading: 'Reading a tab', paragraphs: [
      'A tab lists the buttons in the order the melody plays them. A plus sign joins a button to the bend held with it: A + D-pad up means holding D-pad up and pressing A, which plays the note a semitone above A. A button with no plus sign is played plainly.',
      'The lesson splits each song into passages of a few notes, breaking where the melody rests, and the guide on each song page names the passage that asks for the most actions per second. The same guide says which buttons and bends the song uses most, its range and its tempo, all measured from its notes.',
    ] },
    { heading: 'Practicing a song', paragraphs: [
      'Listen plays the melody from the current note, so you can hear it before you try it. Practice then waits for you: it moves to the next note only when you play the right button with the right bend, so you can go as slowly as you need. Repeat passage loops one passage, and the speed can drop to 75% or 50% until the hard spots are clean. With Listen to my game switched on, Practice hears the notes you play on your console through the microphone instead, and follows you as you go.',
      'A good order is to listen to the whole song once, practice it passage by passage at 75% speed, loop the passage the guide calls the hardest, and only then play it straight through at full speed. Free play opens the same ocarina with no song, for working out a melody by ear.',
    ] },
    { heading: 'Choosing a first song', paragraphs: [
      'Every song carries a difficulty from Easy to Expert, measured from its notes rather than chosen by hand. Each press counts as one action and each change of bend as one more, and the score weighs the busiest four seconds of the song more than its average. A song that asks for fewer than 3.5 actions per second is Easy; from 3.5 it is Medium, from 5.5 Hard and from 7.5 Expert.',
      'The Difficulty filter of the songbook narrows the list to one level, and each franchise page names its easiest and hardest songs. Songs with few bends are the gentlest start, because the bend controls are what take longest to make automatic.',
    ] },
    { heading: 'Your own melodies', paragraphs: [
      'The experimental Workshop turns a MIDI file or a short recording into a tab: you pick up to fifteen seconds of a recording, and the melody is found in your browser, without uploading anything. It works best on a single instrument or voice, and its result is worth checking by ear before you practice it.',
    ] },
  ],
};

export const INFO_PAGES: readonly InfoPage[] = [GUIDE_PAGE, ABOUT_PAGE, CONTACT_PAGE, PRIVACY_PAGE, TERMS_PAGE];

/** The links every page carries to the information pages. */
export const INFO_LINKS: readonly { readonly label: string; readonly path: string }[] = [
  { label: 'How to play', path: GUIDE_PAGE.path }, { label: 'About', path: ABOUT_PAGE.path }, { label: 'Privacy', path: PRIVACY_PAGE.path }, { label: 'Terms', path: TERMS_PAGE.path }, { label: 'Contact', path: CONTACT_PAGE.path },
];

export function infoLinksHtml(base: string): string {
  return INFO_LINKS.map(link => `<a href="${base}${link.path}">${link.label}</a>`).join(' ');
}

/** Who makes the site and whose the names and melodies are; every page states it in its footer. */
export const SITE_DISCLAIMER = 'Ocarina Hero is an independent fan project, not affiliated with, endorsed by or sponsored by Nintendo or any other rights holder. Game, series and character names are trademarks of their owners, and the melodies belong to their composers and publishers.';

/**
 * The footer every page ends with, always in view at the end of the page's content: the information pages and the
 * disclaimer. `base` is the deployment base path, which ends with a slash.
 */
export function siteFooterHtml(base: string): string {
  return `<footer class="site-foot"><nav class="site-links" aria-label="Site information">${infoLinksHtml(base)}</nav><p class="site-disclaimer">${SITE_DISCLAIMER}</p></footer>`;
}

export function infoHead(page: InfoPage, siteUrl: string): PageHead {
  const url = new URL(page.path, siteUrl).href;
  return {
    title: page.title, description: page.description, url, shareTitle: page.title,
    structuredData: {
      '@context': 'https://schema.org',
      '@graph': [{ '@type': 'WebPage', url, name: page.title, description: page.description, inLanguage: 'en', isPartOf: { '@id': `${siteUrl}#website` } }, websiteNode(siteUrl)],
    },
  };
}

/** The ads.txt line that authorizes Google to sell this site's ad space, from the AdSense client id (`ca-pub-…`). */
export function adsTxt(adsenseClient: string): string {
  return `google.com, ${adsenseClient.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`;
}
