/*!
 * net.js — 방 연결(P2P) + 혼자 데모용 봇 친구.
 * PeerJS(무료 시그널링 서버) 위에서 WebRTCDataChannel로 6자리 방 코드에 붙는다.
 * 서버·회원가입 없음. 연결이 안 되면 조용히 혼자 모드로 돌아간다.
 */
(function (global) {
  'use strict';

  var PREFIX = 'pixelpet-v1-';

  // 무료 STUN으로 대부분의 가정용 네트워크에서 붙는다.
  // 회사·학교처럼 막힌 망에서는 TURN이 필요할 수 있어, 아래 window.PIXELPET_ICE 로 직접 넣을 수 있게 열어 둔다.
  var ICE_CONFIG = global.PIXELPET_ICE || {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  };

  function uid() {
    return Math.random().toString(36).slice(2, 9);
  }

  function RoomNet(opts) {
    opts = opts || {};
    var handler = opts.on || function () {};
    // UI 쪽 오류가 연결 로직을 멈추지 않도록 감싼다.
    this.emit = function (ev) {
      try { handler(ev); } catch (e) { if (global.console) console.warn('net emit error', e); }
    };
    this.peer = null;
    this.conns = {};      // peerId -> { conn, profile }
    this.hostConn = null; // guest side
    this.isHost = false;
    this.code = null;
    this.me = null;
    this.roster = [];
    this.status = 'idle';
    this._destroyed = false;
  }

  RoomNet.prototype._status = function (state, text) {
    this.status = state;
    this.emit({ type: 'status', state: state, text: text });
  };

  RoomNet.prototype._roster = function () {
    var self = this;
    var list = [];
    if (this.peer && this.peer.id && this.me) {
      list.push({ id: this.peer.id, name: this.me.name, species: this.me.species });
    }
    Object.keys(this.conns).forEach(function (id) {
      var p = self.conns[id].profile || {};
      list.push({ id: id, name: p.name || '친구', species: p.species || 'cat' });
    });
    // 방 전체에는 나를 포함한 명단을, 내 화면에는 나를 뺀 명단을 보여 준다.
    if (this.isHost) this._broadcast({ type: 'roster', roster: list });
    this.roster = this._withoutSelf(list);
    this.emit({ type: 'roster', roster: this.roster });
  };

  RoomNet.prototype._withoutSelf = function (list) {
    var myId = this.peer && this.peer.id;
    return list.filter(function (p) { return p.id !== myId; });
  };

  RoomNet.prototype.create = function (me) {
    var self = this;
    this.me = me;
    this.isHost = true;
    this._status('connecting', '방을 만드는 중…');

    var attempt = 0;
    var start = function () {
      self.code = String(Math.floor(100000 + Math.random() * 900000));
      var peer;
      try {
        peer = new global.Peer(PREFIX + self.code, { debug: 0, config: ICE_CONFIG });
      } catch (e) {
        self._status('error', 'PeerJS를 불러오지 못했어요.');
        return;
      }
      self.peer = peer;

      peer.on('open', function () {
        self._status('online', '방이 열렸어요');
        self.emit({ type: 'code', code: self.code });
        self._roster();
      });

      peer.on('connection', function (conn) {
        self.conns[conn.peer] = { conn: conn, profile: conn.metadata || {} };
        conn.on('open', function () {
          self._roster();
          self.emit({ type: 'system', text: (conn.metadata && conn.metadata.name ? conn.metadata.name : '친구') + ' 님이 들어왔어요' });
        });
        conn.on('data', function (data) { self._hostReceive(conn, data); });
        conn.on('close', function () {
          delete self.conns[conn.peer];
          self._roster();
        });
        conn.on('error', function () {
          delete self.conns[conn.peer];
          self._roster();
        });
      });

      peer.on('error', function (err) {
        var type = err && err.type;
        if (type === 'unavailable-id' && attempt < 3) {
          attempt++;
          try { peer.destroy(); } catch (e) {}
          start();
        } else if (type === 'network' || type === 'server-error' || type === 'socket-error') {
          self._status('offline', '연결 서버에 닿지 않아요. 혼자 데모로 놀 수 있어요.');
        } else {
          self._status('error', '연결에 문제가 생겼어요 (' + type + ')');
        }
      });
    };
    start();
    return this;
  };

  RoomNet.prototype.join = function (code, me) {
    var self = this;
    this.me = me;
    this.isHost = false;
    this.code = code;
    this._status('connecting', '방에 들어가는 중…');

    var peer;
    try {
      peer = new global.Peer(null, { debug: 0, config: ICE_CONFIG });
    } catch (e) {
      this._status('error', 'PeerJS를 불러오지 못했어요.');
      return this;
    }
    this.peer = peer;
    var watchdog = setTimeout(function () {
      if (self.status !== 'online') {
        self._status('error', '연결이 늦어지고 있어요. 같은 와이파이인지 확인하거나 혼자 데모로 놀아 주세요.');
      }
    }, 12000);
    this._watchdog = watchdog;

    peer.on('open', function () {
      var conn = peer.connect(PREFIX + code, { reliable: true, metadata: me });
      self.hostConn = conn;

      conn.on('open', function () {
        clearTimeout(watchdog);
        self._status('online', '방에 들어왔어요');
      });
      conn.on('data', function (data) {
        if (!data || !data.type) return;
        if (data.type === 'roster') {
          self.roster = self._withoutSelf(data.roster || []);
          self.emit({ type: 'roster', roster: self.roster });
        } else if (data.type === 'msg') {
          self.emit({ type: 'msg', msg: data.msg });
        } else if (data.type === 'react') {
          self.emit({ type: 'react', react: data.react });
        } else if (data.type === 'system') {
          self.emit({ type: 'system', text: data.text });
        } else if (data.type === 'host-left') {
          self._status('offline', '방장이 나갔어요.');
        }
      });
      conn.on('close', function () {
        self._status('offline', '방 연결이 끊겼어요.');
      });
    });

    peer.on('error', function (err) {
      var type = err && err.type;
      if (type === 'peer-unavailable') {
        self._status('error', '그 코드의 방을 찾지 못했어요. 코드를 확인해 주세요.');
      } else if (type === 'network' || type === 'server-error' || type === 'socket-error') {
        self._status('offline', '연결 서버에 닿지 않아요.');
      } else {
        self._status('error', '연결에 문제가 생겼어요 (' + type + ')');
      }
    });
    return this;
  };

  RoomNet.prototype._broadcast = function (payload, exceptId) {
    var self = this;
    Object.keys(this.conns).forEach(function (id) {
      if (exceptId && id === exceptId) return;
      var c = self.conns[id].conn;
      if (c && c.open) {
        try { c.send(payload); } catch (e) {}
      }
    });
  };

  RoomNet.prototype._hostReceive = function (conn, data) {
    if (!data || !data.type) return;
    if (data.type === 'hello') {
      if (this.conns[conn.peer]) this.conns[conn.peer].profile = data.profile || {};
      this._roster();
      return;
    }
    if (data.type === 'msg') {
      var profile = (this.conns[conn.peer] || {}).profile || {};
      var msg = {
        id: data.msg.id || uid(),
        from: conn.peer,
        name: profile.name || data.msg.name || '친구',
        species: profile.species || data.msg.species || 'cat',
        text: String(data.msg.text || '').slice(0, 120),
        ts: data.msg.ts || Date.now()
      };
      this.emit({ type: 'msg', msg: msg });
      this._broadcast({ type: 'msg', msg: msg }, conn.peer);
      return;
    }
    if (data.type === 'react') {
      var pr = (this.conns[conn.peer] || {}).profile || {};
      var react = {
        from: conn.peer,
        name: pr.name || '친구',
        species: pr.species || 'cat',
        emoji: String(data.react.emoji || '❤️').slice(0, 4),
        ts: Date.now()
      };
      this.emit({ type: 'react', react: react });
      this._broadcast({ type: 'react', react: react }, conn.peer);
    }
  };

  RoomNet.prototype.send = function (text) {
    var from = this.isHost && this.peer && this.peer.id ? this.peer.id : 'me';
    var msg = { id: uid(), from: from, name: this.me.name, species: this.me.species, text: text, ts: Date.now() };
    if (this.isHost) this._broadcast({ type: 'msg', msg: msg });
    else if (this.hostConn && this.hostConn.open) this.hostConn.send({ type: 'msg', msg: msg });
    return msg;
  };

  RoomNet.prototype.sendReact = function (emoji) {
    var from = this.isHost && this.peer && this.peer.id ? this.peer.id : 'me';
    var react = { from: from, name: this.me.name, species: this.me.species, emoji: emoji, ts: Date.now() };
    if (this.isHost) this._broadcast({ type: 'react', react: react });
    else if (this.hostConn && this.hostConn.open) this.hostConn.send({ type: 'react', react: react });
    return react;
  };

  RoomNet.prototype.leave = function () {
    var self = this;
    if (this._watchdog) { clearTimeout(this._watchdog); this._watchdog = null; }
    this._broadcast({ type: 'host-left' });
    Object.keys(this.conns).forEach(function (id) {
      try { self.conns[id].conn.close(); } catch (e) {}
    });
    this.conns = {};
    if (this.hostConn) { try { this.hostConn.close(); } catch (e) {} this.hostConn = null; }
    if (this.peer) { try { this.peer.destroy(); } catch (e) {} this.peer = null; }
    this.code = null;
    this.isHost = false;
    this.roster = [];
    this._status('idle', '혼자 모드');
  };

  /* ---------------- 혼자 놀기용 봇 친구 ---------------- */

  function DemoBot(handlers) {
    this.onMsg = handlers.onMsg;
    this.onReact = handlers.onReact;
    this.timer = null;
    this.running = false;
    this.profile = { id: 'bot-mongle', name: '몽글이', species: 'rabbit' };
    this._lines = [
      '안녕! 나는 몽글이야 🐰',
      '오늘 하루 어땠어?',
      '창밖에 눈이 와! ❄️',
      '같이 있으니까 심심하지 않다!',
      '잠깐 물 마시고 올게 ☕',
      '너 진짜 열심히 산다…!',
      '나 방금 꿈꿨어. 당근 꿈 🥕',
      '작업표시줄 위는 경치가 좋아'
    ];
    this._replies = [
      '그렇구나!',
      'ㅋㅋㅋ 진짜?',
      '나도 그렇게 생각해 👍',
      '좋아 좋아~',
      '조금만 쉬어 가자 ☕',
      '응, 잘 듣고 있어!',
      '그거 재밌겠다!',
      '힘내! 내가 옆에 있어 💪'
    ];
    this._reactions = ['❤️', '👏', '😂', '🙋'];
  }

  DemoBot.prototype.start = function () {
    var self = this;
    if (this.running) return;
    this.running = true;
    var loop = function () {
      if (!self.running) return;
      var wait = 9000 + Math.random() * 9000;
      self.timer = setTimeout(function () {
        if (!self.running) return;
        if (Math.random() < 0.28) {
          self.onReact({ from: self.profile.id, name: self.profile.name, species: self.profile.species, emoji: self._reactions[Math.floor(Math.random() * self._reactions.length)], ts: Date.now() });
        } else {
          var line = self._lines[Math.floor(Math.random() * self._lines.length)];
          self.onMsg({ id: uid(), from: self.profile.id, name: self.profile.name, species: self.profile.species, text: line, ts: Date.now() });
        }
        loop();
      }, wait);
    };
    this.timer = setTimeout(function () {
      if (!self.running) return;
      self.onMsg({ id: uid(), from: self.profile.id, name: self.profile.name, species: self.profile.species, text: '안녕! 나는 몽글이야 🐰 오늘도 같이 놀자', ts: Date.now() });
      loop();
    }, 1200);
  };

  DemoBot.prototype.reply = function (text) {
    var self = this;
    if (!this.running) return;
    setTimeout(function () {
      if (!self.running) return;
      var pick = self._replies[Math.floor(Math.random() * self._replies.length)];
      if (/안녕|하이|반가/.test(text)) pick = '안녕! 반가워 🙌';
      else if (/\?$/.test(text)) pick = '음… 글쎄, 너는 어떻게 생각해?';
      else if (/ㅋㅋ|웃|재밌/.test(text)) pick = 'ㅋㅋㅋㅋ 나도 웃겨 😂';
      self.onMsg({ id: uid(), from: self.profile.id, name: self.profile.name, species: self.profile.species, text: pick, ts: Date.now() });
    }, 1100 + Math.random() * 1600);
  };

  DemoBot.prototype.stop = function () {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  };

  global.RoomNet = RoomNet;
  global.DemoBot = DemoBot;
})(window);
