'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const king = require('../miniprogram/utils/king.js')

function players (n) {
  const list = []
  for (let i = 1; i <= n; i++) list.push('球员' + i)
  return list
}

function allIds (assignment) {
  const ids = []
  assignment.courts.forEach((court) => {
    ids.push(...court.teamA, ...court.teamB)
  })
  assignment.restQueue.forEach((pair) => ids.push(...pair))
  return ids
}

function playingIds (assignment) {
  const ids = []
  assignment.courts.forEach((court) => ids.push(...court.teamA, ...court.teamB))
  return ids
}

function makeSession (count, courts, scoreMode) {
  return king.createSession({
    players: players(count).map((name, index) => ({ id: 'p' + (index + 1), name })),
    config: { courts, scoreMode: scoreMode || king.SCORE_MODE_WINNER },
    rng: king.createRng(7),
    now: 1700000000000
  })
}

function resultsFor (assignment, winnerByCourt) {
  return assignment.courts.map((court) => ({
    court: court.court,
    winner: winnerByCourt(court.court)
  }))
}

test('validateSetup 接受合法组合', () => {
  assert.equal(king.validateSetup(players(8), { courts: 2 }).ok, true)
  assert.equal(king.validateSetup(players(10), { courts: 2 }).ok, true)
  assert.equal(king.validateSetup(players(14), { courts: 3 }).ok, true)
  assert.equal(king.validateSetup(players(4), { courts: 1 }).ok, true)
})

test('validateSetup 拒绝非法组合并给出中文提示', () => {
  assert.match(king.validateSetup(players(3), { courts: 1 }).errors[0], /至少需要 4/)
  assert.equal(king.validateSetup(players(9), { courts: 2 }).ok, false)
  // 9 人 2 片场：轮空 1 人为奇数
  const oddRest = king.validateSetup(players(9), { courts: 2 })
  assert.equal(oddRest.ok, false)
  assert.ok(oddRest.errors.some((message) => /轮空/.test(message)))
  // 场地太多
  const tooMany = king.validateSetup(players(6), { courts: 2 })
  assert.equal(tooMany.ok, false)
  assert.ok(tooMany.errors.some((message) => /需要 8 人/.test(message)))
  // 重复姓名
  const duplicate = king.validateSetup(['张三', '李四', '王五', '张三'], { courts: 1 })
  assert.equal(duplicate.ok, false)
  assert.ok(duplicate.errors.some((message) => /重复/.test(message)))
})

test('createSession 首轮全部球员各出现一次，轮空按对排队', () => {
  const session = makeSession(12, 2)
  const assignment = king.getCurrentAssignment(session)
  assert.equal(assignment.courts.length, 2)
  assert.equal(assignment.restQueue.length, 2)
  const ids = allIds(assignment)
  assert.equal(ids.length, 12)
  assert.equal(new Set(ids).size, 12)
  assignment.courts.forEach((court) => {
    assert.equal(new Set([...court.teamA, ...court.teamB]).size, 4)
    assert.equal(court.teamA.length, 2)
    assert.equal(court.teamB.length, 2)
  })
  session.players.forEach((player) => {
    assert.ok(ids.includes(player.id), '球员 ' + player.name + ' 应在场内或排队')
  })
})

test('createSession 使用固定随机种子时分组可复现', () => {
  const first = makeSession(12, 2)
  const second = makeSession(12, 2)
  assert.deepEqual(king.getCurrentAssignment(first), king.getCurrentAssignment(second))
})

test('两片场升降：1号场收留胜者、2号场收留败者，搭档拆开重配', () => {
  const session = makeSession(8, 2)
  const assignment = king.getCurrentAssignment(session)
  const court1 = assignment.courts[0]
  const court2 = assignment.courts[1]
  const next = king.nextAssignment(assignment, resultsFor(assignment, () => 'A'), session.config, 2)

  const nextTop = next.courts[0]
  const nextBottom = next.courts[1]
  // 1 号场：上轮两片场的胜方，两对都拆开交叉配对。
  const topIds = [...nextTop.teamA, ...nextTop.teamB].sort()
  const expectedTop = [...court1.teamA, ...court2.teamA].sort()
  assert.deepEqual(topIds, expectedTop)
  nextTop.teamA.forEach((id) => assert.ok(court1.teamA.includes(id) || court2.teamA.includes(id)))
  assert.notDeepEqual(nextTop.teamA.slice().sort(), court1.teamA.slice().sort())

  // 2 号场：上轮两片场的负方，同样拆开交叉配对。
  const bottomIds = [...nextBottom.teamA, ...nextBottom.teamB].sort()
  const expectedBottom = [...court1.teamB, ...court2.teamB].sort()
  assert.deepEqual(bottomIds, expectedBottom)
})

test('多轮循环：每轮所有人都被安排一次，且升降后不重复', () => {
  const session = makeSession(10, 2)
  let current = session
  let assignment = king.getCurrentAssignment(current)
  for (let round = 1; round <= 12; round++) {
    const ids = allIds(assignment)
    assert.equal(ids.length, 10) // 人数固定
    assert.equal(new Set(ids).size, 10)
    assert.equal(assignment.courts.length, 2)
    const result = resultsFor(assignment, (court) => (court === 1 ? 'A' : 'B'))
    const beforeQueue = assignment.restQueue
    current = king.completeRound(current, result)
    const next = king.getCurrentAssignment(current)
    if (beforeQueue.length) {
      // 排队最久的一对下一轮一定上场（最低场补位）。
      const waitingPair = beforeQueue[0].slice().sort()
      const nextPlaying = playingIds(next)
      waitingPair.forEach((id) => assert.ok(nextPlaying.includes(id), '排队球员应上场'))
    }
    assignment = next
  }
  assert.equal(current.rounds.length, 12)
})

test('十人两片场：每轮恰好一对轮空，轮空对次轮上场', () => {
  let session = makeSession(10, 2)
  for (let round = 1; round <= 8; round++) {
    const assignment = king.getCurrentAssignment(session)
    assert.equal(assignment.restQueue.length, 1)
    const restingPair = assignment.restQueue[0].slice().sort()
    session = king.completeRound(session, resultsFor(assignment, () => 'A'))
    if (round < 8) {
      const playing = playingIds(king.getCurrentAssignment(session))
      restingPair.forEach((id) => assert.ok(playing.includes(id)))
    }
  }
})

test('单场地有排队：胜方搭档不变守擂，排队最久的一对挑战', () => {
  const session = makeSession(6, 1)
  const assignment = king.getCurrentAssignment(session)
  const waiting = assignment.restQueue[0].slice()
  const result = resultsFor(assignment, () => 'B')
  const next = king.nextAssignment(assignment, result, session.config, 2)
  const winnerPair = assignment.courts[0].teamB.slice()
  const loserPair = assignment.courts[0].teamA.slice()

  assert.deepEqual(next.courts[0].teamA.slice().sort(), winnerPair.slice().sort())
  assert.deepEqual(next.courts[0].teamB.slice().sort(), waiting.slice().sort())
  assert.deepEqual(next.restQueue[next.restQueue.length - 1].slice().sort(), loserPair.slice().sort())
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

test('completeRound 校验结果，缺少胜方时抛错', () => {
  const session = makeSession(8, 2)
  assert.throws(() => king.completeRound(session, []), /还没选获胜方/)
  const assignment = king.getCurrentAssignment(session)
  const partial = resultsFor(assignment, () => 'A').slice(0, 1)
  assert.throws(() => king.completeRound(session, partial), /还没选获胜方/)
})

test('记比分模式校验比分', () => {
  const session = makeSession(4, 1, king.SCORE_MODE_POINTS)
  const assignment = king.getCurrentAssignment(session)
  assert.throws(() => king.completeRound(session, [{ court: 1, winner: 'A', scoreA: 5, scoreB: 5 }]), /不能相同/)
  assert.throws(() => king.completeRound(session, [{ court: 1, winner: 'A', scoreA: 9, scoreB: 11 }]), /比分应更高/)
  const completed = king.completeRound(session, [{ court: 1, winner: 'A', scoreA: 11, scoreB: 9 }], 1700000001000)
  assert.equal(completed.rounds.length, 1)
  assert.equal(completed.rounds[0].results[0].scoreA, 11)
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
  let session = makeSession(4, 1, king.SCORE_MODE_POINTS)
  const assignment = king.getCurrentAssignment(session)
  const teamA = assignment.courts[0].teamA.slice()
  const teamB = assignment.courts[0].teamB.slice()
  session = king.completeRound(session, [{ court: 1, winner: 'A', scoreA: 11, scoreB: 7 }])
  const standings = king.computeStandings(session)
  const byName = {}
  standings.forEach((stat) => { byName[stat.id] = stat })
  teamA.forEach((id) => {
    assert.equal(byName[id].wins, 1)
    assert.equal(byName[id].bestCourt, 1)
    assert.equal(byName[id].kingRounds, 1)
    assert.equal(byName[id].diff, 4)
    assert.equal(byName[id].winRate, 1)
  })
  teamB.forEach((id) => {
    assert.equal(byName[id].losses, 1)
    assert.equal(byName[id].diff, -4)
  })
  assert.equal(standings[0].rank, 1)
  assert.ok(teamA.includes(standings[0].id))
})

test('轮空统计与总结、分享文本', () => {
  let session = makeSession(6, 1)
  const assignment = king.getCurrentAssignment(session)
  const resting = assignment.restQueue[0].slice()
  session = king.completeRound(session, resultsFor(assignment, () => 'A'))
  const standings = king.computeStandings(session)
  resting.forEach((id) => {
    const stat = standings.find((item) => item.id === id)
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
})
