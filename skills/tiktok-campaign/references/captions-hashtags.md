# Captions and hashtags

## Caption

One line in the film's language that names the song and its franchise, the game and the ease of playing, then the link: `<Song> from <Franchise> on the Zelda ocarina 🎵 Super easy, just follow the Switch 2 buttons! Link in bio`. Naming the franchise and the Switch 2 feeds both audiences and matches search intent (competitor study, 30 Nov 2026). No "POV" captions; a closing question is optional (it did not raise comments in the niche).

## Hashtags

Six or seven tags, in this order:

1. One or two tags of the song's franchise (#starwars, #pokemon, #gta).
2. The game set: #zelda #ocarinaoftime #nintendoswitch2 #thelegendofzelda.
3. Never a near-dead tag (a few thousand videos or fewer: #ocarinatabs, #ocarinatutorial, #zeldaocarina, #ootremake) and no #fyp.

If TikTok Studio refuses more than five tags (an earlier upload hit a five-tag limit; the competitor shows 7 to 12), keep five: one franchise tag plus #zelda #ocarinaoftime #nintendoswitch2 #thelegendofzelda. Re-check the set against the account's best posts at each planning round; drop a tag the data shows underperforming.

Global tag size is not the criterion: a bigger tag can underperform on this account. When the account's data and global size disagree, the account wins.

Tag size, when needed, while logged in to tiktok.com (from a `www.tiktok.com/tag/...` page):

```js
fetch('https://www.tiktok.com/api/challenge/detail/?challengeName=TAG&aid=1988', { credentials: 'include' })
  .then(r => r.json()).then(j => j.challengeInfo.statsV2) // { videoCount, viewCount }
```

The `item_list` endpoint needs signed parameters and returns nothing.
