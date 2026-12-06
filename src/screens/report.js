import { supabase } from '../supabase.js'
import { contentSkeleton } from '../skeleton.js'
import { fetchHeld } from '../held-purse.js'
import { clockLabel } from '../forecast.js'
import { headed, lineupNodes, reviewNotes, scoreNodes, sidedTitle, usedNodes } from '../summary.js'
import { narrativeTeamOrder, recapParts } from '../recap.js'
import { openListedKid } from '../kid-open.js'
import { saveKidPortrait, seasonPortraits } from '../kid-face.js'
import { gameMarks } from '../team-mark.js'
import { historyBlocks } from '../lineup-card.js'
import { homePerkForGame, homePerkIdsForGame } from '../home-perk.js'
import { forfeitCall } from '../forfeit.js'
import { vsSides } from '../played.js'

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

export function renderReport(prompt, { gameId, setTeam, onDesk }) {
  const token = String(Math.random())
  prompt.dataset.paint = token
  const state = {
    game: null,
    season: null,
    teams: [],
    myTeam: null,
    userId: '',
    error: '',
    missing: false,
    loaded: false,
    used: [],
    usedFailed: false,
    locks: [],
    locksFailed: false,
    lineups: [],
    lineupsFailed: false,
    kids: [],
    games: [],
    gamesFailed: false,
    liveKidPerks: [],
    held: { bottlecaps: 0, reputation: 0 },
  }

  function paint() {
    if (prompt.dataset.paint !== token) return
    prompt.replaceChildren()
    const game = state.loaded && !state.missing ? state.game : null
    const mine = state.myTeam
    if (state.loaded && mine && state.season) {
      setTeam?.({
        name: mine.name,
        season: state.season.name,
        bottlecaps: mine.bottlecaps,
        reputation: mine.reputation,
        heldBottlecaps: state.held?.bottlecaps || 0,
        heldReputation: state.held?.reputation || 0,
        heldTrades: state.held?.trades || 0,
      })
    } else if (state.loaded) {
      setTeam?.(null)
    }
    if (state.loaded) {
      onDesk?.({
        seasonId: state.season?.id || state.game?.season_id || '',
        teamId: mine?.id || '',
      })
    }
    if (!state.loaded) {
      prompt.append(contentSkeleton())
      return
    }

    const box = el('div', 'choices')
    if (state.missing || !game) {
      box.append(el('p', '', 'THAT GAME IS NOT HERE'))
      if (state.error) box.append(el('p', 'alert', state.error))
      prompt.append(box)
      return
    }

    const when = new Date(game.starts_at)
    const finished = game.status === 'final' || Boolean(game.result)
    const canOpen = (playerId) => state.kidsFailed || state.kids.some((row) => row.id === playerId)
    const matchNodes = [gameMarks(game, {
      teams: state.teams,
      mineId: state.myTeam?.id || '',
      base: import.meta.env.BASE_URL,
    })]
    if (!Number.isNaN(when.getTime())) matchNodes.push(el('p', 'game-date', clockLabel(when)))
    const homeLock = state.locks.find((row) => row.team_id === game.home_team_id)
    const perkArgs = {
      final: finished,
      homeLocked: Boolean(homeLock),
      lockPerk: homeLock?.home_perk ?? null,
      livePerk: state.teams.find((team) => team.id === game.home_team_id)?.home_perk ?? null,
      lockKidPerks: homeLock?.kid_perks || [],
      liveKidPerks: state.liveKidPerks,
      locksKnown: !state.locksFailed,
    }
    if (finished) {
      matchNodes.push(...reviewNotes(game, {
        used: state.usedFailed ? [] : state.used,
        perkIds: homePerkIdsForGame(perkArgs),
        myTeamId: state.myTeam?.id || '',
        onKid,
        canOpen,
      }))
    } else {
      const fieldLine = homePerkForGame(perkArgs)
      if (fieldLine) matchNodes.push(el('p', '', fieldLine))
    }
    const [first, second] = vsSides(
      { id: game.away_team_id, name: sideName(game.away_team_id) },
      { id: game.home_team_id, name: sideName(game.home_team_id) },
      state.myTeam?.id || '',
    )
    const matchTitle = finished
      ? sidedTitle(first, second, state.myTeam?.id || '')
      : el('span', 'game-match', `${first.name} VS ${second.name}`)
    box.append(headed(finished ? 'matchup-card recap-card' : 'matchup-card', matchTitle, matchNodes))

    const recapExtras = {
      used: state.usedFailed ? [] : state.used,
      perkIds: homePerkIdsForGame(perkArgs),
    }
    const lead = finished ? narrativeTeamOrder(recapParts(game, recapExtras), game.result?.away, game.result?.home) : null
    if (!finished) {
      box.append(el('p', '', 'THIS GAME HAS NOT BEEN PLAYED'))
    } else if (!forfeitCall(game.result)) {
      box.append(headed('box-score', '', scoreNodes(game.result, state.myTeam?.id || '', onKid, lead, canOpen)))
      if (state.usedFailed) box.append(el('p', 'alert', 'THE ITEMS DID NOT LOAD'))
      else {
        const used = usedNodes(state.used, game.result, lead)
        if (used.length) box.append(headed('used-items', 'USED', used))
      }
    }
    if (finished) {
      const blocks = historyBlocks(state.lineupsFailed ? null : state.lineups, game.result, state.myTeam?.id || '', lead)
      const played = lineupNodes(blocks, state.myTeam?.id || '', game.away_team_id, game.home_team_id, onKid, canOpen)
      const hasKids = Array.isArray(game.result?.lines) && game.result.lines.some((row) => row?.name)
      if (state.lineupsFailed && hasKids && !played.length) box.append(el('p', 'alert', 'THE LINEUPS DID NOT LOAD'))
      if (played.length) box.append(headed('played-lineups', '', played))
    }
    if (state.error) box.append(el('p', 'alert', state.error))
    prompt.append(box)
  }

  function onKid(playerId, name) {
    const player = state.kids.find((row) => row.id === playerId)
    const owned = Boolean(player && state.myTeam && player.team_id === state.myTeam.id)
    openListedKid({
      kids: state.kids,
      cards: state.lineups,
      games: state.games,
      gamesFailed: state.gamesFailed,
      id: playerId,
      name,
      owned,
      onPick: owned ? async (picture) => {
        await saveKidPortrait(supabase, playerId, picture)
        player.portrait = picture
      } : null,
      loadUsed: () => seasonPortraits(supabase, state.game?.season_id),
    })
  }

  function sideName(id) {
    const team = state.teams.find((item) => item.id === id)
    if (team?.name) return team.name
    const result = state.game?.result
    if (result?.away?.team_id === id && result.away.name) return result.away.name
    if (result?.home?.team_id === id && result.home.name) return result.home.name
    return 'TEAM'
  }

  async function load() {
    const [session, gameRes, usedRes, lockRes, lineupRes] = await Promise.all([
      supabase.auth.getSession(),
      supabase.from('games').select('id, season_id, home_team_id, away_team_id, starts_at, status, is_practice, weather, result, narrative').eq('id', gameId).maybeSingle(),
      supabase.rpc('used_clubhouse_items', { game_id: gameId }),
      supabase.from('lineup_locks').select('team_id, home_perk, kid_perks').eq('game_id', gameId),
      supabase.rpc('game_lineups', { game_id: gameId }),
    ])
    if (prompt.dataset.paint !== token) return
    state.userId = session.data.session?.user?.id ?? ''
    state.locksFailed = Boolean(lockRes.error)
    state.locks = lockRes.error ? [] : (lockRes.data || [])
    state.lineupsFailed = Boolean(lineupRes.error)
    state.lineups = lineupRes.error || !Array.isArray(lineupRes.data) ? [] : lineupRes.data
    state.usedFailed = Boolean(usedRes.error)
    state.used = usedRes.error || !Array.isArray(usedRes.data) ? [] : usedRes.data
    if (gameRes.error) {
      state.error = (gameRes.error.message || 'THE GAME DID NOT LOAD.').toUpperCase()
      state.game = null
      state.missing = false
      state.loaded = true
      paint()
      return
    }
    if (!gameRes.data) {
      state.missing = true
      state.game = null
      state.loaded = true
      paint()
      return
    }
    state.game = gameRes.data
    state.missing = false
    const [seasonRes, teamsRes, perkRes, kidRes, gamesRes] = await Promise.all([
      supabase.from('seasons').select('id, name').eq('id', state.game.season_id).maybeSingle(),
      supabase.from('teams').select('id, name, coach_id, bottlecaps, reputation, home_perk, icon').eq('season_id', state.game.season_id).order('created_at', { ascending: true }),
      supabase.from('players').select('home_perk').eq('team_id', state.game.home_team_id).not('home_perk', 'is', null),
      supabase.from('players').select('id, given_name, family_name, nickname, sex, base_stats, home_perk, team_id, portrait').eq('season_id', state.game.season_id),
      supabase.from('games').select('id, result').eq('season_id', state.game.season_id),
    ])
    if (prompt.dataset.paint !== token) return
    state.liveKidPerks = perkRes.error ? [] : (perkRes.data || []).map((row) => row.home_perk).filter(Boolean)
    state.kidsFailed = Boolean(kidRes.error)
    state.kids = kidRes.error ? [] : (kidRes.data || [])
    state.gamesFailed = Boolean(gamesRes.error)
    state.games = gamesRes.error ? [] : (gamesRes.data || [])
    if (seasonRes.error || teamsRes.error) {
      state.error = ((seasonRes.error || teamsRes.error).message || 'THE GAME DID NOT LOAD.').toUpperCase()
      state.loaded = true
      paint()
      return
    }
    state.season = seasonRes.data
    state.teams = teamsRes.data || []
    state.myTeam = state.teams.find((team) => team.coach_id === state.userId) || null
    state.held = await fetchHeld(supabase, state.myTeam?.id)
    if (prompt.dataset.paint !== token) return
    state.loaded = true
    paint()
  }

  paint()
  load()
}
