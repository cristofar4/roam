/* ROAM: split-flap display.
   Each tile has two static halves and two leaves. A flip drops the top
   leaf (old character) and swings the bottom leaf (new character) down. */

(function () {
  'use strict';

  var CHARSET = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:.-₦$£€·';
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function makeTile() {
    var tile = document.createElement('span');
    tile.className = 'ft';
    tile.innerHTML =
      '<span class="ft__h ft__t"><span></span></span>' +
      '<span class="ft__h ft__b"><span></span></span>' +
      '<span class="ft__h ft__t ft__lt"><span></span></span>' +
      '<span class="ft__h ft__b ft__lb"><span></span></span>';
    var parts = tile.querySelectorAll('.ft__h > span');
    return {
      el: tile,
      top: parts[0],
      bottom: parts[1],
      leafTop: parts[2],
      leafBottom: parts[3],
      leafTopWrap: parts[2].parentNode,
      leafBottomWrap: parts[3].parentNode,
      char: ' ',
      token: 0
    };
  }

  function show(tile, ch) {
    var c = ch === ' ' ? '' : ch;
    tile.top.textContent = c;
    tile.bottom.textContent = c;
    tile.char = ch;
  }

  function flipOnce(tile, from, to, dur) {
    var a = from === ' ' ? '' : from;
    var b = to === ' ' ? '' : to;
    tile.top.textContent = b;
    tile.bottom.textContent = a;
    tile.leafTop.textContent = a;
    tile.leafBottom.textContent = b;
    var lt = tile.leafTopWrap, lb = tile.leafBottomWrap;
    lt.style.visibility = 'visible';
    lb.style.visibility = 'visible';
    var half = dur / 2;
    var a1 = lt.animate(
      [{ transform: 'rotateX(0deg)', filter: 'brightness(1)' }, { transform: 'rotateX(-90deg)', filter: 'brightness(0.6)' }],
      { duration: half, easing: 'cubic-bezier(.55,0,.9,.5)', fill: 'forwards' }
    );
    var a2 = lb.animate(
      [{ transform: 'rotateX(90deg)', filter: 'brightness(1.5)' }, { transform: 'rotateX(0deg)', filter: 'brightness(1)' }],
      { duration: half, delay: half, easing: 'cubic-bezier(.2,.6,.4,1.15)', fill: 'forwards' }
    );
    return a2.finished.then(function () {
      tile.bottom.textContent = b;
      lt.style.visibility = 'hidden';
      lb.style.visibility = 'hidden';
      a1.cancel();
      a2.cancel();
      tile.char = to;
    });
  }

  var LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  var DIGITS = '0123456789';

  // The drum rolls through characters of the same kind as the target,
  // so a word only ever passes through letters and a time through digits.
  function path(from, to, maxSteps) {
    if (from === to) return [];
    var set = LETTERS.indexOf(to) > -1 ? LETTERS : DIGITS.indexOf(to) > -1 ? DIGITS : null;
    if (!set) return [to];
    var j = set.indexOf(to);
    var i = set.indexOf(from);
    var dist = i > -1 ? (j - i + set.length) % set.length : maxSteps;
    var n = Math.min(dist, maxSteps);
    var steps = [];
    for (var k = n - 1; k >= 0; k--) steps.push(set[(j - k + set.length) % set.length]);
    return steps;
  }

  function SplitFlap(el, opts) {
    opts = opts || {};
    this.el = el;
    this.length = opts.length || 8;
    this.stepMs = opts.stepMs || 70;
    this.maxSteps = opts.maxSteps || 7;
    this.stagger = opts.stagger == null ? 35 : opts.stagger;
    this.tiles = [];
    el.textContent = '';
    for (var i = 0; i < this.length; i++) {
      var t = makeTile();
      show(t, ' ');
      this.tiles.push(t);
      el.appendChild(t.el);
    }
    this.value = '';
    if (opts.text != null) this.set(opts.text, { instant: true });
  }

  SplitFlap.prototype.set = function (text, o) {
    o = o || {};
    var str = String(text || '').toUpperCase();
    if (str.length > this.length) str = str.slice(0, this.length);
    while (str.length < this.length) str += ' ';
    this.value = str.trim();
    var instant = o.instant || reduceMotion.matches || !this.el.animate;
    var self = this;
    var promises = [];
    this.tiles.forEach(function (tile, idx) {
      var target = str[idx];
      tile.token++;
      var token = tile.token;
      if (instant) { show(tile, target); return; }
      var steps = path(tile.char, target, self.maxSteps);
      if (!steps.length && !tile.busy) return;
      var delay = (o.delay || 0) + idx * self.stagger;
      promises.push(new Promise(function (resolve) {
        setTimeout(function run() {
          (tile.busy || Promise.resolve()).then(function () {
            if (tile.token !== token) return resolve();
            // recompute from where the drum actually stopped
            var seq = path(tile.char, target, self.maxSteps);
            var prev = tile.char;
            (function next(n) {
              if (tile.token !== token || n >= seq.length) { tile.busy = null; return resolve(); }
              tile.busy = flipOnce(tile, prev, seq[n], self.stepMs);
              tile.busy.then(function () {
                prev = seq[n];
                next(n + 1);
              });
            })(0);
          });
        }, delay);
      }));
    });
    return Promise.all(promises);
  };

  window.SplitFlap = SplitFlap;
})();
