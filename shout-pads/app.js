/* Shout Pads: organ chord pads + drum pads. ES5 + Web Audio so it runs on iOS 12 Safari. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  var SHOW = { Db: 'D♭', Eb: 'E♭', Gb: 'G♭', Ab: 'A♭', Bb: 'B♭' };
  function show(n) { return SHOW[n] || n; }

  // Organ pads: sample id suffix, big label, semitones above the key, chord suffix, colour.
  var ORGAN = [
    ['1', '1', 0, '', 'organ'], ['4', '4', 5, '', 'organ'], ['5', '5', 7, '', 'organ'], ['6m', '6m', 9, 'm', 'organ'],
    ['2m', '2m', 2, 'm', 'organ'], ['3m', '3m', 4, 'm', 'organ'], ['1-7', '1<sup>7</sup>', 0, '7', 'organ'], ['4m', '4m', 5, 'm', 'organ'],
    ['runup', 'Run ↑', null, 'run', 'run'], ['rundown', 'Run ↓', null, 'run', 'run'], ['swell', 'Swell', 0, '', 'swell'], ['off', 'Off', null, '', 'off']
  ];
  var DRUMS = [
    ['kick', 'Kick', 'drum'], ['snare', 'Snare', 'drum'], ['clap', 'Clap', 'drum'], ['tamb', 'Tamb', 'cym'],
    ['hat', 'Hi-hat', 'cym'], ['openhat', 'Open hat', 'cym'], ['ride', 'Ride', 'cym'], ['crash', 'Crash', 'cym'],
    ['tomhi', 'Tom 1', 'tom'], ['tommid', 'Tom 2', 'tom'], ['tomlow', 'Tom 3', 'tom'], ['floor', 'Floor', 'tom'],
    ['splash', 'Splash', 'cym'], ['china', 'China', 'cym'], ['swell', 'Swell', 'fx'], ['hit', 'Big hit', 'fx']
  ];
  var GROOVES = {
    // steps per beat, 4 beats a bar; each list = steps that hit.
    shout: { spb: 4, bpm: 140, kick: [0, 3, 8, 11], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], tamb: [2, 6, 10, 14] },
    praise: { spb: 4, bpm: 96, kick: [0, 7, 10], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12], openhat: [14], tamb: [4, 12] },
    six8: { spb: 3, bpm: 58, kick: [0, 7], snare: [6], hat: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], ride: [] }
  };

  var ctx = null, master, organBus, drumBus, roomSend, room;
  var index = null, drumBufs = {}, keyBufs = {}, keyOrder = [];
  var key = +(store('sp-key') || 0), mode = store('sp-mode') || 'hold';
  var voice = null;           // the organ chord that is sounding: {src, gain, pad}
  var openHats = [];          // open hi-hats, so a closed hat can choke them

  function store(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; }
  }

  // ---- audio setup ------------------------------------------------------------------

  function makeRoom() {
    // A small church room: decaying stereo noise as the impulse response.
    var len = Math.floor(ctx.sampleRate * 2.4), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = ir.getChannelData(c);
      for (var i = 0; i < len; i++) {
        var t = i / ctx.sampleRate;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2) * (t < 0.012 ? t / 0.012 : 1);
      }
    }
    var conv = ctx.createConvolver();
    conv.buffer = ir;
    return conv;
  }

  function initAudio() {
    var AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    comp.connect(ctx.destination);
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(comp);
    room = makeRoom();
    roomSend = ctx.createGain();
    roomSend.connect(room); room.connect(master);
    organBus = ctx.createGain(); organBus.connect(master); organBus.connect(roomSend);
    drumBus = ctx.createGain(); drumBus.connect(master);
    var drumRoom = ctx.createGain(); drumRoom.gain.value = 0.35; drumBus.connect(drumRoom); drumRoom.connect(roomSend);
    applyMix();
    // iOS unlocks audio on a touch by playing something.
    var b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
    s.buffer = b; s.connect(ctx.destination); s.start(0);
  }

  function applyMix() {
    if (!ctx) return;
    organBus.gain.value = Math.pow($('vOrgan').value / 100, 1.6) * 1.1;
    drumBus.gain.value = Math.pow($('vDrums').value / 100, 1.6) * 1.1;
    roomSend.gain.value = $('vRoom').value / 100 * 0.6;
  }
  ['vOrgan', 'vDrums', 'vRoom'].forEach(function (id) {
    $(id).addEventListener('input', function () { applyMix(); store('sp-' + id, $(id).value); });
    if (store('sp-' + id)) $(id).value = store('sp-' + id);
  });

  // ---- loading ----------------------------------------------------------------------

  function load(url, done) {
    var x = new XMLHttpRequest();
    x.open('GET', url);
    x.responseType = 'arraybuffer';
    x.onload = function () {
      if (x.status !== 200 && x.status !== 0) return done(null);
      ctx.decodeAudioData(x.response, function (buf) { done(buf); }, function () { done(null); });
    };
    x.onerror = function () { done(null); };
    x.send();
  }

  // MP3 decoders shift audio by a few milliseconds, differently on each browser.
  // Looping sounds carry a marker click in a silent lead-in: find its peak to get
  // the exact shift, then start after the lead-in and move the loop points to match.
  function loopPoints(buf) {
    var d = buf.getChannelData(0), n = Math.min(d.length, Math.floor(buf.sampleRate * 0.08)), best = 0, at = 0;
    for (var i = 0; i < n; i++) if (Math.abs(d[i]) > best) { best = Math.abs(d[i]); at = i; }
    var shift = at / buf.sampleRate - index.mark / 44100, lead = index.lead / 44100 + shift;
    return { start: lead, loop: [index.loop[0] + lead, index.loop[1] + lead] };
  }

  function loadKey(k, done) {
    var name = FLATS[k];
    if (keyBufs[name]) { done(); return; }
    var ids = Object.keys(index.organ).filter(function (id) { return id.indexOf(name + '-') === 0; });
    var bufs = {}, left = ids.length;
    $('now').textContent = 'Loading ' + show(name) + '…';
    ids.forEach(function (id) {
      load('sounds/organ-' + id + '.mp3', function (buf) {
        if (buf) {
          var info = index.organ[id];
          var lp = info.loops ? loopPoints(buf) : null;
          bufs[id.slice(name.length + 1)] = { buf: buf, loop: lp ? lp.loop : null, start: lp ? lp.start : 0 };
        }
        if (--left === 0) {
          keyBufs[name] = bufs;
          keyOrder.push(name);
          // Keep two keys decoded at most: an old iPad has little memory.
          while (keyOrder.length > 2) {
            var old = keyOrder.shift();
            if (old !== FLATS[key]) delete keyBufs[old]; else keyOrder.push(old);
          }
          done();
        }
      });
    });
  }

  function loadDrums(done) {
    var ids = Object.keys(index.drums), left = ids.length;
    ids.forEach(function (id) {
      load('sounds/drum-' + id + '.mp3', function (buf) {
        if (buf) drumBufs[id] = buf;
        if (--left === 0) done();
      });
    });
  }

  // ---- organ ------------------------------------------------------------------------

  function stopVoice(fast) {
    if (!voice) return;
    var v = voice, t = ctx.currentTime;
    voice = null;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setValueAtTime(v.gain.gain.value, t);
    v.gain.gain.setTargetAtTime(0, t, fast ? 0.025 : 0.09);
    try { v.src.stop(t + (fast ? 0.2 : 0.7)); } catch (e) { /* already stopped */ }
    if (v.pad) v.pad.classList.remove('lit');
  }

  function playOrgan(id, pad) {
    var set = keyBufs[FLATS[key]];
    if (!set || !set[id]) return;
    var s = set[id], t = ctx.currentTime;
    var src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = s.buf;
    src.connect(g); g.connect(organBus);
    if (s.loop) {
      stopVoice(true); // one chord at a time, like moving your hands
      src.loop = true;
      src.loopStart = s.loop[0];
      src.loopEnd = s.loop[1];
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + 0.012);
      src.start(t, s.start);
      voice = { src: src, gain: g, pad: pad };
      pad.classList.add('lit');
    } else {
      src.start(t); // runs play over the chord
      flash(pad);
    }
  }

  // ---- drums ------------------------------------------------------------------------

  function playDrum(id, when, vel) {
    var buf = drumBufs[id];
    if (!buf) return;
    when = when || ctx.currentTime;
    var src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; g.gain.value = vel || 1;
    src.connect(g); g.connect(drumBus);
    if (id === 'hat' || id === 'openhat') { // a closed or new hat chokes ringing open hats
      openHats.forEach(function (h) {
        h.gain.gain.setTargetAtTime(0, when, 0.015);
        try { h.src.stop(when + 0.15); } catch (e) { /* done */ }
      });
      openHats = [];
      if (id === 'openhat') openHats.push({ src: src, gain: g });
    }
    src.start(when);
  }

  // ---- grooves ----------------------------------------------------------------------

  var groove = null, bpm = 140, nextTime = 0, step = 0, timer = null;

  function startGroove(name) {
    groove = name;
    bpm = +(store('sp-bpm-' + name) || GROOVES[name].bpm);
    $('bpm').textContent = bpm;
    step = 0;
    nextTime = ctx.currentTime + 0.06;
    if (!timer) timer = setInterval(schedule, 25);
    markGroove();
  }

  function stopGroove() {
    groove = null;
    if (timer) clearInterval(timer);
    timer = null;
    markGroove();
  }

  function schedule() {
    if (!groove) return;
    var g = GROOVES[groove], steps = g.spb * 4, dur = 60 / bpm / g.spb;
    while (nextTime < ctx.currentTime + 0.12) {
      var s = step % steps;
      ['kick', 'snare', 'hat', 'openhat', 'tamb', 'ride'].forEach(function (d) {
        if (g[d] && g[d].indexOf(s) >= 0) {
          var vel = d === 'hat' ? (s % g.spb === 0 ? 0.8 : 0.55) : (d === 'tamb' ? 0.7 : 1);
          playDrum(d, nextTime, vel);
        }
      });
      nextTime += dur;
      step++;
    }
  }

  function setBpm(v) {
    bpm = Math.max(40, Math.min(220, Math.round(v)));
    $('bpm').textContent = bpm;
    if (groove) store('sp-bpm-' + groove, String(bpm));
  }

  var taps = [];
  function tap() {
    var now = Date.now();
    taps = taps.filter(function (t) { return now - t < 2500; });
    taps.push(now);
    if (taps.length >= 2) {
      var avg = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
      setBpm(60000 / avg);
    }
  }

  function markGroove() {
    var segs = $('grooves').children;
    for (var i = 0; i < segs.length; i++) segs[i].classList.toggle('sel', segs[i].getAttribute('data-g') === groove);
  }

  // ---- UI ---------------------------------------------------------------------------

  // Press on finger-down (pads must feel instant), release on finger-up.
  function touchy(el, down, up) {
    var touched = false;
    el.addEventListener('touchstart', function (e) {
      e.preventDefault(); touched = true;
      el.classList.add('down');
      down(e);
    });
    var end = function (e) { e.preventDefault(); el.classList.remove('down'); if (up) up(e); };
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    el.addEventListener('mousedown', function (e) { if (touched) return; el.classList.add('down'); down(e); });
    el.addEventListener('mouseup', function (e) { if (touched) return; el.classList.remove('down'); if (up) up(e); });
    el.addEventListener('mouseleave', function () { if (!touched) el.classList.remove('down'); });
  }

  function flash(pad) {
    pad.classList.add('flash');
    setTimeout(function () { pad.classList.remove('flash'); }, 110);
  }

  function chordName(semi, suffix) {
    if (semi === null) return show(FLATS[key]);
    return show(FLATS[(key + semi) % 12]) + (suffix === 'm' ? 'm' : suffix === '7' ? '7' : '');
  }

  function buildOrgan() {
    var box = $('organ');
    box.innerHTML = '';
    ORGAN.forEach(function (p) {
      var el = document.createElement('div');
      el.className = 'pad c-' + p[4];
      el.innerHTML = '<div class="big' + (p[1].replace(/<[^>]+>/g, '').length > 3 ? ' word' : '') + '">' + p[1] + '</div><div class="small"></div>';
      el.setAttribute('data-semi', p[2] === null ? '' : p[2]);
      el.setAttribute('data-suffix', p[3]);
      touchy(el, function () {
        if (p[0] === 'off') { stopVoice(false); flash(el); return; }
        if (mode === 'latch' && voice && voice.pad === el) { stopVoice(false); return; }
        playOrgan(p[0], el);
      }, function () {
        if (mode === 'hold' && voice && voice.pad === el) stopVoice(false);
      });
      box.appendChild(el);
    });
    labelOrgan();
  }

  function labelOrgan() {
    var pads = $('organ').children;
    for (var i = 0; i < pads.length; i++) {
      var p = ORGAN[i];
      pads[i].querySelector('.small').textContent = p[0] === 'off' ? 'release' : p[0] === 'swell' ? chordName(0, '') + ' rising' : chordName(p[2], p[3]);
    }
    $('now').textContent = 'Key of ' + show(FLATS[key]);
  }

  function buildDrums() {
    var box = $('drums');
    DRUMS.forEach(function (d) {
      var el = document.createElement('div');
      el.className = 'pad c-' + d[2];
      el.innerHTML = '<div class="big">' + d[1] + '</div>';
      touchy(el, function () { playDrum(d[0]); flash(el); });
      box.appendChild(el);
    });
  }

  function buildKeys() {
    var box = $('keys');
    FLATS.forEach(function (k, i) {
      var el = document.createElement('div');
      el.className = 'key' + (i === key ? ' sel' : '');
      el.textContent = show(k);
      touchy(el, function () { setKey(i); });
      box.appendChild(el);
    });
  }

  function setKey(k) {
    var keys = $('keys').children;
    for (var i = 0; i < keys.length; i++) keys[i].classList.toggle('sel', i === k);
    stopVoice(true);
    key = k;
    store('sp-key', String(k));
    loadKey(k, labelOrgan);
  }

  function segments(id, attr, fn) {
    var segs = $(id).children;
    for (var i = 0; i < segs.length; i++) (function (s) {
      touchy(s, function () { fn(s.getAttribute(attr)); });
    })(segs[i]);
  }

  segments('mode', 'data-m', function (m) {
    mode = m;
    store('sp-mode', m);
    var segs = $('mode').children;
    for (var i = 0; i < segs.length; i++) segs[i].classList.toggle('sel', segs[i].getAttribute('data-m') === m);
    if (m === 'hold') stopVoice(false);
  });
  segments('grooves', 'data-g', function (g) { if (groove === g) stopGroove(); else startGroove(g); });
  touchy($('stopall'), function () { stopVoice(false); stopGroove(); });
  touchy($('slower'), function () { setBpm(bpm - 2); });
  touchy($('faster'), function () { setBpm(bpm + 2); });
  touchy($('tap'), tap);

  // Keep the page from scrolling or zooming, but let the sliders work.
  document.addEventListener('touchmove', function (e) {
    if (e.target.tagName !== 'INPUT') e.preventDefault();
  }, { passive: false });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });

  var modeSegs = $('mode').children;
  for (var i = 0; i < modeSegs.length; i++) modeSegs[i].classList.toggle('sel', modeSegs[i].getAttribute('data-m') === mode);

  buildKeys();
  buildOrgan();
  buildDrums();

  // ---- start ------------------------------------------------------------------------

  var started = false;
  function start() {
    if (started) return;
    started = true;
    initAudio();
    $('go').textContent = 'Loading sounds…';
    var x = new XMLHttpRequest();
    x.open('GET', 'sounds/index.json');
    x.onload = function () {
      index = JSON.parse(x.responseText);
      loadDrums(function () {
        loadKey(key, function () {
          labelOrgan();
          $('start').classList.add('gone');
        });
      });
    };
    x.onerror = function () { $('go').textContent = 'Could not load sounds'; started = false; };
    x.send();
  }
  touchy($('go'), start);

  // When the app comes back from the background, iOS may have suspended audio.
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && ctx && ctx.state === 'suspended' && ctx.resume) ctx.resume();
  });

  // Offline: cache the app and every sound once it has loaded.
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () { /* fine without it */ });
  }
})();
