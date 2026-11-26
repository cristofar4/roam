/* ROAM: interactions */
(function () {
  'use strict';

  var R = window.ROAM;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------
     Data helpers
     ------------------------------------------------------------------ */
  var AP = {};
  R.AIRPORTS.forEach(function (a) { AP[a.code] = a; });
  var DEST_FLAT = [].concat(R.DESTINATIONS.city, R.DESTINATIONS.coast, R.DESTINATIONS.weekend, R.DESTINATIONS.wild);
  var DEST_BY_CODE = {};
  DEST_FLAT.forEach(function (d) { if (!DEST_BY_CODE[d.code]) DEST_BY_CODE[d.code] = d; });
  R.VIEWS.forEach(function (v) { if (!DEST_BY_CODE[v.code]) DEST_BY_CODE[v.code] = { name: v.name, code: v.code, ngn: v.ngn }; });

  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function seeded(str) {
    var a = hash(str);
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function km(a, b) {
    var toR = Math.PI / 180;
    var dLat = (b.lat - a.lat) * toR, dLon = (b.lon - a.lon) * toR;
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * 6371 * Math.asin(Math.sqrt(s));
  }
  function legMins(o, d) { return Math.round((km(AP[o], AP[d]) / 830 + 0.5) * 12) * 5; }
  function hasDirect(o, d) {
    if (o === 'LOS') return R.DIRECT_FROM_LOS.indexOf(d) > -1;
    if (d === 'LOS') return R.DIRECT_FROM_LOS.indexOf(o) > -1;
    return km(AP[o], AP[d]) < 2600;
  }
  function bestHubs(o, d) {
    var direct = km(AP[o], AP[d]);
    return R.HUBS
      .filter(function (h) { return h !== o && h !== d; })
      .map(function (h) { return { h: h, k: km(AP[o], AP[h]) + km(AP[h], AP[d]) }; })
      .sort(function (a, b) { return a.k - b.k; })
      .filter(function (x, i) { return i < 2 || x.k < direct * 1.5; })
      .map(function (x) { return x.h; });
  }
  function routeInfo(o, d) {
    if (hasDirect(o, d)) return { stops: 0, mins: legMins(o, d), via: [] };
    var h = bestHubs(o, d)[0];
    return { stops: 1, mins: legMins(o, h) + legMins(h, d) + 100, via: [h] };
  }
  function baseFare(o, d) {
    if (o === 'LOS' && DEST_BY_CODE[d]) return DEST_BY_CODE[d].ngn;
    return Math.round((260000 + km(AP[o], AP[d]) * 175) / 1000) * 1000;
  }
  var CABIN_MULT = { 'Economy': 1, 'Premium economy': 1.65, 'Business': 3.4, 'First': 5.6 };

  function dur(m) { return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm'; }
  function hhmm(m) { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  function stopsLabel(info) { return info.stops === 0 ? 'Direct' : info.stops === 1 ? '1 stop' : info.stops + ' stops'; }

  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function fromIso(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function sameDay(a, b) { return a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
  function nice(d) { return DOW[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()]; }
  function nightsBetween(a, b) { return Math.round((b - a) / 864e5); }

  /* ------------------------------------------------------------------
     State
     ------------------------------------------------------------------ */
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var firstDepart = addDays(today, 18);
  while (firstDepart.getDay() !== 1) firstDepart = addDays(firstDepart, 1);

  var state = {
    from: 'LOS', to: 'LHR',
    depart: firstDepart, ret: addDays(firstDepart, 7),
    trip: 'return', pax: { adults: 1, children: 0, infants: 0 }, cabin: 'Economy',
    currency: 'NGN', sort: 'best', direct: false, calStart: firstDepart
  };
  try { var savedCur = localStorage.getItem('roam-currency'); if (savedCur && R.RATES[savedCur]) state.currency = savedCur; } catch (e) { /* storage unavailable */ }

  function paxCount() { return state.pax.adults + state.pax.children + state.pax.infants; }
  function paxLabel() {
    var p = state.pax;
    if (!p.children && !p.infants) return p.adults + (p.adults === 1 ? ' adult' : ' adults');
    return paxCount() + ' travellers';
  }
  function paxFactor() { return state.pax.adults + state.pax.children * 0.75 + state.pax.infants * 0.1; }

  /* ------------------------------------------------------------------
     Money
     ------------------------------------------------------------------ */
  var fmtCache = {};
  function fmt(cur, compact, digits) {
    var key = cur + compact + digits;
    if (!fmtCache[key]) {
      var o = { style: 'currency', currency: cur, maximumFractionDigits: digits, minimumFractionDigits: 0 };
      try { o.currencyDisplay = 'narrowSymbol'; new Intl.NumberFormat('en', o); } catch (e) { o.currencyDisplay = 'symbol'; }
      if (compact) o.notation = 'compact';
      fmtCache[key] = new Intl.NumberFormat('en', o);
    }
    return fmtCache[key];
  }
  function money(ngn, style) {
    var cur = state.currency;
    var v = ngn / R.RATES[cur];
    if (style === 'compact' && v >= 10000) return fmt(cur, true, v >= 1e6 ? 2 : 0).format(v);
    return fmt(cur, false, 0).format(Math.round(v));
  }
  function renderPrices(root) {
    $$('[data-ngn]', root).forEach(function (el) { el.textContent = money(+el.dataset.ngn, el.dataset.fmt); });
  }

  /* ------------------------------------------------------------------
     Toasts
     ------------------------------------------------------------------ */
  var toastWrap = $('#toasts');
  function toast(msg, icon) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = '<svg aria-hidden="true"><use href="#' + (icon || 'i-plane') + '"/></svg><span></span>';
    t.lastChild.textContent = msg;
    toastWrap.appendChild(t);
    while (toastWrap.children.length > 3) toastWrap.firstChild.remove();
    setTimeout(function () { t.classList.add('is-out'); setTimeout(function () { t.remove(); }, 400); }, 3600);
  }

  /* ==================================================================
     NAVBAR
     ================================================================== */
  var nav = $('#nav');
  var navBar = $('#navBar');
  var navLinksWrap = $('#navLinks');
  var navLinks = $$('.nav__link');
  var jet = $('#navJet');
  var trail = $('#navTrail');
  var trailReveal = $('#navTrailReveal');
  var jetPos = null, jetRaf = 0, activeLink = navLinks[0], hovering = false, leaveTimer = 0;

  function setPerfs() {
    var br = navBar.getBoundingClientRect();
    var perfs = $$('.nav__perf', navBar).filter(function (p) { return p.offsetParent !== null; });
    navBar.style.setProperty('--p1', perfs[0] ? (perfs[0].getBoundingClientRect().left - br.left + 1) + 'px' : '-40px');
    navBar.style.setProperty('--p2', perfs[1] ? (perfs[1].getBoundingClientRect().left - br.left + 1) + 'px' : '-40px');
  }

  function linkPoint(a) {
    var r = a.getBoundingClientRect(), pr = navLinksWrap.getBoundingClientRect();
    return { x: r.left - pr.left + r.width / 2, y: pr.height - 13 };
  }
  function placeJet(p, ang) {
    jet.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px) rotate(' + (ang || 0) + 'deg)';
    jetPos = { x: p.x, y: p.y, ang: ang || 0 };
  }
  function flyTo(a) {
    if (!a || navLinksWrap.offsetParent === null) return;
    var to = linkPoint(a);
    if (!jetPos || reduceMotion) { placeJet(to, jetPos ? jetPos.ang : 0); return; }
    if (Math.abs(to.x - jetPos.x) < 2 && Math.abs(to.y - jetPos.y) < 2) return;
    cancelAnimationFrame(jetRaf);
    var from = { x: jetPos.x, y: jetPos.y };
    var span = Math.abs(to.x - from.x);
    var c = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - Math.min(24, 8 + span * 0.12) };
    var d = 'M' + from.x.toFixed(1) + ' ' + from.y.toFixed(1) + ' Q' + c.x.toFixed(1) + ' ' + c.y.toFixed(1) + ' ' + to.x.toFixed(1) + ' ' + to.y.toFixed(1);
    trail.setAttribute('d', d);
    trailReveal.setAttribute('d', d);
    var len = trailReveal.getTotalLength();
    trailReveal.style.strokeDasharray = len + ' ' + len;
    trailReveal.style.strokeDashoffset = len;
    trail.style.transition = 'none';
    trail.style.opacity = '1';
    var duration = 420 + span * 0.9;
    var t0 = performance.now();
    var dir = to.x >= from.x ? 1 : -1;
    function frame(now) {
      var t = Math.min(1, (now - t0) / duration);
      var e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      var u = 1 - e;
      var x = u * u * from.x + 2 * u * e * c.x + e * e * to.x;
      var y = u * u * from.y + 2 * u * e * c.y + e * e * to.y;
      var dx = 2 * u * (c.x - from.x) + 2 * e * (to.x - c.x);
      var dy = 2 * u * (c.y - from.y) + 2 * e * (to.y - c.y);
      var ang = Math.atan2(dy, dx) * 180 / Math.PI;
      if (t >= 1) ang = dir > 0 ? 0 : 180;
      placeJet({ x: x, y: y }, ang);
      trailReveal.style.strokeDashoffset = len * (1 - e);
      if (t < 1) jetRaf = requestAnimationFrame(frame);
      else {
        setTimeout(function () { trail.style.transition = 'opacity .9s ease'; trail.style.opacity = '0'; }, 120);
      }
    }
    jetRaf = requestAnimationFrame(frame);
  }
  function setActive(id) {
    var link = navLinks.filter(function (l) { return l.dataset.spy === id; })[0];
    if (!link || link === activeLink) return;
    navLinks.forEach(function (l) { l.classList.toggle('is-active', l === link); l.removeAttribute('aria-current'); });
    link.setAttribute('aria-current', 'true');
    activeLink = link;
    if (!hovering) flyTo(link);
  }
  navLinks.forEach(function (l) {
    l.addEventListener('mouseenter', function () { hovering = true; clearTimeout(leaveTimer); flyTo(l); });
    l.addEventListener('focus', function () { flyTo(l); });
    l.addEventListener('click', function () { setActive(l.dataset.spy); });
  });
  navLinksWrap.addEventListener('mouseleave', function () {
    leaveTimer = setTimeout(function () { hovering = false; flyTo(activeLink); }, 260);
  });
  navLinksWrap.addEventListener('focusout', function (e) {
    if (!navLinksWrap.contains(e.relatedTarget)) flyTo(activeLink);
  });

  /* scrollspy */
  var spyTargets = ['search', 'explore', 'departures', 'trips', 'help'].map(function (id) { return document.getElementById(id); });
  if ('IntersectionObserver' in window) {
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) setActive(en.target.id); });
    }, { rootMargin: '-45% 0px -50% 0px' });
    spyTargets.forEach(function (t) { if (t) spy.observe(t); });
  }

  /* mode, compaction, progress */
  var darkSections = $$('.hero, .deps, .trips, .sendoff, .foot');
  var progressFill = $('#navProgress');
  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var y = window.scrollY;
      var probe = navBar.getBoundingClientRect();
      var mid = probe.top + probe.height / 2;
      var dark = darkSections.some(function (s) { var r = s.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid; });
      nav.dataset.mode = dark ? 'night' : 'day';
      nav.classList.toggle('is-compact', y > 40);
      var max = document.documentElement.scrollHeight - window.innerHeight;
      progressFill.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, y / max) : 0) + ')';
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  /* world clock */
  var clockFlap = new SplitFlap($('#navClock'), { length: 9, stepMs: 55, maxSteps: 5, stagger: 28 });
  var clockSr = $('#clockSr');
  var clockIdx = 0;
  var clockFmt = {};
  function cityTime(tz) {
    if (!clockFmt[tz]) clockFmt[tz] = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
    return clockFmt[tz].format(new Date()).replace(/[^\d:]/g, '');
  }
  function tickClock() {
    var c = R.CLOCKS[clockIdx % R.CLOCKS.length];
    var t = cityTime(c[1]);
    clockFlap.set(c[0] + ' ' + t);
    clockSr.textContent = 'Local time at ' + c[0] + ': ' + t;
    clockIdx++;
  }

  /* currency */
  var curBtn = $('#currencyBtn'), curMenu = $('#currencyMenu'), curLabel = $('#currencyLabel');
  function setCurrency(cur) {
    state.currency = cur;
    curLabel.textContent = cur;
    curBtn.setAttribute('aria-label', 'Currency: ' + cur);
    $$('li', curMenu).forEach(function (li) { li.setAttribute('aria-selected', String(li.dataset.cur === cur)); });
    try { localStorage.setItem('roam-currency', cur); } catch (e) { /* storage unavailable */ }
    renderPrices();
    renderBoard(true);
    renderCal();
  }
  function closeCurrency() { curMenu.hidden = true; curBtn.setAttribute('aria-expanded', 'false'); }
  curBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    var open = curMenu.hidden;
    closeAllPopovers();
    curMenu.hidden = !open;
    curBtn.setAttribute('aria-expanded', String(open));
  });
  $$('li', curMenu).forEach(function (li) {
    li.tabIndex = 0;
    li.addEventListener('click', function () { setCurrency(li.dataset.cur); closeCurrency(); curBtn.focus(); });
    li.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); li.click(); }
      if (e.key === 'ArrowDown') { e.preventDefault(); (li.nextElementSibling || li).focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); (li.previousElementSibling || li).focus(); }
    });
  });

  /* mobile menu */
  var burger = $('#burger'), menu = $('#menu'), menuFlaps = [];
  $$('.menu__list a').forEach(function (a) {
    menuFlaps.push({ flap: new SplitFlap($('.flaps', a), { length: 8, stepMs: 60, maxSteps: 6, stagger: 30 }), label: a.dataset.label });
  });
  function openMenu() {
    menu.hidden = false;
    document.body.style.overflow = 'hidden';
    burger.setAttribute('aria-expanded', 'true');
    menuFlaps.forEach(function (m, i) { m.flap.set('', { instant: true }); m.flap.set(m.label, { delay: 120 + i * 90 }); });
    setTimeout(function () { $('#menuClose').focus(); }, 30);
  }
  function closeMenu() {
    menu.hidden = true;
    document.body.style.overflow = '';
    burger.setAttribute('aria-expanded', 'false');
  }
  burger.addEventListener('click', openMenu);
  $('#menuClose').addEventListener('click', function () { closeMenu(); burger.focus(); });
  $$('#menu a').forEach(function (a) { a.addEventListener('click', closeMenu); });

  /* ==================================================================
     HERO: a flight through the clouds
     ================================================================== */
  var hero = $('#hero');
  var heroFlap = new SplitFlap($('#heroBoard'), { length: 9, stepMs: 72, maxSteps: 9, stagger: 50 });
  var hudRoute = $('.hud__route');
  var viewIdx = 0, viewBusy = false, viewTimer = 0, heroVisible = true, hudHover = false;

  function titleCase(str) { return str.charAt(0).toUpperCase() + str.slice(1); }
  function applyHud(v) {
    var info = routeInfo('LOS', v.code);
    $('#hudCity').textContent = titleCase(v.name);
    $('#hudMeta').textContent = (info.stops ? '1 stop via ' + info.via[0] : 'Direct') + ' · ' + dur(info.mins);
    $('#hudTo').textContent = v.code;
    var price = $('#hudPrice');
    price.dataset.ngn = v.ngn;
    price.textContent = money(v.ngn);
    var img = $('#hudImg');
    if (img.getAttribute('src') !== v.img) {
      img.classList.add('is-fading');
      setTimeout(function () { img.src = v.img; img.classList.remove('is-fading'); }, 220);
    }
    $('#heroCitySr').textContent = v.name;
    hudRoute.classList.remove('is-flying');
    hudRoute.style.setProperty('--p', '8%');
    void hudRoute.offsetWidth;
    if (reduceMotion) { hudRoute.style.setProperty('--p', '52%'); return; }
    hudRoute.classList.add('is-flying');
    hudRoute.style.setProperty('--p', '80%');
  }
  function showView(i) {
    if (viewBusy || i === viewIdx) return;
    viewBusy = true;
    viewIdx = i;
    var v = R.VIEWS[i];
    var pre = new Image();
    pre.src = v.img;
    heroFlap.set(v.city);
    applyHud(v);
    setTimeout(function () { viewBusy = false; }, 450);
    scheduleView();
  }
  function nextView() { showView((viewIdx + 1) % R.VIEWS.length); }
  function scheduleView() {
    clearTimeout(viewTimer);
    viewTimer = setTimeout(function loop() {
      if (heroVisible && !hudHover && !document.hidden) nextView();
      else viewTimer = setTimeout(loop, 1500);
    }, 8500);
  }
  var hud = $('#hud');
  hud.addEventListener('mouseenter', function () { hudHover = true; });
  hud.addEventListener('mouseleave', function () { hudHover = false; });
  $('#hudNext').addEventListener('click', function () { if (!viewBusy) nextView(); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (en) { heroVisible = en[0].isIntersecting; }).observe(hero);
  }

  /* ---- the footage: real video from a window seat, descending into cloud ---- */
  var video = $('#heroVideo');
  var playBtn = $('#heroPlay');
  var conn = navigator.connection || {};
  var saveData = !!conn.saveData || /(^|-)2g$/.test(conn.effectiveType || '');
  var userPaused = reduceMotion || saveData;
  function pickSource() {
    var px = window.innerWidth * Math.min(window.devicePixelRatio || 1, 2);
    var ext = video.canPlayType('video/webm; codecs="vp9"') ? '.webm' : '.mp4';
    var src = (px > 1100 ? video.dataset.srcWide : video.dataset.srcMid) + ext;
    if (video.getAttribute('src') !== src) {
      var t = video.currentTime || 0;
      video.setAttribute('src', src);
      video.addEventListener('loadedmetadata', function once() { video.removeEventListener('loadedmetadata', once); try { video.currentTime = t; } catch (e) { /* not seekable yet */ } }, { once: true });
      if (!userPaused) playVideo();
    }
  }
  function playVideo() {
    var pr = video.play();
    if (pr && pr.catch) pr.catch(function () { setPlaying(false); });
  }
  function setPlaying(on) {
    playBtn.setAttribute('aria-pressed', String(!on));
    playBtn.setAttribute('aria-label', on ? 'Pause the background video' : 'Play the background video');
    $('use', playBtn).setAttribute('href', on ? '#i-pause' : '#i-play');
  }
  video.addEventListener('play', function () { setPlaying(true); });
  video.addEventListener('pause', function () { setPlaying(false); });
  playBtn.addEventListener('click', function () {
    if (video.paused) { userPaused = false; if (!video.getAttribute('src')) pickSource(); playVideo(); }
    else { userPaused = true; video.pause(); }
  });
  if (userPaused) { video.removeAttribute('autoplay'); video.preload = saveData ? 'none' : 'metadata'; video.poster = video.dataset.still; setPlaying(false); }
  if (!saveData) pickSource();
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (en) {
      if (en[0].isIntersecting) { if (!userPaused && video.getAttribute('src')) playVideo(); }
      else if (!video.paused) video.pause();
    }, { threshold: 0.05 }).observe(hero);
  }

  /* instruments follow the footage: take-off roll, lift-off, then the climb into cloud */
  var phaseEl = $('#hudPhase');
  function syncInstruments() {
    var d = video.duration || 20;
    var p = Math.min(1, (video.currentTime || 0) / d);
    var air = Math.max(0, (p - 0.1) / 0.9);
    var alt = p < 0.1 ? 0 : Math.round((air * 2400 + (Math.random() - 0.5) * 20) / 10) * 10;
    var spd = p < 0.1 ? Math.round(250 + (p / 0.1) * 40) : Math.round(295 + air * 75 + (Math.random() - 0.5) * 4);
    $('#hudAlt').textContent = Math.max(0, alt).toLocaleString('en') + ' ft';
    $('#hudSpd').textContent = spd + ' km/h';
    phaseEl.textContent = p < 0.1 ? 'Taking off for' : 'Climbing to';
  }
  video.addEventListener('timeupdate', syncInstruments);

  /* a slow push-in on the footage as the page scrolls */
  var heroTick = false;
  window.addEventListener('scroll', function () {
    if (heroTick || reduceMotion) return;
    heroTick = true;
    requestAnimationFrame(function () {
      heroTick = false;
      var hs = Math.max(0, Math.min(1, window.scrollY / (hero.offsetHeight || 1)));
      hero.style.setProperty('--hs', hs.toFixed(3));
    });
  }, { passive: true });

  $('#surprise').addEventListener('click', function () {
    var i;
    do { i = Math.floor(Math.random() * R.VIEWS.length); } while (i === viewIdx && R.VIEWS.length > 1);
    var v = R.VIEWS[i];
    showView(i);
    setPlace('to', v.code);
    pulse($('#fieldTo'));
    toast('How about ' + v.name + '? It is set as your destination.', 'i-spark');
  });
  $('#heroFind').addEventListener('click', function () { setTimeout(function () { pulse($('#fieldTo')); }, 500); });

  /* ==================================================================
     SEARCH PASS
     ================================================================== */
  var form = $('#searchForm');
  function pulse(el) { el.classList.remove('is-pulse'); void el.offsetWidth; el.classList.add('is-pulse'); setTimeout(function () { el.classList.remove('is-pulse'); }, 2600); }

  function movePill(group, pill) {
    var on = $('.is-on', group);
    if (!on || !pill) return;
    pill.style.left = on.offsetLeft + 'px';
    pill.style.width = on.offsetWidth + 'px';
  }

  /* trip type */
  var tripSeg = $('#tripType'), tripPill = $('.seg__pill', tripSeg);
  $$('button', tripSeg).forEach(function (b) {
    b.addEventListener('click', function () {
      $$('button', tripSeg).forEach(function (x) { x.classList.toggle('is-on', x === b); x.setAttribute('aria-checked', String(x === b)); });
      state.trip = b.dataset.trip;
      movePill(tripSeg, tripPill);
      $('#fieldReturn').classList.toggle('is-disabled', state.trip !== 'return');
      $('#returnInput').disabled = state.trip !== 'return';
      $('#leg2').hidden = state.trip !== 'multi';
      syncUI();
      renderResults();
    });
  });

  /* generic popovers */
  var dds = $$('.dd');
  // nudge an open popover so it never spills past the screen edges
  function keepInView(panel) {
    panel.style.translate = '';
    var r = panel.getBoundingClientRect();
    var vw = document.documentElement.clientWidth, pad = 12, dx = 0;
    if (r.left < pad) dx = pad - r.left;
    else if (r.right > vw - pad) dx = (vw - pad) - r.right;
    if (dx) panel.style.translate = Math.round(dx) + 'px 0';
    if (r.bottom > window.innerHeight - pad) panel.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
  }
  function closeAllPopovers(except) {
    dds.forEach(function (dd) {
      if (dd === except) return;
      $('.dd__btn', dd).setAttribute('aria-expanded', 'false');
      $('.dd__panel', dd).hidden = true;
    });
    if (except !== 'currency') closeCurrency();
  }
  dds.forEach(function (dd) {
    var btn = $('.dd__btn', dd), panel = $('.dd__panel', dd);
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = panel.hidden;
      closeAllPopovers(dd);
      panel.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      if (open) keepInView(panel);
    });
    panel.addEventListener('click', function (e) { e.stopPropagation(); });
  });
  document.addEventListener('click', function () { closeAllPopovers(); });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!menu.hidden) { closeMenu(); burger.focus(); return; }
    closeAllPopovers();
  });

  /* travellers */
  function renderPax() {
    $$('.pax').forEach(function (row) {
      var k = row.dataset.key, v = state.pax[k];
      $('output', row).textContent = v;
      var minus = $('[data-d="-1"]', row), plus = $('[data-d="1"]', row);
      var seats = state.pax.adults + state.pax.children;
      minus.disabled = k === 'adults' ? v <= 1 : v <= 0;
      plus.disabled = k === 'infants' ? v >= state.pax.adults : seats >= 9;
    });
    $('#paxLabel').textContent = paxLabel();
    $('#stubPax').textContent = paxCount();
  }
  $$('.pax').forEach(function (row) {
    $$('button', row).forEach(function (b) {
      b.addEventListener('click', function () {
        var k = row.dataset.key;
        state.pax[k] = Math.max(0, state.pax[k] + +b.dataset.d);
        if (state.pax.infants > state.pax.adults) state.pax.infants = state.pax.adults;
        renderPax();
        syncUI();
      });
    });
  });
  $('.dd__done').addEventListener('click', function () { closeAllPopovers(); renderResults(); });

  /* cabin */
  $$('#cabinPanel li').forEach(function (li) {
    li.tabIndex = 0;
    var pick = function () {
      state.cabin = li.dataset.cabin;
      $$('#cabinPanel li').forEach(function (x) { x.setAttribute('aria-selected', String(x === li)); });
      $('#cabinLabel').textContent = state.cabin;
      closeAllPopovers();
      syncUI();
      renderCal();
      renderResults();
    };
    li.addEventListener('click', pick);
    li.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
  });

  /* airports combobox */
  function setPlace(side, code) {
    state[side] = code;
    syncUI();
  }
  function airportMatches(q) {
    q = q.trim().toLowerCase();
    if (!q) return R.AIRPORTS.slice();
    var starts = [], contains = [];
    R.AIRPORTS.forEach(function (a) {
      var hay = (a.code + ' ' + a.city + ' ' + a.name + ' ' + a.country).toLowerCase();
      if (a.code.toLowerCase() === q || a.city.toLowerCase().indexOf(q) === 0) starts.push(a);
      else if (hay.indexOf(q) > -1) contains.push(a);
    });
    starts.sort(function (a, b) { return (a.code.toLowerCase() === q ? 0 : 1) - (b.code.toLowerCase() === q ? 0 : 1) || a.city.length - b.city.length || a.city.localeCompare(b.city); });
    return starts.concat(contains);
  }
  function combobox(side) {
    var input = $('#' + side + 'Input');
    var list = $('#' + side + 'List');
    var field = input.closest('.field');
    var items = [], active = -1;
    function render(q) {
      items = airportMatches(q);
      active = items.length ? 0 : -1;
      if (!items.length) {
        list.innerHTML = '<li class="ac__empty" role="option" aria-disabled="true">No airports match “' + q.replace(/[<>&"]/g, '') + '”. Try a city or a three-letter code.</li>';
      } else {
        list.innerHTML = items.map(function (a, i) {
          return '<li role="option" id="' + side + '-opt-' + i + '" aria-selected="' + (i === active) + '" data-code="' + a.code + '">' +
            '<span class="ac__code">' + a.code + '</span><span><b>' + a.city + '</b><span>' + a.name + ', ' + a.country + '</span></span></li>';
        }).join('');
      }
      input.setAttribute('aria-activedescendant', active > -1 ? side + '-opt-' + active : '');
    }
    function open() { list.hidden = false; input.setAttribute('aria-expanded', 'true'); field.classList.add('is-open'); }
    function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); field.classList.remove('is-open'); input.value = AP[state[side]].city; }
    function highlight(i) {
      var opts = $$('li[data-code]', list);
      if (!opts.length) return;
      active = (i + opts.length) % opts.length;
      opts.forEach(function (o, k) { o.setAttribute('aria-selected', String(k === active)); });
      opts[active].scrollIntoView({ block: 'nearest' });
      input.setAttribute('aria-activedescendant', side + '-opt-' + active);
    }
    function choose(code) { setPlace(side, code); close(); }
    input.addEventListener('focus', function () { render(''); open(); input.select(); setTimeout(function () { if (document.activeElement === input && input.value === AP[state[side]].city) input.select(); }, 0); });
    input.addEventListener('click', function () { if (list.hidden) { render(''); open(); input.select(); } });
    input.addEventListener('input', function () { render(input.value); open(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (list.hidden) { render(input.value); open(); } else highlight(active + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); highlight(active - 1); }
      else if (e.key === 'Enter') { if (!list.hidden && items[active]) { e.preventDefault(); choose(items[active].code); } }
      else if (e.key === 'Escape') { close(); }
      else if (e.key === 'Tab') { if (!list.hidden && items[active] && input.value.trim()) choose(items[active].code); else close(); }
    });
    input.addEventListener('blur', function () { setTimeout(function () { if (!list.hidden) close(); }, 160); });
    list.addEventListener('mousedown', function (e) {
      var li = e.target.closest('li[data-code]');
      if (li) { e.preventDefault(); choose(li.dataset.code); }
    });
    field.addEventListener('click', function (e) { if (e.target === field || e.target.classList.contains('field__sub') || e.target.classList.contains('field__label')) input.focus(); });
  }
  combobox('from');
  combobox('to');

  $('#swap').addEventListener('click', function () {
    var f = state.from; state.from = state.to; state.to = f;
    this.classList.toggle('is-spun');
    syncUI();
  });

  /* dates */
  function bindDate(fieldId, inputId, key) {
    var field = $(fieldId), input = $(inputId);
    field.addEventListener('click', function (e) {
      if (input.disabled) return;
      if (e.target !== input) { try { input.showPicker(); } catch (err) { input.focus(); } }
      else { try { input.showPicker(); } catch (err) { /* native picker opens on its own */ } }
    });
    input.addEventListener('change', function () {
      if (!input.value) return;
      var d = fromIso(input.value);
      if (d < today) d = today;
      if (key === 'depart') {
        var len = Math.max(1, nightsBetween(state.depart, state.ret));
        state.depart = d;
        if (state.ret <= d) state.ret = addDays(d, len);
        state.calStart = d;
      } else {
        state.ret = d <= state.depart ? addDays(state.depart, 1) : d;
      }
      syncUI();
      renderCal();
      renderResults();
    });
  }
  bindDate('#fieldDepart', '#departInput', 'depart');
  bindDate('#fieldReturn', '#returnInput', 'ret');
  $('#leg2Date').closest('.field').addEventListener('click', function () { try { $('#leg2Date').showPicker(); } catch (e) { /* ignore */ } });
  $('#leg2Date').addEventListener('change', function () { var d = fromIso(this.value); $('#leg2Text').textContent = nice(d); });
  $('#addLeg').addEventListener('click', function () { toast('Multi-city trips can have up to 5 flights.', 'i-plane'); });

  $('#directOnly').addEventListener('change', function () { state.direct = this.checked; renderResults(); });

  function syncUI() {
    var f = AP[state.from], t = AP[state.to];
    if (document.activeElement !== $('#fromInput')) $('#fromInput').value = f.city;
    if (document.activeElement !== $('#toInput')) $('#toInput').value = t.city;
    $('#fromSub').textContent = f.code + ' · ' + f.name;
    $('#toSub').textContent = t.code + ' · ' + t.name;
    $('#stubFrom').textContent = f.code;
    $('#stubTo').textContent = t.code;
    $('#stubClass').textContent = state.cabin;
    $('#stubDate').textContent = (state.depart.getDate() + ' ' + MON[state.depart.getMonth()]).toUpperCase();
    $('#departText').textContent = nice(state.depart);
    $('#departSub').textContent = String(state.depart.getFullYear());
    $('#departInput').value = iso(state.depart);
    $('#returnText').textContent = state.trip === 'return' ? nice(state.ret) : 'One way';
    var n = nightsBetween(state.depart, state.ret);
    $('#returnSub').textContent = state.trip === 'return' ? n + (n === 1 ? ' night' : ' nights') : 'No return flight';
    $('#returnInput').value = iso(state.ret);
    $('#returnInput').min = iso(addDays(state.depart, 1));
    $('#leg2From').value = t.city;
    $('#leg2FromSub').textContent = t.code + ' · ' + t.name;
    var dateText = state.trip === 'return'
      ? (state.depart.getMonth() === state.ret.getMonth()
        ? state.depart.getDate() + ' – ' + state.ret.getDate() + ' ' + MON[state.ret.getMonth()]
        : state.depart.getDate() + ' ' + MON[state.depart.getMonth()] + ' – ' + state.ret.getDate() + ' ' + MON[state.ret.getMonth()])
      : state.depart.getDate() + ' ' + MON[state.depart.getMonth()] + ' · One way';
    $('#resultsRoute').textContent = f.code + ' → ' + t.code + ' · ' + dateText + ' · ' + paxLabel() + ' · ' + state.cabin;
    $('#calRoute').textContent = f.code + ' → ' + t.code + ' · ' + (state.trip === 'oneway' ? 'One way' : 'Return') + ' · ' + state.cabin;
  }

  /* submit */
  var searchErr = $('#searchError');
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    searchErr.hidden = true;
    if (state.from === state.to) {
      searchErr.textContent = 'Your departure and destination are the same. Choose a different destination to see flights.';
      searchErr.hidden = false;
      pulse($('#fieldTo'));
      return;
    }
    var btn = $('#searchBtn');
    var label = $('.btn__label', btn);
    btn.classList.add('is-loading');
    label.textContent = 'Finding seats…';
    setTimeout(function () {
      btn.classList.remove('is-loading');
      label.textContent = 'Search flights';
      state.calStart = state.depart;
      renderCal();
      renderResults();
      document.getElementById('results').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
      toast(currentFlights.length + ' options found for ' + state.from + ' → ' + state.to + '.', 'i-check');
    }, reduceMotion ? 100 : 950);
  });

  /* ==================================================================
     TICKER
     ================================================================== */
  function buildTicker() {
    var items = DEST_FLAT.map(function (d) {
      return '<span class="ticker__item"><b>LOS</b><svg aria-hidden="true"><use href="#i-plane"/></svg><b>' + d.code + '</b><i>' + d.name + '</i> from <b data-ngn="' + d.ngn + '" data-fmt="compact"></b></span>';
    }).join('');
    var track = $('#ticker');
    track.innerHTML = items + items.replace(/class="ticker__item"/g, 'class="ticker__item" aria-hidden="true"');
  }

  /* ==================================================================
     FARE CALENDAR
     ================================================================== */
  function dayFare(date) {
    var base = baseFare(state.from, state.to) * CABIN_MULT[state.cabin] * (state.trip === 'oneway' ? 0.62 : 1);
    var adj = [0.12, 0.02, -0.07, -0.09, 0, 0.1, 0.04][date.getDay()];
    var m = date.getMonth(), d = date.getDate(), hol = 0;
    if (m === 11 && d >= 18 && d <= 24) hol = 0.14;
    else if (m === 11 && d >= 26) hol = 0.08;
    else if (m === 0 && d <= 3) hol = 0.1;
    var r = seeded(state.from + state.to + iso(date))();
    return Math.round(base * (1 + adj + hol + (r - 0.5) * 0.12) / 1000) * 1000;
  }
  var calDays = $('#calDays');
  var calLowest = null;
  function renderCal() {
    var days = [];
    for (var i = 0; i < 7; i++) {
      var dt = addDays(state.calStart, i);
      days.push({ d: dt, p: dayFare(dt) });
    }
    var prices = days.map(function (x) { return x.p; });
    var min = Math.min.apply(null, prices), max = Math.max.apply(null, prices);
    calLowest = days[prices.indexOf(min)];
    calDays.innerHTML = days.map(function (x, i) {
      var h = max === min ? 70 : 30 + 70 * (x.p - min) / (max - min);
      var low = x.p === min, sel = sameDay(x.d, state.depart);
      return '<button type="button" class="day' + (low ? ' is-low' : '') + (sel ? ' is-sel' : '') + '" role="radio" aria-checked="' + sel + '" style="--i:' + i + '" data-date="' + iso(x.d) + '" aria-label="' + nice(x.d) + ', ' + money(x.p) + (low ? ', lowest this week' : '') + '">' +
        (low ? '<span class="day__tag">Lowest</span>' : '') +
        '<span class="day__dow">' + DOW[x.d.getDay()] + '</span>' +
        '<span class="day__date">' + x.d.getDate() + '</span>' +
        '<span class="day__bar-wrap"><span class="day__bar" style="--h:' + h.toFixed(1) + '%"></span></span>' +
        '<span class="day__price">' + money(x.p, 'compact') + '</span></button>';
    }).join('');
    var end = addDays(state.calStart, 6);
    $('#calWeek').textContent = state.calStart.getMonth() === end.getMonth()
      ? state.calStart.getDate() + ' – ' + end.getDate() + ' ' + MON[end.getMonth()] + ' ' + end.getFullYear()
      : state.calStart.getDate() + ' ' + MON[state.calStart.getMonth()] + ' – ' + end.getDate() + ' ' + MON[end.getMonth()] + ' ' + end.getFullYear();
    $('#calPrev').disabled = addDays(state.calStart, -7) < addDays(today, -6);

    var selDay = days.filter(function (x) { return sameDay(x.d, state.depart); })[0];
    var box = $('#flexSaving');
    var ico = '<svg class="ico" aria-hidden="true"><use href="#i-swapdate"/></svg>';
    if (selDay && selDay.p > min) {
      box.innerHTML = ico + '<span>Fly <b>' + nice(calLowest.d) + '</b> instead of ' + nice(selDay.d) + ' and save <b>' + money(selDay.p - min) + '</b> per adult.</span>';
    } else if (selDay) {
      box.innerHTML = ico + '<span>Good timing. <b>' + nice(selDay.d) + '</b> already has the lowest fare this week.</span>';
    } else {
      box.innerHTML = ico + '<span>Lowest fare this week: <b>' + nice(calLowest.d) + '</b> at <b>' + money(min) + '</b> per adult.</span>';
    }
  }
  function moveDepart(d, announce) {
    var len = Math.max(1, nightsBetween(state.depart, state.ret));
    state.depart = d;
    state.ret = addDays(d, len);
    syncUI();
    renderCal();
    renderResults();
    if (announce) toast('Departure moved to ' + nice(d) + '. Return is ' + nice(state.ret) + '.', 'i-cal');
  }
  calDays.addEventListener('click', function (e) {
    var b = e.target.closest('.day');
    if (b) moveDepart(fromIso(b.dataset.date), true);
  });
  $('#calPrev').addEventListener('click', function () { state.calStart = addDays(state.calStart, -7); if (state.calStart < today) state.calStart = today; renderCal(); });
  $('#calNext').addEventListener('click', function () { state.calStart = addDays(state.calStart, 7); renderCal(); });
  $('#useCheapest').addEventListener('click', function () {
    if (calLowest && !sameDay(calLowest.d, state.depart)) moveDepart(calLowest.d, true);
    else toast('You are already on the cheapest day this week.', 'i-check');
  });

  /* ==================================================================
     DESTINATIONS
     ================================================================== */
  var bento = $('#bento');
  var tabs = $('#tabs'), tabBar = $('.tabs__bar', tabs);
  function postmark(id) {
    return '<svg class="postmark" viewBox="0 0 118 64" aria-hidden="true"><defs><path id="' + id + '" d="M86 50 a18 18 0 1 1 0.1 0"/></defs>' +
      '<circle cx="86" cy="32" r="25"/><circle cx="86" cy="32" r="12"/>' +
      '<text><textPath href="#' + id + '">LAGOS · LOS · ' + today.getFullYear() + ' ·</textPath></text>' +
      '<path d="M0 22 q7.5 -5 15 0 t15 0 t15 0 t12 0"/><path d="M0 32 q7.5 -5 15 0 t15 0 t15 0 t12 0"/><path d="M0 42 q7.5 -5 15 0 t15 0 t15 0 t12 0"/></svg>';
  }
  function renderBento(tab, animate) {
    var items = R.DESTINATIONS[tab];
    bento.innerHTML = items.map(function (d, i) {
      var info = routeInfo('LOS', d.code);
      var w = i === 0 ? 1200 : i === 1 ? 1200 : 760, h = i === 0 ? 1080 : i === 1 ? 560 : 680;
      return '<article class="dest">' +
        '<img class="dest__img" src="assets/img/' + d.img + '.webp" alt="' + d.alt + '" width="' + w + '" height="' + h + '"' + (tab === 'city' && i < 2 ? '' : ' loading="lazy"') + '>' +
        postmark('pm-' + tab + '-' + i) +
        '<div class="stamp"><div class="stamp__in"><span class="stamp__from">from</span><span class="stamp__price" data-ngn="' + d.ngn + '" data-fmt="compact">' + money(d.ngn, 'compact') + '</span><span class="stamp__code">LOS · ' + d.code + '</span></div></div>' +
        '<div class="dest__body"><div class="dest__text">' +
        '<p class="dest__meta"><span>LOS</span><svg aria-hidden="true"><use href="#i-plane"/></svg><span>' + d.code + '</span><span class="dest__stops">· ' + stopsLabel(info) + '</span><span>· ' + dur(info.mins) + '</span></p>' +
        '<h3 class="dest__city">' + d.name + '</h3>' +
        '<p class="dest__tag">' + d.tag + '</p></div>' +
        '<button class="dest__cta" type="button" data-code="' + d.code + '" aria-label="Find flights to ' + d.name + '"><span>Find flights</span><svg class="ico ico--sm" aria-hidden="true"><use href="#i-arrow-ur"/></svg></button>' +
        '</div></article>';
    }).join('');
    if (animate) { bento.classList.remove('is-swapping'); void bento.offsetWidth; bento.classList.add('is-swapping'); }
  }
  function moveTabBar() {
    var sel = $('[aria-selected="true"]', tabs);
    tabBar.style.left = sel.offsetLeft + 'px';
    tabBar.style.width = sel.offsetWidth + 'px';
  }
  function selectTab(btn, focus) {
    $$('[role="tab"]', tabs).forEach(function (t) {
      var on = t === btn;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    });
    bento.setAttribute('aria-labelledby', btn.id);
    moveTabBar();
    renderBento(btn.dataset.tab, true);
    if (focus) btn.focus();
    btn.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }
  $$('[role="tab"]', tabs).forEach(function (t, i, all) {
    t.addEventListener('click', function () { selectTab(t); });
    t.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); selectTab(all[(i + 1) % all.length], true); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); selectTab(all[(i - 1 + all.length) % all.length], true); }
    });
  });
  function loadDestination(code, name) {
    setPlace('to', code);
    document.getElementById('search').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    setTimeout(function () { pulse($('#fieldTo')); }, 450);
    toast((name || AP[code].city) + ' is loaded. Check your dates, then search.', 'i-pin');
  }
  bento.addEventListener('click', function (e) {
    var b = e.target.closest('.dest__cta');
    if (b) loadDestination(b.dataset.code, b.getAttribute('aria-label').replace('Find flights to ', ''));
  });

  /* ==================================================================
     DEPARTURES BOARD
     ================================================================== */
  var boardBody = $('#solariBody');
  var BOARD_ROWS = 6;
  var boardDeals = DEST_FLAT.concat([DEST_BY_CODE.LHR, DEST_BY_CODE.DBV]);
  var boardQueue = 0, boardRows = [], boardFlaps = [], boardTimer = 0, boardVisible = false;
  function lagosMinutes() {
    var t = cityTime('Africa/Lagos').split(':');
    return +t[0] * 60 + +t[1];
  }
  function viaLabel(info) { return info.stops === 0 ? 'DIRECT' : 'VIA ' + info.via[0]; }
  function statusFor(row, now) {
    var until = (row.time - now + 1440) % 1440;
    if (until <= 35) return ['boarding', 'Boarding'];
    if (until <= 60) return ['gate', 'Gate open'];
    return seeded(row.deal.code + row.time)() < 0.4 ? ['last', 'Last seats'] : ['time', 'On time'];
  }
  function nextDeal() { var d = boardDeals[boardQueue % boardDeals.length]; boardQueue++; return d; }
  function initBoardRows() {
    var now = lagosMinutes();
    var t = Math.ceil((now + 20) / 5) * 5;
    for (var i = 0; i < BOARD_ROWS; i++) {
      boardRows.push({ deal: nextDeal(), time: t % 1440 });
      t += 15 + Math.round(seeded('t' + i)() * 5) * 5;
    }
    boardBody.innerHTML = boardRows.map(function (r, i) {
      return '<div class="solari__row" role="row" data-i="' + i + '" tabindex="0">' +
        '<span role="cell" class="col-time"><span class="flaps flaps--board flaps--time"></span></span>' +
        '<span role="cell" class="col-dest"><span class="flaps flaps--board flaps--dest"></span></span>' +
        '<span role="cell" class="col-via"><span class="flaps flaps--board flaps--via"></span></span>' +
        '<span role="cell" class="col-fare"><span class="flaps flaps--board flaps--fare"></span></span>' +
        '<span role="cell" class="col-status solari__status"><span class="status"></span><span class="solari__go" aria-hidden="true"><svg class="ico ico--sm"><use href="#i-arrow-r"/></svg></span></span>' +
        '<span class="solari__sub" aria-hidden="true"><span class="solari__subtext"></span><span class="status"></span></span>' +
        '</div>';
    }).join('');
    $$('.solari__row', boardBody).forEach(function (row) {
      boardFlaps.push({
        time: new SplitFlap($('.flaps--time', row), { length: 5, stepMs: 60, maxSteps: 6, stagger: 22 }),
        dest: new SplitFlap($('.flaps--dest', row), { length: 12, stepMs: 60, maxSteps: 7, stagger: 22 }),
        via: new SplitFlap($('.flaps--via', row), { length: 7, stepMs: 60, maxSteps: 6, stagger: 22 }),
        fare: new SplitFlap($('.flaps--fare', row), { length: 7, stepMs: 60, maxSteps: 6, stagger: 22 })
      });
    });
  }
  function renderBoard(instant) {
    if (!boardRows.length) return;
    var now = lagosMinutes();
    $$('.solari__row', boardBody).forEach(function (rowEl, i) {
      var r = boardRows[i], d = r.deal, info = routeInfo('LOS', d.code);
      var st = statusFor(r, now);
      var f = boardFlaps[i];
      var o = { instant: instant, delay: instant ? 0 : i * 120 };
      f.time.set(hhmm(r.time), o);
      f.dest.set(d.name, o);
      f.via.set(viaLabel(info), o);
      f.fare.set(money(d.ngn, 'compact'), o);
      $$('.status', rowEl).forEach(function (s) { s.className = 'status status--' + st[0]; s.textContent = st[1]; });
      $('.solari__subtext', rowEl).innerHTML = (info.stops ? '1 stop via ' + info.via[0] : 'Direct') + ' · from <b>' + money(d.ngn) + '</b>';
      rowEl.setAttribute('aria-label', hhmm(r.time) + ' to ' + d.name + ', ' + (info.stops ? 'one stop via ' + info.via[0] : 'direct') + ', from ' + money(d.ngn) + ', ' + st[1] + '. Press Enter to load into your search.');
      rowEl.dataset.code = d.code;
      rowEl.dataset.name = d.name;
    });
  }
  function rollBoard() {
    boardRows.shift();
    var last = boardRows[boardRows.length - 1];
    boardRows.push({ deal: nextDeal(), time: (last.time + 15 + Math.round(Math.random() * 5) * 5) % 1440 });
    renderBoard(false);
  }
  function scheduleBoard() {
    clearTimeout(boardTimer);
    boardTimer = setTimeout(function () {
      if (boardVisible && !document.hidden) rollBoard();
      scheduleBoard();
    }, 9000);
  }
  boardBody.addEventListener('click', function (e) {
    var row = e.target.closest('.solari__row');
    if (row) loadDestination(row.dataset.code, row.dataset.name);
  });
  boardBody.addEventListener('keydown', function (e) {
    var row = e.target.closest('.solari__row');
    if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); loadDestination(row.dataset.code, row.dataset.name); }
  });
  var depsClock = $('#depsClock');
  function tickDepsClock() { depsClock.textContent = cityTime('Africa/Lagos'); }

  /* ==================================================================
     RESULTS
     ================================================================== */
  var resultsList = $('#resultsList');
  var currentFlights = [];
  var SLOTS = [23 * 60 + 5, 22 * 60 + 30, 14 * 60 + 10, 9 * 60 + 20, 1 * 60 + 45, 18 * 60 + 40, 11 * 60 + 55];
  function buildFlights() {
    var o = state.from, d = state.to;
    var rnd = seeded(o + d + iso(state.depart) + state.cabin);
    var base = baseFare(o, d) * CABIN_MULT[state.cabin] * (state.trip === 'oneway' ? 0.62 : 1);
    var hubs = bestHubs(o, d);
    var opts = [];
    if (hasDirect(o, d)) opts.push({ stops: 0, via: [], mins: legMins(o, d), f: 1.16 });
    var i = 0;
    while (opts.length < (hasDirect(o, d) ? 3 : 3) && i < hubs.length) {
      var h = hubs[i];
      opts.push({ stops: 1, via: [h], mins: legMins(o, h) + legMins(h, d) + 85 + Math.round(rnd() * 26) * 5, f: 1.02 - i * 0.04 });
      i++;
    }
    // a two-stop saver: the shortest sensible pair of connections
    var pair = null, bestK = Infinity, directK = km(AP[o], AP[d]);
    R.HUBS.forEach(function (a) {
      R.HUBS.forEach(function (b) {
        if (a === b || a === o || b === o || a === d || b === d) return;
        var k2 = km(AP[o], AP[a]) + km(AP[a], AP[b]) + km(AP[b], AP[d]);
        if (k2 < bestK && km(AP[a], AP[b]) > 500 && opts.every(function (x) { return x.via[0] !== a || x.stops !== 1; })) { bestK = k2; pair = [a, b]; }
      });
    });
    if (pair && bestK < directK * 1.35) {
      opts.push({ stops: 2, via: pair, mins: legMins(o, pair[0]) + legMins(pair[0], pair[1]) + legMins(pair[1], d) + 230 + Math.round(rnd() * 20) * 5, f: 0.86 });
    } else if (hubs[i]) {
      opts.push({ stops: 1, via: [hubs[i]], mins: legMins(o, hubs[i]) + legMins(hubs[i], d) + 240 + Math.round(rnd() * 12) * 5, f: 0.9 });
    }
    var slots = SLOTS.slice().sort(function () { return rnd() - 0.5; });
    var k = km(AP[o], AP[d]);
    var flights = opts.slice(0, 4).map(function (x, n) {
      var dep = slots[n];
      var arrAbs = dep + x.mins + (AP[d].tz - AP[o].tz) * 60;
      var perAdult = Math.round(base * x.f * (0.95 + rnd() * 0.1) / 1000) * 1000;
      return {
        id: n, stops: x.stops, via: x.via, mins: x.mins, dep: dep,
        arr: ((arrAbs % 1440) + 1440) % 1440, plus: Math.floor(arrAbs / 1440),
        perAdult: perAdult, total: Math.round(perAdult * paxFactor() / 1000) * 1000,
        co2: Math.round(k * (1 + x.stops * 0.14) * 0.095)
      };
    });
    var prices = flights.map(function (f) { return f.total; }), times = flights.map(function (f) { return f.mins; });
    var pMin = Math.min.apply(null, prices), pMax = Math.max.apply(null, prices);
    var tMin = Math.min.apply(null, times), tMax = Math.max.apply(null, times);
    var cMin = Math.min.apply(null, flights.map(function (f) { return f.co2; }));
    flights.forEach(function (f) {
      f.score = 0.55 * (pMax === pMin ? 0 : (f.total - pMin) / (pMax - pMin)) + 0.45 * (tMax === tMin ? 0 : (f.mins - tMin) / (tMax - tMin));
      f.tags = [];
    });
    var best = flights.slice().sort(function (a, b) { return a.score - b.score; })[0];
    best.tags.push('best');
    flights.forEach(function (f) {
      if (f.total === pMin) f.tags.push('price');
      if (f.mins === tMin) f.tags.push('fast');
      if (f.co2 === cMin) f.tags.push('co2');
    });
    return flights;
  }
  var TAGS = {
    best: ['tag--best', 'i-spark', 'Best balance'],
    price: ['tag--price', 'i-check', 'Lowest price'],
    fast: ['tag--fast', 'i-plane', 'Fastest'],
    co2: ['tag--co2', 'i-leaf', 'Lower CO₂']
  };
  function flightHTML(f, n) {
    var o = state.from, d = state.to;
    var stopsText = f.stops === 0 ? 'Direct' : (f.stops === 1 ? '1 stop · ' : '2 stops · ') + f.via.join(', ');
    var dots = f.via.map(function (v, i) { return '<i style="left:' + ((i + 1) / (f.via.length + 1) * 100).toFixed(1) + '%"></i>'; }).join('');
    var tags = f.tags.map(function (t) { var x = TAGS[t]; return '<span class="tag ' + x[0] + '"><svg aria-hidden="true"><use href="#' + x[1] + '"/></svg>' + x[2] + '</span>'; }).join('');
    var per = (state.trip === 'oneway' ? 'One way' : 'Return') + ' · ' + paxLabel();
    var tiers = [
      { name: 'Light', mult: 1, items: [[1, 'Personal item'], [1, '7 kg cabin bag'], [0, 'Checked bag'], [0, 'Date changes']] },
      { name: 'Classic', mult: 1.16, items: [[1, '7 kg cabin bag'], [1, '23 kg checked bag'], [1, 'Standard seat choice'], [0, 'Free date changes']] },
      { name: 'Flex', mult: 1.38, items: [[1, '2 × 23 kg checked bags'], [1, 'Any seat, free'], [1, 'Free date changes'], [1, 'Refundable, small fee']] }
    ];
    var fares = tiers.map(function (t, i) {
      var price = Math.round(f.total * t.mult / 1000) * 1000;
      return '<div class="fare' + (i === 1 ? ' fare--pick' : '') + '"><div class="fare__head"><span class="fare__name">' + t.name + '</span><span class="fare__price" data-ngn="' + price + '">' + money(price) + '</span></div><ul>' +
        t.items.map(function (it) { return '<li' + (it[0] ? '' : ' class="is-no"') + '><svg aria-hidden="true"><use href="#' + (it[0] ? 'i-check' : 'i-close') + '"/></svg>' + it[1] + '</li>'; }).join('') +
        '</ul><button type="button" class="btn ' + (i === 1 ? 'btn--primary' : 'btn--paper') + ' btn--sm btn--block" data-tier="' + t.name + '" data-price="' + price + '">Choose ' + t.name + '</button></div>';
    }).join('');
    return '<article class="flight" data-id="' + f.id + '">' +
      '<div class="flight__main"><div class="flight__info">' +
      '<div class="flight__top"><span class="flight__name"><span class="flight__tail"><svg aria-hidden="true"><use href="#i-plane"/></svg></span>Option ' + String(n + 1).padStart(2, '0') + '</span>' + tags + '</div>' +
      '<div class="flight__times">' +
      '<div class="flight__t"><b>' + hhmm(f.dep) + '</b><span>' + o + '</span></div>' +
      '<div class="flight__path"><div class="flight__dur">' + dur(f.mins) + '</div><div class="flight__line" aria-hidden="true">' + dots + '<svg><use href="#i-plane"/></svg></div><div class="flight__stops' + (f.stops ? '' : ' is-direct') + '">' + stopsText + '</div></div>' +
      '<div class="flight__t flight__t--arr"><b>' + hhmm(f.arr) + (f.plus > 0 ? '<sup>+' + f.plus + '</sup>' : '') + '</b><span>' + d + '</span></div>' +
      '</div></div>' +
      '<div class="flight__price"><div><span class="flight__amount" data-ngn="' + f.total + '">' + money(f.total) + '</span><span class="flight__per">' + per + '</span></div>' +
      '<button type="button" class="flight__btn" aria-expanded="false" aria-controls="fares-' + f.id + '">View fares <svg class="ico ico--sm" aria-hidden="true"><use href="#i-chev"/></svg></button></div>' +
      '</div><div class="fares" id="fares-' + f.id + '" hidden>' + fares + '</div></article>';
  }
  var SORTS = {
    best: function (a, b) { return a.score - b.score; },
    price: function (a, b) { return a.total - b.total; },
    fast: function (a, b) { return a.mins - b.mins; },
    stops: function (a, b) { return a.stops - b.stops || a.mins - b.mins; }
  };
  function renderResults() {
    currentFlights = buildFlights();
    var shown = currentFlights.slice().sort(SORTS[state.sort]);
    var note = '';
    if (state.direct) {
      var direct = shown.filter(function (f) { return f.stops === 0; });
      if (direct.length) shown = direct;
      else note = '<p class="search__error" style="margin:0">No direct flights on this route. Showing the best options with stops.</p>';
    }
    resultsList.innerHTML = note + shown.map(flightHTML).join('');
  }
  function sortResults(kind) {
    state.sort = kind;
    var cards = $$('.flight', resultsList);
    var first = new Map(cards.map(function (c) { return [c, c.getBoundingClientRect().top]; }));
    var byId = {};
    currentFlights.forEach(function (f) { byId[f.id] = f; });
    cards.sort(function (a, b) { return SORTS[kind](byId[a.dataset.id], byId[b.dataset.id]); });
    cards.forEach(function (c) { resultsList.appendChild(c); });
    if (reduceMotion) return;
    cards.forEach(function (c) {
      var dy = first.get(c) - c.getBoundingClientRect().top;
      if (Math.abs(dy) > 1) c.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.2,.7,.2,1)' });
    });
  }
  var sortGroup = $('#sort'), sortPill = $('.sort__pill', sortGroup);
  function moveSortPill() {
    var on = $('.is-on', sortGroup);
    sortPill.style.transform = 'translate(' + on.offsetLeft + 'px,' + on.offsetTop + 'px)';
    sortPill.style.width = on.offsetWidth + 'px';
    sortPill.style.height = on.offsetHeight + 'px';
  }
  $$('button', sortGroup).forEach(function (b) {
    b.addEventListener('click', function () {
      $$('button', sortGroup).forEach(function (x) { x.classList.toggle('is-on', x === b); x.setAttribute('aria-checked', String(x === b)); });
      moveSortPill();
      sortResults(b.dataset.sort);
    });
  });
  resultsList.addEventListener('click', function (e) {
    var btn = e.target.closest('.flight__btn');
    if (btn) {
      var panel = document.getElementById(btn.getAttribute('aria-controls'));
      var open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      panel.hidden = !open;
      return;
    }
    var pick = e.target.closest('[data-tier]');
    if (pick) {
      var card = pick.closest('.flight');
      $$('.fare', card).forEach(function (x) { x.classList.toggle('fare--pick', x.contains(pick)); });
      $$('.fare .btn', card).forEach(function (x) { x.className = 'btn btn--sm btn--block ' + (x === pick ? 'btn--primary' : 'btn--paper'); });
      toast(pick.dataset.tier + ' fare chosen: ' + money(+pick.dataset.price) + '. This demo stops before checkout.', 'i-check');
    }
  });
  $('#trackPrice').addEventListener('change', function () {
    toast(this.checked ? 'Price tracking is on for ' + state.from + ' → ' + state.to + '.' : 'Price tracking is off.', 'i-bell');
  });

  /* ==================================================================
     NEWSLETTER
     ================================================================== */
  var newsForm = $('#newsForm');
  newsForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('#newsEmail'), msg = $('#newsMsg'), field = $('.news__field', newsForm);
    var v = input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) {
      field.classList.add('is-error');
      msg.className = 'news__msg is-error';
      msg.textContent = 'Enter a full email address, like name@example.com.';
      input.focus();
      return;
    }
    field.classList.remove('is-error');
    newsForm.classList.add('is-done');
    msg.className = 'news__msg is-ok';
    msg.textContent = 'You are on the list. Look out for the first fare drop from ROAM.';
  });
  $('#newsEmail').addEventListener('input', function () { $('.news__field', newsForm).classList.remove('is-error'); });

  /* ==================================================================
     REVEALS
     ================================================================== */
  function setupReveals() {
    if (!('IntersectionObserver' in window) || reduceMotion) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var el = en.target;
        io.unobserve(el);
        if (el.classList.contains('reveal')) el.classList.add('is-in');
        if (el.id === 'cal') el.classList.add('is-in');
        if (el.classList.contains('sendoff')) {
          el.classList.add('is-flying');
          var anim = $('#sendoffFly');
          try { anim.beginElement(); } catch (err) { /* SMIL unsupported */ }
        }
      });
    }, { threshold: 0.12 });
    $$('.reveal, .sendoff').forEach(function (el) { io.observe(el); });

    var boardIo = new IntersectionObserver(function (en) { boardVisible = en[0].isIntersecting; }, { threshold: 0.2 });
    boardIo.observe($('#solari'));
  }

  /* brand replay */
  $('#brand').addEventListener('mouseenter', function () {
    try { $('#brandFly').beginElement(); } catch (e) { /* SMIL unsupported */ }
  });

  /* ==================================================================
     LAYOUT SYNC
     ================================================================== */
  function layout() {
    setPerfs();
    movePill(tripSeg, tripPill);
    moveSortPill();
    moveTabBar();
    if (navLinksWrap.offsetParent !== null) placeJet(linkPoint(activeLink), jetPos ? jetPos.ang : 0);
    pickSource();
  }
  var rsz = 0;
  window.addEventListener('resize', function () {
    clearTimeout(rsz);
    rsz = setTimeout(function () {
      layout();
      $$('.dd__panel, .currency__menu').forEach(function (p) { if (!p.hidden) keepInView(p); });
    }, 80);
  });
  curBtn.addEventListener('click', function () { if (!curMenu.hidden) keepInView(curMenu); });

  /* ==================================================================
     INIT
     ================================================================== */
  $('#departInput').min = iso(today);
  $('#returnInput').min = iso(addDays(today, 1));
  $('#leg2Date').min = iso(today);
  var leg2 = addDays(state.depart, 4);
  $('#leg2Date').value = iso(leg2);
  $('#leg2Text').textContent = nice(leg2);

  curLabel.textContent = state.currency;
  $$('li', curMenu).forEach(function (li) { li.setAttribute('aria-selected', String(li.dataset.cur === state.currency)); });

  syncUI();
  renderPax();
  buildTicker();
  renderCal();
  renderBento('city', false);
  initBoardRows();
  renderBoard(true);
  renderResults();
  applyHud(R.VIEWS[0]);
  renderPrices();
  layout();
  onScroll();
  setupReveals();

  tickClock();
  setInterval(tickClock, 4000);
  tickDepsClock();
  setInterval(tickDepsClock, 15000);
  scheduleBoard();

  // hero opening: roll the board while the footage fades up
  setTimeout(function () { heroFlap.set(R.VIEWS[0].city); }, reduceMotion ? 0 : 700);
  scheduleView();

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  window.addEventListener('load', layout);
})();
