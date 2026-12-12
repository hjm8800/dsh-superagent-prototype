;(function () {
  'use strict'

  var King = window.King
  var Store = window.PKStore
  var View = window.PKView
  var PK = window.PK

  var MAX_COURTS = King.MAX_COURTS
  var MAX_PLAYERS = 24
  var WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  var BALL_HOLES = [
    'left:16px;top:18px',
    'left:44px;top:12px',
    'left:33px;top:40px',
    'left:14px;top:50px',
    'left:57px;top:52px',
    'left:50px;top:28px'
  ]

  var MODE_LABELS = {
    classic: '经典升降',
    king: '国王模式',
    ladder: '擂台模式'
  }
  var MODE_NOTES = {
    classic: '胜方升场、负方降场，每轮拆对重组',
    king: '1 号场擂主固定搭档守擂，2 号场胜方整对挑战，其余场拆对',
    ladder: '赢方升场、输方进候选池排队；1 号场擂主固定搭档，候补池补位'
  }
  var state = {
    players: [],
    courts: 2,
    mode: 'classic',
    scoreMode: 'winner',
    targetScore: 11
  }
  var lastRoster = []

  function $(id) {
    return document.getElementById(id)
  }

  function fitCourts(playerCount) {
    return Math.min(MAX_COURTS, Math.max(1, Math.floor(playerCount / 4)))
  }

  function renderMeta() {
    var rest = Math.max(0, state.players.length - state.courts * 4)
    $('metaPlayers').textContent = state.players.length
    $('metaCourts').textContent = state.courts
    $('metaRest').textContent = rest
    $('playersBadge').textContent = state.players.length + ' 人'
    $('courtsValue').textContent = state.courts
    $('courtsMinus').disabled = state.courts <= 1
    $('courtsPlus').disabled = state.courts >= MAX_COURTS
  }

  function renderPlayers() {
    var chips = state.players.map(function (name, index) {
      return '<span class="chip">' +
        '<span class="avatar avatar--sm" style="background:' + View.avatarFor(index) + '">' + PK.escape(View.initialOf(name)) + '</span>' +
        '<span class="chip__name">' + PK.escape(name) + '</span>' +
        '<button class="chip__x" type="button" data-name="' + PK.escape(name) + '" aria-label="移除球员">×</button>' +
        '</span>'
    }).join('')
    $('playerChips').innerHTML = chips
    $('playerChips').hidden = state.players.length === 0
    $('playersEmpty').hidden = state.players.length > 0
    $('clearPlayersBtn').hidden = state.players.length === 0
    $('loadRosterBtn').hidden = lastRoster.length === 0
    $('loadRosterBtn').textContent = '载入上次名单（' + lastRoster.length + ' 人）'
    $('addBtn').classList.toggle('is-active', $('nameInput').value.trim().length > 0)
  }

  function hintText() {
    var playing = state.courts * 4
    var rest = state.players.length - playing
    if (state.players.length < 4) {
      return '国王赛每片场地 4 人、双打配对，先凑齐 4 位球友'
    }
    if (state.players.length < playing) {
      return '人不够：' + state.courts + ' 片场需要 ' + playing + ' 人，当前只有 ' +
        state.players.length + ' 人；可以先减少场地或继续加人'
    }
    if (state.players.length % 2 === 1) {
      return '开局人数需为偶数：再添加 1 人或删掉 1 人（开赛后可以中途加人/减人）'
    }
    if (rest > 0) {
      return playing + ' 人上场，' + rest + ' 人排队轮空；每轮由最低场负方和排队最久的人互换'
    }
    return '人数刚好：' + playing + ' 人全部上场，没有人轮空'
  }

  function renderSettings() {
    $('settingHint').textContent = hintText()
    PK.$$('#scoreMode button').forEach(function (button) {
      button.classList.toggle('is-active', button.getAttribute('data-mode') === state.scoreMode)
    })
    PK.$$('#modeOptions button').forEach(function (button) {
      button.classList.toggle('is-active', button.getAttribute('data-mode') === state.mode)
    })
    $('modeNote').textContent = MODE_NOTES[state.mode] || MODE_NOTES.classic
    var presets = [7, 11, 15, 21]
    var isPreset = presets.indexOf(Number(state.targetScore)) >= 0
    PK.$$('#targetOptions button').forEach(function (button) {
      button.classList.toggle('is-active', Number(button.getAttribute('data-score')) === Number(state.targetScore))
    })
    var customWrap = $('targetCustomWrap')
    var customInput = $('targetCustom')
    customWrap.classList.toggle('is-active', !isPreset)
    if (!isPreset) customInput.value = state.targetScore
    else customInput.value = ''
    renderMeta()
  }

  function renderResume() {
    var session = Store.loadSession()
    var card = $('resumeCard')
    if (!session || session.status !== 'playing') {
      card.hidden = true
      return
    }
    card.hidden = false
    $('resumeSub').textContent = '第 ' + (session.rounds.length + 1) + ' 轮 · ' +
      session.players.length + ' 人 · ' + session.config.courts + ' 片场 · 已打 ' + session.rounds.length + ' 轮'
  }

  function renderArchive() {
    var archive = Store.loadArchive()
    var card = $('archiveCard')
    if (!archive.length) {
      card.hidden = true
      return
    }
    card.hidden = false
    $('archiveCount').textContent = '最近 ' + archive.length + ' 场'
    $('archiveList').innerHTML = archive.map(function (session) {
      var summary = King.summarizeSession(session)
      return '<div class="archive-row" data-id="' + PK.escape(session.id) + '">' +
        '<div>' +
        '<div class="archive-row__date">' + View.formatDate(session.endedAt || session.updatedAt || session.createdAt) + '</div>' +
        '<div class="archive-row__sub">' + summary.rounds + ' 轮 · ' + summary.playerCount + ' 人 · ' + summary.courts + ' 片场</div>' +
        '</div>' +
        '<div class="archive-row__winner">👑 ' + PK.escape(summary.champion) + '</div>' +
        '</div>'
    }).join('')
  }

  function renderAll() {
    renderMeta()
    renderPlayers()
    renderSettings()
    renderResume()
    renderArchive()
  }

  function pushPlayer(name) {
    state.players.push(name)
    renderAll()
  }

  function removePlayer(name) {
    state.players = state.players.filter(function (item) { return item !== name })
    renderAll()
  }

  function addPlayer() {
    var input = $('nameInput')
    var name = input.value.trim().slice(0, King.MAX_NAME_LENGTH)
    if (!name) {
      PK.toast('先输入球友名字')
      return
    }
    if (state.players.length >= MAX_PLAYERS) {
      PK.toast('单场最多 ' + MAX_PLAYERS + ' 人')
      return
    }
    if (state.players.indexOf(name) >= 0) {
      PK.toast('已经有「' + name + '」啦')
      return
    }
    input.value = ''
    pushPlayer(name)
    input.focus()
    renderPlayers()
  }

  function startGame() {
    var names = state.players.slice()
    var config = {
      courts: state.courts,
      mode: state.mode,
      scoreMode: state.scoreMode,
      targetScore: state.targetScore
    }
    var check = King.validateSetup(names, config)
    if (!check.ok) {
      PK.confirm({
        title: '还不能开始',
        message: check.errors.join('\n'),
        confirmText: '知道了',
        cancelText: null
      })
      return
    }

    function create() {
      var session = King.createSession({ players: names, config: config })
      Store.saveSession(session)
      Store.saveRoster(names)
      Store.saveSettings(config)
      PK.go('game.html')
    }

    var existing = Store.loadSession()
    if (existing && existing.status === 'playing') {
      PK.confirm({
        title: '已有一场没打完',
        message: '现在开始新比赛会覆盖上一场（已打 ' + existing.rounds.length + ' 轮）。确定要重新开局吗？',
        confirmText: '重新开局',
        cancelText: '取消'
      }).then(function (ok) {
        if (ok) create()
      })
      return
    }
    create()
  }

  function initBall() {
    var ball = $('heroBall')
    BALL_HOLES.forEach(function (style) {
      var hole = document.createElement('span')
      hole.className = 'hero__hole'
      hole.setAttribute('style', style)
      ball.appendChild(hole)
    })
  }

  function init() {
    PK.applyDemo(PK.param('demo'))
    var settings = Store.loadSettings()
    state.courts = Math.min(MAX_COURTS, Math.max(1, Number(settings.courts) || 2))
    state.mode = settings.mode || 'classic'
    state.scoreMode = settings.scoreMode
    state.targetScore = settings.targetScore

    lastRoster = Store.loadRoster()
    state.players = lastRoster.slice(0, MAX_PLAYERS)

    $('todayLabel').textContent = View.formatDate(Date.now()) + ' ' + WEEKDAYS[new Date().getDay()]
    initBall()
    renderAll()

    $('addForm').addEventListener('submit', function (event) {
      event.preventDefault()
      addPlayer()
    })
    $('nameInput').addEventListener('input', renderPlayers)
    $('playerChips').addEventListener('click', function (event) {
      var remove = event.target.closest('.chip__x')
      if (!remove) return
      removePlayer(remove.getAttribute('data-name'))
    })
    $('loadRosterBtn').addEventListener('click', function () {
      if (!lastRoster.length) return
      state.players = lastRoster.slice(0, MAX_PLAYERS)
      state.courts = fitCourts(state.players.length)
      renderAll()
      PK.toast('已载入上次名单')
    })
    $('clearPlayersBtn').addEventListener('click', function () {
      if (!state.players.length) return
      PK.confirm({
        title: '清空本场名单？',
        message: '只清空当前名单，上次名单仍可一键载入。',
        confirmText: '清空',
        cancelText: '取消'
      }).then(function (ok) {
        if (!ok) return
        state.players = []
        state.courts = 1
        renderAll()
      })
    })
    $('courtsMinus').addEventListener('click', function () {
      if (state.courts <= 1) return
      state.courts -= 1
      renderSettings()
    })
    $('courtsPlus').addEventListener('click', function () {
      if (state.courts >= MAX_COURTS) return
      state.courts += 1
      renderSettings()
    })
    $('scoreMode').addEventListener('click', function (event) {
      var mode = event.target.getAttribute('data-mode')
      if (!mode) return
      state.scoreMode = mode
      renderSettings()
    })
    $('modeOptions').addEventListener('click', function (event) {
      var button = event.target.closest('button[data-mode]')
      if (!button) return
      state.mode = button.getAttribute('data-mode')
      renderSettings()
    })
    $('targetOptions').addEventListener('click', function (event) {
      var score = Number(event.target.getAttribute('data-score'))
      if (!score) return
      state.targetScore = score
      renderSettings()
    })
    $('targetCustom').addEventListener('change', function () {
      var input = $('targetCustom')
      var value = Math.round(Number(input.value))
      if (!value || value < 1) {
        PK.toast('自定义分数填 1–99')
        input.value = state.targetScore
        return
      }
      state.targetScore = Math.min(99, Math.max(1, value))
      renderSettings()
    })
    $('startBtn').addEventListener('click', startGame)
    $('resumeCard').addEventListener('click', function () {
      PK.go('game.html')
    })
    $('archiveList').addEventListener('click', function (event) {
      var row = event.target.closest('.archive-row')
      if (!row) return
      PK.go('rank.html?archive=' + encodeURIComponent(row.getAttribute('data-id')))
    })
  }

  init()
})()
