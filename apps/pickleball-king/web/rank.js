;(function () {
  'use strict'

  var King = window.King
  var Store = window.PKStore
  var View = window.PKView
  var PK = window.PK

  var MEDALS = { first: '🥇', second: '🥈', third: '🥉' }
  var session = null
  var isLive = true

  function $(id) {
    return document.getElementById(id)
  }

  function esc(text) {
    return PK.escape(text)
  }

  function findSession() {
    var archiveId = PK.param('archive')
    var archive = Store.loadArchive()
    if (archiveId) {
      var archived = archive.filter(function (item) { return item.id === archiveId })[0]
      if (archived) {
        isLive = false
        return archived
      }
    }
    var current = Store.loadSession()
    if (current) {
      isLive = current.status === 'playing'
      return current
    }
    if (archive.length) {
      isLive = false
      return archive[0]
    }
    return null
  }

  function renderEmpty() {
    $('emptyState').hidden = false
    $('content').hidden = true
    $('actionBar').hidden = true
  }

  function renderHeader(standings, rounds) {
    var stamp = session.endedAt || session.updatedAt || session.createdAt
    var leftCount = (session.leftPlayers || []).length
    $('rankKicker').textContent = isLive ? 'LIVE STANDINGS' : 'MATCH REPORT'
    $('rankTitle').textContent = isLive ? '当前排名' : '本场战报'
    $('rankMeta').textContent = View.modeLabel(session.config.mode) + ' · ' + rounds.length + ' 轮 · ' +
      session.players.length + ' 人 · ' + session.config.courts + ' 片场' +
      (leftCount ? ' · ' + leftCount + ' 人中途离场' : '') +
      ' · ' + View.formatDate(stamp) + ' ' + View.formatTime(stamp)
    if (rounds.length && standings.length) {
      $('championBar').hidden = false
      $('championName').textContent = standings[0].name
      $('championLabel').textContent = isLive ? '暂时领跑' : '本场国王'
    } else {
      $('championBar').hidden = true
    }
  }

  function renderPodium(standings) {
    if (!standings.length) {
      $('podiumCard').hidden = true
      return
    }
    $('podiumCard').hidden = false
    var layout = [
      { place: 'second', index: 1 },
      { place: 'first', index: 0 },
      { place: 'third', index: 2 }
    ]
    $('podium').innerHTML = layout.map(function (slot) {
      var stat = standings[slot.index]
      if (!stat) return ''
      return '<div class="podium__item podium__item--' + slot.place + '">' +
        '<div class="podium__medal">' + MEDALS[slot.place] + '</div>' +
        '<span class="avatar avatar--lg podium__avatar" style="background:' + stat.color + '">' + esc(stat.initial) + '</span>' +
        '<div class="podium__name">' + esc(stat.name) + '</div>' +
        '<div class="podium__record">' + (stat.showPoints ? stat.pointsText + ' 分' : stat.wins + ' 胜') + '</div>' +
        '<div class="podium__rate">' + (stat.showPoints ? '胜 ' + stat.wins + ' · 胜率 ' + stat.winRateText : '胜率 ' + stat.winRateText) + '</div>' +
        '</div>'
    }).join('')
  }

  function renderStandings(standings) {
    var pointsMode = session.config.scoreMode === King.SCORE_MODE_POINTS
    var ladderMode = session.config.mode === King.GAME_MODE_LADDER
    $('standingsCount').textContent = standings.length + ' 人 · ' + (ladderMode ? '按积分排序' : '按胜场排序')
    $('standings').innerHTML = standings.map(function (stat) {
      var pills = ''
      if (stat.streak >= 2) pills += '<span class="pill pill--streak">连胜 ' + stat.streak + '</span>'
      if (stat.restRounds) pills += '<span class="pill">轮空 ' + stat.restRounds + '</span>'
      if (ladderMode && stat.kingWins) pills += '<span class="pill">擂主战胜 ' + stat.kingWins + '</span>'
      var sub = stat.recordText + (pointsMode ? ' · 净胜 ' + stat.diffText : '') + ' · 最高 ' + stat.bestCourt + ' 号场'
      var right = ladderMode
        ? '<div class="rank-row__rate"><span class="rank-row__rate-num">' + stat.pointsText + '</span><span class="rank-row__rate-label">积分</span></div>'
        : '<div class="rank-row__rate"><span class="rank-row__rate-num">' + stat.winRateText + '</span><span class="rank-row__rate-label">胜率</span></div>'
      return '<div class="rank-row">' +
        '<div class="rank-row__no' + (stat.rank <= 3 ? ' rank-row__no--top' : '') + '">' + stat.rank + '</div>' +
        '<span class="avatar avatar--sm" style="background:' + stat.color + '">' + esc(stat.initial) + '</span>' +
        '<div class="rank-row__main">' +
        '<div class="rank-row__line"><span class="rank-row__name">' + esc(stat.name) + '</span>' + pills + '</div>' +
        '<div class="rank-row__sub">' + esc(sub) + '</div>' +
        '</div>' + right +
        '</div>'
    }).join('')
  }

  function renderHistory(rounds) {
    if (!rounds.length) {
      $('historyCard').hidden = true
      return
    }
    $('historyCard').hidden = false
    $('historyCount').textContent = '共 ' + rounds.length + ' 轮'
    $('history').innerHTML = rounds.map(function (round) {
      var matches = round.courts.map(function (match) {
        return '<div class="match">' +
          '<span class="match__court">' + match.court + ' 号场</span>' +
          '<span class="match__team match__team--win">' + esc(match.winnerText) + '</span>' +
          '<span class="match__vs">' + esc(match.scoreText || '胜') + '</span>' +
          '<span class="match__team match__team--lose">' + esc(match.loserText) + '</span>' +
          '</div>'
      }).join('')
      return '<div class="round">' +
        '<div class="round__head">' +
        '<span class="round__no">第 ' + round.number + ' 轮</span>' +
        (round.restingText ? '<span class="round__rest">轮空 ' + esc(round.restingText) + '</span>' : '') +
        '</div>' + matches + '</div>'
    }).join('')
  }

  function renderActions() {
    $('actionBar').hidden = false
    var primary = $('primaryAction')
    if (isLive) {
      primary.textContent = '继续比赛'
      primary.onclick = function () { PK.go('game.html') }
    } else {
      primary.textContent = '再来一场'
      primary.onclick = function () { PK.go('index.html') }
    }
    $('copyBtn').onclick = function () {
      PK.copy(King.buildShareText(session))
    }
  }

  function init() {
    var demo = PK.applyDemo(PK.param('demo'))
    session = findSession()
    if (demo === 'report') {
      isLive = false
      session = Store.loadArchive()[0] || null
    }
    if (!session) {
      renderEmpty()
      return
    }
    if (session.status === 'finished') isLive = false
    var standings = View.decorateStandings(session, King.computeStandings(session))
    var rounds = View.decorateRounds(session)
    $('content').hidden = false
    $('noRounds').hidden = rounds.length > 0
    renderHeader(standings, rounds)
    if (rounds.length) {
      renderPodium(standings)
    } else {
      $('podiumCard').hidden = true
    }
    renderStandings(standings)
    renderHistory(rounds)
    renderActions()
    document.title = isLive ? '匹克球国王 · 当前排名' : '匹克球国王 · 本场战报'
  }

  init()
})()
