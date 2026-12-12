;(function (root) {
  'use strict'

  /** 头像颜色：与深绿 / 暖黄主色调搭配的一组低饱和色。 */
const AVATAR_COLORS = [
  '#2E8B6E',
  '#3A78C2',
  '#D07A3A',
  '#9A5FBF',
  '#C0555F',
  '#4E8A46',
  '#A8863F',
  '#388C99',
  '#7A6BC0',
  '#B7624A'
]

function avatarFor (index) {
  return AVATAR_COLORS[Math.abs(Number(index) || 0) % AVATAR_COLORS.length]
}

function initialOf (name) {
  const text = String(name || '').trim()
  if (!text) return '?'
  return text.slice(0, 1)
}

function formatDate (timestamp) {
  const date = new Date(Number(timestamp) || Date.now())
  return (date.getMonth() + 1) + '月' + date.getDate() + '日'
}

function formatTime (timestamp) {
  const date = new Date(Number(timestamp) || Date.now())
  const hh = date.getHours() < 10 ? '0' + date.getHours() : String(date.getHours())
  const mm = date.getMinutes() < 10 ? '0' + date.getMinutes() : String(date.getMinutes())
  return hh + ':' + mm
}

/** 建立 球员 id → { color, index } 的映射，页面展示用（含中途离场球员）。 */
function buildPlayerLookup (session) {
  const lookup = {}
  const players = (session.players || []).concat(session.leftPlayers || [])
  players.forEach((player, index) => {
    lookup[player.id] = { color: avatarFor(index), index: index }
  })
  return lookup
}

function allPlayers (session) {
  return (session.players || []).concat(session.leftPlayers || [])
}

function modeLabel (mode) {
  if (mode === 'king') return '国王模式'
  if (mode === 'ladder') return '擂台模式'
  return '经典升降'
}

function decoratePlayer (player, lookup) {
  const meta = lookup[player.id] || { color: avatarFor(0) }
  return {
    id: player.id,
    name: player.name,
    initial: initialOf(player.name),
    color: meta.color
  }
}

/** 对局展示数据：每片场地两队 + 排队区，带姓名与头像色。 */
function decorateAssignment (session, assignment) {
  if (!session || !assignment) return null
  const lookup = buildPlayerLookup(session)
  const nameMap = {}
  allPlayers(session).forEach((player) => { nameMap[player.id] = player.name })
  const toPlayer = (id) => decoratePlayer({ id: id, name: nameMap[id] || '?' }, lookup)
  const restPlayers = (assignment.restQueue || []).map(toPlayer)

  return {
    courts: assignment.courts.map((court) => ({
      court: court.court,
      isKing: court.court === 1,
      teamA: court.teamA.map(toPlayer),
      teamB: court.teamB.map(toPlayer)
    })),
    restQueue: restPlayers,
    restPlayers: restPlayers
  }
}

/** 上一轮各场地的结果，用于游戏页场地头部提示。 */
function buildLastRoundMap (session) {
  const map = {}
  if (!session || !session.rounds.length) return map
  const round = session.rounds[session.rounds.length - 1]
  const byCourt = {}
  round.results.forEach((result) => { byCourt[result.court] = result })
  const nameMap = {}
  allPlayers(session).forEach((player) => { nameMap[player.id] = player.name })

  round.assignment.courts.forEach((court) => {
    const result = byCourt[court.court]
    if (!result) return
    const winningTeam = result.winner === 'A' ? court.teamA : court.teamB
    const winnerNames = winningTeam.map((id) => nameMap[id] || '?').join(' / ')
    const pointsMode = session.config.scoreMode === 'points'
    const scoreText = pointsMode && result.scoreA !== undefined && result.scoreB !== undefined
      ? (result.winner === 'A' ? result.scoreA + ':' + result.scoreB : result.scoreB + ':' + result.scoreA) + ' '
      : ''
    map[court.court] = {
      winnerTeam: result.winner,
      winnerNames: winnerNames,
      text: '上轮 ' + winnerNames + ' 胜',
      scoreText: scoreText
    }
  })
  return map
}

/** 排名页历史轮次数据。 */
function decorateRounds (session) {
  if (!session) return []
  const nameMap = {}
  allPlayers(session).forEach((player) => { nameMap[player.id] = player.name })
  const pointsMode = session.config.scoreMode === 'points'

  return session.rounds.map((round) => {
    const byCourt = {}
    round.results.forEach((result) => { byCourt[result.court] = result })
    return {
      number: round.number,
      courts: round.assignment.courts.map((court) => {
        const result = byCourt[court.court] || {}
        const aWon = result.winner === 'A'
        const winnerTeam = aWon ? court.teamA : court.teamB
        const loserTeam = aWon ? court.teamB : court.teamA
        const winnerText = winnerTeam.map((id) => nameMap[id] || '?').join(' / ')
        const loserText = loserTeam.map((id) => nameMap[id] || '?').join(' / ')
        let scoreText = ''
        if (pointsMode && result.scoreA !== undefined && result.scoreB !== undefined) {
          scoreText = aWon ? result.scoreA + ':' + result.scoreB : result.scoreB + ':' + result.scoreA
        }
        return {
          court: court.court,
          winnerText: winnerText,
          loserText: loserText,
          scoreText: scoreText
        }
      }),
      restingText: (round.assignment.restQueue || []).map(function (id) {
        return nameMap[id] || '?'
      }).join(' / ')
    }
  })
}

/** 排名列表展示数据。 */
function decorateStandings (session, standings) {
  const lookup = buildPlayerLookup(session)
  const pointsMode = session.config.scoreMode === 'points'
  const ladderMode = session.config.mode === 'ladder'
  return standings.map((stat) => Object.assign({}, stat, {
    initial: initialOf(stat.name),
    color: (lookup[stat.id] || {}).color || avatarFor(0),
    winRateText: Math.round(stat.winRate * 100) + '%',
    recordText: '胜 ' + stat.wins + ' · 负 ' + stat.losses,
    diffText: stat.diff > 0 ? '+' + stat.diff : String(stat.diff),
    diffLabel: pointsMode ? '净胜分' : '',
    pointsText: stat.points,
    kingWinsText: stat.kingWins,
    showPoints: ladderMode,
    courtText: stat.bestCourt ? stat.bestCourt + ' 号场' : '—'
  }))
}

  root.PKView = {
    AVATAR_COLORS: AVATAR_COLORS,
    avatarFor: avatarFor,
    initialOf: initialOf,
    formatDate: formatDate,
    formatTime: formatTime,
    allPlayers: allPlayers,
    modeLabel: modeLabel,
    buildPlayerLookup: buildPlayerLookup,
    decorateAssignment: decorateAssignment,
    buildLastRoundMap: buildLastRoundMap,
    decorateRounds: decorateRounds,
    decorateStandings: decorateStandings
  }
})(window)
