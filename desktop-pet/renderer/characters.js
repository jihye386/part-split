/*!
 * PixelPets — pure dot-grid pixel animal sprites.
 * No image files: every character is composed from a 32x32 grid of colored dots,
 * so it stays crisp at any integer scale and works in Electron and the browser.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PixelPets = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var W = 32;
  // 위쪽에 6줄(도트) 여백을 둔다. 토끼·여우의 긴 귀와 병아리 털이
  // 움찔(earTwitch)하거나 점프해도 캔버스 밖으로 잘리지 않도록.
  var TOP = 6;
  var H = 38;

  var SPECIES = {
    cat: {
      name: '고양이', emoji: '🐱',
      palette: { main: '#F7C89B', shade: '#E3A772', outline: '#4A3227', belly: '#FFF4E8', inner: '#F3A0A0', nose: '#E1686F', blush: '#F7A8A0' },
      ears: 'cat', tail: 'curl', whiskers: false, belly: true
    },
    dog: {
      name: '강아지', emoji: '🐶',
      palette: { main: '#DCA06A', shade: '#C08447', outline: '#4A3227', belly: '#FFF4E8', inner: '#F0B49A', nose: '#3E2A20', blush: '#F2A08C' },
      ears: 'floppy', tail: 'wag', tongue: true, belly: true
    },
    rabbit: {
      name: '토끼', emoji: '🐰',
      palette: { main: '#FBF3EC', shade: '#E8D8CC', outline: '#6B5648', belly: '#FFFFFF', inner: '#F6B7BE', nose: '#E3899A', blush: '#F7B3BC' },
      ears: 'long', tail: 'puff', belly: false
    },
    bear: {
      name: '곰', emoji: '🐻',
      palette: { main: '#C08A5E', shade: '#A9713F', outline: '#452E24', belly: '#F6E3CE', inner: '#B07C52', nose: '#3A271E', blush: '#D98E72' },
      ears: 'round', tail: 'stub', belly: true
    },
    chick: {
      name: '병아리', emoji: '🐤',
      palette: { main: '#FFD84D', shade: '#F2BE2E', outline: '#6B4A17', belly: '#FFF0B8', inner: '#FFB347', nose: '#F08A2E', blush: '#FFB0A0' },
      ears: 'tuft', tail: 'none', beak: true, wings: true, belly: true
    },
    panda: {
      name: '판다', emoji: '🐼',
      palette: { main: '#FFFFFF', shade: '#E9E4E6', outline: '#2E2A2C', belly: '#FFFFFF', inner: '#2E2A2C', nose: '#2E2A2C', blush: '#F6B0B8' },
      ears: 'panda', tail: 'stub', patches: true, belly: false
    },
    fox: {
      name: '여우', emoji: '🦊',
      palette: { main: '#EF8B4F', shade: '#D96F33', outline: '#4A2A1E', belly: '#FFF6EE', inner: '#FFD3B6', nose: '#33201A', blush: '#F49C89' },
      ears: 'fox', tail: 'bushy', whiskers: false, belly: true
    }
  };

  var FEATURE_DARK = '#3A2A22';

  function newGrid() {
    var occ = new Set();
    var col = new Array(W * H).fill(null);
    function put(x, y, c) {
      y += TOP;
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      var i = y * W + x;
      occ.add(i);
      col[i] = c;
    }
    function ellipse(cx, cy, rx, ry, c) {
      for (var y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
        for (var x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          var dx = (x - cx) / rx, dy = (y - cy) / ry;
          if (dx * dx + dy * dy <= 1.03) put(x, y, c);
        }
      }
    }
    function rect(x0, y0, x1, y1, c) {
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) put(x, y, c);
    }
    function triDown(cx, yTop, yBottom, halfBase, c) {
      var span = Math.max(1, yBottom - yTop);
      for (var y = yTop; y <= yBottom; y++) {
        var hw = Math.round(halfBase * (y - yTop) / span);
        for (var x = cx - hw; x <= cx + hw; x++) put(x, y, c);
      }
    }
    function line(x0, y0, x1, y1, c, thick) {
      thick = thick || 0;
      var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
      var sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      var err = dx - dy;
      for (;;) {
        for (var oy = 0; oy <= thick; oy++) for (var ox = 0; ox <= thick; ox++) put(x0 + ox, y0 + oy, c);
        if (x0 === x1 && y0 === y1) break;
        var e2 = 2 * err;
        if (e2 > -dy) { err -= dy; x0 += sx; }
        if (e2 < dx) { err += dx; y0 += sy; }
      }
    }
    return { occ: occ, col: col, put: put, ellipse: ellipse, rect: rect, triDown: triDown, line: line };
  }

  function drawTail(g, kind, p) {
    if (kind === 'curl') {
      g.line(21, 27, 25, 26, p.main, 1);
      g.line(25, 26, 27, 22, p.main, 1);
      g.line(27, 22, 25, 19, p.main, 1);
    } else if (kind === 'wag') {
      g.line(21, 26, 25, 24, p.main, 1);
      g.line(25, 24, 27, 20, p.main, 1);
    } else if (kind === 'puff') {
      g.ellipse(24.5, 25, 2.6, 2.6, p.main);
      g.ellipse(24.5, 25, 1.6, 1.6, p.belly);
    } else if (kind === 'stub') {
      g.ellipse(23.5, 25.5, 1.9, 1.9, p.main);
    } else if (kind === 'bushy') {
      g.ellipse(23.5, 24, 3.6, 3.6, p.main);
      g.ellipse(25, 21, 1.8, 1.8, p.belly);
    }
  }

  function drawEars(g, sp, p, opts) {
    var twitch = opts.earTwitch ? 1 : 0;
    switch (sp.ears) {
      case 'cat':
        g.triDown(10, 2 - twitch, 9, 3.2, p.main);
        g.triDown(21, 2 + twitch, 9, 3.2, p.main);
        g.triDown(10, 4 - twitch, 9, 1.4, p.inner);
        g.triDown(21, 4 + twitch, 9, 1.4, p.inner);
        break;
      case 'floppy':
        g.ellipse(7, 11, 2.4, 4.6, p.shade);
        g.ellipse(24, 11, 2.4, 4.6, p.shade);
        break;
      case 'long':
        g.ellipse(11.5, 4.5, 2.2, 5.2, p.main);
        g.ellipse(20.5, 4.5, 2.2, 5.2, p.main);
        g.ellipse(11.5, 5, 1.1, 3.6, p.inner);
        g.ellipse(20.5, 5, 1.1, 3.6, p.inner);
        break;
      case 'round':
        g.ellipse(8.5, 6.5, 3.2, 3.2, p.main);
        g.ellipse(22.5, 6.5, 3.2, 3.2, p.main);
        break;
      case 'panda':
        g.ellipse(8, 6, 3.4, 3.4, p.inner);
        g.ellipse(23, 6, 3.4, 3.4, p.inner);
        break;
      case 'tuft':
        g.triDown(15.5, 1, 5, 1.6, p.main);
        g.triDown(13, 2, 5, 1.0, p.main);
        g.triDown(18, 2, 5, 1.0, p.main);
        break;
      case 'fox':
        g.triDown(9, 0 - twitch, 8, 3.8, p.main);
        g.triDown(22, 0 + twitch, 8, 3.8, p.main);
        g.triDown(9, 3 - twitch, 8, 1.7, p.inner);
        g.triDown(22, 3 + twitch, 8, 1.7, p.inner);
        break;
    }
  }

  function drawFace(g, sp, p, opts) {
    var eyeX = [10, 20];
    var happy = !!opts.happy;
    var blink = !!opts.blink;
    var talk = !!opts.talk;

    if (sp.patches) {
      g.ellipse(11, 13, 3.4, 3.4, p.inner);
      g.ellipse(20, 13, 3.4, 3.4, p.inner);
    }

    for (var i = 0; i < 2; i++) {
      var ex = eyeX[i];
      if (happy) {
        g.put(ex - 1, 14, FEATURE_DARK);
        g.put(ex, 13, FEATURE_DARK);
        g.put(ex + 1, 14, FEATURE_DARK);
      } else if (blink) {
        g.put(ex, 13, FEATURE_DARK);
        g.put(ex + 1, 13, FEATURE_DARK);
      } else {
        g.rect(ex, 12, ex + 1, 14, FEATURE_DARK);
        g.put(ex + 1, 12, '#FFFFFF');
      }
    }

    if (sp.beak) {
      g.rect(15, 15, 16, 15, p.nose);
      g.rect(15, 16, 16, 16, p.shade);
    } else {
      g.rect(15, 16, 16, 16, p.nose);
    }

    if (talk) {
      g.rect(14, 17, 17, 19, FEATURE_DARK);
      g.rect(15, 18, 16, 19, '#E86A78');
    } else if (opts.happy && sp.tongue) {
      g.rect(14, 17, 17, 17, FEATURE_DARK);
      g.rect(15, 18, 16, 18, '#F08496');
    } else {
      g.put(14, 17, FEATURE_DARK);
      g.put(15, 18, FEATURE_DARK);
      g.put(16, 18, FEATURE_DARK);
      g.put(17, 17, FEATURE_DARK);
    }

    if (sp.whiskers) {
      g.rect(3, 15, 5, 15, p.shade);
      g.rect(4, 17, 5, 17, p.shade);
      g.rect(26, 15, 28, 15, p.shade);
      g.rect(26, 17, 27, 17, p.shade);
    }

    if (!opts.noBlush) {
      g.rect(7, 15, 8, 16, p.blush);
      g.rect(23, 15, 24, 16, p.blush);
    }
  }

  function outlinePass(g, p) {
    var occ = g.occ, col = g.col;
    var add = [];
    for (var i = 0; i < W * H; i++) {
      if (occ.has(i)) continue;
      var x = i % W, y = (i / W) | 0;
      var near = false;
      for (var dy = -1; dy <= 1 && !near; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          var nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          if (occ.has(ny * W + nx)) { near = true; break; }
        }
      }
      if (near) add.push(i);
    }
    for (var k = 0; k < add.length; k++) col[add[k]] = p.outline;
  }

  function grid(speciesKey, opts) {
    opts = opts || {};
    var sp = SPECIES[speciesKey] || SPECIES.cat;
    var p = sp.palette;
    var g = newGrid();

    drawTail(g, sp.tail, p);
    g.ellipse(15.5, 23, 6.6, 5.6, p.main);
    if (sp.belly) g.ellipse(15.5, 25, 4.2, 3.6, p.belly);
    var stepLeft = opts.step === 1 ? 1 : 0;
    var stepRight = opts.step === 2 ? 1 : 0;
    g.ellipse(11.5, 28.6 - stepLeft, 2.3, 1.5, p.shade);
    g.ellipse(19.5, 28.6 - stepRight, 2.3, 1.5, p.shade);
    if (sp.wings) {
      g.ellipse(8.5, 22.5, 2.4, 2.0, p.shade);
      g.ellipse(22.5, 22.5, 2.4, 2.0, p.shade);
    } else {
      g.ellipse(9.5, 22, 2.0, 1.7, p.main);
      g.ellipse(21.5, 22, 2.0, 1.7, p.main);
    }
    if (opts.wave) {
      g.ellipse(7.5, 18, 2.2, 2.6, p.main);
      g.ellipse(7.5, 15.5, 1.6, 1.6, p.main);
    }

    drawEars(g, sp, p, opts);
    g.ellipse(15.5, 13, 9, 7.8, p.main);
    drawFace(g, sp, p, opts);
    outlinePass(g, p);

    return { w: W, h: H, cells: g.col, palette: p };
  }

  function paint(ctx, speciesKey, opts) {
    opts = opts || {};
    var scale = opts.scale || 4;
    var spr = grid(speciesKey, opts);
    ctx.clearRect(0, 0, spr.w * scale, spr.h * scale);
    for (var y = 0; y < spr.h; y++) {
      for (var x = 0; x < spr.w; x++) {
        var c = spr.cells[y * spr.w + x];
        if (!c) continue;
        ctx.fillStyle = c;
        // 정수 배율이 아니어도 도트가 뭉개지지 않게 픽셀 경계에 맞춰 그린다.
        var px = Math.round(x * scale), py = Math.round(y * scale);
        var pw = Math.round((x + 1) * scale) - px;
        var ph = Math.round((y + 1) * scale) - py;
        ctx.fillRect(px, py, pw, ph);
      }
    }
  }

  function list() {
    return Object.keys(SPECIES).map(function (k) {
      var s = SPECIES[k];
      return { key: k, name: s.name, emoji: s.emoji, palette: s.palette };
    });
  }

  return { W: W, H: H, SPECIES: SPECIES, grid: grid, paint: paint, list: list };
});
