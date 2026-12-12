'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const king = require('../engine/king.js')

function names (n) {
  const list = []
  for (let i = 1; i <= n; i++) list.push('球员' + i)
  return list
}

function makeSession (count, courts, options) {
  const opts = options || {}
  return king.createSession({
    players: names(count).map((name, index) => ({ id: 'p' + (index + 1), name })),
    config: {
      courts,
      mode: opts.mode || king.GAME_MODE_CLASSIC,
      scoreMode: opts.scoreMode || king.SCORE_MODE_WINNER,
      targetScore: 11
    },
    rng: king.createRng(7),
    now: 1700000000000
  })
}

function allIds (assignment) {
  const ids = []
  assignment.courts.forEach((court) => ids.push(...court.teamA, ...court.teamB))
  ids.push(...assignment.restQueue)
  return ids
}

function playingIds (assignment) {
  const ids = []
  assignment.courts.forEach((court) => ids.push(...court.teamA, ...court.teamB))
  return ids
}

function resultsFor (assignment, winnerByCourt) {
  return assignment.courts.map((court) => ({
    court: court.court,
    winner: winnerByCourt(court.court)
  }))
}

function addPlayer (session, name) {
  return king.applyRosterChange(session, { kind: 'add', name }, 1700000000000 + session.rounds.length * 1000)
}

function completeRound (session, winner) {
  const assignment = king.getCurrentAssignment(session)
  return king.completeRound(session, resultsFor(assignment, winner || (() => 'A')))
}

test('validateSetup 接受合法组合', () => {
  assert.equal(king.validateSetup(names(8), { courts: 2 }).ok, true)
  assert.equal(king.validateSetup(names(10), { courts: 2 }).ok, true)
  assert.equal(king.validateSetup(names(14), { courts: 3 }).ok, true)
  assert.equal(king.validateSetup(names(4), { courts: 1 }).ok, true)
})

test('validateSetup 拒绝开局人数不合法的组合', () => {
  assert.match(king.validateSetup(names(3), { courts: 1 }).errors[0], /至少需要 4/)
  assert.equal(king.validateSetup(names(9), { courts: 2 }).ok, false)
  const tooMany = king.validateSetup(names(6), { courts: 2 })
  assert.equal(tooMany.ok, false)
  assert.ok(tooMany.errors.some((message) => /需要 8 人/.test(message)))
  const duplicate = king.validateSetup(['张三', '李四', '王五', '张三'], { courts: 1 })
  assert.equal(duplicate.ok, false)
  assert.ok(duplicate.errors.some((message) => /重复/.test(message)))
})

test('createSession 首轮全部球员各出现一次，轮空按单人排队', () => {
  const session = makeSession(12, 2)
  const assignment = king.getCurrentAssignment(session)
  assert.equal(assignment.courts.length, 2)
  assert.equal(assignment.restQueue.length, 4)
  const ids = allIds(assignment)
  assert.equal(ids.length, 12)
  assert.equal(new Set(ids).size, 12)
  assignment.courts.forEach((court) => {
    assert.equal(new Set([...court.teamA, ...court.teamB]).size, 4)
    assert.equal(court.teamA.length, 2)
    assert.equal(court.teamB.length, 2)
  })
  session.players.forEach((player) => assert.ok(ids.includes(player.id)))
})

test('createSession 使用固定随机种子时分组可复现', () => {
  const first = makeSession(12, 2)
  const second = makeSession(12, 2)
  assert.deepEqual(king.getCurrentAssignment(first), king.getCurrentAssignment(second))
})

test('经典模式两片场：1 号场收留胜者、2 号场收留败者，搭档拆开重配', () => {
  const session = makeSession(8, 2)
  const assignment = king.getCurrentAssignment(session)
  const court1 = assignment.courts[0]
  const court2 = assignment.courts[1]
  const next = king.nextAssignment(assignment, resultsFor(assignment, () => 'A'), session.config, 2)
  const nextTop = next.courts[0]
  const nextBottom = next.courts[1]
  const topIds = [...nextTop.teamA, ...nextTop.teamB].sort()
  assert.deepEqual(topIds, [...court1.teamA, ...court2.teamA].sort())
  nextTop.teamA.forEach((id) => assert.ok(court1.teamA.includes(id) || court2.teamA.includes(id)))
  assert.notDeepEqual(nextTop.teamA.slice().sort(), court1.teamA.slice().sort())
  const bottomIds = [...nextBottom.teamA, ...nextBottom.teamB].sort()
  assert.deepEqual(bottomIds, [...court1.teamB, ...court2.teamB].sort())
})

test('经典模式多轮循环：每轮所有人都被安排一次，轮空队列先进先出', () => {
  let session = makeSession(10, 2)
  for (let round = 1; round <= 12; round++) {
    const assignment = king.getCurrentAssignment(session)
    assert.equal(assignment.courts.length, 2)
    const ids = allIds(assignment)
    assert.equal(ids.length, 10)
    assert.equal(new Set(ids).size, 10)
    assert.equal(assignment.restQueue.length, 2)
    const waiting = assignment.restQueue.slice()
    session = king.completeRound(session, resultsFor(assignment, (court) => (court === 1 ? 'A' : 'B')))
    if (round < 12) {
      const nextPlaying = playingIds(king.getCurrentAssignment(session))
      waiting.forEach((id) => assert.ok(nextPlaying.includes(id), '排队球员下一轮应上场'))
    }
  }
  assert.equal(session.rounds.length, 12)
})

test('中途加人后人数为奇数：每轮 9 人都被安排，轮空队列 1 人轮换', () => {
  let session = addPlayer(makeSession(8, 2), '小明')
  assert.equal(session.players.length, 9)
  for (let round = 1; round <= 10; round++) {
    const assignment = king.getCurrentAssignment(session)
    const ids = allIds(assignment)
    assert.equal(ids.length, 9)
    assert.equal(new Set(ids).size, 9)
    assert.equal(assignment.restQueue.length, 1)
    session = completeRound(session, (court) => (court === 1 ? 'A' : 'B'))
  }
  assert.equal(session.rounds.length, 10)
  const standings = king.computeStandings(session)
  assert.equal(standings.length, 9)
})

test('单场地有排队：胜方搭档不变守擂，排队最久的两人挑战', () => {
  const session = makeSession(6, 1)
  const assignment = king.getCurrentAssignment(session)
  const waiting = assignment.restQueue.slice(0, 2)
  const result = resultsFor(assignment, () => 'B')
  const next = king.nextAssignment(assignment, result, session.config, 2)
  const winnerPair = assignment.courts[0].teamB.slice()
  const loserPair = assignment.courts[0].teamA.slice()
  assert.deepEqual(next.courts[0].teamA.slice().sort(), winnerPair.slice().sort())
  assert.deepEqual(next.courts[0].teamB.slice().sort(), waiting.slice().sort())
  assert.deepEqual(next.restQueue.slice().sort(), loserPair.slice().sort())
})

test('单场地排队只剩 1 人：由负方 1 人临时补位，另 1 人排队', () => {
  let session = addPlayer(makeSession(4, 1), '临时')
  assert.equal(session.players.length, 5)
  const assignment = king.getCurrentAssignment(session)
  assert.equal(assignment.restQueue.length, 1)
  const waiting = assignment.restQueue[0]
  const result = resultsFor(assignment, () => 'A')
  const next = king.nextAssignment(assignment, result, session.config, 2)
  const challengers = next.courts[0].teamB
  assert.ok(challengers.includes(waiting))
  assert.equal(new Set([...next.courts[0].teamA, ...next.courts[0].teamB]).size, 4)
  assert.equal(next.restQueue.length, 1)
})

test('单场地四人：胜方与负方拆开重组，不原样重赛', () => {
  const session = makeSession(4, 1)
  const assignment = king.getCurrentAssignment(session)
  const court = assignment.courts[0]
  const next = king.nextAssignment(assignment, resultsFor(assignment, () => 'A'), session.config, 2)
  const nextCourt = next.courts[0]
  assert.equal(next.restQueue.length, 0)
  const ids = [...nextCourt.teamA, ...nextCourt.teamB]
  assert.equal(new Set(ids).size, 4)
  const sameAsBefore =
    (JSON.stringify(nextCourt.teamA.slice().sort()) === JSON.stringify(court.teamA.slice().sort())) ||
    (JSON.stringify(nextCourt.teamA.slice().sort()) === JSON.stringify(court.teamB.slice().sort()))
  assert.equal(sameAsBefore, false)
})

test('国王模式：1 号场擂主与挑战者都保持整对不拆，其余场照常拆对', () => {
  const session = makeSession(8, 2, { mode: king.GAME_MODE_KING })
  const assignment = king.getCurrentAssignment(session)
  const court1 = assignment.courts[0]
  const court2 = assignment.courts[1]
  const next = king.nextAssignment(assignment, resultsFor(assignment, () => 'A'), session.config, 2)
  const nextTop = next.courts[0]
  assert.deepEqual(nextTop.teamA.slice().sort(), court1.teamA.slice().sort())
  assert.deepEqual(nextTop.teamB.slice().sort(), court2.teamA.slice().sort())
  assert.deepEqual([...nextTop.teamA, ...nextTop.teamB].sort(), [...court1.teamA, ...court2.teamA].sort())
})

test('国王模式多轮：每轮所有人安排一次，1 号场始终是两整对', () => {
  let session = makeSession(12, 3, { mode: king.GAME_MODE_KING })
  for (let round = 1; round <= 8; round++) {
    const assignment = king.getCurrentAssignment(session)
    assert.equal(new Set(allIds(assignment)).size, 12)
    session = king.completeRound(session, resultsFor(assignment, (court) => (court % 2 === 0 ? 'A' : 'B')))
    const next = king.getCurrentAssignment(session)
    assert.equal(next.courts.length, 3)
  }
  assert.equal(session.rounds.length, 8)
})

test('擂台模式：赢方升场、输方全部进候选池，1 号场擂主固定搭档守擂', () => {
  const session = makeSession(8, 2, { mode: king.GAME_MODE_LADDER })
  const assignment = king.getCurrentAssignment(session)
  const court1 = assignment.courts[0]
  const court2 = assignment.courts[1]
  const next = king.nextAssignment(assignment, resultsFor(assignment, () => 'A'), session.config, 2)
  const nextTop = next.courts[0]
  const nextBottom = next.courts[1]
  assert.deepEqual(nextTop.teamA.slice().sort(), court1.teamA.slice().sort())
  assert.deepEqual(nextTop.teamB.slice().sort(), court2.teamA.slice().sort())
  const bottomIds = [...nextBottom.teamA, ...nextBottom.teamB].sort()
  const expectedPoll = [...court1.teamB, ...court2.teamB].sort()
  assert.deepEqual(bottomIds, expectedPoll)
  assert.equal(allIds(next).length, 8)
  assert.equal(new Set(allIds(next)).size, 8)
})

test('擂台模式多轮：所有人每轮安排一次，轮空人数保持', () => {
  let session = makeSession(10, 2, { mode: king.GAME_MODE_LADDER })
  for (let round = 1; round <= 10; round++) {
    const assignment = king.getCurrentAssignment(session)
    const ids = allIds(assignment)
    assert.equal(ids.length, 10)
    assert.equal(new Set(ids).size, 10)
    assert.equal(assignment.restQueue.length, 2)
    session = king.completeRound(session, resultsFor(assignment, (court) => (court === 1 ? 'A' : 'B')))
  }
  assert.equal(session.rounds.length, 10)
})

test('擂台模式排名：赢一场 1 分、赢擂主战再 +1 分', () => {
  let session = makeSession(8, 2, { mode: king.GAME_MODE_LADDER })
  const assignment = king.getCurrentAssignment(session)
  const court1 = assignment.courts[0]
  const court2 = assignment.courts[1]
  session = king.completeRound(session, resultsFor(assignment, () => 'A'))
  const standings = king.computeStandings(session)
  const byId = {}
  standings.forEach((stat) => { byId[stat.id] = stat })
  court1.teamA.forEach((id) => {
    assert.equal(byId[id].wins, 1)
    assert.equal(byId[id].kingWins, 1)
    assert.equal(byId[id].points, 2)
  })
  court2.teamA.forEach((id) => {
    assert.equal(byId[id].wins, 1)
    assert.equal(byId[id].kingWins, 0)
    assert.equal(byId[id].points, 1)
  })
  assert.equal(standings[0].points, 2)
})

test('中途加人：新球员进轮空队列，下一轮开始参与轮换', () => {
  let session = makeSession(8, 2)
  session = addPlayer(session, '小明')
  assert.equal(session.players.length, 9)
  assert.equal(session.changes.length, 1)
  const assignment = king.getCurrentAssignment(session)
  const newPlayer = session.players.filter((player) => player.name === '小明')[0]
  assert.ok(assignment.restQueue.includes(newPlayer.id))
  session = completeRound(session)
  const next = king.getCurrentAssignment(session)
  assert.ok(allIds(next).includes(newPlayer.id))
  const standings = king.computeStandings(session)
  assert.ok(standings.some((stat) => stat.name === '小明'))
})

test('中途加人：重名会被拒绝', () => {
  const session = makeSession(8, 2)
  const errors = king.validateRosterChange(session, { kind: 'add', name: '球员1' })
  assert.ok(errors.some((message) => /已经有球员/.test(message)))
  assert.throws(() => king.applyRosterChange(session, { kind: 'add', name: '球员1' }), /已经有球员/)
})

test('中途减人：轮空球员可直接离场，人数保持可排场', () => {
  let session = addPlayer(makeSession(8, 2), '小明')
  const assignment = king.getCurrentAssignment(session)
  const leaving = assignment.restQueue[0]
  session = king.applyRosterChange(session, { kind: 'remove', playerId: leaving })
  assert.equal(session.players.length, 8)
  assert.equal(session.leftPlayers.length, 1)
  const next = king.getCurrentAssignment(session)
  assert.equal(allIds(next).length, 8)
  assert.ok(!allIds(next).includes(leaving))
})

test('中途减人：场上球员由轮空队列补位', () => {
  let session = addPlayer(makeSession(8, 2), '小明')
  const before = king.getCurrentAssignment(session)
  const leaving = before.courts[1].teamA[0]
  const substitute = before.restQueue[0]
  session = king.applyRosterChange(session, { kind: 'remove', playerId: leaving })
  const after = king.getCurrentAssignment(session)
  const ids = allIds(after)
  assert.ok(!ids.includes(leaving))
  assert.ok(playingIds(after).includes(substitute))
  assert.equal(new Set(ids).size, 8)
})

test('中途减人：场上没人可补位时自动缩减场地并重排本轮', () => {
  let session = makeSession(8, 2)
  const before = king.getCurrentAssignment(session)
  const leaving = before.courts[0].teamA[0]
  session = king.applyRosterChange(session, { kind: 'remove', playerId: leaving })
  assert.equal(session.players.length, 7)
  assert.equal(session.config.courts, 1)
  const after = king.getCurrentAssignment(session)
  assert.equal(after.courts.length, 1)
  assert.equal(after.courts[0].teamA.length + after.courts[0].teamB.length, 4)
  const ids = allIds(after)
  assert.equal(ids.length, 7)
  assert.equal(new Set(ids).size, 7)
  assert.ok(!ids.includes(leaving))

  // 缩减场地后仍能正常打完这一轮并进入下一轮
  const completed = completeRound(session, () => 'A')
  assert.equal(completed.rounds.length, 1)
  assert.equal(completed.config.courts, 1)
  const next = king.getCurrentAssignment(completed)
  assert.equal(next.courts.length, 1)
  assert.equal(new Set(allIds(next)).size, 7)
})

test('中途减人：满场时离场后撤销可恢复人数与场地数', () => {
  let session = makeSession(10, 2)
  session = completeRound(session)
  const before = king.getCurrentAssignment(session)
  const leaving = before.courts[1].teamA[0]
  session = king.applyRosterChange(session, { kind: 'remove', playerId: leaving })
  assert.equal(session.players.length, 9)
  assert.equal(session.config.courts, 2)
  session = king.undoLastRound(session)
  assert.equal(session.rounds.length, 0)
  assert.equal(session.players.length, 10)
  assert.equal(session.config.courts, 2)
  assert.equal(new Set(allIds(king.getCurrentAssignment(session))).size, 10)
})

test('中途减人：不足 4 人时拒绝', () => {
  const session = makeSession(4, 1)
  const assignment = king.getCurrentAssignment(session)
  const leaving = assignment.courts[0].teamA[0]
  const errors = king.validateRosterChange(session, { kind: 'remove', playerId: leaving })
  assert.ok(errors.some((message) => /至少保留 4/.test(message)))
  assert.throws(() => king.applyRosterChange(session, { kind: 'remove', playerId: leaving }))
})

test('撤销上一轮时一并回退该轮后的人员调整', () => {
  let session = makeSession(8, 2)
  session = completeRound(session)
  session = addPlayer(session, '小明')
  assert.equal(session.players.length, 9)
  session = king.undoLastRound(session)
  assert.equal(session.rounds.length, 0)
  assert.equal(session.players.length, 8)
  assert.equal(session.changes.length, 0)
  assert.equal(new Set(allIds(king.getCurrentAssignment(session))).size, 8)
})

test('completeRound 校验结果，缺少胜方时抛错', () => {
  const session = makeSession(8, 2)
  assert.throws(() => king.completeRound(session, []), /还没填结果/)
  const assignment = king.getCurrentAssignment(session)
  const partial = resultsFor(assignment, () => 'A').slice(0, 1)
  assert.throws(() => king.completeRound(session, partial), /还没填结果/)
})

test('记比分模式：填比分自动判定胜负，不用勾选胜方', () => {
  const session = makeSession(4, 1, { scoreMode: king.SCORE_MODE_POINTS })
  assert.throws(() => king.completeRound(session, [{ court: 1, scoreA: 5, scoreB: 5 }]), /不能相同/)
  assert.throws(() => king.completeRound(session, [{ court: 1, scoreA: '', scoreB: 9 }]), /请填写双方比分/)
  // 不传 winner，按比分判定
  const completed = king.completeRound(session, [{ court: 1, scoreA: 9, scoreB: 11 }], 1700000001000)
  assert.equal(completed.rounds.length, 1)
  assert.equal(completed.rounds[0].results[0].winner, 'B')
  assert.equal(completed.rounds[0].results[0].scoreA, 9)
  assert.equal(completed.rounds[0].results[0].scoreB, 11)
  const standings = king.computeStandings(completed)
  const winnerIds = completed.rounds[0].assignment.courts[0].teamB
  winnerIds.forEach((id) => {
    const stat = standings.filter((item) => item.id === id)[0]
    assert.equal(stat.wins, 1)
    assert.equal(stat.diff, 2)
  })
})

test('撤销最后一轮后，当前对阵恢复为该轮的对阵', () => {
  let session = makeSession(10, 2)
  const firstAssignment = king.getCurrentAssignment(session)
  session = king.completeRound(session, resultsFor(firstAssignment, () => 'A'))
  const secondAssignment = king.getCurrentAssignment(session)
  session = king.completeRound(session, resultsFor(secondAssignment, () => 'B'))
  assert.equal(session.rounds.length, 2)
  session = king.undoLastRound(session)
  assert.equal(session.rounds.length, 1)
  assert.deepEqual(king.getCurrentAssignment(session), secondAssignment)
  session = king.undoLastRound(session)
  assert.deepEqual(king.getCurrentAssignment(session), firstAssignment)
  session = king.undoLastRound(session)
  assert.equal(session.rounds.length, 0)
})

test('排名按胜场、胜率、净胜分排序，并统计轮空与国王场', () => {
  let session = makeSession(4, 1, { scoreMode: king.SCORE_MODE_POINTS })
  const assignment = king.getCurrentAssignment(session)
  const teamA = assignment.courts[0].teamA.slice()
  const teamB = assignment.courts[0].teamB.slice()
  session = king.completeRound(session, [{ court: 1, winner: 'A', scoreA: 11, scoreB: 7 }])
  const standings = king.computeStandings(session)
  const byId = {}
  standings.forEach((stat) => { byId[stat.id] = stat })
  teamA.forEach((id) => {
    assert.equal(byId[id].wins, 1)
    assert.equal(byId[id].bestCourt, 1)
    assert.equal(byId[id].kingRounds, 1)
    assert.equal(byId[id].kingWins, 1)
    assert.equal(byId[id].diff, 4)
    assert.equal(byId[id].winRate, 1)
  })
  teamB.forEach((id) => {
    assert.equal(byId[id].losses, 1)
    assert.equal(byId[id].diff, -4)
  })
  assert.equal(standings[0].rank, 1)
  assert.ok(teamA.includes(standings[0].id))
})

test('轮空统计与总结、分享文本', () => {
  let session = makeSession(6, 1)
  const assignment = king.getCurrentAssignment(session)
  const resting = assignment.restQueue.slice()
  session = king.completeRound(session, resultsFor(assignment, () => 'A'))
  const standings = king.computeStandings(session)
  resting.forEach((id) => {
    const stat = standings.filter((item) => item.id === id)[0]
    assert.equal(stat.restRounds, 1)
    assert.equal(stat.played, 0)
  })
  const finished = king.finishSession(session, 1700000002000)
  assert.equal(king.getCurrentAssignment(finished), null)
  const summary = king.summarizeSession(finished)
  assert.equal(summary.playerCount, 6)
  assert.equal(summary.rounds, 1)
  assert.ok(summary.champion)
  const text = king.buildShareText(finished)
  assert.ok(text.includes('匹克球国王赛'))
  assert.ok(text.includes('本场国王'))
})

test('轮次视图带姓名，可用于历史回顾', () => {
  let session = makeSession(8, 2)
  session = king.completeRound(session, resultsFor(king.getCurrentAssignment(session), (court) => (court === 1 ? 'A' : 'B')))
  const rounds = king.getRoundsView(session)
  assert.equal(rounds.length, 1)
  assert.equal(rounds[0].courts.length, 2)
  rounds[0].courts.forEach((court) => {
    assert.equal(court.winnerTeam === 'A' || court.winnerTeam === 'B', true)
    court.teamA.forEach((player) => assert.ok(player.name))
  })
  const view = king.getRoundView(session, king.getCurrentAssignment(session))
  assert.equal(view.courts[0].isKing, true)
  assert.equal(view.restQueue.length, 0)
})

