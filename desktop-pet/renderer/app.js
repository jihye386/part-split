/*!
 * app.js — 픽셀펫챗 렌더러.
 * 투명 창 위에 픽셀 친구들을 그리고, 말풍선·리액션·방 연결을 담당한다.
 */
(function () {
  'use strict';

  var PP = window.PixelPets;
  var api = window.petAPI || null;
  var SCALE = 2.5;   // 32도트 × 2.5 = 80px — 작업표시줄 위에 아담하게

  var $ = function (sel) { return document.querySelector(sel); };

  var stage = $('#stage');
  var input = $('#input');
  var composer = $('#composer');
  var dock = $('#dock');
  var ctxMenu = $('#ctxMenu');
  var historyPanel = $('#historyPanel');
  var historyList = $('#historyList');
  var historyEmpty = $('#historyEmpty');
  var roomModal = $('#roomModal');
  var petModal = $('#petModal');
  var toastEl = $('#toast');

  var state = {
    me: { id: 'me', name: '지혜', species: 'cat' },
    mode: 'idle',            // idle | demo | host | guest
    roomCode: null,
    roster: [],
    messages: [],
    talkUntil: {},
    selected: 'me',
    online: false
  };

  var views = new Map();
  var net = null;
  var bot = null;
  var interactive = false;
  // 도크(입력창)는 평소에 숨겨 두고, 캐릭터 클릭·단축키로만 잠깐 연다.
  var dockPinned = false;

  /* ---------------- 작은 도구들 ---------------- */

  function uid() {
    return 'm' + Math.random().toString(36).slice(2, 9);
  }

  function toast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('on');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.classList.remove('on'); }, 2200);
  }

  function timeLabel(ts) {
    var d = new Date(ts);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
  }

  /* ---------------- 설정 ---------------- */

  function loadSettings(done) {
    if (api && api.getSettings) {
      api.getSettings().then(function (s) { done(s || {}); }).catch(function () { done({}); });
    } else {
      var raw = null;
      try { raw = JSON.parse(localStorage.getItem('pixelpet.settings') || '{}'); } catch (e) { raw = {}; }
      done(raw);
    }
  }

  function saveSettings(patch) {
    var payload = { name: state.me.name, species: state.me.species };
    Object.assign(payload, patch || {});
    if (api && api.saveSettings) api.saveSettings(payload);
    try { localStorage.setItem('pixelpet.settings', JSON.stringify(payload)); } catch (e) {}
  }

  /* ---------------- 캐릭터 무대 ---------------- */

  function ensureView(profile) {
    var v = views.get(profile.id);
    if (v) {
      v.profile.name = profile.name;
      if (v.profile.species !== profile.species) {
        v.profile.species = profile.species;
        drawView(v, performance.now());
      }
      v.nameEl.textContent = profile.name;
      return v;
    }

    var el = document.createElement('div');
    el.className = 'pet' + (profile.id === 'me' ? ' is-me' : '');
    el.dataset.interactive = '';
    el.dataset.petId = profile.id;

    var bubble = document.createElement('div');
    bubble.className = 'bubble';
    var spark = document.createElement('span');
    spark.className = 'spark';
    spark.textContent = '✨';
    var btext = document.createElement('span');
    btext.className = 'bubble-text';
    bubble.appendChild(spark);
    bubble.appendChild(btext);

    var shadow = document.createElement('div');
    shadow.className = 'pet-shadow';

    var canvas = document.createElement('canvas');
    canvas.width = PP.W * SCALE;
    canvas.height = PP.H * SCALE;
    canvas.setAttribute('aria-hidden', 'true');

    var nameEl = document.createElement('div');
    nameEl.className = 'name';
    nameEl.textContent = profile.name;

    el.appendChild(bubble);
    el.appendChild(shadow);
    el.appendChild(canvas);
    el.appendChild(nameEl);

    el.addEventListener('click', function () {
      selectPet(profile.id);
      openDock(true);
    });
    // 우클릭으로 메뉴(말 걸기·캐릭터·기록·방)를 연다.
    el.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      selectPet(profile.id);
      openCtxMenu(e.clientX, e.clientY);
    });

    stage.appendChild(el);

    var view = {
      id: profile.id,
      profile: { id: profile.id, name: profile.name, species: profile.species },
      el: el, canvas: canvas, ctx: canvas.getContext('2d'),
      bubble: bubble, bubbleText: btext, nameEl: nameEl,
      bubbleTimer: null,
      anim: {
        phase: Math.random() * 40,
        nextBlink: performance.now() + 1200 + Math.random() * 3000,
        blinkUntil: 0, happyUntil: 0, waveUntil: 0,
        nextWalk: performance.now() + 6000 + Math.random() * 9000,
        walkUntil: 0
      }
    };
    views.set(profile.id, view);
    layoutPets();
    drawView(view, performance.now());
    return view;
  }

  function removeView(id) {
    var v = views.get(id);
    if (!v) return;
    clearTimeout(v.bubbleTimer);
    v.el.remove();
    views.delete(id);
    layoutPets();
  }

  // 무대 전체 폭(작업표시줄 100%)에 캐릭터를 고르게 앉히고, 좌우 4~96%를 걸어다닐 수 있게 한다.
  function stageLimits() {
    var W = stage.clientWidth || window.innerWidth;
    return { W: W, lo: Math.round(W * 0.04 + 44), hi: Math.round(W * 0.96 - 44), mid: W / 2 };
  }

  function layoutPets() {
    var pets = Array.prototype.slice.call(stage.children);
    var n = pets.length;
    if (!n) return;
    var lim = stageLimits();
    var gap = n > 1 ? Math.min(760, (lim.hi - lim.lo) / (n - 1)) : 0;
    pets.forEach(function (el, i) {
      var v = views.get(el.dataset.petId);
      var home = Math.round(lim.mid + (i - (n - 1) / 2) * gap);
      home = Math.max(lim.lo, Math.min(lim.hi, home));
      if (v) {
        // 배치가 바뀌면(창 크기·인원 변화) 새 자리로 정리하고 걷던 것은 멈춘다.
        v.homeX = home;
        v.posX = home;
        v.targetX = home;
        v.anim.walkUntil = 0;
        v.el.classList.remove('face-left');
        clampBubble(v);
      }
      el.style.setProperty('--x', home + 'px');
    });
  }

  // 말풍선이 창 밖으로 넘치면 안쪽으로 살짝 밀어 준다 (꼬리는 캐릭터를 계속 가리킴).
  function clampBubble(v) {
    var vw = window.innerWidth;
    var pr = v.el.getBoundingClientRect();
    var bw = v.bubble.offsetWidth || 0;
    var center = pr.left + pr.width / 2;
    var dx = 0;
    if (center - bw / 2 < 6) dx = 6 - (center - bw / 2);
    else if (center + bw / 2 > vw - 6) dx = (vw - 6) - (center + bw / 2);
    v.bubble.style.setProperty('--shift', Math.round(dx) + 'px');
  }

  function startWalk(v, now) {
    var a = v.anim;
    var lim = stageLimits();
    var home = v.homeX == null ? lim.mid : v.homeX;
    var reach = 120 + Math.random() * 300;
    var target = home + (Math.random() < 0.5 ? -reach : reach);
    if (Math.random() < 0.32) target = home + (Math.random() * 2 - 1) * 80;
    target = Math.max(lim.lo, Math.min(lim.hi, target));
    var dist = Math.abs(target - v.posX);
    if (dist < 24) {
      a.nextWalk = now + 9000 + Math.random() * 12000;
      return;
    }
    v.targetX = target;
    a.walkUntil = now + Math.max(1800, (dist / 42) * 1000);
    a.nextWalk = a.walkUntil + 15000 + Math.random() * 22000;
  }

  function selectPet(id) {
    state.selected = id;
    views.forEach(function (v, key) {
      v.el.classList.toggle('selected', key === id);
    });
  }

  function drawView(v, now) {
    var a = v.anim;
    if (now > a.nextBlink) {
      a.blinkUntil = now + 150;
      a.nextBlink = now + 2600 + Math.random() * 3400;
    }
    var blink = now < a.blinkUntil;
    var talking = (state.talkUntil[v.id] || 0) > now;
    var talk = talking && Math.floor(now / 130) % 2 === 0;
    var happy = (a.happyUntil || 0) > now;
    var wave = (a.waveUntil || 0) > now;
    var earTwitch = Math.floor(now / 2100 + a.phase) % 9 === 0;
    var bob = Math.floor(now / 640 + a.phase) % 2 === 0 ? 0 : 1;

    // 가끔 작업표시줄 위를 좌우로 걸어 다닌다 (무대 4%~96%).
    if (now > a.nextWalk && !talking && now >= a.walkUntil) startWalk(v, now);
    var walking = now < a.walkUntil;
    var step = 0;
    var dt = Math.min(60, now - (a.lastFrame || now));
    if (walking) {
      var dx = v.targetX - v.posX;
      if (Math.abs(dx) < 1.5) {
        v.posX = v.targetX;
        a.walkUntil = 0;
        walking = false;
      } else {
        var dir = dx > 0 ? 1 : -1;
        v.posX += dir * Math.min(Math.abs(dx), 42 * dt / 1000);
        v.el.style.setProperty('--x', v.posX.toFixed(1) + 'px');
        if (v.bubble.classList.contains('on')) clampBubble(v);
        v.el.classList.toggle('face-left', dir < 0);
        var phase = Math.floor(now / 200) % 4;
        step = phase === 0 ? 1 : phase === 2 ? 2 : 0;
      }
    } else {
      v.el.classList.remove('face-left');
    }
    a.lastFrame = now;

    var ctx = v.ctx;
    ctx.clearRect(0, 0, PP.W * SCALE, PP.H * SCALE);
    ctx.save();
    ctx.translate(0, -Math.round(bob * SCALE * 0.6));
    PP.paint(ctx, v.profile.species, { scale: SCALE, blink: blink, talk: talk, happy: happy, wave: wave, earTwitch: earTwitch, step: step });
    ctx.restore();
  }

  var lastDraw = 0;
  function loop(now) {
    if (now - lastDraw > 40) {
      lastDraw = now;
      views.forEach(function (v) { drawView(v, now); });
    }
    requestAnimationFrame(loop);
  }

  /* ---------------- 말풍선 / 이펙트 ---------------- */

  function showBubble(id, text, opts) {
    opts = opts || {};
    var v = views.get(id);
    if (!v) return;

    v.bubble.style.setProperty('--shift', '0px');
    v.bubbleText.textContent = text;
    v.bubble.classList.toggle('emoji', !!opts.emoji);
    v.bubble.classList.toggle('dense', !opts.emoji && text.length > 60);
    v.bubble.classList.toggle('from-other', !!opts.other);
    v.bubble.classList.add('on');
    // 팝·반짝임을 메시지마다 다시 처음부터 재생한다.
    v.bubble.classList.remove('pop', 'shine');
    void v.bubble.offsetWidth;
    v.bubble.classList.add('pop', 'shine');
    clampBubble(v);

    state.talkUntil[id] = performance.now() + (opts.emoji ? 500 : Math.min(2600, 700 + text.length * 55));

    clearTimeout(v.bubbleTimer);
    var dur = opts.emoji ? 2600 : Math.min(9500, Math.max(3400, 1600 + text.length * 95));
    v.bubbleTimer = setTimeout(function () { v.bubble.classList.remove('on'); }, dur);
  }

  var PIXEL_SHAPES = {
    heart: ['.XX...XX.', 'XXXX.XXXX', 'XXXXXXXXX', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '...XXX...', '....X....'],
    star: ['....X....', '...XXX...', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '..XX.XX..', '.X.....X.'],
    bang: ['.XXX.', '.XXX.', '.XXX.', '.XXX.', '.XXX.', '.....', '.XXX.'],
    note: ['...XXX...', '...X.X...', '...X.....', '...X.....', '..XX.....', '.XXX.....']
  };

  function pixelSvg(kind, color) {
    var shape = PIXEL_SHAPES[kind] || PIXEL_SHAPES.heart;
    var rects = '';
    for (var y = 0; y < shape.length; y++) {
      for (var x = 0; x < shape[y].length; x++) {
        if (shape[y][x] === 'X') rects += '<rect x="' + x + '" y="' + y + '" width="1" height="1"/>';
      }
    }
    return '<svg viewBox="0 0 9 8" width="20" height="18" fill="' + color + '" aria-hidden="true">' + rects + '</svg>';
  }

  function effectFor(emoji, seed) {
    if (emoji === '❤️' || emoji === '💖') return { kind: 'heart', color: '#F2607A', count: 3 };
    if (emoji === '⭐' || emoji === '✨') return { kind: 'star', color: '#F7C948', count: 3 };
    if (emoji === '❗' || emoji === '🙋') return { kind: 'bang', color: '#F08A2E', count: 2 };
    if (emoji === '☕') return { kind: 'note', color: '#7A5C46', count: 2 };
    var palette = ['#F2607A', '#F7C948', '#7FC8A9', '#9BB7F0'];
    return { kind: (seed || 0) % 2 ? 'star' : 'heart', color: palette[(seed || 0) % palette.length], count: 3 };
  }

  function spawnFx(id, emoji) {
    var v = views.get(id);
    if (!v) return;
    var spec = effectFor(emoji, Math.floor(Math.random() * 4));
    for (var i = 0; i < spec.count; i++) {
      var span = document.createElement('span');
      span.className = 'fx';
      span.innerHTML = pixelSvg(spec.kind, spec.color);
      span.style.left = (44 + Math.random() * 30) + '%';
      span.style.bottom = (72 + Math.random() * 14) + 'px';
      span.style.setProperty('--dx', (Math.random() * 34 - 17) + 'px');
      span.style.animationDelay = (i * 90) + 'ms';
      v.el.appendChild(span);
      (function (node) {
        setTimeout(function () { node.remove(); }, 1500);
      })(span);
    }
  }

  function jump(id) {
    var v = views.get(id);
    if (!v) return;
    v.el.classList.remove('jump', 'nudge');
    void v.el.offsetWidth;
    v.el.classList.add('jump');
    setTimeout(function () { v.el.classList.remove('jump'); }, 700);
  }

  // 새 메시지를 받으면 캐릭터만 살짝 들썩인다(창 테두리가 아니라 캐릭터 안에서만).
  function nudge(id) {
    var v = views.get(id);
    if (!v) return;
    v.el.classList.remove('jump', 'nudge');
    void v.el.offsetWidth;
    v.el.classList.add('nudge');
    setTimeout(function () { v.el.classList.remove('nudge'); }, 560);
  }

  /* ---------------- 대화 ---------------- */

  function findProfile(id) {
    if (id === 'me') return state.me;
    for (var i = 0; i < state.roster.length; i++) {
      if (state.roster[i].id === id) return state.roster[i];
    }
    return { id: id, name: '친구', species: 'cat' };
  }

  function addMessage(msg, mine) {
    state.messages.push({
      id: msg.id || uid(),
      from: msg.from,
      name: msg.name || findProfile(msg.from).name,
      text: msg.text,
      emoji: !!msg.emoji,
      ts: msg.ts || Date.now(),
      mine: !!mine
    });
    if (state.messages.length > 200) state.messages.shift();
    renderHistory();
  }

  function renderHistory() {
    historyList.innerHTML = '';
    historyEmpty.hidden = state.messages.length > 0;
    state.messages.slice(-90).forEach(function (m) {
      var li = document.createElement('li');
      if (m.mine) li.className = 'mine';
      var who = document.createElement('span');
      who.className = 'who';
      who.textContent = m.mine ? '나' : m.name;
      var what = document.createElement('span');
      what.className = 'what';
      what.textContent = m.emoji ? m.text : m.text;
      var when = document.createElement('span');
      when.className = 'when';
      when.textContent = timeLabel(m.ts);
      li.appendChild(who);
      li.appendChild(what);
      li.appendChild(when);
      li.addEventListener('click', function () { showBubble(m.from === 'me' ? 'me' : m.from, m.text, { emoji: m.emoji, other: !m.mine }); });
      historyList.appendChild(li);
    });
    historyList.scrollTop = historyList.scrollHeight;
  }

  function receive(msg, mine) {
    if (!views.has(msg.from)) {
      var p = findProfile(msg.from);
      ensureView(p);
    }
    addMessage(msg, mine);
    showBubble(msg.from, msg.text, { other: !mine });
    if (!mine) {
      nudge(msg.from);
      if (api && api.incoming) api.incoming();
    }
  }

  function sendText(text) {
    text = String(text || '').trim().slice(0, 120);
    if (!text) return;

    var msg = { id: uid(), from: 'me', name: state.me.name, species: state.me.species, text: text, ts: Date.now() };
    receive(msg, true);
    jump('me');

    if ((state.mode === 'host' || state.mode === 'guest') && net) net.send(text);
    if (state.mode === 'demo' && bot) bot.reply(text);

    input.value = '';
    // 전송하면 입력 도크를 다시 숨겨 캐릭터만 남긴다.
    closeDock();
  }

  function reactWith(emoji) {
    var msg = { id: uid(), from: 'me', name: state.me.name, text: emoji, emoji: true, ts: Date.now() };
    addMessage(msg, true);
    showBubble('me', emoji, { emoji: true });
    jump('me');
    spawnFx('me', emoji);
    var v = views.get('me');
    if (v) {
      v.anim.happyUntil = performance.now() + 1400;
      if (emoji === '👋' || emoji === '🙋') v.anim.waveUntil = performance.now() + 1600;
    }
    if ((state.mode === 'host' || state.mode === 'guest') && net) net.sendReact(emoji);
    if (state.mode === 'demo' && bot && Math.random() < 0.55) {
      setTimeout(function () {
        if (!bot || state.mode !== 'demo') return;
        reactFrom({ from: bot.profile.id, name: bot.profile.name, species: bot.profile.species, emoji: ['😊', '👏', '❤️'][Math.floor(Math.random() * 3)] });
      }, 900 + Math.random() * 1200);
    }
  }

  function reactFrom(react) {
    if (!views.has(react.from)) ensureView(findProfile(react.from));
    addMessage({ id: uid(), from: react.from, name: react.name, text: react.emoji, emoji: true, ts: react.ts || Date.now() }, false);
    showBubble(react.from, react.emoji, { emoji: true, other: true });
    jump(react.from);
    spawnFx(react.from, react.emoji);
    var v = views.get(react.from);
    if (v) v.anim.happyUntil = performance.now() + 1400;
    if (api && api.incoming) api.incoming();
  }

  /* ---------------- 방 / 모드 ---------------- */

  function setRoomChip() {
    var dot = $('#roomDot');
    var label = $('#roomLabel');
    dot.className = 'dot';
    if (state.mode === 'host' || state.mode === 'guest') {
      if (state.online) dot.classList.add('on');
      label.textContent = (state.mode === 'host' ? '방 ' : '참가 ') + (state.roomCode || '----');
    } else if (state.mode === 'demo') {
      dot.classList.add('demo');
      label.textContent = '혼자 데모';
    } else {
      label.textContent = '혼자';
    }
  }

  function teardownNet() {
    if (bot) { bot.stop(); bot = null; }
    if (net) { net.leave(); net = null; }
    state.roster = [];
    state.online = false;
    Array.from(views.keys()).forEach(function (id) { if (id !== 'me') removeView(id); });
  }

  function startDemo() {
    teardownNet();
    state.mode = 'demo';
    state.roomCode = null;
    bot = new window.DemoBot({
      onMsg: function (m) { receive(m, false); },
      onReact: function (r) { reactFrom(r); }
    });
    var bp = bot.profile;
    ensureView({ id: bp.id, name: bp.name, species: bp.species });
    state.roster.push({ id: bp.id, name: bp.name, species: bp.species });
    bot.start();
    setRoomChip();
    renderRosterUI();
    toast('혼자 데모 — 몽글이가 인사할 거예요');
  }

  function profile() {
    return { name: state.me.name, species: state.me.species };
  }

  function handleNet(ev) {
    if (!ev) return;
    if (ev.type === 'status') {
      $('#netStatus').textContent = ev.text;
      state.online = ev.state === 'online';
      if (ev.state === 'offline' || ev.state === 'error') toast(ev.text);
      if (ev.state === 'online' && state.mode === 'guest') {
        setTimeout(function () { openModal(roomModal, false); }, 900);
      }
      setRoomChip();
      return;
    }
    if (ev.type === 'code') {
      state.roomCode = ev.code;
      setRoomChip();
      renderRoomUI();
      return;
    }
    if (ev.type === 'roster') {
      state.roster = (ev.roster || []).map(function (p) { return { id: p.id, name: p.name, species: p.species }; });
      state.roster.forEach(function (p) { ensureView(p); });
      Array.from(views.keys()).forEach(function (id) {
        if (id === 'me') return;
        if (!state.roster.some(function (p) { return p.id === id; })) removeView(id);
      });
      renderRosterUI();
      renderRoomUI();
      return;
    }
    if (ev.type === 'msg') { receive(ev.msg, false); return; }
    if (ev.type === 'react') { reactFrom(ev.react); return; }
    if (ev.type === 'system') { toast(ev.text); return; }
  }

  function startHost() {
    teardownNet();
    state.mode = 'host';
    net = new window.RoomNet({ on: handleNet });
    net.create(profile());
    setRoomChip();
    renderRoomUI();
    toast('방 코드를 만들어 친구에게 알려 주세요');
  }

  function startJoin(code) {
    teardownNet();
    state.mode = 'guest';
    state.roomCode = code;
    net = new window.RoomNet({ on: handleNet });
    net.join(code, profile());
    setRoomChip();
    renderRoomUI();
  }

  function leaveRoom() {
    teardownNet();
    state.mode = 'idle';
    state.roomCode = null;
    setRoomChip();
    renderRoomUI();
    startDemo();
  }

  /* ---------------- 화면 그리기 ---------------- */

  function renderRoomUI() {
    var live = $('#roomLive');
    var setup = $('#roomSetup');
    var inRoom = state.mode === 'host' || state.mode === 'guest';
    live.hidden = !inRoom;
    setup.hidden = inRoom;
    if (inRoom) {
      $('#roomCodeBig').textContent = state.roomCode || '------';
    }
    renderRosterUI();
  }

  function renderRosterUI() {
    var roster = $('#roster');
    if (!roster) return;
    roster.innerHTML = '';
    var all = [{ id: 'me', name: state.me.name, species: state.me.species }].concat(state.roster);
    all.forEach(function (p) {
      var li = document.createElement('li');
      var c = document.createElement('canvas');
      c.width = PP.W * 2;
      c.height = PP.H * 2;
      PP.paint(c.getContext('2d'), p.species, { scale: 2 });
      li.appendChild(c);
      li.appendChild(document.createTextNode(p.name));
      roster.appendChild(li);
    });
  }

  function openHistory(open) {
    historyPanel.classList.toggle('open', open);
    historyPanel.setAttribute('aria-hidden', open ? 'false' : 'true');
    $('#btnHistory').dataset.on = open ? '1' : '';
    syncDock();
  }

  function openModal(el, open) {
    el.classList.toggle('open', open);
    el.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (!open) {
      el.querySelectorAll('input').forEach(function (i) { i.blur(); });
    }
    syncDock();
  }

  /* ---------------- 입력 도크 열기/숨기기 ----------------
     기본은 숨김(캐릭터만 보임). 캐릭터 클릭·단축키·트레이 메뉴로만 열리고,
     전송·Esc·바깥 클릭·창 포커스 상실 때 다시 숨긴다.
     단, 캐릭터/기록/방 패널을 열어 둔 동안에는 계속 떠 있다. */

  function anyPanelOpen() {
    return historyPanel.classList.contains('open')
      || roomModal.classList.contains('open')
      || petModal.classList.contains('open');
  }

  function syncDock() {
    var open = dockPinned || anyPanelOpen();
    dock.classList.toggle('open', open);
    document.body.classList.toggle('dock-open', open);
    dock.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (!open && document.activeElement === input) input.blur();
  }

  function openDock(focus) {
    dockPinned = true;
    syncDock();
    if (focus !== false) {
      if (api && api.focusWindow) api.focusWindow();
      focusInput();
    }
  }

  function closeDock(opts) {
    opts = opts || {};
    dockPinned = false;
    syncDock();
    if (!opts.silent && api && api.blurWindow) api.blurWindow();
  }

  // 패널을 열 때는 도크를 "고정"하지 않는다 → 패널을 닫으면 같이 숨는다.
  function openPanel(kind) {
    closeCtxMenu();
    dockPinned = false;
    if (kind === 'pets') { openModal(petModal, true); buildPetGrid(); }
    else if (kind === 'room') { openModal(roomModal, true); renderRoomUI(); }
    else if (kind === 'history') { openHistory(true); }
    syncDock();
  }

  function openCtxMenu(x, y) {
    refreshMonitorLabel();
    ctxMenu.classList.add('open');
    ctxMenu.setAttribute('aria-hidden', 'false');
    var w = ctxMenu.offsetWidth || 140;
    var h = ctxMenu.offsetHeight || 130;
    var left = Math.max(6, Math.min(x, window.innerWidth - w - 6));
    var top = Math.max(6, Math.min(y, window.innerHeight - h - 6));
    ctxMenu.style.left = Math.round(left) + 'px';
    ctxMenu.style.top = Math.round(top) + 'px';
  }

  function closeCtxMenu() {
    ctxMenu.classList.remove('open');
    ctxMenu.setAttribute('aria-hidden', 'true');
  }

  function focusInput() {
    input.focus();
    input.select();
    var dock = $('#dock');
    dock.classList.remove('pulse');
    void dock.offsetWidth;
    dock.classList.add('pulse');
  }

  /* ---------------- 모니터 이동 (듀얼 모니터) ---------------- */

  function refreshMonitorLabel() {
    var btn = $('#ctxMonitor');
    if (!btn) return;
    if (!api || !api.getDisplays) { btn.textContent = '🖥️ 다른 모니터로 옮기기'; return; }
    Promise.resolve(api.getDisplays()).then(function (info) {
      if (!info) return;
      if (!info.canMove) { btn.textContent = '🖥️ 모니터 1개 (옮길 곳 없음)'; return; }
      var next = info.next || info.current;
      btn.textContent = '🖥️ 모니터 ' + (next ? next.index : 1) + '로 옮기기';
    }).catch(function () {});
  }

  function moveToNextMonitor() {
    if (!api || !api.cycleDisplay) { toast('앱에서만 모니터를 옮길 수 있어요'); return; }
    Promise.resolve(api.cycleDisplay()).then(function (res) {
      if (!res) { toast('모니터 정보를 읽지 못했어요'); return; }
      if (!res.ok || res.count < 2) { toast('모니터가 1개뿐이라 옮길 곳이 없어요'); return; }
      if (res.display) toast('🖥️ ' + res.display.label + ' 화면으로 옮겼어요');
    }).catch(function () { toast('모니터를 옮기지 못했어요'); });
  }

  function changeSpecies(key) {
    state.me.species = key;
    var v = views.get('me');
    if (v) {
      v.profile.species = key;
      drawView(v, performance.now());
    }
    saveSettings({ species: key });
    buildPetGrid();
    renderRosterUI();
    toast(PP.SPECIES[key].emoji + ' ' + PP.SPECIES[key].name + '(으)로 변신!');
  }

  function changeName(name) {
    name = String(name || '').trim().slice(0, 12);
    if (!name) return;
    state.me.name = name;
    var v = views.get('me');
    if (v) { v.profile.name = name; ensureView({ id: 'me', name: name, species: state.me.species }); }
    saveSettings({ name: name });
    $('#nameInput').value = name;
    $('#petNameInput').value = name;
    if (net) net.me = profile();
    renderRosterUI();
  }

  function buildPetGrid() {
    var grid = $('#petGrid');
    grid.innerHTML = '';
    PP.list().forEach(function (pet) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pet-option' + (pet.key === state.me.species ? ' picked' : '');
      var c = document.createElement('canvas');
      c.width = PP.W * 2;
      c.height = PP.H * 2;
      PP.paint(c.getContext('2d'), pet.key, { scale: 2 });      btn.appendChild(c);
      btn.appendChild(document.createTextNode(pet.emoji + ' ' + pet.name));
      btn.addEventListener('click', function () { changeSpecies(pet.key); });
      grid.appendChild(btn);
    });
  }

  /* ---------------- 이벤트 연결 ---------------- */

  composer.addEventListener('submit', function (e) {
    e.preventDefault();
    sendText(input.value);
  });

  $('#reactions').addEventListener('click', function (e) {
    var btn = e.target.closest('.react-btn');
    if (!btn) return;
    reactWith(btn.dataset.react);
  });

  $('#btnHistory').addEventListener('click', function () {
    if (historyPanel.classList.contains('open')) openHistory(false);
    else openPanel('history');
  });
  $('#historyClose').addEventListener('click', function () { openHistory(false); });

  $('#btnRoom').addEventListener('click', function () { openPanel('room'); });
  $('#roomClose').addEventListener('click', function () { openModal(roomModal, false); });
  $('#roomModal').addEventListener('click', function (e) {
    if (e.target === roomModal) openModal(roomModal, false);
  });
  $('#roomChip').addEventListener('click', function () { openPanel('room'); });

  $('#btnPets').addEventListener('click', function () { openPanel('pets'); });
  $('#petClose').addEventListener('click', function () { openModal(petModal, false); });
  $('#petModal').addEventListener('click', function (e) {
    if (e.target === petModal) openModal(petModal, false);
  });

  ctxMenu.addEventListener('click', function (e) {
    var btn = e.target.closest('.ctx-item');
    if (!btn) return;
    var act = btn.dataset.act;
    closeCtxMenu();
    if (act === 'input') openDock(true);
    else if (act === 'pets') openPanel('pets');
    else if (act === 'room') openPanel('room');
    else if (act === 'history') openPanel('history');
    else if (act === 'monitor') moveToNextMonitor();
  });

  $('#createRoom').addEventListener('click', function () {
    var n = $('#nameInput').value;
    if (n.trim()) changeName(n);
    startHost();
    openModal(roomModal, true);
    renderRoomUI();
  });

  $('#joinRoom').addEventListener('click', function () {
    var code = ($('#codeInput').value || '').replace(/\D/g, '').slice(0, 6);
    if (code.length !== 6) { toast('6자리 코드를 넣어 주세요'); $('#codeInput').focus(); return; }
    var n = $('#nameInput').value;
    if (n.trim()) changeName(n);
    startJoin(code);
    openModal(roomModal, true);
    renderRoomUI();
  });

  $('#demoMode').addEventListener('click', function () {
    var n = $('#nameInput').value;
    if (n.trim()) changeName(n);
    startDemo();
    openModal(roomModal, false);
  });

  $('#leaveRoom').addEventListener('click', function () {
    leaveRoom();
    openModal(roomModal, false);
    toast('방에서 나왔어요 — 혼자 데모로 계속 놀아요');
  });

  $('#copyCode').addEventListener('click', function () {
    if (!state.roomCode) return;
    copyText(state.roomCode);
    toast('코드 ' + state.roomCode + ' 복사했어요');
  });

  $('#nameInput').addEventListener('change', function (e) { changeName(e.target.value); });
  $('#petNameInput').addEventListener('change', function (e) { changeName(e.target.value); });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (ctxMenu.classList.contains('open')) return closeCtxMenu();
      if (roomModal.classList.contains('open')) return openModal(roomModal, false);
      if (petModal.classList.contains('open')) return openModal(petModal, false);
      if (historyPanel.classList.contains('open')) return openHistory(false);
      if (dock.classList.contains('open')) return closeDock();
      input.blur();
      if (api && api.hide) api.hide();
    }
    if (e.key === ' ' && e.ctrlKey && e.shiftKey) {
      e.preventDefault();
      openDock(true);
    }
    if (e.key === '/' && document.activeElement !== input && !document.querySelector('.modal.open')) {
      e.preventDefault();
      openDock(true);
    }
  });

  // 바깥을 누르면 열려 있던 입력 도크·메뉴를 닫는다 (패널은 각자의 닫기 버튼/Esc).
  document.addEventListener('mousedown', function (e) {
    var t = e.target;
    if (ctxMenu.classList.contains('open') && !t.closest('#ctxMenu')) closeCtxMenu();
    if (!t.closest('#dock') && !t.closest('.pet') && !t.closest('.panel') && !t.closest('.modal')) {
      if (dockPinned && !anyPanelOpen()) closeDock();
    }
  });

  /* ---------------- 클릭 통과 (Electron) ---------------- */

  function setInteractive(next) {
    if (!api || !api.setInteractive) return;
    if (next === interactive) return;
    interactive = next;
    api.setInteractive(next);
  }

  document.addEventListener('mousemove', function (e) {
    if (!api || !api.setInteractive) return;
    var el = document.elementFromPoint(e.clientX, e.clientY);
    var on = false;
    while (el) {
      if (el.dataset && el.dataset.interactive !== undefined) { on = true; break; }
      el = el.parentElement;
    }
    if (document.querySelector('.modal.open')) on = true;
    setInteractive(on);
  });

  document.addEventListener('mouseout', function (e) {
    if (!e.relatedTarget && !e.toElement) setInteractive(false);
  });
  window.addEventListener('blur', function () { setInteractive(false); });
  window.addEventListener('resize', function () { layoutPets(); });

  /* ---------------- 시작 ---------------- */

  function init() {
    if (api) document.body.classList.add('is-electron');

    loadSettings(function (s) {
      if (s && s.species && PP.SPECIES[s.species]) state.me.species = s.species;
      if (s && s.name) state.me.name = s.name;
      $('#nameInput').value = state.me.name;
      $('#petNameInput').value = state.me.name;

      ensureView({ id: 'me', name: state.me.name, species: state.me.species });
      selectPet('me');
      buildPetGrid();
      renderHistory();
      startDemo();
      setRoomChip();
      syncDock();
      requestAnimationFrame(loop);

      setTimeout(function () {
        $('#hint').classList.add('gone');
      }, 9000);
    });

    if (api) {
      api.onFocusInput(function () { openDock(true); });
      api.onShowRoom(function () { openPanel('room'); });
      api.onShowPets(function () { openPanel('pets'); });
      if (api.onWindowBlur) {
        api.onWindowBlur(function () {
          closeCtxMenu();
          closeDock({ silent: true });
        });
      }
      api.setInteractive(false);
    }
  }

  window.addEventListener('beforeunload', function () {
    if (net) net.leave();
    if (bot) bot.stop();
  });

  init();
})();
