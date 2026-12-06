# Nine Innings plan

One plan. Shipped work is not listed here. Nothing in a later step starts until you have looked at the current one and asked for it.

Basics of a season, a draft, a pack, a lineup, a report, and recruiting are in. Larger systems and polish wait until the end.

Site changes go on `main` and publish GitHub Pages at `https://stoneheart101.github.io/NineInnings/`. Database changes apply to Supabase `rsyylcbatktjnmvkrwul` and are saved under `supabase/migrations/`. Do not edit a migration that has already been applied.

## Rules

- Stay on vanilla Vite. New screens mount inside `#field`. Routes are hashes. Do not add a HOME tab, `src/screens/home.js`, `src/screens/practice.js`, or `src/screens/recruiting.js`. The admin desk is `src/screens/admin.js` when that step is asked for.
- Layout follows `AGENTS.md`. The signed-in pages do not draw the field or a scoreboard. Fluid type, 44px coarse targets, 16px inputs, `--field` and `--player` stay.
- Homage only. Do not copy SSI title wording, the copyright line, the manual, or pixel artwork. The coach is never a character. Copy talks about the kids and the team.
- Nine lineup slots: mound, catcher, first, second, third, short, left, center, and right. Any kid can sit in any slot. There is no overall rating and no position lock. The batting order is separate from those slots. A lock and a neighborhood game wait until the nine and the order are filled. At the scheduled start, an open card plays as it stands. Empty spots and open batting spots are filled at random. Fewer than nine kids is a forfeit.
- A season keeps the roster cap it copied at creation. Later slider changes do not resize it. The default cap is 15.
- Default season length is 8 weeks. Default draft is 10 rounds. Odd team counts get a bye. A bye is drawn and does not insert a `games` row. Games are 9 innings, then extras until someone leads, and they stop after the 12th.
- A loss pays nothing: no bottlecaps and no reputation. A tie pays nothing. A forfeit pays nothing either, including a clubhouse bonus that pays reputation on any played result. One forfeit still counts as a win and a loss. Both forfeits are a tie and nobody wins. A home win pays the stored win purse plus 2 bottlecaps and minus 1 reputation. An away win pays that purse minus 2 bottlecaps and plus 1 reputation.
- Official results use a seeded counter, not `random()`. The same seed and the same inputs write the same event log. A finished game is not simulated twice. Practice uses that same procedure. One engine, no second copy in the browser.
- Hidden stats never leave the database. Clients do not insert currency, claims, releases, or game results. Those go through `private` procedures. A commissioner action checks `seasons.commissioner_id = auth.uid()` inside the procedure.
- New tables get RLS and explicit grants. Admin edits insert a new `game_settings` row. They do not update kids, games, or seasons already created. Each kid, game, and season stores the settings version used to create it.
- Writeups are announcer templates. A line can name the spot. A stored writeup is kept. Step 24 may investigate Grok. A model would see the line, the tags, the names, the slots, and the weather sentence, not hidden numbers. The key stays off the client. A finished writeup is not rewritten.
- Name lists live in `private.given_names`, `private.family_names`, and `private.nicknames`.
- Every time a coach reads is local 12-hour, with AM or PM. No screen uses 24-hour time.
- A control that cannot be used shows the reason on the page. The reason is there without hover. A wait cursor is not the reason.
- A screen another coach can change updates while it is open. The coach does not reload the page. A finished report stays as it was.

## Numbers

Say so during a step’s review and that step uses your number instead.

- Season length 8 weeks. Draft length 10 rounds.
- Roster cap 15. Starting purse 20 bottlecaps and 10 reputation.
- Official home win: 10 bottlecaps and 2 reputation. Official away win: 6 bottlecaps and 4 reputation. Those come from the stored win purse, 8 bottlecaps and 3 reputation. Practice: 1 bottlecap. A loss pays 0 and 0. A tie pays 0 and 0.
- New kids: visible stats centered on 50, spread `initial_stat_variability` 18, clamped to 20–80. Each hidden stat clusters on its matching visible stat and stays within 20 of that number. A visible stat is rolled on its own. It is not the average of its hidden stats. Hidden stats may sit above 80 or below 20, and they still stop at 1 and at 100. Kids already created keep the stats they have. The next change to how kids are rolled uses this clamp, including pool kids, recruits, and kids invented inside a practice game.
- Nickname chance 8%.
- Weather: about 35% of days are not simply clear. Effect strength starts at 1.0. What a coach reads is a short weather report, in words. A list of percents is not the presentation.
- Overpay penalty lasts until the next official win, a reputation gain, or a strong game from that kid, and never longer than 3 official games.
- Recruiting base cost: 10 reputation and 5 bottlecaps, scaled per kid.
- Underdog discount 0.4 for teams in the bottom half of reputation. An unpaid reputation point converts at 2 bottlecaps when someone overpays.

## Settings keys

The admin desk edits this set and no unnamed extras.

- `weather_effect_strength` — 1.0
- `weather_variability` — 0.35
- `initial_stat_variability` — 18
- `experience_gain_rate` — 1.0, unused until step 24
- `level_up_improvement_size` — 3, unused until step 24
- `recruiting_base_rep` — 10
- `recruiting_base_caps` — 5
- `underdog_discount_strength` — 0.4
- `overpay_penalty_max_games` — 3
- `narrative_flavor_density` — 0.5
- `practice_bottlecap_reward` — 1
- `default_roster_cap` — 15
- `starting_bottlecaps` — 20
- `starting_reputation` — 10
- `win_bottlecaps` — 8
- `win_reputation` — 3

Losses and ties have no keys. The award procedure adds nothing on a loss or a tie. The home and away split is not a key. It moves 2 bottlecaps onto the home win and 1 reputation onto the away win.

## Later

These are the larger systems and the polish. They stay in this order. Nothing here starts until you ask for it.

Trades, the machine, and the coach clipboard are in. A trade picks the other coach, then one of that coach's kids, and the number on the offer is BC. The clipboard is per coach. When one of that coach's kids plays, one hidden stat that affected that kid is discovered. When a kid on another team plays, that coach scouts one hidden stat about half the time. Another coach does not see those notes. TEAMS is a season subtab. A club opens to its kids, the seven visible stats, and a star when that kid brings a home help.

### 23. Stats to compare

Season totals for teams and for kids, visible to every coach in the season. Wins, losses, and reputation stay the standings. There is still no overall rating. A kid’s season line is the sum of the game lines. The clipboard stays the hidden notes. These totals are the public line.

### 24. Experience

Official and practice games add to `players.experience`. A level-up adds a small random bump to one or more visible or hidden stats. A visible stat stays inside 20–80. A hidden stat may sit above 80 or below 20, and still stops at 1 and at 100. Coaches do not buy it or aim it. `experience_gain_rate` and `level_up_improvement_size` are already stored. A clipboard number stays the number learned in that game.

### 25. Notifications

A notice when it is your pick, when a game ends, when a trade is offered, and when a recruit is on the board.

### 26. More on a draft kid

Facts beyond the seven stats, such as a relationship, and a home-field perk when that kid carries one. Bottlecaps stay on the team, not on the kid. These facts show on the draft card and in the details popup.

### 27. The schedule as a calendar

The season schedule becomes a calendar that works on a narrow phone. Days your team has an official game are pink. A day that cannot fit its games opens when you tap it. Byes stay visible.

### 28. A team icon

A coach can upload a PNG, 64 by 64 at most, as the team mark. It can sit on the team and on TEAMS.

### 29. Kid beef

A falling-out from a random event, from school, or from a girlfriend or boyfriend. It is flavor and a relationship between kids, not a price change.

### 30. A neighborhood newsletter

A paper for the season, separate from one game’s writeup.

### 31. The admin desk

`#/admin` lists the settings keys above, including the two experience keys, with the current numbers. Saving creates the next version. The page says the new numbers apply to new kids, new games, new seasons, and future level-ups. An existing kid’s stats do not move. Loss awards are not on the desk, because a loss still pays nothing. The home and away split stays off the desk too. It follows `win_bottlecaps` and `win_reputation`.

`src/screens/admin.js` and `public.save_game_settings(settings jsonb)` for `is_admin` only. It inserts `max(version)+1`. Generate, weather, rewards, and recruiting read the version stored on the season or the game, not whatever is newest, except when creating a new season, kid wave, or game. A coach who is not an admin does not get this desk, and the miss does not add a HOME tab. A new kid’s visible stats land inside 20–80. A hidden stat on that kid may sit outside that band, down to 1 or up to 100.

Done when you raise initial variability, call a new group of kids, and see a wider spread inside that clamp, while kids from the older version stay as they are.

### 32. Admin health

On the admin desk, a read of how the system is doing: sign-ins, games simulated, and the same kind of count. It does not change the rules.

### 33. Investigate Grok for the writeup

Compare the announcer templates with prose written by Grok from the stored game. The call is server-side, through the xAI API (`https://api.x.ai/v1`). This step is the investigation and a recommendation. Generated prose ships only if you say it is better than the templates. Official games stay deterministic either way. A finished writeup is not rewritten.

The Grok key lives as the Supabase Edge Function secret `XAI_API_KEY`. The function reads it from its own environment at runtime. The function code can sit in the repo. The key does not. It is not a `VITE_` variable, it is not passed into the GitHub Pages build, and it is not stored in Postgres.

The page sends only the game id. `supabase.functions.invoke` attaches the coach's session. JWT verification is on, so a signed-out caller is rejected. The function loads that game with the same session, and row-level security applies. A coach who is not in the season gets no row, and the function stops. It does not use the service role for this read. The prompt is the line, the event tags, the names, the slots, the weather, and the packed items. Hidden stats and lock secrets stay out.

The function stores the prose once. A later open of the report reads that stored recap and does not call the API again.

Official games are played by the database clock, with no browser waiting. After the result is stored, the database calls the same function with the game id. That call authenticates with a second secret kept in Supabase Vault. The function checks that secret, then loads the row itself. The Grok key still never enters Postgres or the browser.

### 34. Backup and restore

A way to save the season after each game and put that save back. The database remains the live copy.

### 35. Pass for play

Empty states, lock warnings, the overpay warning, and the roster-full line use the same voice. Phone width still follows `AGENTS.md`. No new rules.

Done when you can walk sign-in, season setup, draft, lineup, lock, report, a bid, release, practice, a trade, and admin without a dead end.

### 36. Remove DEV GAME

The dashboard DEV GAME button stays until the rest of this plan is done, so games can be tested without waiting out the practice gap. Then the button, `public.start_dev_game`, and the boolean argument on `private.start_practice` come off. The `games.dev` column stays so old development rows do not become the last practice.

Done when two practices inside the gap are refused and the dashboard has no DEV GAME button.
