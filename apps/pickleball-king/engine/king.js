/**
 * 匹克球国王赛（King of the Court）核心算法。
 *
 * 纯函数模块：不依赖 wx / DOM / 时间格式，可直接用 Node 单元测试。
 * 规则：
 *  - 场地按 1 号（国王场）到 N 号（最低场）排序，每片场地 4 人、两队双打。
 *  - 每轮结束后：胜方升一片场，负方降一片场；1 号场胜方留下（无法再升），
 *    最低场负方留下（无法再降）。
 *  - 有排队轮空的人时：最低场负方下到场边排队，排队最久（最靠前）的两人补进最低场。
 *  - 每轮拆开搭档重新配对：把升降后同场地的两对拆开，交叉组成新的两队。
 *  - 只有一片场地且没有排队时：胜方与负方拆开重组，避免连续打同一对。
 *  - 中途可以加人 / 减人：加的人排到轮空队尾；有人离场时，如果他在场上，
 *    用轮空队列里排队最久的人补位。人数变成奇数时，轮空队列里始终有一人轮换休息。
 *
 * 浏览器里用 <script src="../engine/king.js"></script> 引入后使用 window.King；
 * Node 里用 require('./engine/king.js') 引入。两种方式共用同一份代码。
 */
;(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory()
  else root.King = factory()
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict'

var SCORE_MODE_WINNER = 'winner'
var SCORE_MODE_POINTS = 'points'
var GAME_MODE_CLASSIC = 'classic'
var GAME_MODE_KING = 'king'
var GAME_MODE_LADDER = 'ladder'
var GAME_MODES = [GAME_MODE_CLASSIC, GAME_MODE_KING, GAME_MODE_LADDER]
var MAX_COURTS = 4
var MIN_PLAYERS = 4
var MAX_PLAYERS = 24
var MAX_NAME_LENGTH = 12

function uid (prefix) {
  return (prefix || 'id') + '_' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36)
}

function clamp (value, min, max) {
  var n = Number(value)
  if (!isFinite(n)) n = min
  n = Math.round(n)
  return Math.min(max, Math.max(min, n))
}

/** 可注入随机源（默认 Math.random），测试时传固定种子的 rng。 */
function createRng (seed) {
  var a = (Number(seed) || 1) >>> 0
  return function () {
    a |= 0
    a = (a + 0x6D2B79F5) | 0
    var t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffle (list, rng) {
  var arr = list.slice()
  var rand = typeof rng === 'function' ? rng : Math.random
  for (var i = arr.length - 1; i > 0; i--) {
    var j = Math.floor(rand() * (i + 1))
    var tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

/** 接受 ['张三', {id, name}] 两种输入，返回 {id, name} 列表（去掉空名、去重 id）。 */
function normalizePlayers (input) {
  var players = []
  var usedIds = {}
  ;(input || []).forEach(function (item) {
    var raw = typeof item === 'string' ? item : (item && item.name) || ''
    var name = String(raw).trim()
    if (!name) return
    var id = item && item.id ? String(item.id) : ''
    if (!id || usedIds[id]) id = uid('p')
    usedIds[id] = true
    players.push({ id: id, name: name.slice(0, MAX_NAME_LENGTH) })
  })
  return players
}

function normalizeConfig (input) {
  var cfg = input || {}
  var mode = cfg.mode
  if (GAME_MODES.indexOf(mode) < 0) mode = GAME_MODE_CLASSIC
  return {
    courts: clamp(cfg.courts == null ? 1 : cfg.courts, 1, MAX_COURTS),
    mode: mode,
    scoreMode: cfg.scoreMode === SCORE_MODE_POINTS ? SCORE_MODE_POINTS : SCORE_MODE_WINNER,
    targetScore: clamp(cfg.targetScore == null ? 11 : cfg.targetScore, 1, 99)
  }
}

/** 起始前的规则校验，返回 {ok, errors:[中文提示]}。 */
function validateSetup (playersInput, configInput) {
  var players = Array.isArray(playersInput) ? playersInput : []
  var config = normalizeConfig(configInput)
  var errors = []
  var playing = config.courts * 4
  var resting = players.length - playing

  if (players.length < MIN_PLAYERS) {
    errors.push('至少需要 ' + MIN_PLAYERS + ' 名球员')
  }
  if (players.length % 2 !== 0) {
    errors.push('球员人数需为偶数：国王赛按 2 人配对升降')
  }
  if (players.length > 0 && players.length < playing) {
    errors.push(config.courts + ' 片场地需要 ' + playing + ' 人，当前只有 ' + players.length + ' 人')
  }
  if (resting > 0 && resting % 2 !== 0) {
    errors.push('轮空多出 ' + resting + ' 人，需为偶数；请增减 1 人或调整场地数')
  }

  var names = {}
  players.forEach(function (item) {
    var name = String(typeof item === 'string' ? item : (item && item.name) || '').trim()
    if (!name) return
    names[name] = (names[name] || 0) + 1
  })
  Object.keys(names).forEach(function (name) {
    if (names[name] > 1) errors.push('球员「' + name + '」重复了')
  })

  return {
    ok: errors.length === 0,
    errors: errors,
    playerCount: players.length,
    courts: config.courts,
    resting: resting > 0 ? resting : 0
  }
}

function buildAssignment (players, courts) {
  var assignment = { courts: [], restQueue: [] }
  for (var i = 0; i < courts; i++) {
    var group = players.slice(i * 4, i * 4 + 4)
    assignment.courts.push({
      court: i + 1,
      teamA: [group[0].id, group[1].id],
      teamB: [group[2].id, group[3].id]
    })
  }
  // 轮空队列按先后顺序存单个球员 id；人多时可能出现奇数人排队（一人单独轮休）。
  for (var j = courts * 4; j < players.length; j++) {
    assignment.restQueue.push(players[j].id)
  }
  return assignment
}

/** 兼容旧版本（轮空队列曾是 [id,id] 成对数组）的读写。 */
function normalizeQueue (queue) {
  var result = []
  ;(queue || []).forEach(function (item) {
    if (Array.isArray(item)) item.forEach(function (id) { result.push(id) })
    else result.push(item)
  })
  return result
}

function cloneAssignment (assignment) {
  return {
    courts: assignment.courts.map(function (court) {
      return {
        court: court.court,
        teamA: court.teamA.slice(),
        teamB: court.teamB.slice()
      }
    }),
    restQueue: normalizeQueue(assignment.restQueue)
  }
}

/** 创建一场比赛。抛出带 validation 字段的 Error 表示参数不合法。 */
function createSession (options) {
  var opts = options || {}
  var players = normalizePlayers(opts.players)
  var config = normalizeConfig(opts.config)
  var check = validateSetup(players, config)
  if (!check.ok) {
    var error = new Error(check.errors[0] || '无法开始比赛')
    error.validation = check.errors
    throw error
  }
  var rng = typeof opts.rng === 'function' ? opts.rng : Math.random
  var now = opts.now || Date.now()
  var shuffled = shuffle(players, rng)
  return {
    version: 1,
    id: uid('s'),
    createdAt: now,
    updatedAt: now,
    status: 'playing',
    config: config,
    players: players,
    leftPlayers: [],
    changes: [],
    initial: buildAssignment(shuffled, config.courts),
    rounds: []
  }
}

function splitPairPair (pairP, pairQ, flip) {
  // 两对都拆开，交叉配对（保证每队各含原两对中的一人）。
  if (flip) return [[pairP[0], pairQ[0]], [pairP[1], pairQ[1]]]
  return [[pairP[0], pairQ[1]], [pairP[1], pairQ[0]]]
}

function pickWinnerLoser (court, result) {
  if (result.winner === 'A') {
    return { winner: court.teamA.slice(), loser: court.teamB.slice() }
  }
  return { winner: court.teamB.slice(), loser: court.teamA.slice() }
}

/**
 * 根据本轮结果算出下一轮对阵。
 * @param {object} assignment 本轮各场地队伍与排队顺序（restQueue 为单个球员 id 数组）
 * @param {Array} results [{court, winner:'A'|'B', scoreA?, scoreB?}]
 * @param {object} config {courts, scoreMode}
 * @param {number} roundNumber 下一轮轮次（仅用于左右队顺序的奇偶变化）
 */
function nextAssignment (assignment, results, config, roundNumber) {
  var courtCount = assignment.courts.length
  var byCourt = {}
  ;(results || []).forEach(function (result) {
    if (result && result.court) byCourt[result.court] = result
  })

  var winners = {}
  var losers = {}
  assignment.courts.forEach(function (court) {
    var result = byCourt[court.court]
    if (!result || (result.winner !== 'A' && result.winner !== 'B')) {
      throw new Error(court.court + ' 号场缺少有效结果')
    }
    var picked = pickWinnerLoser(court, result)
    winners[court.court] = picked.winner
    losers[court.court] = picked.loser
  })

  var queue = normalizeQueue(assignment.restQueue)
  var roundNo = Number(roundNumber) || 1
  var flip = roundNo % 2 === 0
  var nextCourts = []
  var mode = config.mode || GAME_MODE_CLASSIC

  if (courtCount === 1) {
    if (queue.length > 0) {
      // 单场地有排队：胜方搭档保持不变守擂；排队最久的两人上场挑战。
      // 队列里只剩 1 人时，由本轮负方 1 人临时补上，另 1 人加入排队。
      var challengers = []
      if (queue.length >= 2) {
        challengers = [queue.shift(), queue.shift()]
        queue.push(losers[1][0])
        queue.push(losers[1][1])
      } else {
        var single = queue.shift()
        var loserList = losers[1].slice()
        challengers = [single, loserList.shift()]
        loserList.forEach(function (id) { queue.push(id) })
      }
      nextCourts.push({ court: 1, teamA: winners[1], teamB: challengers })
    } else {
      // 只有 4 人：胜方与负方拆开重组，避免一直打同一对。
      var recombined = splitPairPair(winners[1], losers[1], flip)
      nextCourts.push({ court: 1, teamA: recombined[0], teamB: recombined[1] })
    }
    return { courts: nextCourts, restQueue: queue }
  }

  if (mode === GAME_MODE_LADDER) {
    // 擂台模式：赢方升场，输方全部进候选池排队；1 号场擂主固定搭档守擂，
    // 挑战者由 2 号场本轮胜方整对顶上；其余场地由升上来的胜方 + 候选池补位。
    nextCourts.push({ court: 1, teamA: winners[1], teamB: winners[2] })
    for (var m = 1; m <= courtCount; m++) {
      losers[m].forEach(function (id) { queue.push(id) })
    }
    for (var k2 = 2; k2 <= courtCount; k2++) {
      if (k2 < courtCount) {
        var teammates = winners[k2 + 1]
        var poolPair = [queue.shift(), queue.shift()]
        var pairTeams = splitPairPair(teammates, poolPair, flip)
        nextCourts.push({ court: k2, teamA: pairTeams[0], teamB: pairTeams[1] })
      } else {
        var poolA = [queue.shift(), queue.shift()]
        var poolB = [queue.shift(), queue.shift()]
        var poolTeams = splitPairPair(poolA, poolB, flip)
        nextCourts.push({ court: k2, teamA: poolTeams[0], teamB: poolTeams[1] })
      }
    }
    return { courts: nextCourts, restQueue: queue }
  }

  for (var k = 1; k <= courtCount; k++) {
    var pairUp = null
    var pairDown = null
    if (k === 1) {
      // 1 号场：守擂胜方 + 2 号场胜方升上来。
      pairUp = winners[1]
      pairDown = winners[2]
      if (mode === GAME_MODE_KING) {
        // 国王模式：擂主搭档固定，挑战者整对顶上来，不拆对。
        nextCourts.push({ court: 1, teamA: pairUp, teamB: pairDown })
        continue
      }
    } else if (k === courtCount) {
      // 最低场：上一场负方降下来 + 轮空队列补位（队列里只剩 1 人时由最低场负方 1 人补）。
      pairUp = losers[k - 1]
      if (queue.length >= 2) {
        pairDown = [queue.shift(), queue.shift()]
        queue.push(losers[k][0])
        queue.push(losers[k][1])
      } else if (queue.length === 1) {
        var one = queue.shift()
        var rest = losers[k].slice()
        pairDown = [one, rest.shift()]
        rest.forEach(function (id) { queue.push(id) })
      } else {
        pairDown = losers[k]
      }
    } else {
      // 中间场：上一场负方降下来 + 下一场胜方升上来。
      pairUp = losers[k - 1]
      pairDown = winners[k + 1]
    }
    var teams = splitPairPair(pairUp, pairDown, flip)
    nextCourts.push({ court: k, teamA: teams[0], teamB: teams[1] })
  }

  return { courts: nextCourts, restQueue: queue }
}

function assignmentContains (assignment, playerId) {
  if (assignment.restQueue.indexOf(playerId) >= 0) return true
  return assignment.courts.some(function (court) {
    return court.teamA.indexOf(playerId) >= 0 || court.teamB.indexOf(playerId) >= 0
  })
}

/** 把某一轮结束后发生的人员调整（加人/减人）作用到对阵上。 */
function applyChangesToAssignment (assignment, session, atRound) {
  ;(session.changes || []).forEach(function (change) {
    if (change.atRound !== atRound) return
    if (change.kind === 'add') {
      if (change.player && !assignmentContains(assignment, change.player.id)) {
        assignment.restQueue.push(change.player.id)
      }
      return
    }
    if (change.kind !== 'remove') return
    var queueIndex = assignment.restQueue.indexOf(change.playerId)
    if (queueIndex >= 0) {
      assignment.restQueue.splice(queueIndex, 1)
      return
    }
    // 离场球员在场上：用排队最久的轮空球员补位。
    if (!assignment.restQueue.length) return
    var substitute = assignment.restQueue.shift()
    assignment.courts.forEach(function (court) {
      ;['teamA', 'teamB'].forEach(function (team) {
        if (court[team].indexOf(change.playerId) < 0) return
        court[team] = court[team].map(function (id) {
          return id === change.playerId ? substitute : id
        })
      })
    })
  })
}

/** 当前（下一轮）对阵；比赛结束后返回 null。会重放历史轮次与人员调整。 */
function getCurrentAssignment (session) {
  if (!session || session.status === 'finished') return null
  var rebuilt = (session.rebuilds || []).filter(function (item) {
    return item.atRound === session.rounds.length
  })[0]
  if (rebuilt) return cloneAssignment(rebuilt.assignment)
  var assignment = cloneAssignment(session.initial)
  applyChangesToAssignment(assignment, session, 0)
  for (var i = 0; i < session.rounds.length; i++) {
    var round = session.rounds[i]
    assignment = nextAssignment(round.assignment, round.results, session.config, round.number + 1)
    applyChangesToAssignment(assignment, session, round.number)
  }
  return assignment
}

function findPlayer (session, playerId) {
  return session.players.filter(function (player) { return player.id === playerId })[0] || null
}

/** 校验中途加人 / 减人，返回中文错误提示数组。 */
function validateRosterChange (session, change) {
  var errors = []
  if (!session || session.status !== 'playing') {
    errors.push('比赛不在进行中')
    return errors
  }
  if (!change || !change.kind) {
    errors.push('缺少调整内容')
    return errors
  }
  if (change.kind === 'add') {
    var name = String(change.name == null ? '' : change.name).trim().slice(0, MAX_NAME_LENGTH)
    if (!name) {
      errors.push('请输入球员名字')
      return errors
    }
    if (session.players.length >= MAX_PLAYERS) {
      errors.push('单场最多 ' + MAX_PLAYERS + ' 人')
    }
    var duplicate = session.players.concat(session.leftPlayers || []).some(function (player) {
      return player.name === name
    })
    if (duplicate) errors.push('已经有球员叫「' + name + '」')
  } else if (change.kind === 'remove') {
    var target = findPlayer(session, change.playerId)
    if (!target) {
      errors.push('球员不存在或已经离场')
      return errors
    }
    if (session.players.length - 1 < MIN_PLAYERS) {
      errors.push('至少保留 ' + MIN_PLAYERS + ' 人才能继续比赛')
    }
  } else {
    errors.push('未知的调整类型')
  }
  return errors
}

/**
 * 人不够当前场地数时，缩减场地并从剩下的人重新排本轮。
 * 例如 8 人 2 片场（正好满场）走 1 人：减为 1 片场，7 人重排（4 人上场、3 人排队）。
 */
function rebuildForShorterRoster (session, players) {
  var newCourts = Math.max(1, Math.min(session.config.courts, Math.floor(players.length / 4)))
  return { courts: newCourts, assignment: buildAssignment(players, newCourts) }
}

/**
 * 中途加人 / 减人，返回新的 session（不修改入参）。
 * add: {kind:'add', name:'小明'}  —— 加到轮空队尾，下一轮可以上场
 * remove: {kind:'remove', playerId:'p_x'} —— 离场；若本轮在场上，用排队最久的人补位；
 *         人数刚好满场时自动缩减场地并重排本轮（如 8 人 2 场走 1 人 → 1 片场 7 人轮换）。
 */
function applyRosterChange (session, change, now) {
  var errors = validateRosterChange(session, change)
  if (errors.length) {
    var error = new Error(errors[0])
    error.validation = errors
    throw error
  }
  var timestamp = now || Date.now()
  var atRound = session.rounds.length
  if (change.kind === 'add') {
    var player = {
      id: uid('p'),
      name: String(change.name).trim().slice(0, MAX_NAME_LENGTH)
    }
    return Object.assign({}, session, {
      players: session.players.concat([player]),
      changes: (session.changes || []).concat([{ atRound: atRound, kind: 'add', player: player }]),
      updatedAt: timestamp
    })
  }
  var target = findPlayer(session, change.playerId)
  var players = session.players.filter(function (item) { return item.id !== target.id })
  var assignment = getCurrentAssignment(session)
  var onCourt = assignment.courts.some(function (court) {
    return court.teamA.indexOf(target.id) >= 0 || court.teamB.indexOf(target.id) >= 0
  })
  var needsRebuild = onCourt && assignment.restQueue.length === 0 && players.length < session.config.courts * 4
  var changeRecord = { atRound: atRound, kind: 'remove', playerId: target.id }
  var next = Object.assign({}, session, {
    players: players,
    leftPlayers: (session.leftPlayers || []).concat([target]),
    changes: (session.changes || []).concat([changeRecord]),
    updatedAt: timestamp
  })
  if (!needsRebuild) return next

  var rebuilt = rebuildForShorterRoster(session, players)
  changeRecord.prevCourts = session.config.courts
  next.config = Object.assign({}, session.config, { courts: rebuilt.courts })
  next.rebuilds = (session.rebuilds || []).filter(function (item) { return item.atRound !== atRound })
  next.rebuilds.push({ atRound: atRound, assignment: rebuilt.assignment })
  return next
}

function validateResults (assignment, results, config) {
  var errors = []
  var byCourt = {}
  ;(results || []).forEach(function (result) {
    if (result && result.court) byCourt[result.court] = result
  })
  var pointsMode = config.scoreMode === SCORE_MODE_POINTS
  assignment.courts.forEach(function (court) {
    var result = byCourt[court.court]
    if (!result) {
      errors.push(court.court + ' 号场还没填结果')
      return
    }
    if (!pointsMode) {
      if (result.winner !== 'A' && result.winner !== 'B') {
        errors.push(court.court + ' 号场还没选获胜方')
      }
      return
    }
    // 记比分模式：按比分自动判定胜负，不再要求勾选获胜方
    var scoreA = Number(result.scoreA)
    var scoreB = Number(result.scoreB)
    if (!isFinite(scoreA) || !isFinite(scoreB) || scoreA < 0 || scoreB < 0 ||
        String(result.scoreA == null ? '' : result.scoreA).trim() === '' ||
        String(result.scoreB == null ? '' : result.scoreB).trim() === '') {
      errors.push(court.court + ' 号场请填写双方比分')
      return
    }
    if (scoreA === scoreB) {
      errors.push(court.court + ' 号场比分不能相同（按比分自动判定胜负）')
    }
  })
  return errors
}

/** 记比分模式下按比分判定获胜方。 */
function scoreWinner (result) {
  var scoreA = Number(result.scoreA)
  var scoreB = Number(result.scoreB)
  if (!isFinite(scoreA) || !isFinite(scoreB) || scoreA === scoreB) return ''
  return scoreA > scoreB ? 'A' : 'B'
}

/** 结算一轮，返回新的 session（不修改入参）。 */
function completeRound (session, results, now) {
  var assignment = getCurrentAssignment(session)
  if (!assignment) throw new Error('比赛已经结束')
  var errors = validateResults(assignment, results, session.config)
  if (errors.length) {
    var error = new Error(errors[0])
    error.validation = errors
    throw error
  }
  var pointsMode = session.config.scoreMode === SCORE_MODE_POINTS
  var cleaned = assignment.courts.map(function (court) {
    var raw = null
    ;(results || []).forEach(function (item) {
      if (item && item.court === court.court) raw = item
    })
    var result = { court: court.court, winner: raw.winner }
    if (pointsMode) {
      result.scoreA = Number(raw.scoreA)
      result.scoreB = Number(raw.scoreB)
      // 记比分模式下不勾选胜方，直接按比分判定
      result.winner = scoreWinner(raw)
    }
    return result
  })
  var timestamp = now || Date.now()
  // 本轮用了「场地缩减后重排」的对阵时，结算后清掉这条临时重排记录
  var rebuilds = (session.rebuilds || []).filter(function (item) {
    return item.atRound !== session.rounds.length
  })
  return Object.assign({}, session, {
    rounds: session.rounds.concat([{
      number: session.rounds.length + 1,
      assignment: cloneAssignment(assignment),
      results: cleaned,
      createdAt: timestamp
    }]),
    rebuilds: rebuilds,
    updatedAt: timestamp
  })
}

/** 撤销最后一轮；没有轮次时原样返回。撤销时一并回退该轮结束后做的人员调整。 */
function undoLastRound (session, now) {
  if (!session || !session.rounds.length) return session
  var rounds = session.rounds.slice(0, -1)
  var players = session.players.slice()
  var leftPlayers = (session.leftPlayers || []).slice()
  var changes = []
  var config = Object.assign({}, session.config)
  var rebuilds = []
  ;(session.changes || []).forEach(function (change) {
    if (change.atRound <= rounds.length) {
      changes.push(change)
      return
    }
    if (change.kind === 'add' && change.player) {
      players = players.filter(function (player) { return player.id !== change.player.id })
    } else if (change.kind === 'remove') {
      var left = leftPlayers.filter(function (player) { return player.id === change.playerId })[0]
      leftPlayers = leftPlayers.filter(function (player) { return player.id !== change.playerId })
      if (left) players.push(left)
      if (change.prevCourts) config.courts = change.prevCourts
    }
  })
  ;(session.rebuilds || []).forEach(function (item) {
    if (item.atRound <= rounds.length) rebuilds.push(item)
  })
  return Object.assign({}, session, {
    rounds: rounds,
    players: players,
    leftPlayers: leftPlayers,
    changes: changes,
    rebuilds: rebuilds,
    config: config,
    updatedAt: now || Date.now()
  })
}

function finishSession (session, now) {
  var timestamp = now || Date.now()
  return Object.assign({}, session, {
    status: 'finished',
    endedAt: timestamp,
    updatedAt: timestamp
  })
}

/** 每个球员的统计与排名数据。 */
function computeStandings (session) {
  var pointsMode = session.config.scoreMode === SCORE_MODE_POINTS
  var ladderMode = session.config.mode === GAME_MODE_LADDER
  var statsMap = {}
  session.players.forEach(function (player) {
    statsMap[player.id] = {
      id: player.id,
      name: player.name,
      played: 0,
      wins: 0,
      losses: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      diff: 0,
      winRate: 0,
      streak: 0,
      bestStreak: 0,
      bestCourt: 0,
      kingRounds: 0,
      kingWins: 0,
      restRounds: 0,
      points: 0,
      lastResult: '',
      lastCourt: 0
    }
  })

  session.rounds.forEach(function (round) {
    var byCourt = {}
    round.results.forEach(function (result) { byCourt[result.court] = result })
    round.assignment.courts.forEach(function (court) {
      var result = byCourt[court.court]
      if (!result) return
      var winningTeam = result.winner === 'A' ? court.teamA : court.teamB
      var losingTeam = result.winner === 'A' ? court.teamB : court.teamA
      var scoreA = pointsMode ? Number(result.scoreA) : 0
      var scoreB = pointsMode ? Number(result.scoreB) : 0

      function applyTeam (team, isWin, isTeamA) {
        team.forEach(function (playerId) {
          var stat = statsMap[playerId]
          if (!stat) return
          stat.played += 1
          stat.lastCourt = court.court
          if (!stat.bestCourt || court.court < stat.bestCourt) stat.bestCourt = court.court
          if (court.court === 1) stat.kingRounds += 1
          if (isWin) {
            stat.wins += 1
            stat.streak += 1
            if (court.court === 1) stat.kingWins += 1
            if (stat.streak > stat.bestStreak) stat.bestStreak = stat.streak
            stat.lastResult = 'win'
          } else {
            stat.losses += 1
            stat.streak = 0
            stat.lastResult = 'loss'
          }
          if (pointsMode) {
            stat.pointsFor += isTeamA ? scoreA : scoreB
            stat.pointsAgainst += isTeamA ? scoreB : scoreA
          }
        })
      }

      applyTeam(winningTeam, true, result.winner === 'A')
      applyTeam(losingTeam, false, result.winner === 'B')
    })
    normalizeQueue(round.assignment.restQueue).forEach(function (playerId) {
      var stat = statsMap[playerId]
      if (stat) stat.restRounds += 1
    })
  })

  var standings = Object.keys(statsMap).map(function (playerId) {
    var stat = statsMap[playerId]
    stat.diff = stat.pointsFor - stat.pointsAgainst
    stat.winRate = stat.played > 0 ? stat.wins / stat.played : 0
    // 擂台模式计分：赢一场 1 分，赢下 1 号场擂主战再加 1 分。
    stat.points = ladderMode ? stat.wins + stat.kingWins : stat.wins
    return stat
  })

  standings.sort(function (a, b) {
    if (ladderMode && b.points !== a.points) return b.points - a.points
    if (b.wins !== a.wins) return b.wins - a.wins
    if (ladderMode && b.kingWins !== a.kingWins) return b.kingWins - a.kingWins
    if (b.winRate !== a.winRate) return b.winRate - a.winRate
    if (b.diff !== a.diff) return b.diff - a.diff
    if (a.restRounds !== b.restRounds) return a.restRounds - b.restRounds
    return a.name.localeCompare(b.name, 'zh-Hans-CN')
  })

  return standings.map(function (stat, index) {
    return Object.assign({}, stat, { rank: index + 1 })
  })
}

/** 当前对阵 + 轮空排队，转成页面直接可用的展示数据。 */
function getRoundView (session, assignment) {
  if (!session || !assignment) return null
  var names = {}
  session.players.concat(session.leftPlayers || []).forEach(function (player) {
    names[player.id] = player.name
  })
  var toPlayer = function (id) {
    return { id: id, name: names[id] || '?' }
  }
  var restPlayers = normalizeQueue(assignment.restQueue).map(toPlayer)
  return {
    courts: assignment.courts.map(function (court) {
      return {
        court: court.court,
        isKing: court.court === 1,
        teamA: court.teamA.map(toPlayer),
        teamB: court.teamB.map(toPlayer)
      }
    }),
    restQueue: restPlayers,
    restPlayers: restPlayers
  }
}

/** 历史轮次（用于排名页/游戏页回顾）带姓名。 */
function getRoundsView (session) {
  var names = {}
  session.players.concat(session.leftPlayers || []).forEach(function (player) {
    names[player.id] = player.name
  })
  var toPlayer = function (id) { return { id: id, name: names[id] || '?' } }
  return session.rounds.map(function (round) {
    var byCourt = {}
    round.results.forEach(function (result) { byCourt[result.court] = result })
    return {
      number: round.number,
      courts: round.assignment.courts.map(function (court) {
        var result = byCourt[court.court] || {}
        var aWon = result.winner === 'A'
        return {
          court: court.court,
          teamA: court.teamA.map(toPlayer),
          teamB: court.teamB.map(toPlayer),
          winner: result.winner || '',
          winnerTeam: aWon ? 'A' : (result.winner === 'B' ? 'B' : ''),
          scoreA: result.scoreA,
          scoreB: result.scoreB
        }
      }),
      resting: normalizeQueue(round.assignment.restQueue).map(toPlayer)
    }
  })
}

/** 一场比赛的概要，用于历史场次列表。 */
function summarizeSession (session) {
  var standings = computeStandings(session)
  return {
    id: session.id,
    createdAt: session.createdAt,
    endedAt: session.endedAt,
    status: session.status,
    mode: session.config.mode || GAME_MODE_CLASSIC,
    playerCount: session.players.length,
    leftCount: (session.leftPlayers || []).length,
    courts: session.config.courts,
    rounds: session.rounds.length,
    champion: standings.length ? standings[0].name : '',
    players: session.players.map(function (player) { return player.name })
  }
}

/** 生成可以发到微信群里的战绩文本。 */
function buildShareText (session) {
  var standings = computeStandings(session)
  var ladderMode = session.config.mode === GAME_MODE_LADDER
  var lines = []
  lines.push('匹克球国王赛 · 战报')
  lines.push('共 ' + session.rounds.length + ' 轮 · ' + session.players.length + ' 人 · ' + session.config.courts + ' 片场')
  lines.push('')
  standings.forEach(function (stat) {
    lines.push(stat.rank + '. ' + stat.name + '  胜 ' + stat.wins + ' 负 ' + stat.losses +
      (ladderMode ? ' · 积分 ' + stat.points : '') +
      ' · 胜率 ' + Math.round(stat.winRate * 100) + '%' +
      (session.config.scoreMode === SCORE_MODE_POINTS ? ' · 净胜分 ' + (stat.diff > 0 ? '+' : '') + stat.diff : ''))
  })
  if (standings.length) lines.push('')
  if (standings.length) lines.push('👑 本场国王：' + standings[0].name)
  return lines.join('\n')
}

  return {
    SCORE_MODE_WINNER: SCORE_MODE_WINNER,
    SCORE_MODE_POINTS: SCORE_MODE_POINTS,
    GAME_MODE_CLASSIC: GAME_MODE_CLASSIC,
    GAME_MODE_KING: GAME_MODE_KING,
    GAME_MODE_LADDER: GAME_MODE_LADDER,
    GAME_MODES: GAME_MODES,
    MAX_COURTS: MAX_COURTS,
    MIN_PLAYERS: MIN_PLAYERS,
    MAX_PLAYERS: MAX_PLAYERS,
    MAX_NAME_LENGTH: MAX_NAME_LENGTH,
    createRng: createRng,
    clamp: clamp,
    normalizePlayers: normalizePlayers,
    normalizeConfig: normalizeConfig,
    validateSetup: validateSetup,
    createSession: createSession,
    nextAssignment: nextAssignment,
    getCurrentAssignment: getCurrentAssignment,
    validateResults: validateResults,
    completeRound: completeRound,
    undoLastRound: undoLastRound,
    finishSession: finishSession,
    computeStandings: computeStandings,
    getRoundView: getRoundView,
    getRoundsView: getRoundsView,
    summarizeSession: summarizeSession,
    validateRosterChange: validateRosterChange,
    applyRosterChange: applyRosterChange,
    buildShareText: buildShareText
  }
})
