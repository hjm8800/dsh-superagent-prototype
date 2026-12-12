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

  function courtRule(courtNumber, courtCount, hasRest, mode) {
    if (courtNumber === 1) {
      if (courtCount > 1) {
        if (mode === 'classic') return '国王场：胜者留场，与 2 号场胜方拆对重组'
        return '国王场：擂主固定搭档守擂，2 号场胜方整对挑战'
      }
      if (hasRest) return '胜者守擂，排队最久的人上来挑战'
      return '胜者留场，与负方拆对重赛'
    }
    if (mode === 'ladder') {
      if (courtNumber === courtCount) return '最低场：负方进候选池，由候补池最前面的人补位'
      return '胜方升场 · 负方进候选池排队'
    }
    if (courtNumber === courtCount) {
      return hasRest ? '负方下场轮空，排队最久的人补位' : '负方留场，与上方下来的负方拆对重赛'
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
    var mode = session.config.mode || 'classic'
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
        '<div class="court__rule">' + esc(courtRule(court.court, courtCount, hasRest, mode)) + '</div>' +
        (last ? '<div class="court__last">上轮本站：' + esc(last.winnerNames) + ' 胜' + esc(last.scoreText) + '</div>' : '') +
        '</article>'
    }).join('')
  }

  function renderRest() {
    var players = roundView.restPlayers || []
    var card = $('restCard')
    var mode = session.config.mode || 'classic'
    if (!players.length) {
      card.hidden = true
      return
    }
    card.hidden = false
    $('restHead').textContent = mode === 'ladder' ? '💤 候补池排队' : '💤 本轮轮空排队'
    $('restNote').textContent = mode === 'ladder'
      ? '下一轮由候补池最前面的人补进最低场'
      : '下一轮由排队最久的人补上最低场'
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
    var left = (session.leftPlayers || []).length
    $('roundMeta').textContent = View.modeLabel(session.config.mode) + ' · ' + playing + ' 人上场 · ' +
      session.config.courts + ' 片场 · 已打 ' + session.rounds.length + ' 轮' +
      (rest ? ' · ' + rest + ' 人轮空' : '') +
      (left ? ' · ' + left + ' 人已离场' : '')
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
    $('sheetSub').textContent = pointsMode
      ? '直接填双方比分，自动判定胜负（目标 ' + session.config.targetScore + ' 分，可修改）'
      : '点选每片场地的获胜方'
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

  function judgeText(item) {
    if (!pointsMode) {
      return item.winner ? '已选 ' + item.winner + ' 队获胜' : '请选择获胜方'
    }
    var a = Number(item.scoreA)
    var b = Number(item.scoreB)
    var filled = String(item.scoreA).trim() !== '' && String(item.scoreB).trim() !== ''
    if (!filled || !isFinite(a) || !isFinite(b)) return '填比分，自动判定胜负'
    if (a === b) return '比分相同，请核对'
    return '按比分判定：' + (a > b ? 'A' : 'B') + ' 队胜'
  }

  /** 记比分模式下按输入框内容更新本场胜负提示（不重绘，避免输入丢焦点）。 */
  function updateJudge(courtNumber) {
    var block = document.querySelector('.result[data-court="' + courtNumber + '"]')
    if (!block) return
    var item = draft.filter(function (row) { return row.court === courtNumber })[0]
    if (!item) return
    var a = Number(item.scoreA)
    var b = Number(item.scoreB)
    var filled = String(item.scoreA).trim() !== '' && String(item.scoreB).trim() !== ''
    var winner = ''
    if (filled && isFinite(a) && isFinite(b) && a !== b) winner = a > b ? 'A' : 'B'
    PK.$$('.result__team', block).forEach(function (row) {
      row.classList.toggle('is-selected', winner !== '' && row.getAttribute('data-team') === winner)
    })
    var tip = block.querySelector('.result__tip')
    if (tip) {
      tip.textContent = judgeText(item)
      tip.classList.toggle('result__tip--ok', winner !== '')
    }
  }

  function renderSheet() {
    $('sheetBody').innerHTML = draft.map(function (item) {
      return '<div class="result" data-court="' + item.court + '">' +
        '<div class="result__head">' +
        '<span class="result__court">' + item.court + ' 号场</span>' +
        '<span class="result__tip' + (item.winner && !pointsMode ? ' result__tip--ok' : '') + '">' + esc(judgeText(item)) + '</span>' +
        '</div>' +
        teamRow(item, 'A') +
        teamRow(item, 'B') +
        '</div>'
    }).join('')
  }

  function pickWinner(courtNumber, team) {
    if (pointsMode) return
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
  }

  function confirmResult() {
    var results = draft.map(function (item) {
      var winner = item.winner
      if (pointsMode) {
        var a = Number(item.scoreA)
        var b = Number(item.scoreB)
        winner = a > b ? 'A' : (b > a ? 'B' : '')
      }
      return {
        court: item.court,
        winner: winner,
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

  var rosterOpen = false

  function rosterRowHtml(player, tag, lookup) {
    var meta = lookup[player.id] || { color: '#2E8B6E' }
    return '<div class="roster-row">' +
      '<div class="roster-row__main">' +
      '<span class="avatar avatar--sm" style="background:' + meta.color + '">' + esc(View.initialOf(player.name)) + '</span>' +
      '<span class="roster-row__name">' + esc(player.name) + '</span>' +
      '<span class="roster-row__tag">' + esc(tag) + '</span>' +
      '</div>' +
      '<button class="roster-row__remove" type="button" data-id="' + player.id + '">离场</button>' +
      '</div>'
  }

  function renderRoster() {
    var current = Store.loadSession()
    if (!current) return
    var assignment = King.getCurrentAssignment(current)
    var lookup = View.buildPlayerLookup(current)
    var byId = {}
    current.players.forEach(function (player) { byId[player.id] = player })

    function row(playerId, tag) {
      var player = byId[playerId]
      return player ? rosterRowHtml(player, tag, lookup) : ''
    }

    var courtsHtml = assignment.courts.map(function (court) {
      var rows = court.teamA.concat(court.teamB).map(function (playerId) {
        return row(playerId, court.court + ' 号场')
      }).join('')
      return '<div class="roster-group"><div class="roster-group__title">' + court.court + ' 号场</div>' + rows + '</div>'
    }).join('')

    var restHtml = assignment.restQueue.length
      ? '<div class="roster-group"><div class="roster-group__title">轮空 / 候补</div>' +
        assignment.restQueue.map(function (playerId) { return row(playerId, '排队中') }).join('') + '</div>'
      : ''

    var leftHtml = (current.leftPlayers || []).length
      ? '<div class="roster-group"><div class="roster-group__title">已离场</div>' +
        current.leftPlayers.map(function (player) {
          return '<div class="roster-row"><div class="roster-row__main">' +
            '<span class="avatar avatar--sm" style="background:#b8c0b9">' + esc(View.initialOf(player.name)) + '</span>' +
            '<span class="roster-row__name">' + esc(player.name) + '</span>' +
            '<span class="roster-row__tag">已离场</span></div></div>'
        }).join('') + '</div>'
      : ''

    $('rosterBody').innerHTML = courtsHtml + restHtml + leftHtml +
      '<p class="roster-note">开局时的球员固定，比赛中途可在下面加人；加的人会排到队尾，下一轮上场。</p>'
    $('rosterSub').textContent = current.players.length + ' 人 · ' + current.config.courts + ' 片场 · ' +
      View.modeLabel(current.config.mode) + ((current.leftPlayers || []).length ? ' · ' + current.leftPlayers.length + ' 人已离场' : '')
  }

  function openRoster() {
    renderRoster()
    var mask = $('rosterMask')
    var sheet = $('rosterSheet')
    mask.hidden = false
    sheet.hidden = false
    requestAnimationFrame(function () {
      mask.classList.add('sheet-mask--show')
      sheet.classList.add('sheet--show')
    })
    rosterOpen = true
  }

  function closeRoster() {
    var mask = $('rosterMask')
    var sheet = $('rosterSheet')
    mask.classList.remove('sheet-mask--show')
    sheet.classList.remove('sheet--show')
    rosterOpen = false
    window.setTimeout(function () {
      if (!rosterOpen) {
        mask.hidden = true
        sheet.hidden = true
      }
    }, 220)
  }

  function addRosterPlayer() {
    var current = Store.loadSession()
    if (!current) return
    var input = $('rosterInput')
    var name = input.value.trim()
    if (!name) {
      PK.toast('先输入球友名字')
      return
    }
    try {
      var updated = King.applyRosterChange(current, { kind: 'add', name: name })
      Store.saveSession(updated)
      input.value = ''
      render()
      renderRoster()
      PK.toast('「' + name + '」已加入，排到轮空队尾')
    } catch (error) {
      PK.confirm({
        title: '加不了',
        message: (error.validation && error.validation.join('\n')) || error.message || '加人失败',
        confirmText: '知道了',
        cancelText: null
      })
    }
  }

  function removeRosterPlayer(playerId) {
    var current = Store.loadSession()
    if (!current) return
    var player = current.players.filter(function (item) { return item.id === playerId })[0]
    if (!player) return
    var assignment = King.getCurrentAssignment(current)
    var onCourt = (assignment.courts || []).some(function (court) {
      return court.teamA.indexOf(playerId) >= 0 || court.teamB.indexOf(playerId) >= 0
    })
    var hasRest = (assignment.restQueue || []).length > 0
    var message = '如果本轮在场上，会由轮空队列里排队最久的人补位。'
    if (onCourt && !hasRest && current.players.length - 1 < current.config.courts * 4) {
      var remaining = current.players.length - 1
      message = '正好满场、又没人补位：离场后场地会自动减为 ' +
        Math.max(1, Math.min(current.config.courts, Math.floor(remaining / 4))) +
        ' 片，剩下 ' + remaining + ' 人重新排本轮。'
    }
    PK.confirm({
      title: '让「' + player.name + '」离场？',
      message: message,
      confirmText: '离场',
      cancelText: '取消'
    }).then(function (ok) {
      if (!ok) return
      try {
        var updated = King.applyRosterChange(Store.loadSession(), { kind: 'remove', playerId: playerId })
        Store.saveSession(updated)
        render()
        renderRoster()
        PK.toast(player.name + ' 已离场')
      } catch (error) {
        PK.confirm({
          title: '现在不能离场',
          message: (error.validation && error.validation.join('\n')) || error.message || '离场失败',
          confirmText: '知道了',
          cancelText: null
        })
      }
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
    $('rosterBtn').addEventListener('click', openRoster)
    $('rosterClose').addEventListener('click', closeRoster)
    $('rosterMask').addEventListener('click', closeRoster)
    $('rosterAddBtn').addEventListener('click', addRosterPlayer)
    $('rosterInput').addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault()
        addRosterPlayer()
      }
    })
    $('rosterBody').addEventListener('click', function (event) {
      var button = event.target.closest('.roster-row__remove')
      if (!button) return
      removeRosterPlayer(button.getAttribute('data-id'))
    })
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
      updateJudge(court)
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
