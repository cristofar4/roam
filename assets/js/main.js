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
  // sample round-trip fare per adult, economy (same in both directions)
  function baseFare(o, d) {
    if (o === 'LOS' && DEST_BY_CODE[d]) return DEST_BY_CODE[d].ngn;
    if (d === 'LOS' && DEST_BY_CODE[o]) return DEST_BY_CODE[o].ngn;
    return Math.round((260000 + km(AP[o], AP[d]) * 175) / 1000) * 1000;
  }
  var CABIN_MULT = { 'Economy': 1, 'Premium economy': 1.65, 'Business': 3.4, 'First': 5.6 };
  // share of the round-trip fare charged for each flight, by trip type
  var LEG_SHARE = { 'return': 0.5, oneway: 0.62, multi: 0.6 };
  // busier days cost more: weekday pattern plus the December holiday peak
  function dateFactor(date) {
    var adj = [0.12, 0.02, -0.07, -0.09, 0, 0.1, 0.04][date.getDay()];
    var m = date.getMonth(), d = date.getDate();
    if (m === 11 && d >= 18 && d <= 24) adj += 0.14;
    else if (m === 11 && d >= 26) adj += 0.08;
    else if (m === 0 && d <= 3) adj += 0.1;
    return 1 + adj;
  }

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
    currency: 'NGN', sort: 'best', direct: false, flex: true, calStart: firstDepart,
    legs: [], // multi-city flights 2 to 5: { from, to, date, fromAuto }
    tried: false // true once a search was submitted, so missing fields get flagged
  };
  try { var savedCur = localStorage.getItem('roam-currency'); if (savedCur && R.RATES[savedCur]) state.currency = savedCur; } catch (e) { /* storage unavailable */ }

  function paxCount() { return state.pax.adults + state.pax.children + state.pax.infants; }
  function paxLabel() {
    var p = state.pax;
    if (!p.children && !p.infants) return p.adults + (p.adults === 1 ? ' adult' : ' adults');
    return paxCount() + ' travellers';
  }
  function paxFactor() { return state.pax.adults + state.pax.children * R.PAX_PRICE.children + state.pax.infants * R.PAX_PRICE.infants; }
  function tripName() { return state.trip === 'return' ? 'Round trip' : state.trip === 'oneway' ? 'One way' : 'Multi-city'; }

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
      if (state.trip === 'multi' && !state.legs.length) {
        state.legs.push({ from: state.to, to: state.to === 'CDG' ? 'AMS' : 'CDG', date: addDays(state.depart, 4), fromAuto: true });
      }
      $('#leg2').hidden = state.trip !== 'multi';
      if (state.trip === 'multi') renderLegs();
      refresh();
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
        refresh();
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
    if (side === 'to' && state.legs[0] && state.legs[0].fromAuto) state.legs[0].from = code;
    refresh();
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
  // one airport picker; getCode/setCode connect it to whichever part of the itinerary it edits
  function combobox(input, list, getCode, setCode, idp) {
    var field = input.closest('.field');
    var items = [], active = -1;
    function cityOf() { var c = getCode(); return c ? AP[c].city : ''; }
    function render(q) {
      items = airportMatches(q);
      active = items.length ? 0 : -1;
      if (!items.length) {
        list.innerHTML = '<li class="ac__empty" role="option" aria-disabled="true">No airports match “' + q.replace(/[<>&"]/g, '') + '”. Try a city or a three-letter code.</li>';
      } else {
        list.innerHTML = items.map(function (a, i) {
          return '<li role="option" id="' + idp + '-opt-' + i + '" aria-selected="' + (i === active) + '" data-code="' + a.code + '">' +
            '<span class="ac__code">' + a.code + '</span><span><b>' + a.city + '</b><span>' + a.name + ', ' + a.country + '</span></span></li>';
        }).join('');
      }
      input.setAttribute('aria-activedescendant', active > -1 ? idp + '-opt-' + active : '');
    }
    function open() { list.hidden = false; input.setAttribute('aria-expanded', 'true'); field.classList.add('is-open'); }
    function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); field.classList.remove('is-open'); input.value = cityOf(); }
    function highlight(i) {
      var opts = $$('li[data-code]', list);
      if (!opts.length) return;
      active = (i + opts.length) % opts.length;
      opts.forEach(function (o, k) { o.setAttribute('aria-selected', String(k === active)); });
      opts[active].scrollIntoView({ block: 'nearest' });
      input.setAttribute('aria-activedescendant', idp + '-opt-' + active);
    }
    function choose(code) { close(); setCode(code); }
    input.addEventListener('focus', function () { render(''); open(); input.select(); setTimeout(function () { if (document.activeElement === input && input.value === cityOf()) input.select(); }, 0); });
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
  combobox($('#fromInput'), $('#fromList'), function () { return state.from; }, function (c) { setPlace('from', c); }, 'from');
  combobox($('#toInput'), $('#toList'), function () { return state.to; }, function (c) { setPlace('to', c); }, 'to');

  $('#swap').addEventListener('click', function () {
    var f = state.from; state.from = state.to; state.to = f;
    if (state.legs[0] && state.legs[0].fromAuto) state.legs[0].from = state.to;
    this.classList.toggle('is-spun');
    refresh();
  });

  /* dates */
  function openPicker(input, e) {
    if (input.disabled) return;
    try { input.showPicker(); } catch (err) { if (!e || e.target !== input) input.focus(); }
  }
  // moving the departure keeps the trip length and the spacing between multi-city flights
  function shiftDepart(d) {
    var delta = nightsBetween(state.depart, d);
    var len = Math.max(0, nightsBetween(state.depart, state.ret));
    state.depart = d;
    if (state.ret < d) state.ret = addDays(d, len);
    state.legs.forEach(function (l) { l.date = addDays(l.date, delta); });
  }
  function bindDate(fieldId, inputId, key) {
    var field = $(fieldId), input = $(inputId);
    field.addEventListener('click', function (e) { openPicker(input, e); });
    input.addEventListener('change', function () {
      if (!input.value) return;
      var d = fromIso(input.value);
      if (key === 'depart') { shiftDepart(d); autoCalStart(); }
      else state.ret = d;
      refresh();
    });
  }
  bindDate('#fieldDepart', '#departInput', 'depart');
  bindDate('#fieldReturn', '#returnInput', 'ret');

  /* multi-city: flights 2 to 5 */
  var legsWrap = $('#leg2');
  var MAX_FLIGHTS = 5;
  function legPlaceHTML(side, i) {
    var n = i + 2, id = 'leg' + (side === 'from' ? 'From' : 'To') + i;
    return '<div class="field field--place" data-leg-' + side + '="' + i + '"><svg class="field__ico"><use href="#i-' + (side === 'from' ? 'takeoff' : 'landing') + '"/></svg>' +
      '<label class="field__label" for="' + id + '">Flight ' + n + ' ' + side + '</label>' +
      '<input class="field__input" id="' + id + '" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="' + id + 'List" spellcheck="false" placeholder="City or airport">' +
      '<span class="field__sub"></span><ul class="ac" id="' + id + 'List" role="listbox" aria-label="Flight ' + n + (side === 'from' ? ' departure' : ' arrival') + ' airports" hidden></ul></div>';
  }
  function legRowHTML(leg, i) {
    var n = i + 2, full = state.legs.length >= MAX_FLIGHTS - 1;
    var action = i === 0
      ? '<button type="button" class="field field--add" data-add-leg' + (full ? ' disabled' : '') + '><span>+ Add another flight</span><span class="field__sub">' + (full ? 'Maximum of 5 flights' : 'Up to 5 flights') + '</span></button>'
      : '<button type="button" class="field field--add field--remove" data-remove-leg="' + i + '"><span>Remove flight ' + n + '</span><span class="field__sub">Keeps the other flights</span></button>';
    return '<div class="pass__fields pass__fields--leg2" data-leg="' + i + '"><div class="pair">' +
      legPlaceHTML('from', i) + '<span class="swap swap--ghost" aria-hidden="true"><svg class="ico"><use href="#i-arrow-r"/></svg></span>' + legPlaceHTML('to', i) + '</div>' +
      '<div class="field field--date" data-leg-date="' + i + '"><svg class="field__ico"><use href="#i-cal"/></svg><label class="field__label" for="legDate' + i + '">Flight ' + n + ' date</label>' +
      '<span class="field__value"></span><span class="field__sub"></span><input class="field__date" id="legDate' + i + '" type="date" min="' + iso(today) + '"></div>' +
      action + '</div>';
  }
  function renderLegs() {
    legsWrap.innerHTML = state.legs.map(legRowHTML).join('');
    state.legs.forEach(function (leg, i) {
      combobox($('#legFrom' + i), $('#legFrom' + i + 'List'), function () { return state.legs[i] && state.legs[i].from; },
        function (c) { state.legs[i].from = c; state.legs[i].fromAuto = false; refresh(); }, 'lf' + i);
      combobox($('#legTo' + i), $('#legTo' + i + 'List'), function () { return state.legs[i] && state.legs[i].to; },
        function (c) { state.legs[i].to = c; if (state.legs[i + 1] && state.legs[i + 1].fromAuto) state.legs[i + 1].from = c; refresh(); }, 'lt' + i);
      var dInput = $('#legDate' + i);
      $('[data-leg-date="' + i + '"]', legsWrap).addEventListener('click', function (e) { openPicker(dInput, e); });
      dInput.addEventListener('change', function () { if (dInput.value) { state.legs[i].date = fromIso(dInput.value); refresh(); } });
    });
    syncLegs();
  }
  function syncLegs() {
    state.legs.forEach(function (l, i) {
      ['from', 'to'].forEach(function (side) {
        var input = $('#leg' + (side === 'from' ? 'From' : 'To') + i);
        if (!input) return;
        var code = l[side];
        if (document.activeElement !== input) input.value = code ? AP[code].city : '';
        input.parentNode.querySelector('.field__sub').textContent = code ? code + ' · ' + AP[code].name : 'Choose an airport';
      });
      var df = $('[data-leg-date="' + i + '"]', legsWrap);
      if (!df) return;
      $('.field__value', df).textContent = nice(l.date);
      $('.field__sub', df).textContent = String(l.date.getFullYear());
      $('#legDate' + i).value = iso(l.date);
    });
  }
  legsWrap.addEventListener('click', function (e) {
    var add = e.target.closest('[data-add-leg]'), rem = e.target.closest('[data-remove-leg]');
    if (add && state.legs.length < MAX_FLIGHTS - 1) {
      var last = state.legs[state.legs.length - 1];
      state.legs.push({ from: last.to, to: null, date: addDays(last.date, 3), fromAuto: true });
      renderLegs();
      refresh();
      $('#legTo' + (state.legs.length - 1)).focus();
    } else if (rem) {
      state.legs.splice(+rem.dataset.removeLeg, 1);
      renderLegs();
      refresh();
    }
  });

  $('#directOnly').addEventListener('change', function () { state.direct = this.checked; renderResults(); });

  /* validation: same airports, past dates, return before departure, flights out of order */
  function validateSearch() {
    var errs = [];
    function add(msg, el, kind) { errs.push({ msg: msg, el: el, kind: kind || 'conflict' }); }
    var multi = state.trip === 'multi';
    if (state.from === state.to) add((multi ? 'Flight 1 departs' : 'Your flight departs') + ' from and arrives at the same airport (' + state.from + '). Choose a different destination.', $('#fieldTo'));
    if (state.depart < today) add('The departure date has passed. Choose ' + nice(today) + ' or later.', $('#fieldDepart'));
    if (state.trip === 'return' && state.ret < state.depart) {
      add('Your return (' + nice(state.ret) + ') is before your departure (' + nice(state.depart) + '). Choose a return date on or after ' + nice(state.depart) + '.', $('#fieldReturn'));
    }
    if (multi) {
      var prev = state.depart;
      state.legs.forEach(function (l, i) {
        var n = i + 2;
        var fF = legsWrap.querySelector('[data-leg-from="' + i + '"]'), fT = legsWrap.querySelector('[data-leg-to="' + i + '"]'), fD = legsWrap.querySelector('[data-leg-date="' + i + '"]');
        if (!l.from) add('Choose where flight ' + n + ' departs from.', fF, 'missing');
        if (!l.to) add('Choose where flight ' + n + ' arrives.', fT, 'missing');
        if (l.from && l.to && l.from === l.to) add('Flight ' + n + ' departs from and arrives at the same airport (' + l.from + ').', fT);
        if (l.date < prev) add('Flight ' + n + ' (' + nice(l.date) + ') is dated before flight ' + (n - 1) + ' (' + nice(prev) + '). Put the flights in date order.', fD);
        prev = l.date;
      });
    }
    return errs;
  }
  var searchErr = $('#searchError');
  function showValidation(errs) {
    $$('.field.is-invalid', form).forEach(function (el) { el.classList.remove('is-invalid'); });
    var shown = errs.filter(function (e) { return e.kind !== 'missing' || state.tried; });
    shown.forEach(function (e) { if (e.el) e.el.classList.add('is-invalid'); });
    if (shown.length) {
      searchErr.innerHTML = shown.length === 1 ? shown[0].msg : '<ul>' + shown.map(function (e) { return '<li>' + e.msg + '</li>'; }).join('') + '</ul>';
      searchErr.hidden = false;
    } else searchErr.hidden = true;
  }

  function shortDate(d) { return d.getDate() + ' ' + MON[d.getMonth()]; }
  function rangeText(a, b) {
    return a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()
      ? (a.getDate() === b.getDate() ? shortDate(a) : a.getDate() + ' – ' + shortDate(b))
      : shortDate(a) + ' – ' + shortDate(b);
  }
  function routeShort() {
    if (state.trip !== 'multi') return state.from + ' → ' + state.to;
    var codes = [state.from, state.to], contiguous = true;
    state.legs.forEach(function (l) { if (l.from !== codes[codes.length - 1]) contiguous = false; codes.push(l.to || '?'); });
    if (contiguous) return codes.join(' → ');
    return [state.from + ' → ' + state.to].concat(state.legs.map(function (l) { return (l.from || '?') + ' → ' + (l.to || '?'); })).join(', ');
  }
  function itinerarySummary() {
    var tail = ' · ' + paxLabel() + ' · ' + state.cabin;
    if (state.trip === 'oneway') return state.from + ' → ' + state.to + ' · One way · ' + shortDate(state.depart) + tail;
    if (state.trip === 'return') return state.from + ' → ' + state.to + ' · Round trip · ' + rangeText(state.depart, state.ret) + tail;
    var parts = [state.from + ' → ' + state.to + ' ' + shortDate(state.depart)].concat(state.legs.map(function (l) {
      return (l.from || '?') + ' → ' + (l.to || '?') + ' ' + shortDate(l.date);
    }));
    return 'Multi-city · ' + parts.join(' · ') + tail;
  }

  function syncUI() {
    var f = AP[state.from], t = AP[state.to], multi = state.trip === 'multi';
    if (document.activeElement !== $('#fromInput')) $('#fromInput').value = f.city;
    if (document.activeElement !== $('#toInput')) $('#toInput').value = t.city;
    $('#fromSub').textContent = f.code + ' · ' + f.name;
    $('#toSub').textContent = t.code + ' · ' + t.name;
    $('label[for="fromInput"]').textContent = multi ? 'Flight 1 from' : 'From';
    $('label[for="toInput"]').textContent = multi ? 'Flight 1 to' : 'To';
    $('label[for="departInput"]').textContent = multi ? 'Flight 1 date' : 'Depart';
    $('#stubFrom').textContent = f.code;
    $('#stubTo').textContent = t.code;
    $('#stubClass').textContent = state.cabin;
    $('#stubDate').textContent = (state.depart.getDate() + ' ' + MON[state.depart.getMonth()]).toUpperCase();
    $('#departText').textContent = nice(state.depart);
    $('#departSub').textContent = String(state.depart.getFullYear());
    $('#departInput').value = iso(state.depart);
    var n = nightsBetween(state.depart, state.ret);
    $('#returnText').textContent = state.trip === 'return' ? nice(state.ret) : multi ? 'Not needed' : 'One way';
    $('#returnSub').textContent = state.trip === 'return' ? (n < 0 ? 'Before departure' : n + (n === 1 ? ' night' : ' nights')) : multi ? 'Add flights below' : 'No return flight';
    $('#returnInput').value = iso(state.ret);
    $('#returnInput').min = iso(state.depart);
    if (multi) syncLegs();
    $('#resultsRoute').textContent = itinerarySummary();
    var calScope = state.trip === 'return' ? 'Round trip' : state.trip === 'oneway' ? 'One way' : 'Flight 1 of ' + (state.legs.length + 1);
    $('#calRoute').textContent = f.code + ' → ' + t.code + ' · ' + calScope + ' · ' + state.cabin;
    $('.cal__fine').textContent = 'Per adult, ' + (state.trip === 'return' ? 'round trip' : state.trip === 'oneway' ? 'one way' : 'flight 1 only') + ', taxes included. Sample fares.';
  }
  function refresh() { syncUI(); renderCal(); renderResults(); }

  /* submit */
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    state.tried = true;
    var errs = validateSearch();
    showValidation(errs);
    if (errs.length) {
      renderResults();
      var first = errs.filter(function (x) { return x.el; })[0];
      if (first) first.el.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
      return;
    }
    var btn = $('#searchBtn');
    var label = $('.btn__label', btn);
    btn.classList.add('is-loading');
    label.textContent = 'Finding seats…';
    setTimeout(function () {
      btn.classList.remove('is-loading');
      label.textContent = 'Search flights';
      autoCalStart();
      renderCal();
      renderResults();
      document.getElementById('results').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
      toast(currentFlights.length + ' sample itineraries for ' + routeShort() + ' (' + tripName().toLowerCase() + ').', 'i-check');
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
  // cheapest sample price per adult if the trip started on this date (same engine as the results)
  function dayFare(date) {
    if (state.from === state.to) return null;
    var reqs = legRequests(nightsBetween(state.depart, date));
    if (state.trip === 'multi') reqs = reqs.slice(0, 1);
    var its = buildItineraries(reqs);
    if (!its.length) return null;
    return Math.min.apply(null, its.map(function (it) { return priceFor(it.perAdult, 1).adult; }));
  }
  var calDays = $('#calDays');
  var calLowest = null;
  function renderCal() {
    var days = [];
    for (var i = 0; i < 7; i++) {
      var dt = addDays(state.calStart, i);
      days.push({ d: dt, p: dayFare(dt) });
    }
    if (days.some(function (x) { return x.p == null; })) {
      calLowest = null;
      calDays.innerHTML = days.map(function (x, i) {
        return '<button type="button" class="day" role="radio" aria-checked="false" style="--i:' + i + '" data-date="' + iso(x.d) + '" disabled aria-label="' + nice(x.d) + ', no fare">' +
          '<span class="day__dow">' + DOW[x.d.getDay()] + '</span><span class="day__date">' + x.d.getDate() + '</span>' +
          '<span class="day__bar-wrap"></span><span class="day__price">–</span></button>';
      }).join('');
      $('#flexSaving').innerHTML = '<svg class="ico" aria-hidden="true"><use href="#i-swapdate"/></svg><span>Choose two different airports to compare fares across the week.</span>';
      return;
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
    var near = state.flex && Math.abs(nightsBetween(state.depart, calLowest.d)) <= 3;
    if (selDay && selDay.p > min) {
      box.innerHTML = ico + '<span>Fly <b>' + nice(calLowest.d) + '</b> instead of ' + nice(selDay.d) + ' and save <b>' + money(selDay.p - min) + '</b> per adult' + (near ? ' (±3 days)' : '') + '.</span>';
    } else if (selDay) {
      box.innerHTML = ico + '<span>Good timing. <b>' + nice(selDay.d) + '</b> already has the lowest fare ' + (state.flex ? 'within ±3 days' : 'this week') + '.</span>';
    } else {
      box.innerHTML = ico + '<span>Lowest fare this week: <b>' + nice(calLowest.d) + '</b> at <b>' + money(min) + '</b> per adult.</span>';
    }
  }
  function moveDepart(d, announce) {
    shiftDepart(d);
    refresh();
    if (announce) {
      var tail = state.trip === 'return' ? ' Return is ' + nice(state.ret) + '.' : state.trip === 'multi' ? ' Later flights moved by the same number of days.' : '';
      toast('Departure moved to ' + nice(d) + '.' + tail, 'i-cal');
    }
  }
  // "Flexible dates ±3 days": centre the calendar on the departure date, or start on it
  function autoCalStart() {
    var start = state.flex ? addDays(state.depart, -3) : state.depart;
    state.calStart = start < today ? today : start;
  }
  $('#flexDates').addEventListener('change', function () {
    state.flex = this.checked;
    autoCalStart();
    renderCal();
    toast(state.flex ? 'Flexible dates on: the fare calendar shows 3 days either side of ' + nice(state.depart) + '.' : 'Flexible dates off: the fare calendar starts on ' + nice(state.depart) + '.', 'i-cal');
  });
  calDays.addEventListener('click', function (e) {
    var b = e.target.closest('.day');
    if (b) moveDepart(fromIso(b.dataset.date), true);
  });
  $('#calPrev').addEventListener('click', function () { state.calStart = addDays(state.calStart, -7); if (state.calStart < today) state.calStart = today; renderCal(); });
  $('#calNext').addEventListener('click', function () { state.calStart = addDays(state.calStart, 7); renderCal(); });
  $('#useCheapest').addEventListener('click', function () {
    if (!calLowest) return;
    if (!sameDay(calLowest.d, state.depart)) moveDepart(calLowest.d, true);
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
        '<div class="stamp"><div class="stamp__in"><span class="stamp__from">Return from</span><span class="stamp__price" data-ngn="' + d.ngn + '" data-fmt="compact">' + money(d.ngn, 'compact') + '</span><span class="stamp__code">LOS · ' + d.code + '</span></div></div>' +
        '<div class="dest__body"><div class="dest__text">' +
        '<p class="dest__meta"><span>LOS</span><svg aria-hidden="true"><use href="#i-plane"/></svg><span>' + d.code + '</span><span class="dest__stops">· ' + stopsLabel(info) + (R.ARRIVALS[d.code] && !info.stops ? ' to ' + AP[d.code].city : '') + '</span><span>· ' + dur(info.mins) + '</span></p>' +
        '<h3 class="dest__city">' + d.name + '</h3>' +
        (R.ARRIVALS[d.code] ? '<p class="dest__arrive">' + R.ARRIVALS[d.code] + '</p>' : '') +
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
    var airport = AP[code].city + ' (' + code + ')';
    toast((name && name !== AP[code].city ? 'Flights to ' + airport + ' for ' + name + ' are loaded.' : airport + ' is loaded.') + ' Check your dates, then search.', 'i-pin');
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
      f.dest.set(AP[d.code].city, o);
      f.via.set(viaLabel(info), o);
      f.fare.set(money(d.ngn, 'compact'), o);
      $$('.status', rowEl).forEach(function (s) { s.className = 'status status--' + st[0]; s.textContent = st[1]; });
      $('.solari__subtext', rowEl).innerHTML = (info.stops ? '1 stop via ' + info.via[0] : 'Direct') + ' · from <b>' + money(d.ngn) + '</b>';
      rowEl.setAttribute('aria-label', hhmm(r.time) + ' to ' + AP[d.code].city + ' (' + d.code + ')' + (d.name !== AP[d.code].city ? ' for ' + d.name : '') + ', ' + (info.stops ? 'one stop via ' + info.via[0] : 'direct') + ', sample fare from ' + money(d.ngn) + ', demo status ' + st[1] + '. Press Enter to load into your search.');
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
  var FF = R.FARE_FAMILIES;
  var SLOTS = [23 * 60 + 5, 22 * 60 + 30, 14 * 60 + 10, 9 * 60 + 20, 1 * 60 + 45, 18 * 60 + 40, 11 * 60 + 55];

  /* SAMPLE ITINERARY ENGINE. Builds placeholder schedules from airport coordinates and
     time zones. Carriers, flight numbers, times and prices are sample data, not live. */
  function legRequests(shift) {
    shift = shift || 0;
    var at = function (d) { return addDays(d, shift); };
    if (state.trip === 'oneway') return [{ from: state.from, to: state.to, date: at(state.depart), label: 'Outbound' }];
    if (state.trip === 'return') {
      return [{ from: state.from, to: state.to, date: at(state.depart), label: 'Outbound' },
        { from: state.to, to: state.from, date: at(state.ret), label: 'Return' }];
    }
    return [{ from: state.from, to: state.to, date: at(state.depart), label: 'Flight 1' }].concat(state.legs.map(function (l, i) {
      return { from: l.from, to: l.to, date: at(l.date), label: 'Flight ' + (i + 2) };
    }));
  }
  function legOptions(req, share) {
    var o = req.from, d = req.to;
    if (!o || !d || o === d) return [];
    var rnd = seeded(o + d + iso(req.date) + state.cabin);
    var base = baseFare(o, d) * CABIN_MULT[state.cabin] * share * dateFactor(req.date);
    var hubs = bestHubs(o, d);
    var routes = [];
    if (hasDirect(o, d)) routes.push({ via: [], f: 1.16 });
    var i = 0;
    while (routes.length < 3 && i < hubs.length) { routes.push({ via: [hubs[i]], f: 1.02 - i * 0.04 }); i++; }
    // a two-stop saver: the shortest sensible pair of connections
    var pair = null, bestK = Infinity, directK = km(AP[o], AP[d]);
    R.HUBS.forEach(function (a) {
      R.HUBS.forEach(function (b) {
        if (a === b || a === o || b === o || a === d || b === d) return;
        var k2 = km(AP[o], AP[a]) + km(AP[a], AP[b]) + km(AP[b], AP[d]);
        if (k2 < bestK && km(AP[a], AP[b]) > 500 && routes.every(function (x) { return x.via.length !== 1 || x.via[0] !== a; })) { bestK = k2; pair = [a, b]; }
      });
    });
    if (pair && bestK < directK * 1.35) routes.push({ via: pair, f: 0.86, slow: true });
    else if (hubs[i]) routes.push({ via: [hubs[i]], f: 0.9, slow: true });
    var slots = SLOTS.slice().sort(function () { return rnd() - 0.5; });
    return routes.slice(0, 4).map(function (rt, n) {
      var path = [o].concat(rt.via, [d]);
      var carrier = R.CARRIERS[n % R.CARRIERS.length];
      var t = slots[n] - AP[o].tz * 60, t0 = t, segs = [], lays = [];
      for (var k = 0; k < path.length - 1; k++) {
        var a = path[k], b = path[k + 1], m = legMins(a, b);
        segs.push({ from: a, to: b, dep: t, arr: t + m, mins: m, carrier: carrier, num: carrier.prefix + (100 + hash(a + b + iso(req.date) + n) % 880) });
        t += m;
        if (k < path.length - 2) {
          var lay = rt.slow ? 150 + Math.round(rnd() * 18) * 5 : 75 + Math.round(rnd() * 20) * 5;
          lays.push(lay);
          t += lay;
        }
      }
      return { label: req.label, date: req.date, from: o, to: d, segs: segs, lays: lays, stops: path.length - 2, mins: t - t0,
        perAdult: Math.round(base * rt.f * (0.95 + rnd() * 0.1) / 1000) * 1000 };
    });
  }
  // prices for every traveller type at a fare family multiplier
  function priceFor(perAdult, mult) {
    var a = Math.round(perAdult * mult / 1000) * 1000;
    var c = Math.round(a * R.PAX_PRICE.children / 1000) * 1000;
    var inf = Math.round(a * R.PAX_PRICE.infants / 1000) * 1000;
    var p = state.pax;
    return { adult: a, child: c, infant: inf, total: a * p.adults + c * p.children + inf * p.infants };
  }
  function buildItineraries(reqs) {
    var share = LEG_SHARE[state.trip];
    var per = reqs.map(function (r) { return legOptions(r, share); });
    if (!per.length || per.some(function (a) { return !a.length; })) return [];
    var count = Math.min(4, Math.max.apply(null, per.map(function (a) { return a.length; })));
    var list = [];
    for (var k = 0; k < count; k++) {
      var legs = per.map(function (a) { return a[k % a.length]; });
      var perAdult = legs.reduce(function (sum, l) { return sum + l.perAdult; }, 0);
      list.push({ id: k, legs: legs, perAdult: perAdult, total: priceFor(perAdult, 1).total,
        mins: legs.reduce(function (sum, l) { return sum + l.mins; }, 0),
        stops: legs.reduce(function (sum, l) { return sum + l.stops; }, 0), tags: [], tier: 0 });
    }
    var prices = list.map(function (f) { return f.total; }), times = list.map(function (f) { return f.mins; });
    var pMin = Math.min.apply(null, prices), pMax = Math.max.apply(null, prices);
    var tMin = Math.min.apply(null, times), tMax = Math.max.apply(null, times);
    list.forEach(function (f) {
      f.score = 0.55 * (pMax === pMin ? 0 : (f.total - pMin) / (pMax - pMin)) + 0.45 * (tMax === tMin ? 0 : (f.mins - tMin) / (tMax - tMin));
    });
    list.slice().sort(function (a, b) { return a.score - b.score; })[0].tags.push('best');
    list.forEach(function (f) {
      if (f.total === pMin) f.tags.push('price');
      if (f.mins === tMin) f.tags.push('fast');
    });
    return list;
  }

  /* rendering */
  var TAGS = {
    best: ['tag--best', 'i-spark', 'Best balance'],
    price: ['tag--price', 'i-check', 'Lowest price'],
    fast: ['tag--fast', 'i-plane', 'Fastest']
  };
  function localAt(code, utcMin, baseDate) {
    var m = utcMin + AP[code].tz * 60, off = Math.floor(m / 1440);
    return { time: hhmm(m), date: addDays(baseDate, off), off: off };
  }
  function cash(ngn) { return '<span data-ngn="' + ngn + '">' + money(ngn) + '</span>'; }
  function nextDay(n) { return n > 0 ? '<sup title="Arrives ' + (n === 1 ? 'the next day' : n + ' days later') + '">+' + n + '</sup><span class="sr-only"> (+' + n + ' day)</span>' : ''; }
  function carrierNames(it) {
    var seen = [];
    it.legs.forEach(function (l) { l.segs.forEach(function (sg) { if (seen.indexOf(sg.carrier) < 0) seen.push(sg.carrier); }); });
    return seen.length === 1 ? seen[0].name : 'Demo carriers ' + seen.map(function (c) { return c.prefix; }).join(' + ');
  }
  function perText(it) { return tripName() + (state.trip === 'multi' ? ' (' + it.legs.length + ' flights)' : '') + ' · ' + paxLabel(); }
  function resultLegHTML(l) {
    var dep = localAt(l.from, l.segs[0].dep, l.date), arr = localAt(l.to, l.segs[l.segs.length - 1].arr, l.date);
    var via = l.segs.slice(0, -1).map(function (sg) { return sg.to; });
    var stopsText = l.stops === 0 ? 'Direct' : (l.stops === 1 ? '1 stop · ' : l.stops + ' stops · ') + via.join(', ');
    var dots = via.map(function (v, i) { return '<i style="left:' + ((i + 1) / (via.length + 1) * 100).toFixed(1) + '%"></i>'; }).join('');
    return '<div class="flight__leg"><span class="flight__leglabel">' + l.label + ' · ' + nice(l.date) + '</span><div class="flight__times">' +
      '<div class="flight__t"><b>' + dep.time + '</b><span>' + l.from + '</span></div>' +
      '<div class="flight__path"><div class="flight__dur">' + dur(l.mins) + '</div><div class="flight__line" aria-hidden="true">' + dots + '<svg><use href="#i-plane"/></svg></div><div class="flight__stops' + (l.stops ? '' : ' is-direct') + '">' + stopsText + '</div></div>' +
      '<div class="flight__t flight__t--arr"><b>' + arr.time + nextDay(arr.off) + '</b><span>' + l.to + '</span></div></div></div>';
  }
  function airportText(code) { var a = AP[code]; return a.name + ', ' + a.city + ' (' + code + ')'; }
  function legDetailHTML(l) {
    var html = '<section class="leg"><header class="leg__head"><b>' + l.label + ' · ' + nice(l.date) + '</b><span>' +
      AP[l.from].city + ' (' + l.from + ') to ' + AP[l.to].city + ' (' + l.to + ') · total journey ' + dur(l.mins) + ' · ' +
      (l.stops ? l.stops + (l.stops === 1 ? ' stop' : ' stops') : 'direct') + '</span></header><ol class="leg__segs">';
    l.segs.forEach(function (sg, i) {
      var dp = localAt(sg.from, sg.dep, l.date), ar = localAt(sg.to, sg.arr, l.date);
      html += '<li class="hop"><p class="hop__carrier"><b>' + sg.carrier.name + ' · flight ' + sg.num + '</b><span>' + state.cabin + ' · flight time ' + dur(sg.mins) + '</span></p>' +
        '<p class="hop__row"><span class="hop__time">' + dp.time + '</span><span class="hop__place"><b>Departs ' + nice(dp.date) + '</b> ' + airportText(sg.from) + '</span></p>' +
        '<p class="hop__row"><span class="hop__time">' + ar.time + nextDay(ar.off - dp.off) + '</span><span class="hop__place"><b>Arrives ' + nice(ar.date) + '</b> ' + airportText(sg.to) + '</span></p></li>';
      if (i < l.lays.length) html += '<li class="lay">Layover in ' + AP[sg.to].city + ' (' + sg.to + ') · ' + dur(l.lays[i]) + '</li>';
    });
    return html + '</ol></section>';
  }
  function fareRulesHTML(ff) {
    var b = ff.bags;
    var items = [
      [b.personal, 'Personal item that fits under the seat: included'],
      [b.cabin, b.cabin ? 'Cabin bag up to 7 kg: included' : 'Cabin bag: not included'],
      [b.checked > 0, b.checked ? b.checked + ' checked bag' + (b.checked > 1 ? 's' : '') + ' up to 23 kg each: included' : 'Checked bag: not included'],
      [ff.change.allowed, !ff.change.allowed ? 'Changes: not allowed'
        : ff.change.feeNgn ? 'Changes: ' + cash(ff.change.feeNgn) + ' fee per traveller per flight, plus any fare difference'
          : 'Changes: no change fee, but you pay any fare difference'],
      [ff.refund.allowed, ff.refund.allowed ? 'Refund: allowed before departure, minus ' + cash(ff.refund.deductionNgn) + ' per traveller' : 'Refund: not refundable']
    ];
    return items.map(function (it) {
      return '<li' + (it[0] ? '' : ' class="is-no"') + '><svg aria-hidden="true"><use href="#' + (it[0] ? 'i-check' : 'i-close') + '"/></svg><span>' + it[1] + '</span></li>';
    }).join('');
  }
  function breakdownHTML(it) {
    var ff = FF[it.tier], pr = priceFor(it.perAdult, ff.mult), p = state.pax;
    function row(label, count, each) {
      if (!count) return '';
      var tax = Math.round(each * R.TAX_SHARE / 1000) * 1000;
      return '<p class="pb__row"><span>' + label + ' × ' + count + '</span><span>' + cash(each) + ' each <small>fare ' + cash(each - tax) + ' + estimated taxes and fees ' + cash(tax) + '</small></span></p>';
    }
    return '<div class="price-break"><p class="pb__title">' + ff.name + ' fare · ' + state.cabin + ' · ' + tripName() + (state.trip === 'multi' ? ' (' + it.legs.length + ' flights)' : '') + '</p>' +
      row('Adult', p.adults, pr.adult) + row('Child, 2 to 11', p.children, pr.child) + row('Infant on lap', p.infants, pr.infant) +
      '<p class="pb__row pb__total"><span>Total for ' + paxLabel() + '</span><span>' + cash(pr.total) + '</span></p>' +
      '<p class="pb__note">Every price already includes the estimated taxes and fees shown. Carriers, flight numbers, schedules, fare rules and prices here are sample data, not live fares or real airline policies.</p></div>';
  }
  function flightHTML(it) {
    var tags = it.tags.map(function (t) { var x = TAGS[t]; return '<span class="tag ' + x[0] + '"><svg aria-hidden="true"><use href="#' + x[1] + '"/></svg>' + x[2] + '</span>'; }).join('');
    var pr = priceFor(it.perAdult, FF[it.tier].mult);
    var fares = FF.map(function (ff, i) {
      var p = priceFor(it.perAdult, ff.mult), pick = i === it.tier;
      return '<div class="fare' + (pick ? ' fare--pick' : '') + '"><div class="fare__head"><span class="fare__name">' + ff.name + '</span><span class="fare__price" data-ngn="' + p.total + '">' + money(p.total) + '</span></div>' +
        '<p class="fare__per">Total for ' + paxLabel() + '</p><ul>' + fareRulesHTML(ff) + '</ul>' +
        '<button type="button" class="btn ' + (pick ? 'btn--primary' : 'btn--paper') + ' btn--sm btn--block" data-tier="' + i + '">Choose ' + ff.name + '</button></div>';
    }).join('');
    return '<article class="flight" data-id="' + it.id + '">' +
      '<div class="flight__main"><div class="flight__info">' +
      '<div class="flight__top"><span class="flight__name"><span class="flight__tail"><svg aria-hidden="true"><use href="#i-plane"/></svg></span>' + carrierNames(it) + '</span><span class="tag tag--sample">Sample</span>' + tags + '</div>' +
      it.legs.map(resultLegHTML).join('') + '</div>' +
      '<div class="flight__price"><div><span class="flight__amount" data-ngn="' + pr.total + '">' + money(pr.total) + '</span><span class="flight__per">' + perText(it) + '</span><span class="flight__per flight__fare">' + FF[it.tier].name + ' fare, taxes included</span></div>' +
      '<button type="button" class="flight__btn" aria-expanded="false" aria-controls="more-' + it.id + '">Details &amp; fares <svg class="ico ico--sm" aria-hidden="true"><use href="#i-chev"/></svg></button></div>' +
      '</div><div class="flight__more" id="more-' + it.id + '" hidden>' +
      '<div class="trip-detail">' + it.legs.map(legDetailHTML).join('') + '</div>' +
      '<div class="fares">' + fares + '</div><div class="pb-wrap">' + breakdownHTML(it) + '</div></div></article>';
  }
  function emptyHTML(title, body, action) {
    return '<div class="results__empty" role="status"><b>' + title + '</b>' + body + (action || '') + '</div>';
  }
  var SORTS = {
    best: function (a, b) { return a.score - b.score; },
    price: function (a, b) { return a.total - b.total; },
    fast: function (a, b) { return a.mins - b.mins; },
    stops: function (a, b) { return a.stops - b.stops || a.mins - b.mins; }
  };
  function renderResults() {
    var errs = validateSearch();
    showValidation(errs);
    if (errs.length) {
      currentFlights = [];
      resultsList.innerHTML = emptyHTML('No results for this search yet',
        '<ul>' + errs.map(function (e) { return '<li>' + e.msg + '</li>'; }).join('') + '</ul><p>Fix these in the search form to see sample itineraries.</p>',
        '<a class="btn btn--paper btn--sm" href="#search">Edit search</a>');
      return;
    }
    currentFlights = buildItineraries(legRequests(0));
    if (!currentFlights.length) {
      resultsList.innerHTML = emptyHTML('No itineraries found', '<p>There are no sample itineraries for ' + routeShort() + '. Try different airports or dates.</p>');
      return;
    }
    var shown = currentFlights.slice().sort(SORTS[state.sort]);
    if (state.direct) {
      shown = shown.filter(function (it) { return it.stops === 0; });
      if (!shown.length) {
        resultsList.innerHTML = emptyHTML('No direct itineraries', '<p>None of the sample itineraries for ' + routeShort() + ' are direct on every flight.</p>',
          '<button type="button" class="btn btn--paper btn--sm" data-action="allow-stops">Show itineraries with stops</button>');
        return;
      }
    }
    resultsList.innerHTML = shown.map(flightHTML).join('');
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
    if (e.target.closest('[data-action="allow-stops"]')) {
      $('#directOnly').checked = false;
      state.direct = false;
      renderResults();
      return;
    }
    var pick = e.target.closest('[data-tier]');
    if (pick) {
      var card = pick.closest('.flight');
      var it = currentFlights.filter(function (f) { return String(f.id) === card.dataset.id; })[0];
      if (!it) return;
      it.tier = +pick.dataset.tier;
      var ff = FF[it.tier], pr = priceFor(it.perAdult, ff.mult);
      $$('.fare', card).forEach(function (x) { x.classList.toggle('fare--pick', x.contains(pick)); });
      $$('.fare .btn', card).forEach(function (x) { x.className = 'btn btn--sm btn--block ' + (x === pick ? 'btn--primary' : 'btn--paper'); });
      var amount = $('.flight__amount', card);
      amount.dataset.ngn = pr.total;
      amount.textContent = money(pr.total);
      $('.flight__fare', card).textContent = ff.name + ' fare, taxes included';
      $('.pb-wrap', card).innerHTML = breakdownHTML(it);
      toast(ff.name + ' fare chosen: ' + money(pr.total) + ' for ' + paxLabel() + '. This demo stops before checkout.', 'i-check');
    }
  });
  $('#trackPrice').addEventListener('change', function () {
    this.checked = false;
    toast('Price alerts aren’t available yet. Nothing has been set up for ' + routeShort() + '.', 'i-bell');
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
    msg.textContent = 'Thanks. Sign-up isn’t connected yet, so your address wasn’t sent or stored.';
  });
  $('#newsEmail').addEventListener('input', function () { $('.news__field', newsForm).classList.remove('is-error'); });

  /* ==================================================================
     INFO SHEETS: help, policies and demo notices. These describe what this
     demo actually does; they don't invent company details or policies.
     ================================================================== */
  var CLOSE_ONLY = [];
  var SHEETS = {
    'help-centre': {
      eyebrow: 'Help', title: 'Help centre',
      body: '<p>ROAM is a demo of flight search. Everything you can try on this page runs in your browser.</p><ul>' +
        '<li><b>Search:</b> choose Round trip, One way or Multi-city (up to 5 flights), then pick airports, dates, travellers and cabin.</li>' +
        '<li><b>Results:</b> open “Details &amp; fares” on any result to see every flight, layover, baggage allowance and fare rule.</li>' +
        '<li><b>Flexible dates:</b> the calendar shows the cheapest sample fare for each day. Tap a day to move your trip.</li>' +
        '<li><b>Currency:</b> switch between NGN, USD, GBP and EUR in the navigation. Conversions use fixed indicative rates.</li></ul>' +
        '<p>All flights, schedules, fares and statuses are sample data. ROAM doesn’t sell tickets yet, so for help with an existing booking, contact the airline or agent you booked with.</p>',
      actions: [{ label: 'Search flights', href: '#search', primary: true }]
    },
    'booking-support': {
      eyebrow: 'Help', title: 'Booking support',
      body: '<p>ROAM can’t take bookings yet, so there are no ROAM bookings to support.</p><p>If you booked a flight somewhere else, the airline or travel agent you booked with can help with it.</p>',
      actions: CLOSE_ONLY
    },
    refunds: {
      eyebrow: 'Help', title: 'Refunds and changes',
      body: '<p>There are no ROAM bookings to change or refund yet.</p><p>To compare what fares would allow, open “Details &amp; fares” on any result. Each sample fare family lists its change fee, whether you pay a fare difference, whether it’s refundable and what is deducted.</p><p>These are sample rules for the demo. On a real booking, the airline’s own fare rules apply.</p>',
      actions: [{ label: 'See flight results', href: '#results', primary: true }]
    },
    baggage: {
      eyebrow: 'Help', title: 'Baggage guide',
      body: function () {
        return '<p>Sample allowances used in this demo, per traveller:</p><ul>' + FF.map(function (ff) {
          var b = ff.bags, parts = ['personal item'];
          if (b.cabin) parts.push('7 kg cabin bag');
          if (b.checked) parts.push(b.checked + ' checked bag' + (b.checked > 1 ? 's' : '') + ' up to 23 kg' + (b.checked > 1 ? ' each' : ''));
          return '<li><b>' + ff.name + ':</b> ' + parts.join(', ') + (b.cabin || b.checked ? '' : ' only') + '.</li>';
        }).join('') + '</ul><p>Real allowances are set by each airline and can differ by route and cabin.</p>';
      },
      actions: CLOSE_ONLY
    },
    about: {
      eyebrow: 'Company', title: 'About ROAM',
      body: '<p>ROAM is a flight search prototype. It shows how searching, comparing fares across dates and keeping trips together could work.</p><p>All flights, carriers, schedules, fares and flight statuses on this site are sample data. Photos and video are credited in the footer.</p>',
      actions: CLOSE_ONLY
    },
    careers: { eyebrow: 'Company', title: 'Careers', body: '<p>There are no job listings on this site.</p>', actions: CLOSE_ONLY },
    press: { eyebrow: 'Company', title: 'Press', body: '<p>There are no press materials on this site.</p>', actions: CLOSE_ONLY },
    contact: {
      eyebrow: 'Company', title: 'Contact',
      body: '<p>This demo doesn’t list a contact channel. The search, forms and sign-in on this page don’t send anything to ROAM.</p>',
      actions: CLOSE_ONLY
    },
    terms: {
      eyebrow: 'Legal', title: 'Terms of use',
      body: '<p>ROAM is a demonstration. It doesn’t sell tickets or take payments, and no terms of use have been published for it.</p><p>Accounts are demo accounts saved only in your browser. There is no ROAM server holding them, so they can’t be recovered if you clear this browser’s data.</p><p>Flights, schedules, fares and statuses shown here are sample data. They aren’t offers you can buy.</p><p>The hero video and photographs are used under their licences, credited in the footer.</p>',
      actions: CLOSE_ONLY
    },
    privacy: {
      eyebrow: 'Legal', title: 'Privacy',
      body: '<p>What this demo does with information, based on how the page is built:</p><ul>' +
        '<li>Searches, dates and traveller numbers stay in your browser. They aren’t sent anywhere.</li>' +
        '<li>Your currency choice is saved in this browser’s local storage so it’s remembered next time.</li>' +
        '<li>The newsletter sign-up isn’t connected. Addresses you type there aren’t sent or stored.</li>' +
        '<li>If you create a demo account, your name, email and a salted hash of your password (never the password itself) are saved in this browser’s local storage. Nothing is sent to a server. You can remove the account from the sign-in page under “Forgot password?”, or by clearing this site’s data.</li>' +
        '<li>Fonts load from Google Fonts, so your browser contacts Google’s servers when the page opens.</li></ul>' +
        '<p>No privacy policy for a live service has been published yet.</p>',
      actions: CLOSE_ONLY
    },
    account: {
      eyebrow: 'Your account', title: 'Signed in with a demo account',
      body: function () {
        var a = signedIn();
        if (!a) return '<p>You’re not signed in.</p>';
        return '<p>You’re signed in as <b>' + escHTML((a.first + ' ' + (a.last || '')).trim()) + '</b> (' + escHTML(a.email) + ').</p>' +
          '<p>This demo account is saved only in this browser. Bookings, trip alerts and saved travellers aren’t available yet.</p>';
      },
      actions: [{ label: 'Search flights', href: '#search', primary: true }, { label: 'Sign out', action: 'signout' }]
    },
    'my-trips': {
      eyebrow: 'My trips', title: 'My trips is a preview',
      body: '<p>My trips isn’t working yet. The phone on this page is a mock-up of planned features:</p><ul>' +
        '<li>Gate and delay alerts: not active</li><li>Boarding passes offline: not active</li>' +
        '<li>Saved traveller details: not active</li><li>Itinerary sharing: not active</li></ul>' +
        '<p>This site doesn’t store bookings, alerts or traveller details.</p>',
      actions: [{ label: 'Search flights', href: '#search', primary: true }]
    },
    'manage-booking': {
      eyebrow: 'My trips', title: 'Manage a booking',
      body: '<p>Bookings can’t be made on ROAM yet, so there’s no booking to manage.</p><p>If you booked elsewhere, manage it with that airline or travel agent.</p>',
      actions: CLOSE_ONLY
    }
  };
  var sheet = $('#sheet');
  function openSheet(key) {
    var c = SHEETS[key];
    if (!c) return false;
    if (!menu.hidden) closeMenu();
    closeAllPopovers();
    $('#sheetEyebrow').textContent = c.eyebrow;
    $('#sheetTitle').textContent = c.title;
    $('#sheetBody').innerHTML = typeof c.body === 'function' ? c.body() : c.body;
    $('#sheetActions').innerHTML = c.actions.map(function (a) {
      if (a.action) return '<button type="button" class="btn btn--paper btn--sm" data-sheet-action="' + a.action + '">' + a.label + '</button>';
      return '<a class="btn ' + (a.primary ? 'btn--primary' : 'btn--paper') + ' btn--sm" href="' + a.href + '" data-sheet-go>' + a.label + '</a>';
    }).join('') + '<button type="button" class="btn btn--paper btn--sm" data-sheet-close>Close</button>';
    if (typeof sheet.showModal === 'function') { if (!sheet.open) sheet.showModal(); }
    else sheet.setAttribute('open', '');
    return true;
  }
  function closeSheet() {
    if (typeof sheet.close === 'function' && sheet.open) sheet.close();
    else { sheet.removeAttribute('open'); clearSheetHash(); }
  }
  function clearSheetHash() {
    if (SHEETS[location.hash.slice(1)]) history.replaceState(null, '', location.pathname + location.search);
  }
  sheet.addEventListener('close', clearSheetHash);
  sheet.addEventListener('click', function (e) {
    if (e.target.closest('[data-sheet-action="signout"]')) { signOut(); closeSheet(); toast('Signed out of the demo account', 'i-check'); }
    else if (e.target === sheet || e.target.closest('[data-sheet-close]') || e.target.closest('#sheetClose')) closeSheet();
    else if (e.target.closest('[data-sheet-go]')) closeSheet();
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href^="#"]');
    if (!a || a.closest('#sheet')) return;
    var key = a.getAttribute('href').slice(1);
    if (!SHEETS[key]) return;
    e.preventDefault();
    if (openSheet(key)) history.replaceState(null, '', '#' + key);
  });
  function sheetFromHash() {
    var k = location.hash.slice(1);
    if (k === 'sign-in') { location.replace('login.html'); return; }
    if (SHEETS[k]) openSheet(k);
  }

  /* demo accounts (made on login.html / signup.html) live only in this browser */
  function escHTML(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function readStore(kind, key) { try { return JSON.parse(window[kind].getItem(key)); } catch (e) { return null; } }
  function signedIn() {
    var s = readStore('sessionStorage', 'roam-session') || readStore('localStorage', 'roam-session');
    var accs = readStore('localStorage', 'roam-demo-accounts') || {};
    return s && s.email && accs[s.email] ? s : null;
  }
  function signOut() {
    try { sessionStorage.removeItem('roam-session'); } catch (e) { /* storage blocked */ }
    try { localStorage.removeItem('roam-session'); } catch (e) { /* storage blocked */ }
    syncAccount();
  }
  function syncAccount() {
    var a = signedIn();
    var nav = $('#navSignin'), m = $('#menuSignin');
    var first = a ? String(a.first || 'Account') : '';
    if (first.length > 12) first = first.slice(0, 11) + '…';
    nav.setAttribute('href', a ? '#account' : 'login.html');
    $('span', nav).textContent = a ? first : 'Sign in';
    nav.setAttribute('aria-label', a ? 'Signed in as ' + a.first + '. Account options' : 'Sign in');
    nav.classList.toggle('is-signed-in', !!a);
    m.setAttribute('href', a ? '#account' : 'login.html');
    m.textContent = a ? 'Signed in as ' + first : 'Sign in or create an account';
  }
  syncAccount();
  window.addEventListener('pageshow', syncAccount);
  window.addEventListener('storage', function (e) { if (!e.key || e.key.indexOf('roam-') === 0) syncAccount(); });
  window.addEventListener('hashchange', sheetFromHash);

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

  curLabel.textContent = state.currency;
  $$('li', curMenu).forEach(function (li) { li.setAttribute('aria-selected', String(li.dataset.cur === state.currency)); });

  state.flex = $('#flexDates').checked;
  autoCalStart();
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

  sheetFromHash();

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  window.addEventListener('load', layout);
})();
