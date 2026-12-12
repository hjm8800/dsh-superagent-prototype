;(function () {
  'use strict'

  var King = window.King
  var Store = window.PKStore
  var View = window.PKView
  var PK = window.PK

  var session = null
  var roundNumber = 1
  var roundView = null
  var lastRoundMap = {}
  var pointsMode = false
  var draft = []
  var sheetOpen = false

  function $(id) {
    return document.getElementById(id)
  }

  function esc(text) {
    return PK.escape(text)
  }

  function courtRule(courtNumber, courtCount, hasRest) {
    if (courtNumber === 1) {
      if (courtCount > 1) return '胜者留场，迎战 2 号场的胜方'
      if (hasRest) return '胜者守擂，排队最久的一对上来挑战'
      return '胜者留场，与负方拆对重赛'
    }
    if (courtNumber === courtCount) {
      return hasRest ? '负方下场轮空，排队最久的一对补位' : '负方留场，与上方下来的负方拆对重赛'
    }
    return '胜方升场 · 负方降场'
  }

  function playerInline(player) {
    return '<span class="player">' +
      '<span class="avatar avatar--sm" style="background:' + player.color + '">' + esc(player.initial) + '</span>' +
      '<span class="player__name">' + esc(player.name) + '</span>' +
      '</span>'
  }

  function renderCourts() {
    var courtCount = session.config.courts
    var hasRest = (roundView.restPlayers || []).length > 0
    $('courts').innerHTML = roundView.courts.map(function (court) {
      var last = lastRoundMap[court.court]
      var teamA = court.teamA.map(playerInline).join('')
      var teamB = court.teamB.map(function (player) {
        return '<span class="player player--b">' +
          '<span class="player__name">' + esc(player.name) + '</span>' +
          '<span class="avatar avatar--sm" style="background:' + player.color + '">' + esc(player.initial) + '</span>' +
          '</span>'
      }).join('')
      return '<article class="court' + (court.isKing ? ' court--king' : '') + '">' +
        '<div class="court__head">' +
        '<div class="court__no">' + court.court + '<small>号场</small></div>' +
        (court.isKing
          ? '<div class="court__badge court__badge--king">👑 国王场</div>'
          : '<div class="court__badge">升降场</div>') +
        '</div>' +
        '<div class="court__teams">' +
        '<div class="team"><div class="team__label">A 队</div><div class="team__players">' + teamA + '</div></div>' +
        '<div class="court__vs">VS</div>' +
        '<div class="team team--b"><div class="team__label">B 队</div><div class="team__players">' + teamB + '</div></div>' +
        '</div>' +
        '<div class="court__rule">' + esc(courtRule(court.court, courtCount, hasRest)) + '</div>' +
        (last ? '<div class="court__last">上轮本站：' + esc(last.winnerNames) + ' 胜' + esc(last.scoreText) + '</div>' : '') +
        '</article>'
    }).join('')
  }

  function renderRest() {
    var players = roundView.restPlayers || []
    var card = $('restCard')
    if (!players.length) {
      card.hidden = true
      return
    }
    card.hidden = false
    $('restPlayers').innerHTML = players.map(function (player) {
      return '<span class="rest__player">' +
        '<span class="avatar avatar--sm" style="background:' + player.color + '">' + esc(player.initial) + '</span>' +
        esc(player.name) +
        '</span>'
    }).join('')
  }

  function render() {
    session = Store.loadSession()
    if (!session || session.status !== 'playing') {
      PK.go('index.html')
      return false
    }
    var assignment = King.getCurrentAssignment(session)
    roundView = View.decorateAssignment(session, assignment)
    lastRoundMap = View.buildLastRoundMap(session)
    roundNumber = session.rounds.length + 1
    pointsMode = session.config.scoreMode === King.SCORE_MODE_POINTS

    $('roundNumber').textContent = roundNumber
    var playing = session.config.courts * 4
    var rest = (roundView.restPlayers || []).length
    $('roundMeta').textContent = playing + ' 人上场 · ' + session.config.courts + ' 片场 · 已打 ' +
      session.rounds.length + ' 轮' + (rest ? ' · ' + rest + ' 人轮空' : '')
    $('undoBtn').disabled = session.rounds.length === 0
    renderRest()
    renderCourts()
    return true
  }

  function openSheet() {
    var assignment = King.getCurrentAssignment(session)
    var view = View.decorateAssignment(session, assignment)
    draft = view.courts.map(function (court) {
      return {
        court: court.court,
        teamA: court.teamA,
        teamB: court.teamB,
        winner: '',
        scoreA: '',
        scoreB: ''
      }
    })
    $('sheetTitle').textContent = '第 ' + roundNumber + ' 轮结果'
    $('sheetSub').textContent = pointsMode ? '点选获胜方，再填双方比分' : '点选每片场地的获胜方'
    renderSheet()
    var mask = $('sheetMask')
    var sheet = $('resultSheet')
    mask.hidden = false
    sheet.hidden = false
    requestAnimationFrame(function () {
      mask.classList.add('sheet-mask--show')
      sheet.classList.add('sheet--show')
    })
    sheetOpen = true
  }

  function closeSheet() {
    var mask = $('sheetMask')
    var sheet = $('resultSheet')
    mask.classList.remove('sheet-mask--show')
    sheet.classList.remove('sheet--show')
    sheetOpen = false
    window.setTimeout(function () {
      if (!sheetOpen) {
        mask.hidden = true
        sheet.hidden = true
      }
    }, 220)
  }

  function teamRow(item, team) {
    var players = team === 'A' ? item.teamA : item.teamB
    var selected = item.winner === team
    var playersHtml = players.map(function (player) {
      return '<span class="result__player">' +
        '<span class="avatar avatar--sm" style="background:' + player.color + '">' + esc(player.initial) + '</span>' +
        esc(player.name) +
        '</span>'
    }).join('')
    var scoreHtml = pointsMode
      ? '<input class="result__score" type="number" inputmode="numeric" min="0" max="99" ' +
        'data-court="' + item.court + '" data-field="score' + team + '" ' +
        'value="' + (team === 'A' ? item.scoreA : item.scoreB) + '" placeholder="比分">'
      : ''
    return '<div class="result__team' + (selected ? ' is-selected' : '') + '" data-court="' + item.court + '" data-team="' + team + '">' +
      '<div class="result__players">' + playersHtml + scoreHtml + '</div>' +
      '<span class="result__check">✓</span>' +
      '</div>'
  }

  function renderSheet() {
    $('sheetBody').innerHTML = draft.map(function (item) {
      return '<div class="result" data-court="' + item.court + '">' +
        '<div class="result__head">' +
        '<span class="result__court">' + item.court + ' 号场</span>' +
        (item.winner
          ? '<span class="result__tip result__tip--ok">已选 ' + item.winner + ' 队获胜</span>'
          : '<span class="result__tip">请选择获胜方</span>') +
        '</div>' +
        teamRow(item, 'A') +
        teamRow(item, 'B') +
        '</div>'
    }).join('')
  }

  function pickWinner(courtNumber, team) {
    var current = null
    draft = draft.map(function (item) {
      if (item.court !== courtNumber) return item
      var next = {
        court: item.court,
        teamA: item.teamA,
        teamB: item.teamB,
        winner: team,
        scoreA: item.scoreA,
        scoreB: item.scoreB
      }
      if (pointsMode && next.scoreA === '' && next.scoreB === '') {
        next.scoreA = team === 'A' ? String(session.config.targetScore) : '0'
        next.scoreB = team === 'B' ? String(session.config.targetScore) : '0'
      }
      current = next
      return next
    })

    // 只更新对应卡片，避免整块重绘导致正在输入的内容或焦点丢失。
    var block = document.querySelector('.result[data-court="' + courtNumber + '"]')
    if (!block || !current) return
    PK.$$('.result__team', block).forEach(function (row) {
      row.classList.toggle('is-selected', row.getAttribute('data-team') === team)
    })
    var tip = block.querySelector('.result__tip')
    if (tip) {
      tip.textContent = '已选 ' + team + ' 队获胜'
      tip.classList.add('result__tip--ok')
    }
    if (pointsMode) {
      var scoreA = block.querySelector('input[data-field="scoreA"]')
      var scoreB = block.querySelector('input[data-field="scoreB"]')
      if (scoreA) scoreA.value = current.scoreA
      if (scoreB) scoreB.value = current.scoreB
    }
  }

  function confirmResult() {
    var results = draft.map(function (item) {
      return {
        court: item.court,
        winner: item.winner,
        scoreA: item.scoreA,
        scoreB: item.scoreB
      }
    })
    var updated
    try {
      updated = King.completeRound(session, results)
    } catch (error) {
      PK.confirm({
        title: '还差一点',
        message: (error.validation && error.validation.join('\n')) || error.message || '结果无效',
        confirmText: '知道了',
        cancelText: null
      })
      return
    }
    Store.saveSession(updated)
    closeSheet()
    render()
    window.scrollTo({ top: 0, behavior: 'smooth' })
    PK.toast('第 ' + (roundNumber - 1) + ' 轮完成')
  }

  function undoRound() {
    if (!session.rounds.length) return
    var number = session.rounds.length
    PK.confirm({
      title: '撤销第 ' + number + ' 轮？',
      message: '记错比分时可以回退，本轮比分和排名会一起回滚。',
      confirmText: '撤销',
      cancelText: '取消'
    }).then(function (ok) {
      if (!ok) return
      Store.saveSession(King.undoLastRound(session))
      render()
      PK.toast('已撤销第 ' + number + ' 轮')
    })
  }

  function finishGame() {
    PK.confirm({
      title: '结束本场比赛？',
      message: '已打 ' + session.rounds.length + ' 轮。结束后生成本场战报，并存进历史场次。',
      confirmText: '结束',
      cancelText: '取消'
    }).then(function (ok) {
      if (!ok) return
      var finished = King.finishSession(session)
      Store.addArchive(finished)
      Store.clearSession()
      PK.go('rank.html?archive=' + encodeURIComponent(finished.id))
    })
  }

  function bindEvents() {
    $('resultBtn').addEventListener('click', openSheet)
    $('sheetClose').addEventListener('click', closeSheet)
    $('sheetMask').addEventListener('click', closeSheet)
    $('confirmResult').addEventListener('click', confirmResult)
    $('undoBtn').addEventListener('click', undoRound)
    $('rankBtn').addEventListener('click', function () {
      PK.go('rank.html')
    })
    $('finishBtn').addEventListener('click', finishGame)
    $('sheetBody').addEventListener('click', function (event) {
      var row = event.target.closest('.result__team')
      if (!row) return
      pickWinner(Number(row.getAttribute('data-court')), row.getAttribute('data-team'))
    })
    $('sheetBody').addEventListener('input', function (event) {
      var input = event.target.closest('.result__score')
      if (!input) return
      var court = Number(input.getAttribute('data-court'))
      var field = input.getAttribute('data-field')
      draft = draft.map(function (item) {
        if (item.court !== court) return item
        var next = {
          court: item.court,
          teamA: item.teamA,
          teamB: item.teamB,
          winner: item.winner,
          scoreA: item.scoreA,
          scoreB: item.scoreB
        }
        next[field] = input.value
        return next
      })
    })
  }

  function init() {
    var demo = PK.applyDemo(PK.param('demo'))
    if (!render()) return
    bindEvents()
    if (demo === 'result') {
      window.setTimeout(openSheet, 350)
    }
  }

  init()
})()
