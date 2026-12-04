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
    ['runup', 'Run ↑', null, 'run', 'run'], ['rundown', 'Run ↓', null, 'run', 'run'], ['swell', 'Swell', 0, '', 'swell'], ['leslie', 'Leslie', null, '', 'leslie']
  ];
  var DRUMS = [
    ['kick', 'Kick', 'drum'], ['snare', 'Snare', 'drum'], ['clap', 'Clap', 'drum'], ['tamb', 'Tamb', 'cym'],
    ['hat', 'Hi-hat', 'cym'], ['openhat', 'Open hat', 'cym'], ['ride', 'Ride', 'cym'], ['crash', 'Crash', 'cym'],
    ['tomhi', 'Tom 1', 'tom'], ['tommid', 'Tom 2', 'tom'], ['tomlow', 'Tom 3', 'tom'], ['floor', 'Floor', 'tom'],
    ['splash', 'Splash', 'cym'], ['china', 'China', 'cym'], ['swell', 'Swell', 'fx'], ['hit', 'Big hit', 'fx']
  ];
  // Grooves, written like a drummer's chart: one string per drum, one character per
  // step. X = accent, x = normal, o = soft, g = ghost note, . = rest.
  // Each groove has a main bar (A), a variation (B) and a fill (F); bars run
  // A A A B A A A F, and the bar after a fill opens with a crash.
  var GROOVES = {
    shout: { name: 'Shout', spb: 4, bpm: 140, swing: 0.56, feel: 1, A: {
        kick:  'X.....x.X.....x.', snare: '..g.X..g..g.X.gg', hat: 'XoxoXoxoXoxoXoxo', tamb: '..x...x...x...x.' },
      B: { kick:  'X..x..x.X.x...x.', snare: '..g.X..g.g..X.g.', hat: 'XoxoXoxoXoxoXo..', openhat: '..............x.', tamb: '..x...x...x...x.' },
      F: { kick:  'X.....x.......xX', snare: '..g.X..g........', hat: 'XoxoXoxo........', tomhi: '........XxXx....', tommid: '............Xx..', floor: '..............XX' } },
    praise: { name: 'Praise', spb: 4, bpm: 96, swing: 0.53, feel: 0.8, A: {
        kick:  'X......x.xX.....', snare: '....X.......X...', hat: 'x.o.x.o.x.o.x.o.', tamb: '....x.......x...' },
      B: { kick:  'X.....x.X.x..x..', snare: '....X.......X.g.', hat: 'x.o.x.o.x.o.x...', openhat: '..............x.', tamb: '....x.......x...' },
      F: { kick:  'X......x........', snare: '....X...XgXgx...', hat: 'x.o.x.o.........', tomhi: '............Xx..', tommid: '..............Xx', floor: '...............X' } },
    six8: { name: '6/8', spb: 3, bpm: 58, swing: 0.5, feel: 0.9, A: {
        kick:  'X.....x.....', rim: '......X.....', hat: 'XooxooXooxoo' },
      B: { kick:  'X....xx.....', rim: '......X....g', hat: 'XooxooXooxoo' },
      F: { kick:  'X...........', snare: '......XxxXxx', hat: 'Xooxoo......', tommid: '.........Xx.', floor: '...........X' } },
    brk: { name: 'Break', spb: 4, bpm: 168, swing: 0.5, feel: 1.1, A: {
        kick:  'X.x...x.X.x...x.', snare: '....X..g....X..g', hat: 'X.x.X.x.X.x.X.x.', tamb: 'xoxoxoxoxoxoxoxo' },
      B: { kick:  'X.x...x.X.x.x.x.', snare: '..g.X..g..g.X.gg', hat: 'X.x.X.x.X.x.X...', openhat: '..............x.', tamb: 'xoxoxoxoxoxoxoxo' },
      F: { kick:  'X.x...x.X.x.x.xX', snare: 'XgXgXgXgXXXXXXXX', tamb: 'xoxoxoxo........' } }
  };
  var LEVEL = { X: 1, x: 0.78, o: 0.55, g: 0.3 };
  // How each drum sits against the beat (seconds): kick a hair ahead, snare laid back.
  var POCKET = { kick: -0.003, snare: 0.007, rim: 0.006, hat: 0, openhat: 0, tamb: 0.004, ride: 0, crash: 0 };
  var BARS = ['A', 'A', 'A', 'B', 'A', 'A', 'A', 'F'];

  // Right side, pads 1-9: band hits. Organ stab and drums struck together on your tap.
  // [id, semitones above the key, chord suffix]
  var HITS = [['1', 0, ''], ['2m', 2, 'm'], ['3m', 4, 'm'], ['4', 5, ''], ['5', 7, ''], ['6m', 9, 'm'],
    ['b7', 10, ''], ['1-7', 0, '7'], ['5-7', 7, '7']];
  // Pads 10-18: the band. A drum groove plus the organ comping a chord progression
  // (one chord per bar). Organ chart: L = long stab, s = short chop, H = hold the chord.
  var COMP = {
    shout: 'L..s..s.L..s..s.', praise: 'H...............', six8: 'H...........', brk: '..s...s...s.s.s.'
  };
  var PATTERNS = [
    { name: 'Shout', groove: 'shout', prog: ['1'] },
    { name: 'Shout', groove: 'shout', prog: ['1', '4'] },
    { name: 'Shout', groove: 'shout', prog: ['1', '6m', '2m', '5'] },
    { name: 'Praise', groove: 'praise', prog: ['1', '4'] },
    { name: 'Praise', groove: 'praise', prog: ['1', '3m', '4', '5'] },
    { name: '6/8', groove: 'six8', prog: ['1', '4'] },
    { name: 'Break', groove: 'brk', prog: ['1'] },
    { name: 'Break', groove: 'brk', prog: ['1', '4', '5', '4'] },
    { name: 'Ending', ending: true }
  ];
  var CHORD_SEMI = { '1': [0, ''], '2m': [2, 'm'], '3m': [4, 'm'], '4': [5, ''], '5': [7, ''], '6m': [9, 'm'], '1-7': [0, '7'] };

  var ctx = null, master, organBus, drumBus, roomSend, room;
  var index = null, drumBufs = {}, keyBufs = {}, keyOrder = [];
  var key = +(store('sp-key') || 0), mode = store('sp-mode') || 'hold', leslie = store('sp-leslie') || 'slow';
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
    var files = Object.keys(index.drums).map(function (id) { return [id, 'sounds/drum-' + id + '.mp3']; });
    Object.keys(index.layers || {}).forEach(function (id) {
      for (var i = 0; i < index.layers[id]; i++) files.push([id + '-' + i, 'sounds/drum-' + id + '-' + i + '.mp3']);
    });
    var left = files.length;
    files.forEach(function (f) {
      load(f[1], function (buf) {
        if (buf) drumBufs[f[0]] = buf;
        if (--left === 0) done();
      });
    });
  }

  // ---- organ ------------------------------------------------------------------------

  function stopVoice(fast) {
    if (!voice) return;
    var v = voice, t = ctx.currentTime;
    voice = null;
    Object.keys(v.parts).forEach(function (k) {
      var g = v.parts[k].gain.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.setTargetAtTime(0, t, fast ? 0.025 : 0.09);
      try { v.parts[k].src.stop(t + (fast ? 0.2 : 0.7)); } catch (e) { /* already stopped */ }
    });
    if (v.pad) v.pad.classList.remove('lit');
  }

  // A held chord plays the Leslie-slow and Leslie-fast recordings together, in sync,
  // and the Leslie pad crossfades between them, like the rotors speeding up.
  function playOrgan(id, pad) {
    var set = keyBufs[FLATS[key]];
    if (!set || !set[id + '-slow']) return;
    var t = ctx.currentTime;
    if (!set[id + '-slow'].loop) { // runs play over the chord
      var r = set[id + '-' + leslie], src0 = ctx.createBufferSource();
      src0.buffer = r.buf; src0.connect(organBus); src0.start(t);
      flash(pad);
      return;
    }
    stopVoice(true); // one chord at a time, like moving your hands
    var v = { pad: pad, parts: {} };
    ['slow', 'fast'].forEach(function (sp) {
      var s = set[id + '-' + sp], src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = s.buf; src.loop = true; src.loopStart = s.loop[0]; src.loopEnd = s.loop[1];
      src.connect(g); g.connect(organBus);
      var on = sp === leslie ? 1 : 0;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(on, t + 0.012);
      src.start(t, s.start);
      v.parts[sp] = { src: src, gain: g };
    });
    voice = v;
    pad.classList.add('lit');
  }

  function setLeslie(sp) {
    leslie = sp;
    store('sp-leslie', sp);
    markLeslie();
    if (!voice) return;
    var t = ctx.currentTime, secs = sp === 'fast' ? 1.1 : 2.5; // a Leslie slows down more lazily than it speeds up
    ['slow', 'fast'].forEach(function (k) {
      var g = voice.parts[k].gain.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(k === sp ? 1 : 0, t + secs);
    });
  }

  function markLeslie() {
    var pads = $('organ').children, p = pads[pads.length - 1];
    if (!p) return;
    p.classList.toggle('lit', leslie === 'fast');
    p.querySelector('.small').textContent = leslie === 'fast' ? 'FAST' : 'slow';
  }

  // ---- drums ------------------------------------------------------------------------

  // level 0..1 picks a velocity layer (a soft hit sounds different, not just quieter);
  // rate nudges the pitch a touch so repeated hits don't sound like a copy machine.
  function playDrum(id, when, vel, level, rate) {
    var buf = drumBufs[id], n = index && index.layers ? index.layers[id] : 0;
    if (level !== undefined && n) {
      var layer = Math.min(n - 1, Math.floor(level * n * 0.999));
      buf = drumBufs[id + '-' + layer] || buf;
    }
    if (!buf) return;
    when = when || ctx.currentTime;
    if (window.__hits) window.__hits.push([id, when, vel, buf === drumBufs[id] ? 'pad' : layer]);
    var src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; g.gain.value = vel || 1;
    if (rate) src.playbackRate.value = rate;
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

  var groove = null, bpm = 140, nextTime = 0, step = 0, bar = 0, timer = null, crashNext = false;
  var pattern = null, ending = 0, compVoice = null;

  function startGroove(name) {
    var was = groove;
    groove = name;
    bpm = +(store('sp-bpm-' + name) || GROOVES[name].bpm);
    $('bpm').textContent = bpm;
    if (!was) { // starting from silence: count in on the downbeat with a crash
      step = 0; bar = 0; crashNext = true;
      nextTime = ctx.currentTime + 0.06;
    } else { // switching grooves: carry on from the next bar line
      var steps = GROOVES[was].spb * 4;
      if (step % steps) { nextTime += (steps - step % steps) * 60 / bpm / GROOVES[name].spb; }
      step = 0; bar = 0; crashNext = true;
    }
    if (!timer) timer = setInterval(schedule, 25);
    markGroove();
  }

  function stopGroove(at) {
    groove = null; pattern = null; ending = 0;
    if (timer) clearInterval(timer);
    timer = null;
    stopComp(at || ctx.currentTime);
    markGroove();
  }

  function swing0(g, s, dur) { return (s % 2 === 1) ? (g.swing - 0.5) * 2 * dur : 0; }

  // The organ part of a band pattern, read from the COMP chart one step at a time.
  function comp(g, s, when) {
    var c = COMP[groove].charAt(s), chord = pattern.prog[bar % pattern.prog.length];
    var set = keyBufs[FLATS[key]];
    if (!set || c === '.' || !c) return;
    when = Math.max(when + jitter(4), ctx.currentTime);
    if (c === 'H') {
      if (compVoice && compVoice.chord === chord) return; // same chord: keep holding
      stopComp(when);
      var b = set[chord + '-' + leslie];
      if (!b) return;
      var src = ctx.createBufferSource(), gn = ctx.createGain();
      src.buffer = b.buf; src.loop = true; src.loopStart = b.loop[0]; src.loopEnd = b.loop[1];
      src.connect(gn); gn.connect(organBus);
      gn.gain.setValueAtTime(0, when); gn.gain.linearRampToValueAtTime(0.85, when + 0.012);
      src.start(when, b.start);
      compVoice = { src: src, gain: gn, chord: chord };
    } else {
      stopComp(when);
      stab(chord, c === 'L' ? 'l' : 's', when, c === 'L' ? 0.9 : 0.75);
    }
  }

  function stopComp(when) {
    if (!compVoice) return;
    var v = compVoice;
    compVoice = null;
    v.gain.gain.setTargetAtTime(0, when, 0.03);
    try { v.src.stop(when + 0.3); } catch (e) { /* done */ }
  }

  function stab(chord, len, when, vel) {
    var set = keyBufs[FLATS[key]], b = set && set['hit-' + chord + '-' + leslie + '-' + len];
    if (!b) return;
    var src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = b.buf; g.gain.value = vel;
    src.connect(g); g.connect(organBus);
    src.start(when);
  }

  // The last hit of an ending: everybody on the 1, then let it ring.
  function finale(when) {
    playDrum('crash', when, 1, 1); playDrum('kick', when, 1, 1); playDrum('china', when, 0.5);
    stab('1', 'l', when, 1);
    stopGroove(when);
    flashPlaying('Amen');
  }

  function jitter(ms) { return (Math.random() + Math.random() - 1) * ms / 1000; }

  function schedule() {
    if (!groove) return;
    var g = GROOVES[groove], steps = g.spb * 4, dur = 60 / bpm / g.spb;
    while (nextTime < ctx.currentTime + 0.12) {
      var s = step % steps;
      if (s === 0 && step > 0) bar++;
      if (s === 0 && step > 0 && ending === 2) { finale(nextTime); return; }
      if (s === 0 && step > 0 && ending === 1) ending = 2; // this bar is the fill, then the last hit
      var part = g[ending === 2 ? 'F' : BARS[bar % BARS.length]];
      if (pattern && pattern.prog) comp(g, s, nextTime + swing0(g, s, dur));
      // Swing: every other subdivision lands late.
      var swing = (s % 2 === 1) ? (g.swing - 0.5) * 2 * dur : 0;
      if (s === 0 && crashNext) { playDrum('crash', nextTime, 0.9, 1, 1 + jitter(4)); crashNext = false; }
      for (var d in part) {
        var c = part[d].charAt(s);
        if (!LEVEL[c]) continue;
        // A drummer never hits two notes exactly alike: vary loudness and timing a little.
        var lvl = Math.max(0.12, Math.min(1, LEVEL[c] * g.feel * (1 + jitter(70))));
        var t = nextTime + swing + (POCKET[d] || 0) + jitter(d === 'hat' || d === 'tamb' ? 5 : 3);
        var gain = d === 'tamb' ? 0.75 : d.indexOf('tom') === 0 || d === 'floor' ? 0.9 : 1;
        playDrum(d, Math.max(t, ctx.currentTime), gain * (0.55 + 0.45 * lvl), lvl, 1 + jitter(6)); // jitter(6) is about ±0.6% here
      }
      if (BARS[bar % BARS.length] === 'F' && s === steps - 1) crashNext = true;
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
    var pads = $('patterns').children;
    for (var i = 0; i < pads.length; i++) {
      pads[i].classList.toggle('lit', PATTERNS[i] === pattern);
      pads[i].classList.toggle('armed', !!PATTERNS[i].ending && ending > 0);
    }
    $('playing').textContent = pattern ? '▶ ' + (pattern.num + ' ' + pattern.name) + (ending ? ' · ending' : '') : '';
  }

  function flashPlaying(text) {
    $('playing').textContent = text;
    setTimeout(function () { if (!pattern) $('playing').textContent = ''; }, 1500);
  }

  // ---- band (right side) ------------------------------------------------------------

  var lastHit = 0;
  function playHit(h, pad) {
    var now = ctx.currentTime, quick = now - lastHit < 0.35; // rapid taps become short chops
    lastHit = now;
    stab(h[0], quick ? 's' : 'l', now, 1);
    playDrum('kick', now, 1, 1, 1 + jitter(4));
    if (quick) playDrum('snare', now, 0.9, 0.9, 1 + jitter(4));
    else playDrum('crash', now, 0.85, 1, 1 + jitter(4));
    flash(pad);
  }

  function playPattern(p) {
    if (p.ending) {
      if (!pattern) { finale(ctx.currentTime); return; }
      ending = ending ? 0 : 1; // tap again to cancel
      markGroove();
      return;
    }
    if (pattern === p) { stopGroove(); return; }
    var same = pattern && pattern.groove === p.groove;
    pattern = p; ending = 0;
    if (!same) { stopComp(ctx.currentTime); startGroove(p.groove); }
    else { stopComp(nextTime); markGroove(); } // same groove: new chords from the next step
  }

  function buildBand() {
    var hb = $('hits'), pb = $('patterns');
    HITS.forEach(function (h, i) {
      var el = document.createElement('div');
      el.className = 'pad c-hit';
      el.innerHTML = '<div class="row"><span class="num">' + (i + 1) + '</span><span class="name"></span></div>';
      touchy(el, function () { playHit(h, el); });
      hb.appendChild(el);
    });
    PATTERNS.forEach(function (p, i) {
      p.num = i + 10;
      var el = document.createElement('div');
      el.className = 'pad ' + (p.ending ? 'c-move' : 'c-band');
      el.innerHTML = '<div class="row"><span class="num">' + p.num + '</span><span class="name">' + p.name + '</span></div><div class="small"></div>';
      touchy(el, function () { playPattern(p); });
      pb.appendChild(el);
    });
  }

  function labelBand() {
    var hp = $('hits').children, pp = $('patterns').children;
    for (var i = 0; i < hp.length; i++) hp[i].querySelector('.name').textContent = chordName(HITS[i][1], HITS[i][2]);
    for (var j = 0; j < pp.length; j++) {
      var p = PATTERNS[j];
      pp[j].querySelector('.small').textContent = p.ending ? 'fill + last hit' :
        p.prog.map(function (c) { return chordName(CHORD_SEMI[c][0], CHORD_SEMI[c][1]); }).join(' – ');
    }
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
        if (p[0] === 'leslie') { setLeslie(leslie === 'fast' ? 'slow' : 'fast'); return; }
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
      if (p[0] === 'leslie') continue;
      pads[i].querySelector('.small').textContent = p[0] === 'swell' ? chordName(0, '') + ' rising' : chordName(p[2], p[3]);
    }
    markLeslie();
    labelBand();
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
  segments('rtabs', 'data-t', function (t) {
    var segs = $('rtabs').children;
    for (var i = 0; i < segs.length; i++) segs[i].classList.toggle('sel', segs[i].getAttribute('data-t') === t);
    $('band').classList.toggle('hidden', t !== 'band');
    $('drums').classList.toggle('hidden', t !== 'kit');
  });
  touchy($('stopall'), function () { stopVoice(false); if (ctx) stopGroove(); });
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
  buildBand();

  // ---- start ------------------------------------------------------------------------

  if (/debug/.test(location.hash)) window.__hits = []; // test hook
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
