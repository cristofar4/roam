/* ROAM: sign in and create account.
   There is no ROAM server yet, so these are demo accounts kept in this
   browser only. Passwords are never stored: each one is turned into a
   salted PBKDF2-SHA-256 hash, and only the hash is saved. */

(function () {
  'use strict';

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  var body = document.body;
  var MODE = body.getAttribute('data-auth'); // "signup" | "signin"
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- storage (every access guarded) ---------------- */
  function usable(kind) {
    try { var s = window[kind]; s.setItem('__roam', '1'); s.removeItem('__roam'); return s; } catch (e) { return null; }
  }
  var LS = usable('localStorage');
  var SS = usable('sessionStorage');
  var ACC_KEY = 'roam-demo-accounts';
  var SES_KEY = 'roam-session';
  var FAIL_KEY = 'roam-signin-fails';
  var PREFILL_KEY = 'roam-prefill-email';
  var VIDEO_KEY = 'roam-auth-t';
  var ITER = 120000;
  var MAX_TRIES = 5;
  var LOCK_MS = 30000;

  function readJSON(s, k, d) {
    if (!s) return d;
    try { var v = JSON.parse(s.getItem(k)); return v == null ? d : v; } catch (e) { return d; }
  }
  function writeJSON(s, k, v) {
    if (!s) return false;
    try { s.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
  }
  function drop(s, k) { if (s) { try { s.removeItem(k); } catch (e) { /* ignore */ } } }

  function accounts() { var a = readJSON(LS, ACC_KEY, {}); return a && typeof a === 'object' ? a : {}; }
  function saveAccounts(a) { return writeJSON(LS, ACC_KEY, a); }
  function getSession() { return readJSON(SS, SES_KEY, null) || readJSON(LS, SES_KEY, null); }
  function clearSession() { drop(SS, SES_KEY); drop(LS, SES_KEY); }
  function setSession(s, remember) { clearSession(); return writeJSON(remember ? LS : SS, SES_KEY, s); }

  /* ---------------- hashing ---------------- */
  function hex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function newSalt() { var a = new Uint8Array(16); window.crypto.getRandomValues(a); return hex(a); }
  var canHash = !!(window.crypto && window.crypto.subtle && window.TextEncoder);
  function hashPassword(pw, salt, iter) {
    var enc = new TextEncoder();
    var subtle = window.crypto.subtle;
    return subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits'])
      .then(function (key) {
        return subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: iter || ITER, hash: 'SHA-256' }, key, 256);
      })
      .then(hex);
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, reduceMotion ? Math.min(ms, 250) : ms); }); }

  /* small 32-bit FNV-1a hash, used only to pick a seat and draw a barcode */
  function fnv(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }

  /* ---------------- elements ---------------- */
  var form = $('#authForm');
  var flow = $('#authFlow');
  var success = $('#authSuccess');
  var submitBtn = $('#submitBtn');
  var statusEl = $('#formStatus');
  var emailIn = $('#email');
  var pwIn = $('#password');
  var firstIn = $('#firstName');
  var lastIn = $('#lastName');
  var rememberIn = $('#remember');
  var tried = false;

  /* ===================================================================
     THE VIDEO CARD: a window seat on the take-off, cut like a boarding pass
     =================================================================== */
  var Card = (function () {
    var card = $('#authCard');
    var host = $('#authVisual');
    var video = $('#authVideo');
    var btn = $('#videoToggle');
    var api = { celebrate: function () {}, setCopy: function () {}, restore: function () {} };
    if (!card || !video || !btn) return api;

    var conn = navigator.connection || {};
    var saveData = !!conn.saveData || /(^|-)2g$/.test(conn.effectiveType || '');
    var userPaused = reduceMotion || saveData;
    var resume = readJSON(SS, VIDEO_KEY, null);

    /* -- window shade: lifts on arrival (CSS), drops halfway when you pause -- */
    var shade = $('#windowShade');
    shade.addEventListener('animationend', function () { card.classList.remove('is-intro'); });
    if (document.documentElement.classList.contains('auth-skip-intro') || reduceMotion) card.classList.remove('is-intro');
    shade.addEventListener('click', function () { if (video.paused) toggle(); });

    /* -- flight strip: phase on split-flap tiles, clip clock, plane on the tear line -- */
    var phaseEl = $('#flightPhase');
    var phaseFlap = window.SplitFlap ? new window.SplitFlap($('#phaseFlaps'), { length: 8, stepMs: 45, maxSteps: 5, stagger: 22 }) : null;
    var clock = $('#phaseClock');
    var route = $('#authRoute');
    var trail = $('#routeTrail');
    var jet = $('#routeJet');
    var routeW = route ? route.clientWidth : 0;
    var lastP = 0, phase = '', hold = null, running = false;
    function setPhase(label) {
      if (label === phase) return;
      phase = label;
      if (phaseFlap) phaseFlap.set(label);
    }
    function sync() {
      var d = video.duration || 0;
      var t = video.currentTime || 0;
      var p = d ? Math.min(1, t / d) : 0;
      // the little plane rides the perforation exactly as far through the clip as the real one
      if (route) {
        if (p < lastP - 0.4) { jet.classList.add('is-reset'); setTimeout(function () { jet.classList.remove('is-reset'); }, 380); }
        jet.style.transform = 'translateX(' + (p * routeW).toFixed(1) + 'px)';
        jet.classList.toggle('is-airborne', p >= 0.1);
        trail.style.clipPath = 'inset(0 ' + ((1 - p) * 100).toFixed(2) + '% 0 0)';
      }
      lastP = p;
      var playing = !video.paused && !!d;
      var label;
      if (hold && Date.now() < hold.until) label = hold.label;
      else { hold = null; label = !playing ? 'HOLDING' : p < 0.1 ? 'ROLLING' : p < 0.2 ? 'LIFT-OFF' : p < 0.82 ? 'CLIMBING' : 'IN CLOUD'; }
      setPhase(label);
      phaseEl.classList.toggle('is-holding', label === 'HOLDING');
      phaseEl.classList.toggle('is-cleared', label === 'CLEARED');
      var sec = Math.floor(t);
      clock.textContent = 'T+' + ('0' + Math.floor(sec / 60)).slice(-2) + ':' + ('0' + (sec % 60)).slice(-2);
    }
    function tick() {
      sync();
      if (!video.paused) requestAnimationFrame(tick); else running = false;
    }
    function kick() { if (!running) { running = true; requestAnimationFrame(tick); } }
    ['timeupdate', 'seeked', 'loadedmetadata', 'pause'].forEach(function (ev) { video.addEventListener(ev, function () { if (!running) sync(); }); });
    window.addEventListener('resize', function () { routeW = route ? route.clientWidth : 0; sync(); });
    setTimeout(sync, 0);

    /* -- the footage itself -- */
    function setPlaying(on) {
      btn.setAttribute('aria-pressed', String(!on));
      btn.setAttribute('aria-label', on ? 'Pause the background video' : 'Play the background video');
      $('use', btn).setAttribute('href', on ? '#i-pause' : '#i-play');
    }
    function play() {
      var pr = video.play();
      if (pr && pr.catch) pr.catch(function () { setPlaying(false); });
    }
    function pickSource() {
      var box = card.getBoundingClientRect();
      // the clip is 16:9 and covers the card, so size it by the width it is drawn at
      var px = Math.max(box.width, box.height * 16 / 9) * Math.min(window.devicePixelRatio || 1, 2);
      var ext = video.canPlayType('video/webm; codecs="vp9"') ? '.webm' : '.mp4';
      var src = (px > 1100 ? video.dataset.srcWide : video.dataset.srcMid) + ext;
      if (video.getAttribute('src') === src) return;
      video.setAttribute('src', src);
      video.addEventListener('loadedmetadata', function () {
        // pick up where the other auth page left the clip, so switching pages feels continuous
        if (resume && Date.now() - resume.at < 120000 && video.duration) {
          var t = (resume.t + (Date.now() - resume.at) / 1000) % video.duration;
          try { video.currentTime = t; } catch (e) { /* not seekable yet */ }
        }
      }, { once: true });
      if (!userPaused) play();
    }
    function toggle() {
      if (video.paused) {
        userPaused = false;
        card.classList.remove('is-shaded');
        if (!video.getAttribute('src')) pickSource();
        play();
      } else {
        userPaused = true;
        card.classList.add('is-shaded');
        video.pause();
      }
    }
    function remember() {
      if (video.getAttribute('src') && !isNaN(video.currentTime)) writeJSON(SS, VIDEO_KEY, { t: video.currentTime, at: Date.now() });
    }
    video.addEventListener('play', function () { setPlaying(true); kick(); });
    video.addEventListener('pause', function () { setPlaying(false); });
    btn.addEventListener('click', toggle);
    window.addEventListener('pagehide', remember);
    document.addEventListener('visibilitychange', function () { if (document.hidden) remember(); });
    $$('a[href$=".html"]').forEach(function (a) { a.addEventListener('click', remember); });

    if (userPaused) { video.removeAttribute('autoplay'); setPlaying(false); }
    if (!saveData) {
      video.preload = userPaused ? 'metadata' : 'auto';
      pickSource();
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) {
        if (en[0].isIntersecting) { if (!userPaused && video.getAttribute('src')) play(); }
        else if (!video.paused) video.pause();
      }, { threshold: 0.05 }).observe(card);
    }

    /* -- tilt toward the pointer, layers drift at different depths, glare follows -- */
    var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    var glare = $('#authGlare');
    if (fine && !reduceMotion && host) {
      var tgt = { x: 0, y: 0, o: 0, gx: 50, gy: 30 };
      var cur = { x: 0, y: 0, o: 0, gx: 50, gy: 30 };
      var raf = 0;
      var step = function () {
        raf = 0;
        var moving = false;
        Object.keys(tgt).forEach(function (k) {
          var d = tgt[k] - cur[k];
          cur[k] += d * 0.1;
          if (Math.abs(d) > (k === 'gx' || k === 'gy' ? 0.05 : 0.0008)) moving = true;
        });
        card.style.setProperty('--tx', cur.x.toFixed(4));
        card.style.setProperty('--ty', cur.y.toFixed(4));
        card.style.setProperty('--gx', cur.gx.toFixed(2) + '%');
        card.style.setProperty('--gy', cur.gy.toFixed(2) + '%');
        card.style.setProperty('--go', (cur.o * 0.9).toFixed(3));
        if (moving) raf = requestAnimationFrame(step);
      };
      var go = function () { if (!raf) raf = requestAnimationFrame(step); };
      host.addEventListener('pointermove', function (e) {
        var r = host.getBoundingClientRect();
        var x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        var y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
        tgt.x = (x - 0.5) * 2; tgt.y = (y - 0.5) * 2; tgt.gx = x * 100; tgt.gy = y * 100; tgt.o = 1;
        go();
      });
      host.addEventListener('pointerleave', function () { tgt.x = 0; tgt.y = 0; tgt.o = 0; go(); });
    }

    /* -- the headline on the card speaks to you once you're in -- */
    var titleEl = $('#cardTitle');
    var subEl = $('#cardSub');
    var original = { title: titleEl.innerHTML, sub: subEl.innerHTML };
    function writeCopy(title, sub, asHTML) {
      if (asHTML) { titleEl.innerHTML = title; subEl.innerHTML = sub; }
      else { titleEl.textContent = title; subEl.textContent = sub; }
    }
    function setCopy(title, sub, opts) {
      opts = opts || {};
      if (opts.instant || reduceMotion || !titleEl.animate) { writeCopy(title, sub, opts.html); return; }
      var els = [titleEl, subEl];
      var outs = els.map(function (el, i) {
        return el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-18px)' }], { duration: 260, delay: i * 50, easing: 'ease-in', fill: 'forwards' });
      });
      Promise.all(outs.map(function (an) { return an.finished; })).then(function () {
        writeCopy(title, sub, opts.html);
        els.forEach(function (el, i) {
          var inn = el.animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: i * 90, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', fill: 'both' });
          inn.finished.then(function () { outs[i].cancel(); inn.cancel(); });
        });
      });
    }

    /* -- success: a contrail crosses the window and the glass catches the light -- */
    var sweep = $('#authSweep');
    var sweepTrail = $('#sweepTrail');
    var sweepReveal = $('#sweepReveal');
    var sweepJet = $('#sweepJet');
    function contrail() {
      if (reduceMotion || !sweep || !sweepTrail.getTotalLength) return;
      var w = card.clientWidth, h = card.clientHeight;
      sweep.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      var d = 'M -40 ' + (h * 0.9).toFixed(1) +
        ' C ' + (w * 0.32).toFixed(1) + ' ' + (h * 0.88).toFixed(1) + ', ' + (w * 0.6).toFixed(1) + ' ' + (h * 0.52).toFixed(1) + ', ' + (w + 50) + ' ' + (h * 0.04).toFixed(1);
      sweepTrail.setAttribute('d', d);
      sweepReveal.setAttribute('d', d);
      sweep.classList.remove('is-fading');
      sweepReveal.style.strokeDashoffset = '1';
      var L = sweepTrail.getTotalLength();
      var t0 = performance.now(), dur = 1600;
      (function frame(now) {
        var k = Math.min(1, (now - t0) / dur);
        var e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        var len = e * L;
        var a = sweepTrail.getPointAtLength(len);
        var b = sweepTrail.getPointAtLength(Math.min(L, len + 2));
        var ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
        sweepJet.style.transform = 'translate(' + a.x.toFixed(1) + 'px, ' + a.y.toFixed(1) + 'px) rotate(' + ang.toFixed(1) + 'deg)';
        sweepJet.style.opacity = k < 0.9 ? '1' : String((1 - k) / 0.1);
        sweepReveal.style.strokeDashoffset = String(1 - e);
        if (k < 1) requestAnimationFrame(frame);
        else sweep.classList.add('is-fading');
      })(t0);
    }
    function flash() {
      if (!glare || reduceMotion) return;
      glare.classList.remove('is-flash');
      void glare.offsetWidth;
      glare.classList.add('is-flash');
    }

    api.setCopy = setCopy;
    api.restore = function () { setCopy(original.title, original.sub, { html: true }); };
    api.celebrate = function (title, sub) {
      hold = { label: 'CLEARED', until: Date.now() + 4500 };
      sync();
      setTimeout(sync, 4600);
      contrail();
      flash();
      setCopy(title, sub);
    };
    return api;
  })();

  /* reduced motion: the brand's little plane skips straight to where it lands */
  if (reduceMotion) { var bf = $('#brandFly'); if (bf) { bf.setAttribute('dur', '0.01s'); bf.setAttribute('begin', '0s'); } }
  var brand = $('#brand');
  if (brand && !reduceMotion) brand.addEventListener('mouseenter', function () { try { $('#brandFly').beginElement(); } catch (e) { /* SMIL unsupported */ } });

  /* ---------------- eyebrow: letters settle like a departures board ---------------- */
  $$('[data-scramble]').forEach(function (el) {
    if (reduceMotion) return;
    var final = el.textContent;
    var AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    var start = performance.now();
    var dur = 650 + final.length * 22;
    el.style.display = 'inline-block';
    el.style.minWidth = el.getBoundingClientRect().width + 'px';
    function frame(now) {
      var p = Math.min(1, (now - start) / dur);
      var settled = Math.floor(p * final.length);
      var out = '';
      for (var i = 0; i < final.length; i++) {
        out += i < settled || final[i] === ' ' ? final[i] : AZ[Math.floor(Math.random() * 26)];
      }
      el.textContent = out;
      if (p < 1) requestAnimationFrame(frame); else el.textContent = final;
    }
    requestAnimationFrame(frame);
  });

  /* ---------------- live member pass ---------------- */
  var pass = $('#memberPass');
  var passFlap = null;
  var PASS_LEN = 14;
  var DEFAULT_NAME = MODE === 'signup' ? 'YOUR NAME' : 'ROAM MEMBER';
  if (pass && window.SplitFlap) {
    passFlap = new window.SplitFlap($('#passName'), { length: PASS_LEN, stepMs: 55, maxSteps: 6, stagger: 28 });
    passFlap.set(DEFAULT_NAME, { delay: 900 });
    $('#passSince').textContent = String(new Date().getFullYear());
  }
  function plain(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 .'-]/g, '').replace(/\s+/g, ' ').trim();
  }
  function passName(first, last) {
    var f = plain(first), l = plain(last);
    var full = (f + ' ' + l).trim();
    if (full.length <= PASS_LEN) return full;
    if (f && l && f.length + 3 <= PASS_LEN) return f + ' ' + l[0] + '.';
    return (f || l).slice(0, PASS_LEN);
  }
  function seatFor(name) {
    if (!name) return '14A';
    var h = fnv(name.toLowerCase());
    var row = 1 + (h % 38);
    if (row >= 13) row++; // no row 13, as on many aircraft
    return row + 'ABCDEF'[(h >>> 8) % 6];
  }
  function barcodeFor(seed) {
    var bar = $('#passBar');
    if (!bar) return;
    if (!seed) { bar.style.background = ''; return; }
    var h = fnv(seed) || 1;
    var units = [];
    var total = 0;
    for (var i = 0; i < 96; i++) {
      h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0;
      var w = 1 + (h % 3);
      units.push(w);
      total += w;
    }
    var stops = [];
    var at = 0;
    units.forEach(function (w, idx) {
      var a = (at / total * 100).toFixed(2), b = ((at + w) / total * 100).toFixed(2);
      var c = idx % 2 ? 'transparent' : 'var(--ink)';
      stops.push(c + ' ' + a + '% ' + b + '%');
      at += w;
    });
    bar.style.background = 'linear-gradient(90deg, ' + stops.join(', ') + ')';
  }
  var passTimer = 0;
  function updatePass(name, seed) {
    clearTimeout(passTimer);
    passTimer = setTimeout(function () {
      if (passFlap) passFlap.set(name || DEFAULT_NAME);
      var seat = $('#passSeat');
      if (seat) seat.textContent = seatFor(name);
      barcodeFor(seed);
    }, 140);
  }
  function stampPass(name, since) {
    if (!pass) return;
    if (passFlap && name) passFlap.set(name);
    if (since) $('#passSince').textContent = since;
    $('#passSeat').textContent = seatFor(name);
    pass.classList.add('is-live');
    pass.classList.remove('is-stamped');
    void pass.offsetWidth;
    pass.classList.add('is-stamped');
  }
  function unstampPass() {
    if (!pass) return;
    pass.classList.remove('is-live', 'is-stamped');
    if (passFlap) passFlap.set(DEFAULT_NAME);
    $('#passSeat').textContent = '14A';
    $('#passSince').textContent = String(new Date().getFullYear());
    barcodeFor('');
  }

  /* ---------------- field helpers ---------------- */
  function fieldOf(input) { return input.closest('.auth-field'); }
  function setError(input, msg, html) {
    var field = fieldOf(input);
    var err = $(input === pwIn ? '#pwErr' : '#' + input.id + 'Err');
    field.classList.toggle('is-invalid', !!msg);
    field.classList.remove('is-valid');
    // account messages (with links) stay put until the value changes
    if (html && msg) field.dataset.sticky = '1'; else delete field.dataset.sticky;
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (err) { if (html) err.innerHTML = msg; else err.textContent = msg || ''; }
  }
  function setValid(input) {
    setError(input, '');
    fieldOf(input).classList.add('is-valid');
  }
  function setStatus(msg, kind) {
    statusEl.textContent = msg || '';
    statusEl.classList.toggle('is-error', kind === 'error');
    statusEl.classList.toggle('is-ok', kind === 'ok');
  }
  function shake(el) {
    if (reduceMotion) return;
    el.classList.remove('is-shake');
    void el.offsetWidth;
    el.classList.add('is-shake');
  }
  submitBtn.addEventListener('animationend', function (e) {
    if (e.target === submitBtn) submitBtn.classList.toggle('is-shake', false);
    if (e.animationName === 'stubBack') submitBtn.classList.toggle('is-back', false);
  });

  function setBusy(on) {
    submitBtn.classList.toggle('is-busy', on);
    submitBtn.setAttribute('aria-busy', String(on));
    $('.btn-submit__label', submitBtn).textContent = on ? submitBtn.dataset.busy : submitBtn.dataset.label;
    $$('input, button', form).forEach(function (el) { if (el !== submitBtn) el.disabled = on; });
  }
  function setDone(text) {
    submitBtn.classList.remove('is-busy');
    submitBtn.classList.add('is-done');
    $('.btn-submit__label', submitBtn).textContent = text;
    $('.ico use', submitBtn).setAttribute('href', '#i-check');
  }
  function resetSubmit() {
    // a torn stub snaps back onto the ticket
    if (submitBtn.classList.contains('is-busy') || submitBtn.classList.contains('is-done')) submitBtn.classList.add('is-back');
    submitBtn.classList.remove('is-busy', 'is-done');
    submitBtn.disabled = false;
    submitBtn.removeAttribute('aria-busy');
    $('.btn-submit__label', submitBtn).textContent = submitBtn.dataset.label;
    $('.ico use', submitBtn).setAttribute('href', '#i-arrow-ur');
    $$('input, button', form).forEach(function (el) { el.disabled = false; });
  }

  /* ---------------- email: format and common typos ---------------- */
  var EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[A-Za-z]{2,}$/;
  var DOMAINS = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com', 'live.com', 'aol.com', 'proton.me', 'protonmail.com', 'yahoo.co.uk', 'ymail.com', 'me.com', 'msn.com', 'mail.com', 'googlemail.com', 'hotmail.co.uk'];
  function distance(a, b) {
    var m = a.length, n = b.length, d = [], i, j;
    for (i = 0; i <= m; i++) { d[i] = [i]; }
    for (j = 1; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) {
      for (j = 1; j <= n; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[m][n];
  }
  function suggestEmail(v) {
    var at = v.lastIndexOf('@');
    if (at < 1) return '';
    var dom = v.slice(at + 1).toLowerCase();
    if (dom.length < 4 || DOMAINS.indexOf(dom) > -1) return '';
    var best = '', bestD = 3;
    DOMAINS.forEach(function (d) {
      var dist = distance(dom, d);
      if (dist < bestD) { bestD = dist; best = d; }
    });
    return best && bestD <= 2 ? v.slice(0, at + 1) + best : '';
  }
  var hint = $('#emailHint');
  function updateHint() {
    var s = suggestEmail(emailIn.value.trim());
    if (!s) { hint.hidden = true; hint.textContent = ''; return; }
    if (!hint.hidden && hint.dataset.s === s) return; // keep the button that is about to be clicked
    hint.dataset.s = s;
    hint.hidden = false;
    hint.textContent = 'Did you mean ';
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = s;
    b.addEventListener('click', function () {
      emailIn.value = s;
      hint.hidden = true;
      hint.dataset.s = '';
      emailIn.focus();
      emailIn.dispatchEvent(new Event('input', { bubbles: true }));
    });
    hint.appendChild(b);
    hint.appendChild(document.createTextNode('?'));
  }
  function normEmail() { return emailIn.value.trim().toLowerCase(); }
  function checkEmail(show) {
    var v = emailIn.value.trim();
    var msg = !v ? 'Enter your email address.' : !EMAIL_RE.test(v) ? 'Check the email address. It should look like name@example.com.' : '';
    if (show) { if (msg) setError(emailIn, msg); else setValid(emailIn); }
    return !msg;
  }
  var hintTimer = 0;
  emailIn.addEventListener('input', function () {
    delete fieldOf(emailIn).dataset.sticky;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(updateHint, 350);
    if (tried || fieldOf(emailIn).classList.contains('is-invalid')) checkEmail(true);
    if (MODE === 'signin') barcodeFor(EMAIL_RE.test(emailIn.value.trim()) ? normEmail() : '');
    else updatePass(passName(firstIn.value, lastIn.value), EMAIL_RE.test(emailIn.value.trim()) ? normEmail() : '');
  });
  emailIn.addEventListener('blur', function () {
    updateHint();
    if (emailIn.value.trim() && !fieldOf(emailIn).dataset.sticky) checkEmail(true);
  });

  /* prefill an email handed over from the other page (never through the URL) */
  (function prefill() {
    var v = readJSON(SS, PREFILL_KEY, null);
    if (v) { emailIn.value = v; drop(SS, PREFILL_KEY); }
  })();

  /* ---------------- password: show/hide and Caps Lock ---------------- */
  var toggle = $('.pw-toggle');
  toggle.addEventListener('click', function () {
    var show = pwIn.type === 'password';
    var start = pwIn.selectionStart, end = pwIn.selectionEnd;
    pwIn.type = show ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', String(show));
    toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    $('use', toggle).setAttribute('href', show ? '#i-eye-off' : '#i-eye');
    toggle.classList.remove('is-blink');
    void toggle.offsetWidth;
    toggle.classList.add('is-blink');
    pwIn.focus();
    try { pwIn.setSelectionRange(start, end); } catch (e) { /* not supported */ }
  });
  var caps = $('#capsNote');
  function capsCheck(e) {
    if (e.getModifierState) caps.hidden = !e.getModifierState('CapsLock');
  }
  pwIn.addEventListener('keydown', capsCheck);
  pwIn.addEventListener('keyup', capsCheck);
  pwIn.addEventListener('blur', function () { caps.hidden = true; });

  /* ---------------- Google: animated, and honest that it isn't wired up ---------------- */
  var gBtn = $('#googleBtn');
  gBtn.addEventListener('pointerdown', function (e) {
    var r = gBtn.getBoundingClientRect();
    var size = Math.max(r.width, r.height) * 2.2;
    var dot = document.createElement('span');
    dot.className = 'ripple';
    dot.style.width = dot.style.height = size + 'px';
    dot.style.left = (e.clientX - r.left - size / 2) + 'px';
    dot.style.top = (e.clientY - r.top - size / 2) + 'px';
    gBtn.appendChild(dot);
    dot.addEventListener('animationend', function () { dot.remove(); });
  });
  gBtn.addEventListener('click', function () {
    gBtn.classList.add('is-pressed');
    setTimeout(function () { gBtn.classList.remove('is-pressed'); }, 900);
    var note = $('#googleNote');
    note.hidden = false;
    note.style.animation = 'none';
    void note.offsetWidth;
    note.style.animation = '';
  });

  /* ---------------- letters that flip like a departures board ---------------- */
  function flipText(el, text) {
    el.setAttribute('aria-label', text);
    var word = document.createElement('span');
    word.className = 'flip-word';
    word.setAttribute('aria-hidden', 'true');
    Array.prototype.forEach.call(text, function (ch, i) {
      var c = document.createElement('span');
      c.textContent = ch;
      c.style.setProperty('--i', i);
      word.appendChild(c);
    });
    el.textContent = '';
    el.appendChild(word);
  }
  function flipNow(e) {
    if (reduceMotion) return;
    var el = e.currentTarget;
    el.classList.toggle('is-flipping', false);
    void el.offsetWidth;
    el.classList.toggle('is-flipping', true);
  }
  $$('[data-flip]').forEach(function (el) {
    flipText(el, el.textContent.trim());
    el.addEventListener('mouseenter', flipNow);
    el.addEventListener('focus', flipNow);
  });

  /* ---------------- views: the form or the signed-in panel ---------------- */
  var switchLink = $('.auth-switch');
  var switchWas = switchLink ? { text: switchLink.textContent, href: switchLink.getAttribute('href') } : null;
  function headerSignedIn(on) {
    if (!switchLink) return;
    flipText(switchLink, on ? 'Search flights' : switchWas.text);
    switchLink.setAttribute('href', on ? 'index.html#search' : switchWas.href);
  }
  function swap(fn) {
    if (document.startViewTransition && !reduceMotion) document.startViewTransition(fn);
    else fn();
  }
  function cardGreeting(s, how) {
    var first = String(s.first || 'traveller');
    if (first.length > 14) first = first.slice(0, 13) + '…';
    return how === 'created'
      ? ['Cleared for take-off, ' + first + '.', 'Your demo account is ready on this browser.']
      : ['Welcome back on board, ' + first + '.', 'Good to see you again.'];
  }
  function showSignedIn(s, how) {
    var first = s.first || 'traveller';
    var name = passName(s.first, s.last);
    var since = s.since || String(new Date().getFullYear());
    var copy = {
      created: {
        eyebrow: 'You’re on board',
        title: 'Welcome aboard, ' + first + '.',
        text: 'Your demo account for ' + s.email + ' is saved in this browser only, and you’re signed in until you close this tab. Saved trips and alerts will follow once ROAM has real accounts.'
      },
      signedin: {
        eyebrow: 'Cleared for take-off',
        title: 'Welcome back, ' + first + '.',
        text: 'You’re signed in to the demo account ' + s.email + (s.remember ? ' on this browser until you sign out.' : ' until you close this tab.')
      },
      already: {
        eyebrow: 'Signed in',
        title: 'You’re signed in, ' + first + '.',
        text: 'This browser is signed in to the demo account ' + s.email + '. Sign out first if you want to use a different one.'
      }
    }[how];
    swap(function () {
      $('#successEyebrow').textContent = copy.eyebrow;
      $('#successTitle').textContent = copy.title;
      $('#successText').textContent = copy.text;
      flow.hidden = true;
      success.hidden = false;
    });
    stampPass(name, since);
    barcodeFor(s.email);
    headerSignedIn(true);
    Card.celebrate.apply(null, cardGreeting(s, how));
    setTimeout(function () { success.focus({ preventScroll: true }); }, 60);
  }
  $('#signOutBtn').addEventListener('click', function () {
    clearSession();
    swap(function () {
      success.hidden = true;
      flow.hidden = false;
      resetSubmit();
      form.reset();
      $$('.auth-field', form).forEach(function (f) { f.classList.remove('is-invalid', 'is-valid'); });
      $$('.auth-err', form).forEach(function (e) { e.textContent = ''; });
      if (meter) renderMeter('');
      tried = false;
      setStatus('You’re signed out.', 'ok');
    });
    unstampPass();
    headerSignedIn(false);
    Card.restore();
    setTimeout(function () { emailIn.focus({ preventScroll: true }); }, 60);
  });

  if (!LS) setStatus('This browser is blocking site storage, so demo accounts can’t be saved here.', 'error');
  else if (!canHash) setStatus('Demo accounts need the secure (https) version of this page to protect your password.', 'error');

  /* ===================================================================
     CREATE ACCOUNT
     =================================================================== */
  var meter = $('.pw-meter');
  var COMMON = ['password', 'passw0rd', 'p@ssw0rd', 'qwerty', 'qwertyuiop', 'letmein', 'welcome', 'iloveyou', 'admin', 'abc', 'abcdef', 'football', 'monkey', 'dragon', 'sunshine', 'princess', 'roam', 'lagos', 'nigeria', 'travel'];
  function isCommon(pw) {
    var low = pw.toLowerCase();
    if (/^(.)\1+$/.test(low)) return true;                                  // aaaaaaaa
    if ('01234567890987654321'.indexOf(low) > -1 && low.length >= 6) return true; // 12345678
    if ('qwertyuiopasdfghjklzxcvbnm'.indexOf(low) > -1 && low.length >= 6) return true;
    var core = low.replace(/[\d!@#$%^&*._-]+$/, '').replace(/^[\d!@#$%^&*._-]+/, '');
    return COMMON.indexOf(core) > -1 || COMMON.indexOf(low) > -1;
  }
  function pwState(pw) {
    var rules = {
      len: pw.length >= 8,
      'case': /[a-z]/.test(pw) && /[A-Z]/.test(pw),
      num: /\d/.test(pw),
      sym: /[^A-Za-z0-9\s]/.test(pw) || /\s/.test(pw.trim())
    };
    var met = Object.keys(rules).filter(function (k) { return rules[k]; }).length;
    var level = met;
    if (pw.length >= 14 && met >= 2) level = Math.min(4, level + 1);
    var personal = false;
    if (MODE === 'signup') {
      var bits = [firstIn.value, lastIn.value, emailIn.value.split('@')[0]].map(function (x) { return x.trim().toLowerCase(); }).filter(function (x) { return x.length >= 3; });
      personal = bits.some(function (b) { return pw.toLowerCase().indexOf(b) > -1; });
    }
    var common = pw.length >= 6 && isCommon(pw);
    if (!pw) level = 0;
    else if (!rules.len || common || personal) level = Math.min(level, 1);
    return { rules: rules, level: level, common: common, personal: personal };
  }
  var LEVEL_TEXT = [
    'Choose a strong password.',
    'Still at the gate: too easy to guess.',
    'Taxiing: add one more item from the list.',
    'Lined up on the runway: good enough to take off.',
    'Cruising altitude: a strong password.'
  ];
  function renderMeter(pw) {
    var st = pwState(pw);
    meter.setAttribute('data-level', String(st.level));
    $$('#pwRules li').forEach(function (li) { li.classList.toggle('is-ok', !!st.rules[li.getAttribute('data-rule')]); });
    var text = LEVEL_TEXT[st.level];
    if (st.common) text = 'That one is on every list of common passwords. Try a phrase only you would use.';
    else if (st.personal) text = 'Leave your name and email out of your password.';
    $('#pwText').textContent = text;
    return st;
  }
  function checkPassword(show) {
    var pw = pwIn.value;
    var st = pwState(pw);
    var msg = !pw ? 'Create a password.'
      : !st.rules.len ? 'Use at least 8 characters.'
      : st.common ? 'Choose a less common password.'
      : st.personal ? 'Leave your name and email out of your password.'
      : st.level < 3 ? 'Make it stronger: add upper and lower case, a number or a symbol.'
      : '';
    if (show) { if (msg) setError(pwIn, msg); else setValid(pwIn); }
    return !msg;
  }
  var NAME_RE;
  try { NAME_RE = new RegExp("^[\\p{L}\\p{M}][\\p{L}\\p{M}' .\\-]*$", 'u'); } catch (e) { NAME_RE = /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ' .-]*$/; }
  function checkName(input, label, show) {
    var v = input.value.trim();
    var msg = !v ? 'Enter your ' + label + '.' : !NAME_RE.test(v) ? 'Use letters, spaces, hyphens or apostrophes.' : '';
    if (show) { if (msg) setError(input, msg); else setValid(input); }
    return !msg;
  }

  function initSignup() {
    function namesChanged() {
      updatePass(passName(firstIn.value, lastIn.value), EMAIL_RE.test(emailIn.value.trim()) ? normEmail() : '');
      if (pwIn.value) renderMeter(pwIn.value);
    }
    [[firstIn, 'first name'], [lastIn, 'last name']].forEach(function (pair) {
      pair[0].addEventListener('input', function () {
        namesChanged();
        if (tried || fieldOf(pair[0]).classList.contains('is-invalid')) checkName(pair[0], pair[1], true);
      });
      pair[0].addEventListener('blur', function () { if (pair[0].value.trim()) checkName(pair[0], pair[1], true); });
    });
    pwIn.addEventListener('input', function () {
      renderMeter(pwIn.value);
      if (tried || fieldOf(pwIn).classList.contains('is-invalid')) checkPassword(true);
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      tried = true;
      setStatus('');
      var ok = [
        [firstIn, checkName(firstIn, 'first name', true)],
        [lastIn, checkName(lastIn, 'last name', true)],
        [emailIn, checkEmail(true)],
        [pwIn, checkPassword(true)]
      ];
      var bad = ok.filter(function (p) { return !p[1]; });
      if (bad.length) {
        shake(submitBtn);
        bad[0][0].focus();
        setStatus(bad.length === 1 ? 'One thing to fix above.' : bad.length + ' things to fix above.', 'error');
        return;
      }
      if (!LS) { setStatus('This browser is blocking site storage, so the demo account can’t be saved.', 'error'); shake(submitBtn); return; }
      if (!canHash) { setStatus('Open the secure (https) version of this page to create a demo account.', 'error'); shake(submitBtn); return; }

      var email = normEmail();
      var all = accounts();
      if (all[email]) {
        setError(emailIn, 'There’s already a demo account for this email in this browser. <a href="login.html" data-prefill>Sign in instead</a>.', true);
        shake(submitBtn);
        emailIn.focus();
        return;
      }

      var first = firstIn.value.trim().replace(/\s+/g, ' ');
      var last = lastIn.value.trim().replace(/\s+/g, ' ');
      var salt = newSalt();
      var pw = pwIn.value;
      setBusy(true);
      Promise.all([hashPassword(pw, salt, ITER), wait(1500)]).then(function (res) {
        var since = String(new Date().getFullYear());
        all = accounts();
        all[email] = { first: first, last: last, salt: salt, hash: res[0], iter: ITER, created: new Date().toISOString() };
        if (!saveAccounts(all)) throw new Error('save');
        var s = { email: email, first: first, last: last, since: since, at: Date.now(), remember: false, demo: true };
        setSession(s, false);
        setDone('Account created');
        pwIn.value = '';
        return wait(750).then(function () { showSignedIn(s, 'created'); });
      }).catch(function () {
        resetSubmit();
        setStatus('Something went wrong saving the demo account. Please try again.', 'error');
      });
    });
  }

  /* ===================================================================
     SIGN IN
     =================================================================== */
  function fails() { var f = readJSON(LS, FAIL_KEY, {}); return f && typeof f === 'object' ? f : {}; }
  function saveFails(f) { writeJSON(LS, FAIL_KEY, f); }
  var lockTimer = 0;
  function lockCountdown(email) {
    clearInterval(lockTimer);
    function tick() {
      var rec = fails()[email];
      var left = rec && rec.until ? Math.ceil((rec.until - Date.now()) / 1000) : 0;
      if (left <= 0) {
        clearInterval(lockTimer);
        var f = fails(); delete f[email]; saveFails(f);
        submitBtn.disabled = false;
        $('.btn-submit__label', submitBtn).textContent = submitBtn.dataset.label;
        setError(pwIn, '');
        setStatus('You can try again now.', 'ok');
        return;
      }
      submitBtn.disabled = true;
      $('.btn-submit__label', submitBtn).textContent = 'Try again in ' + left + 's';
    }
    tick();
    lockTimer = setInterval(tick, 1000);
  }

  function initSignin() {
    pwIn.addEventListener('input', function () {
      if (fieldOf(pwIn).classList.contains('is-invalid') && pwIn.value) setError(pwIn, '');
    });
    emailIn.addEventListener('input', function () {
      clearInterval(lockTimer);
      var rec = fails()[normEmail()];
      if (rec && rec.until > Date.now()) lockCountdown(normEmail());
      else if (submitBtn.disabled && !submitBtn.classList.contains('is-busy')) { submitBtn.disabled = false; $('.btn-submit__label', submitBtn).textContent = submitBtn.dataset.label; }
    });

    var forgotBtn = $('#forgotBtn');
    var forgotPanel = $('#forgotPanel');
    forgotBtn.addEventListener('click', function () {
      var open = forgotPanel.hidden;
      forgotPanel.hidden = !open;
      forgotBtn.setAttribute('aria-expanded', String(open));
    });
    $('#removeAccountBtn').addEventListener('click', function () {
      if (!checkEmail(true)) { emailIn.focus(); setStatus('Enter the email of the demo account first.', 'error'); return; }
      var email = normEmail();
      var all = accounts();
      if (!all[email]) { setStatus('There’s no demo account for ' + email + ' in this browser.', 'error'); return; }
      if (!window.confirm('Remove the demo account for ' + email + ' from this browser? This can’t be undone.')) return;
      delete all[email];
      saveAccounts(all);
      var f = fails(); delete f[email]; saveFails(f);
      var s = getSession();
      if (s && s.email === email) clearSession();
      clearInterval(lockTimer);
      resetSubmit();
      setError(pwIn, '');
      setStatus('Removed. You can create the account again.', 'ok');
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      tried = true;
      setStatus('');
      var okEmail = checkEmail(true);
      var okPw = !!pwIn.value;
      if (!okPw) setError(pwIn, 'Enter your password.'); else setError(pwIn, '');
      if (!okEmail || !okPw) { shake(submitBtn); (okEmail ? pwIn : emailIn).focus(); return; }
      if (!LS) { setStatus('This browser is blocking site storage, so there are no demo accounts here.', 'error'); return; }
      if (!canHash) { setStatus('Open the secure (https) version of this page to sign in.', 'error'); return; }

      var email = normEmail();
      var rec = fails()[email];
      if (rec && rec.until > Date.now()) { lockCountdown(email); shake(submitBtn); return; }

      var acc = accounts()[email];
      var pw = pwIn.value;
      setBusy(true);
      var check = acc ? hashPassword(pw, acc.salt, acc.iter) : Promise.resolve(null);
      Promise.all([check, wait(1300)]).then(function (res) {
        if (!acc) {
          resetSubmit();
          setError(emailIn, 'There’s no demo account for this email in this browser. <a href="signup.html" data-prefill>Create one</a>.', true);
          shake(submitBtn);
          emailIn.focus();
          return;
        }
        if (res[0] !== acc.hash) {
          resetSubmit();
          var f = fails();
          var r = f[email] || { n: 0 };
          r.n += 1;
          var left = MAX_TRIES - r.n;
          if (left <= 0) { r.until = Date.now() + LOCK_MS; r.n = 0; }
          f[email] = r;
          saveFails(f);
          if (left <= 0) {
            setError(pwIn, 'Too many wrong passwords. Sign-in for this email is paused for 30 seconds.');
            lockCountdown(email);
          } else {
            setError(pwIn, 'That password doesn’t match this demo account. ' + left + (left === 1 ? ' try' : ' tries') + ' left before a short pause.');
          }
          shake(submitBtn);
          pwIn.select();
          return;
        }
        var f2 = fails(); delete f2[email]; saveFails(f2);
        var remember = !!(rememberIn && rememberIn.checked);
        var since = acc.created ? String(new Date(acc.created).getFullYear()) : String(new Date().getFullYear());
        var s = { email: email, first: acc.first, last: acc.last, since: since, at: Date.now(), remember: remember, demo: true };
        setSession(s, remember);
        setDone('Signed in');
        pwIn.value = '';
        return wait(700).then(function () { showSignedIn(s, 'signedin'); });
      }).catch(function () {
        resetSubmit();
        setStatus('Something went wrong checking the password. Please try again.', 'error');
      });
    });

    var startRec = emailIn.value && fails()[normEmail()];
    if (startRec && startRec.until > Date.now()) lockCountdown(normEmail());
  }

  /* hand the typed email to the other page when someone follows a "Sign in instead" link */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-prefill]');
    if (a && EMAIL_RE.test(emailIn.value.trim())) writeJSON(SS, PREFILL_KEY, emailIn.value.trim());
  });

  if (MODE === 'signup') initSignup(); else initSignin();

  /* already signed in on this browser */
  var existing = getSession();
  if (existing && existing.email && accounts()[existing.email]) {
    flow.hidden = true;
    success.hidden = false;
    $('#successEyebrow').textContent = 'Signed in';
    $('#successTitle').textContent = 'You’re signed in, ' + (existing.first || 'traveller') + '.';
    $('#successText').textContent = 'This browser is signed in to the demo account ' + existing.email + '. Sign out first if you want to use a different one.';
    headerSignedIn(true);
    Card.setCopy.apply(null, cardGreeting(existing, 'already').concat([{ instant: true }]));
    setTimeout(function () { stampPass(passName(existing.first, existing.last), existing.since); barcodeFor(existing.email); }, 600);
  } else if (existing) {
    clearSession(); // the account it pointed to was removed
  }
})();
