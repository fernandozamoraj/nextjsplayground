// DesktopBeats: 30-second multi-track beat recorder.
'use strict';

(() => {
  const VERSION = '0.28.0';
  const DURATION = 30;                 // seconds on the timeline
  const LOOKAHEAD = 0.12;              // seconds of audio scheduled ahead
  const STORE_KEY = 'desktopBeats.v1';
  const $ = sel => document.querySelector(sel);

  const state = {
    layers: [],          // { id, name, on, events: [{ t, s }] }
    armedId: null,       // layer that receives recorded hits
    mode: 'stopped',     // 'stopped' | 'playing' | 'recording'
    position: 0,         // playhead (seconds) while stopped
    t0: 0,               // AudioContext time at which `offset` sounds
    offset: 0,           // timeline second the current run started from
    queue: [], qi: 0,    // playback events, sorted, and the next one to schedule
    schedPos: 0,         // timeline second up to which hits have been scheduled
    nextBeat: 0,
    metronome: false,
    bpm: 120,
    snap: 4,             // grid divisions per beat: 0 = off, 1 = 1/4 notes, 2 = 1/8, 4 = 1/16
    countIn: true,       // one bar of clicks before recording starts
    countInEnd: 0,       // AudioContext time the count-in finishes (0 = none running)
    countInNodes: [],    // pending count-in clicks, silenced if stopped early
    tab: 'drums',        // which pads are showing and what the keyboard plays: drums | bass | melody
    melodyInst: 0,       // index into Sounds.MELODY_INSTRUMENTS
    bassInst: 0,         // index into Sounds.BASS_INSTRUMENTS
    octave: 0,           // melody octave shift, -1…1 (, and . keys)
    bassOctave: 0,       // the same for the bass
    loop: { on: false, a: 0, b: 4 },   // loop region in whole bars [a, b); seconds follow the BPM
    prevSeg: null,       // the pass still sounding while the next loop pass is already scheduled
    passUndo: false,     // take an undo snapshot when the next recorded loop pass begins
  };
  let nextId = 1;
  const dirty = new Set();

  // ---------- persistence ----------
  function save() {
    const data = {
      v: 1, armedId: state.armedId, metronome: state.metronome, bpm: state.bpm,
      snap: state.snap, countIn: state.countIn,
      melodyInst: state.melodyInst, bassInst: state.bassInst, octave: state.octave,
      tab: state.tab, bassOctave: state.bassOctave,
      loop: state.loop,
      layers: state.layers.map(({ id, name, on, vol, events, mutes }) => ({ id, name, on, vol, events, mutes })),
    };
    try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch (e) { /* private mode */ }
  }

  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (data && Array.isArray(data.layers) && data.layers.length) {
        state.layers = data.layers.map(l => ({
          id: l.id, name: l.name, on: l.on !== false, vol: cleanVol(l.vol ?? 1),
          events: (l.events || []).filter(e => Sounds.byId[e.s] && e.t >= 0 && e.t < DURATION),
          mutes: cleanMutes(l.mutes),
        }));
        state.armedId = data.armedId;
        state.metronome = !!data.metronome;
        state.bpm = data.bpm || 120;
        nextId = Math.max(...state.layers.map(l => l.id)) + 1;
      }
      if (data && [0, 1, 2, 4].includes(data.snap)) state.snap = data.snap;
      if (data && typeof data.countIn === 'boolean') state.countIn = data.countIn;
      const pick = (v, n) => (Number.isInteger(v) && v >= 0 && v < n ? v : 0);
      if (data) {
        state.melodyInst = pick(data.melodyInst, Sounds.MELODY_INSTRUMENTS.length);
        state.bassInst = pick(data.bassInst, Sounds.BASS_INSTRUMENTS.length);
        state.octave = Sounds.OCTAVES.includes(data.octave) ? data.octave : 0;
        state.bassOctave = Sounds.OCTAVES.includes(data.bassOctave) ? data.bassOctave : 0;
        state.tab = TABS.includes(data.tab) ? data.tab : 'drums';
        const lp = data.loop;
        if (lp && Number.isInteger(lp.a) && Number.isInteger(lp.b) && lp.a >= 0 && lp.b > lp.a) {
          state.loop = { on: !!lp.on, a: lp.a, b: lp.b };
        }
      }
    } catch (e) { /* ignore a broken save */ }
    if (!state.layers.length) startWith(FIRST_BEAT);         // nothing saved yet: start with a beat to play with
    if (!state.layers.length) addLayer('Drums');
    if (!armed()) state.armedId = state.layers[0].id;
  }

  // First visit: put a starter beat on the timeline (no undo step, no dialog), looping if it is a
  // short sample, with its instruments on the pads. Your own beat is saved after your first change.
  const FIRST_BEAT = 'itis';
  function startWith(key) {
    const style = Starters.STYLES[key];
    if (!style) return;
    const beat = Starters.make(key, DURATION);
    state.layers = beat.layers.map(l => ({ id: nextId++, name: l.name, on: true, vol: l.vol ?? 1, events: l.events, mutes: [] }));
    state.armedId = state.layers[0].id;
    state.bpm = beat.bpm;
    if (style.bars) state.loop = { on: true, a: 0, b: Starters.loopBars(key) };
    const m = Sounds.MELODY_INSTRUMENTS.findIndex(i => i.id === beat.inst?.melody);
    const b = Sounds.BASS_INSTRUMENTS.findIndex(i => i.id === beat.inst?.bass);
    if (m >= 0) state.melodyInst = m;
    if (b >= 0) state.bassInst = b;
  }

  // ---------- custom dialog ----------
  // ask({ title, message, ok, cancel, danger }) -> Promise<boolean>. cancel: null = OK-only notice.
  let closeDialog = null;
  function ask({ title, message, ok = 'OK', cancel = 'Cancel', danger = false }) {
    if (closeDialog) closeDialog(false);
    const box = $('#dialog'), okBtn = $('#dlgOk'), cancelBtn = $('#dlgCancel');
    $('#dlgTitle').textContent = title;
    $('#dlgMsg').textContent = message;
    okBtn.textContent = ok;
    okBtn.classList.toggle('danger', danger);
    cancelBtn.textContent = cancel || '';
    cancelBtn.hidden = !cancel;
    box.hidden = false;
    (cancel && danger ? cancelBtn : okBtn).focus();      // safe default for destructive actions
    return new Promise(resolve => {
      closeDialog = answer => {
        box.hidden = true;
        okBtn.onclick = cancelBtn.onclick = box.onpointerdown = null;
        closeDialog = null;
        resolve(answer);
      };
      okBtn.onclick = () => closeDialog(true);
      cancelBtn.onclick = () => closeDialog(false);
      box.onpointerdown = e => { if (e.target === box) closeDialog(false); };   // click outside = cancel
    });
  }

  // ---------- layers ----------
  const armed = () => state.layers.find(l => l.id === state.armedId);

  // ---------- muted segments ----------
  // Each layer has `mutes`: sorted, non-overlapping [start, end) spans in seconds. Hits inside a span
  // stay on the timeline (shown dimmed) but don't play or export. Hits recorded into it later are muted too.
  const isMuted = (layer, t) => layer.mutes.some(([a, b]) => t >= a && t < b);

  // Validate spans from storage/files, then sort and merge.
  function cleanMutes(list) {
    const spans = (Array.isArray(list) ? list : [])
      .map(m => [Math.max(0, +m?.[0]), Math.min(DURATION, +m?.[1])])
      .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b - a > 0.001);
    return mergeSpans(spans);
  }
  function mergeSpans(spans) {
    const out = [];
    for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
      const last = out[out.length - 1];
      if (last && a <= last[1] + 1e-6) last[1] = Math.max(last[1], b);
      else out.push([a, b]);
    }
    return out.map(([a, b]) => [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000]);
  }
  function addMute(layer, a, b) { layer.mutes = mergeSpans([...layer.mutes, [a, b]]); }
  function removeMute(layer, a, b) {                     // cut [a, b) out of any span it overlaps
    const out = [];
    for (const [x, y] of layer.mutes) {
      if (y <= a || x >= b) { out.push([x, y]); continue; }
      if (x < a) out.push([x, a]);
      if (y > b) out.push([b, y]);
    }
    layer.mutes = mergeSpans(out.filter(([x, y]) => y - x > 0.001));
  }

  function addLayer(name) {
    const id = nextId++;
    const layer = { id, name: name || `Track ${id}`, on: true, vol: 1, events: [], mutes: [] };
    state.layers.push(layer);
    state.armedId = id;
    return layer;
  }

  function renderLayers() {
    const box = $('#layers');
    box.innerHTML = '';
    for (const layer of state.layers) {
      const row = document.createElement('div');
      row.className = 'row layer' + (layer.id === state.armedId ? ' armed' : '');
      row.dataset.id = layer.id;
      row.innerHTML = `
        <div class="head">
          <button class="arm" title="Record into this track">●</button>
          <input class="name" type="text" maxlength="24">
          <button class="toggle ${layer.on ? 'on' : 'off'}" title="Turn this track on/off">${layer.on ? 'ON' : 'OFF'}</button>
          <button class="more" title="Clear, duplicate or delete this track">⋯</button>
          <label class="vol"><span>🔊</span><input type="range" min="0" max="150" step="5" aria-label="Track volume"><span class="vol-val"></span></label>
        </div>
        <div class="lane"><canvas></canvas></div>`;
      row.querySelector('.name').value = layer.name;
      layer.el = row;
      layer.canvas = row.querySelector('canvas');
      box.appendChild(row);
      showVol(layer);
      updateCount(layer);
      dirty.add(layer);
    }
  }

  // Copy a layer (name, ON/OFF and every hit) into a new layer right below it, and arm the copy.
  function duplicateLayer(layer) {
    pushUndo();
    const names = new Set(state.layers.map(l => l.name));
    const base = `${layer.name.replace(/ copy( \d+)?$/, '')} copy`;
    let name = base.slice(0, 24);
    for (let n = 2; names.has(name); n++) name = `${base.slice(0, 24 - String(n).length - 1)} ${n}`;
    const copy = {
      id: nextId++, name, on: layer.on, vol: layer.vol ?? 1,
      events: layer.events.map(e => ({ ...e })),
      mutes: layer.mutes.map(([a, b]) => [a, b]),
    };
    state.layers.splice(state.layers.indexOf(layer) + 1, 0, copy);
    state.armedId = copy.id;
    renderLayers();
    afterEdit();
  }

  // ---------- layer volume ----------
  // layer.vol is 0–1.5 (the slider's 0–150 %); the gain is its square, which sounds more even.
  const volGain = layer => (layer.vol ?? 1) ** 2;
  const cleanVol = v => (Number.isFinite(+v) ? clamp(Math.round(+v * 100) / 100, 0, 1.5) : 1);
  function showVol(layer) {
    const pct = Math.round((layer.vol ?? 1) * 100);
    const box = layer.el.querySelector('.vol');
    box.querySelector('input').value = pct;
    box.querySelector('.vol-val').textContent = `${pct}%`;
    box.classList.toggle('changed', pct !== 100);
    box.title = `Volume ${pct}% (double-click for 100%)`;
    Sounds.setLevel(layer.id, volGain(layer));
  }
  function setVol(layer, pct) {
    layer.vol = cleanVol(pct / 100);
    showVol(layer);
    save();
  }

  const hitsText = layer => `${layer.events.length} hit${layer.events.length === 1 ? '' : 's'}`;

  function updateCount(layer) {
    layer.el.querySelector('.more').title = `${hitsText(layer)} · clear, duplicate or delete this track`;
  }

  function onLayerClick(e) {
    const row = e.target.closest('.layer');
    if (!row || e.target.closest('.lane, .vol')) return;   // lanes: hit editing; the volume slider: its own
    const layer = state.layers.find(l => l.id === +row.dataset.id);
    const btn = e.target.closest('button');
    if (btn) btn.blur();
    if (btn?.classList.contains('toggle')) {
      layer.on = !layer.on;
      btn.className = `toggle ${layer.on ? 'on' : 'off'}`;
      btn.textContent = layer.on ? 'ON' : 'OFF';
      dirty.add(layer);
    } else if (btn?.classList.contains('more')) {
      openLayerMenu(layer, btn);
      return;
    } else if (!e.target.classList.contains('name')) {
      arm(layer);                                   // arm button or anywhere on the row
    }
    save();
  }

  // ---------- the ⋯ menu on a layer ----------
  let menuLayer = null;
  function openLayerMenu(layer, btn) {
    const m = $('#layerMenu');
    if (!m.hidden && menuLayer === layer) return closeLayerMenu();
    closeMenu();
    menuLayer = layer;
    $('#layerMenuTitle').textContent = `${layer.name} · ${hitsText(layer)}`;
    m.querySelector('[data-layer-act=clear]').disabled = !layer.events.length;
    refreshLayerInst(layer);
    m.hidden = false;
    const r = btn.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = `${Math.min(r.left, innerWidth - w - 8)}px`;
    m.style.top = `${r.bottom + 4 + h > innerHeight ? r.top - h - 4 : r.bottom + 4}px`;
  }
  // ---------- changing the instrument of notes already recorded ----------
  const INST_LISTS = { Melody: () => Sounds.MELODY_INSTRUMENTS, Bass: () => Sounds.BASS_INSTRUMENTS };
  // Instrument ids used by these notes, per group.
  function instrumentsOf(events) {
    const used = { Melody: new Set(), Bass: new Set() };
    for (const ev of events) {
      const s = Sounds.byId[ev.s];
      if (used[s.group]) used[s.group].add(s.inst);
    }
    return used;
  }
  // Fill a dropdown with a group's instruments; the current one is selected ("Mixed" if several).
  function fillInstSelect(sel, group, used) {
    const list = INST_LISTS[group]();
    const cur = used.size === 1 ? [...used][0] : '';
    sel.innerHTML = (cur ? '' : '<option value="" disabled>Mixed</option>') +
      list.map(i => `<option value="${i.id}">${i.name}</option>`).join('');
    sel.value = cur;
  }
  function refreshLayerInst(layer) {
    const used = instrumentsOf(layer.events);
    for (const group of ['Melody', 'Bass']) {
      $(`#layerInst label[data-group=${group}]`).hidden = !used[group].size;
      fillInstSelect($(`#layerInst select[data-group=${group}]`), group, used[group]);
    }
    $('#layerInstNone').hidden = !!(used.Melody.size || used.Bass.size);
  }
  // Play these notes' melody or bass notes on another instrument: same notes, timing and lengths.
  function changeInstrument(events, group, instId) {
    const hits = events.filter(ev => Sounds.byId[ev.s].group === group && Sounds.byId[ev.s].inst !== instId);
    if (!hits.length) return;
    pushUndo();
    for (const ev of hits) ev.s = Sounds.swapInstrument(ev.s, instId);
    afterEdit();
    allDirty();
    if (state.mode === 'stopped') {                         // hear the new sound right away
      Sounds.init();
      Sounds.play(hits[0].s, undefined, Math.min(Sounds.noteLen(hits[0]), 1), owner(hits[0])?.id);
    }
  }

  function closeLayerMenu() {
    $('#layerMenu').hidden = true;
    menuLayer = null;
  }

  function layerAction(kind, layer) {
    if (kind === 'clear') {
      if (!layer.events.length) return;
      ask({
        title: 'Clear track?',
        message: `Erase all ${hitsText(layer)} in "${layer.name}"? The track itself stays. (Undo with ⌘Z.)`,
        ok: 'Clear', danger: true,
      }).then(yes => {
        if (!yes) return;
        pushUndo();
        layer.events = [];
        layer.mutes = [];
        afterEdit();
      });
      return;
    } else if (kind === 'dup') {
      duplicateLayer(layer);
    } else if (kind === 'del') {
      if (state.layers.length === 1) {
        ask({ title: "Can't delete", message: 'You need at least one track. Use Clear to empty it instead.', cancel: null });
        return;
      }
      ask({
        title: 'Delete track?',
        message: layer.events.length
          ? `"${layer.name}" and its ${hitsText(layer)} will be removed. (Undo with ⌘Z.)`
          : `"${layer.name}" is empty and will be removed.`,
        ok: 'Delete', danger: true,
      }).then(yes => {
        if (!yes || !state.layers.includes(layer)) return;
        pushUndo();
        state.layers = state.layers.filter(l => l !== layer);
        if (state.armedId === layer.id) state.armedId = state.layers[0].id;
        renderLayers();
        afterEdit();
      });
    }
  }

  function arm(layer) {
    state.armedId = layer.id;
    for (const l of state.layers) l.el.classList.toggle('armed', l === layer);
  }

  // ---------- transport ----------
  function now() {
    if (state.mode === 'stopped') return state.position;
    const ct = Sounds.ctx.currentTime, p = state.prevSeg;
    if (p && ct < state.t0) return p.offset + (ct - p.t0);      // the last pass hasn't finished sounding
    return Math.max(state.offset, state.offset + ct - state.t0);
  }

  // Notes the scheduler started that may still be sounding, so Stop can cut long ones.
  let sounding = [];
  function silenceNotes() {
    const t = Sounds.ctx?.currentTime ?? 0;
    for (const n of sounding) if (n.end > t) n.v.release(t);
    sounding = [];
  }

  // ---------- grid / snap ----------
  // The grid starts at 0:00 = bar 1, beat 1, and follows the BPM.
  const beatLen = () => 60 / state.bpm;
  const gridStep = () => (state.snap ? beatLen() / state.snap : 0);
  const roundMs = t => Math.round(t * 1000) / 1000;
  const snapT = (t, step = gridStep()) => roundMs(step ? Math.round(t / step) * step : t);

  function start(mode) {
    const ctx = Sounds.init();
    if (state.mode !== 'stopped') stop();
    if (state.position >= DURATION - 0.05) state.position = 0;
    const L = loopRange();
    if (L && (state.position < L.a || state.position >= L.b - 0.05)) state.position = L.a;
    state.prevSeg = null;
    state.passUndo = false;
    reveal(state.position);
    if (mode === 'recording' && !armed()) arm(state.layers[0]);

    state.mode = mode;
    state.offset = state.position;
    const beat = beatLen();
    // Count-in: one bar of clicks, then the time bar starts moving on the next downbeat.
    const countIn = mode === 'recording' && state.countIn;
    state.t0 = ctx.currentTime + 0.05 + (countIn ? 4 * beat : 0);
    state.countInEnd = countIn ? state.t0 : 0;
    state.countInNodes = countIn
      ? [0, 1, 2, 3].map(k => Sounds.click(state.t0 - (4 - k) * beat, k === 0))
      : [];
    if (mode === 'recording') pushUndo();         // a take can be undone in one step
    state.schedPos = state.offset - 1e-6;
    buildQueue();
    state.nextBeat = Math.ceil(state.offset / beat - 1e-6) * beat;
    updateTransport();
    tick();
  }

  // Queue every hit after schedPos (the timeline second already handed to Web Audio). All layers go
  // in; whether a layer is ON is checked as each hit is scheduled, so muting works mid-play. Called
  // again after an edit during playback so moved/pasted hits play without a restart.
  function buildQueue() {
    state.queue = [];
    for (const l of state.layers)
      for (const ev of l.events)
        if (ev.t > state.schedPos) state.queue.push({ t: ev.t, s: ev.s, layer: l, ev });
    state.queue.sort((a, b) => a.t - b.t);
    state.qi = 0;
  }

  function stop(rewind = false) {
    if (state.mode === 'stopped') {
      if (rewind) state.position = 0;
      return updateTransport();
    }
    state.position = rewind ? 0 : Math.min(now(), DURATION);
    silenceNotes();
    state.prevSeg = null;
    state.passUndo = false;
    for (const n of state.countInNodes) n?.disconnect();   // silence count-in clicks still to come
    state.countInNodes = [];
    state.countInEnd = 0;
    if (state.mode === 'recording') {
      const l = armed();
      if (l) l.events.sort((a, b) => a.t - b.t);
      save();
    }
    state.mode = 'stopped';
    updateTransport();
  }

  function seek(sec) {
    const mode = state.mode;
    if (mode !== 'stopped') stop();
    state.position = Math.min(Math.max(sec, 0), DURATION);
    reveal(state.position);
    if (mode !== 'stopped') start(mode);
  }

  // Scheduler: runs every 25 ms and hands Web Audio the hits due in the next LOOKAHEAD seconds.
  // With a loop on, the pass that reaches the loop end hands over to a new pass from the loop start:
  // it is scheduled ahead like any hit, while the time bar (now()) keeps following the old pass until
  // the new one actually starts sounding.
  function tick() {
    if (state.mode === 'stopped') return;
    const ctx = Sounds.ctx;
    if (now() >= DURATION) return stop(true);
    const horizon = ctx.currentTime + LOOKAHEAD;
    const beat = 60 / state.bpm;
    if (sounding.length > 64) sounding = sounding.filter(n => n.end > ctx.currentTime);
    for (let pass = 0; pass < 8; pass++) {
      const L = loopRange();
      const looping = L && state.offset < L.b - 1e-6;     // this pass runs into the loop end
      const end = looping ? L.b : DURATION;
      while (state.qi < state.queue.length) {
        const ev = state.queue[state.qi];
        const when = state.t0 + (ev.t - state.offset);
        if (when > horizon || ev.t >= end) break;
        // ON/OFF and muted segments are checked as each hit is scheduled, so changes apply mid-play.
        if (ev.layer.on && state.layers.includes(ev.layer) && !isMuted(ev.layer, ev.t)) {
          const v = Sounds.play(ev.s, when, ev.ev.d, ev.layer.id);
          if (v) sounding.push({ v, end: when + Sounds.noteLen(ev.ev) + 1 });
        }
        state.qi++;
      }
      if (state.metronome) {
        for (;;) {
          const when = state.t0 + (state.nextBeat - state.offset);
          if (when > horizon || state.nextBeat >= end - 1e-6) break;
          Sounds.click(when, Math.round(state.nextBeat / beat) % 4 === 0);
          state.nextBeat += beat;
        }
      }
      const passEnd = state.t0 + (end - state.offset);    // AudioContext time this pass ends
      state.schedPos = Math.max(state.schedPos, state.offset + (Math.min(horizon, passEnd) - state.t0));
      if (!looping || passEnd > horizon) break;
      // Wrap: the next pass starts exactly where this one ends.
      state.prevSeg = { t0: state.t0, offset: state.offset };
      state.t0 = passEnd;
      state.offset = L.a;
      state.schedPos = L.a - 1e-6;
      buildQueue();
      state.nextBeat = Math.ceil(L.a / beat - 1e-6) * beat;
      if (state.mode === 'recording') state.passUndo = true;
    }
  }

  function setBpm(b) {
    state.bpm = clamp(Math.round(b), 40, 240);
    $('#optBpm').value = state.bpm;
    if (state.mode !== 'stopped') seek(now());     // re-align the click to the new tempo
    redrawAll();                                    // the beat grid (and loop, in bars) follows the tempo
    save();
  }

  // ---------- tap tempo ----------
  // Tap the button (or K) at the speed that feels right; from the second tap on, the BPM follows
  // the middle gap between your last taps. A pause of 2 s starts a new count.
  let taps = [];
  function tapTempo() {
    Sounds.init();
    const t = performance.now() / 1000;
    if (taps.length && t - taps[taps.length - 1] > 2) taps = [];
    taps.push(t);
    if (taps.length > 8) taps.shift();
    if (state.mode === 'stopped') Sounds.click(Sounds.ctx.currentTime, taps.length === 1);
    const btn = $('#btnTap');
    btn.textContent = `Tap ${taps.length}`;
    btn.classList.add('tapped');
    clearTimeout(btn._t);
    btn._t = setTimeout(() => btn.classList.remove('tapped'), 90);
    clearTimeout(tapTempo._reset);
    tapTempo._reset = setTimeout(() => { btn.textContent = 'Tap'; }, 2000);
    if (taps.length < 2) return;
    const gaps = taps.slice(1).map((x, i) => x - taps[i]).sort((a, b) => a - b);
    setBpm(60 / gaps[Math.floor(gaps.length / 2)]);
  }

  // ---------- fit to the beat ----------
  // Find the tempo some hits were played at: the grid they line up with best, judged at 16ths, 8ths
  // and beats together (so loose playing still finds its beat), with a mild preference for tempos
  // near 100. Returns { bpm, sub, phase, start, R }: grid step k is at phase + k·sub, and step
  // `start` (the first hit) is taken as the downbeat.
  function detectTempo(times) {
    const coherence = period => {                          // 1 = every hit exactly on this grid
      let c = 0, s = 0;
      for (const t of times) { const a = (2 * Math.PI * t) / period; c += Math.cos(a); s += Math.sin(a); }
      return { R: Math.hypot(c, s) / times.length, angle: Math.atan2(s, c) };
    };
    let best = null;
    for (let bpm = 60; bpm <= 160; bpm += 0.25) {
      const sub = 15 / bpm;
      const r16 = coherence(sub), r8 = coherence(2 * sub).R, r4 = coherence(4 * sub).R;
      const prior = Math.exp(-(Math.log2(bpm / 100) ** 2) / (2 * 0.6 ** 2));
      const score = (r16.R ** 2 + 0.7 * r8 ** 2 + 0.5 * r4 ** 2) * (0.7 + 0.3 * prior);
      if (!best || score > best.score) best = { bpm, sub, angle: r16.angle, score, R: r16.R };
    }
    const { sub } = best;
    best.phase = (((best.angle / (2 * Math.PI)) * sub) % sub + sub) % sub;
    best.start = Math.round((times[0] - best.phase) / sub);
    return best;
  }

  // Fit the selected hits (or the armed layer) to the beat. If nothing else has been recorded, the
  // beat takes the tempo you played at; otherwise what you played is fitted to the beat's tempo.
  // Either way the hits land on the grid from the start of a bar, and the loop goes around them.
  function fitToBeat() {
    const targets = selection.size ? [...selection] : [...(armed()?.events || [])];
    const times = [...new Set(targets.map(e => e.t))].sort((a, b) => a - b);
    const onsets = [];
    for (const t of times) if (!onsets.length || t - onsets[onsets.length - 1] > 0.03) onsets.push(t);
    if (onsets.length < 4 || onsets[onsets.length - 1] - onsets[0] < 1) {
      ask({
        title: 'Play a bit more first',
        message: 'Fit needs at least 4 hits over a second or more. Record a pattern (2 or 4 bars is ideal), then try again.',
        cancel: null,
      });
      return;
    }
    const fit = detectTempo(onsets);
    const tset = new Set(targets);
    const others = state.layers.some(l => l.events.some(e => !tset.has(e)));
    const played = Math.round(fit.bpm);
    pushUndo();
    if (!others) setBpm(fit.bpm);
    const sub = beatLen() / 4, bar = barLen();
    const downbeat = fit.phase + fit.start * fit.sub;       // when the first bar began, as played
    const bar0 = clamp(Math.round(downbeat / bar), 0, maxBar() - 1);
    const at = k => roundMs(bar0 * bar + (k - fit.start) * sub);
    const ratio = sub / fit.sub;
    let dropped = 0, lastK = fit.start;
    for (const l of state.layers) {
      const keep = [], seen = new Set();
      for (const e of l.events) {
        if (!tset.has(e)) { keep.push(e); continue; }
        const k = Math.max(fit.start, Math.round((e.t - fit.phase) / fit.sub));
        const t = at(k);
        if (t >= DURATION || seen.has(`${e.s}@${t}`)) { dropped++; selection.delete(e); continue; }
        seen.add(`${e.s}@${t}`);
        lastK = Math.max(lastK, k);
        e.t = t;
        if (e.d != null) e.d = roundMs(clamp(e.d * ratio, MIN_LEN, DURATION - t));
        keep.push(e);
      }
      l.events = keep;
    }
    // Loop the bars you played: 1, 2, 4, 8 or 16 of them.
    let bars = Math.floor((lastK - fit.start) / 16) + 1;
    bars = [1, 2, 4, 8, 16].find(n => n >= bars) || bars;
    state.loop = { on: true, a: bar0, b: Math.min(bar0 + bars, maxBar()) };
    loopEverSet = true;
    afterEdit();
    loopChanged();
    reveal(bar0 * bar);
    const loose = fit.R < 0.55 ? ' Your timing was loose, so a few hits may have landed on a neighbouring step.' : '';
    ask({
      title: 'Fitted to the beat',
      message: (others
        ? `You played at about ${played} BPM. Your hits are now lined up with this beat's ${state.bpm} BPM grid`
        : `You played at about ${played} BPM, so the beat is now ${state.bpm} BPM. Your hits are lined up with its grid`) +
        `, starting at bar ${bar0 + 1}, and the loop is on over ${state.loop.b - state.loop.a} bar${state.loop.b - state.loop.a === 1 ? '' : 's'}.` +
        (dropped ? ` ${dropped} doubled hit${dropped === 1 ? ' was' : 's were'} merged.` : '') + loose + ' ⌘Z undoes it.',
      cancel: null,
    });
  }

  // ---------- loop ----------
  const barLen = () => beatLen() * 4;
  const maxBar = () => Math.ceil(DURATION / barLen() - 1e-6);
  // The loop in seconds, or null when the loop is off.
  function loopRange() {
    if (!state.loop.on) return null;
    const bar = barLen();
    const a = Math.min(state.loop.a * bar, DURATION - bar), b = Math.min(state.loop.b * bar, DURATION);
    return b - a > 0.05 ? { a: Math.max(0, a), b } : null;
  }
  // Bars covering the selected section or hits, or null if nothing is selected.
  function barsFromSelection() {
    let ta, tb;
    if (range) [ta, tb] = [range.ta, range.tb];
    else if (selection.size) {
      const ts = [...selection].map(e => e.t);
      [ta, tb] = [Math.min(...ts), Math.max(...ts)];
    } else return null;
    const bar = barLen();
    const a = clamp(Math.floor(ta / bar + 1e-6), 0, maxBar() - 1);
    return { a, b: clamp(Math.max(a + 1, Math.ceil(tb / bar - 1e-6)), a + 1, maxBar()) };
  }
  // ⟳ Loop / L: loop the selected bars, or turn the loop on and off.
  function toggleLoop() {
    const sel = barsFromSelection(), lp = state.loop;
    if (sel && !(lp.on && sel.a === lp.a && sel.b === lp.b)) {
      state.loop = { on: true, ...sel };
    } else if (!lp.on && !sel && lp.a === 0 && lp.b === 4 && !loopEverSet) {
      // First time with nothing selected: loop 4 bars from the bar the time bar is in.
      const a = clamp(Math.floor(Math.min(now(), DURATION) / barLen() + 1e-6), 0, maxBar() - 1);
      state.loop = { on: true, a, b: Math.min(a + 4, maxBar()) };
    } else {
      state.loop = { ...lp, on: !lp.on };
    }
    loopEverSet = true;
    loopChanged();
  }
  let loopEverSet = false;
  function loopChanged() {
    const L = loopRange();
    // Playing outside a loop that was just turned on: jump into it.
    if (L && state.mode === 'playing') {
      const pos = now();
      if (pos < L.a || pos >= L.b) seek(L.a);
    }
    updateLoopUi();
    redrawAll();
    save();
  }
  function updateLoopUi() {
    const lp = state.loop, btn = $('#btnLoop');
    btn.classList.toggle('on', lp.on);
    $('#miniBar .mini-loop').classList.toggle('on', lp.on);
    btn.title = lp.on
      ? `Looping bars ${lp.a + 1}–${lp.b} (L to turn off). Drag the loop edges on the ruler to change it.`
      : 'Loop: select bars and press L (or click) to play them over and over';
    $('#btnFill').disabled = !lp.on;
  }

  // ⟳ Fill the beat: copy the looped bars over the whole beat, on every layer.
  async function fillFromLoop() {
    const L = loopRange();
    if (!L) return;
    const len = L.b - L.a;
    const outside = state.layers.reduce((n, l) => n + l.events.filter(e => e.t < L.a || e.t >= L.b).length, 0);
    if (outside && !(await ask({
      title: 'Fill the beat with the loop?',
      message: `Copies bars ${state.loop.a + 1}–${state.loop.b} across the whole beat on every track. ` +
        `The ${outside} hits outside the loop are replaced. (Undo with ⌘Z.)`,
      ok: 'Fill', danger: true,
    }))) return;
    pushUndo();
    for (const l of state.layers) {
      const inside = l.events.filter(e => e.t >= L.a && e.t < L.b);
      const out = [];
      for (let k = -Math.ceil(L.a / len); L.a + k * len < DURATION; k++) {
        for (const e of inside) {
          const t = roundMs(e.t + k * len);
          if (t >= 0 && t < DURATION) out.push(k === 0 ? e : { ...e, t });     // keep the originals
        }
      }
      l.events = out;
    }
    afterEdit();
  }

  // Drag the loop's edges on the ruler (they snap to bars). Elsewhere on the ruler still moves the time bar.
  function initLoopEdges() {
    const lane = $('#ruler').parentElement;
    let drag = null;
    const edgeAt = clientX => {
      const L = loopRange();
      if (!L) return null;
      const r = $('#ruler').getBoundingClientRect(), x = clientX - r.left;
      const da = Math.abs(x - tToX(L.a, r.width)), db = Math.abs(x - tToX(L.b, r.width));
      if (Math.min(da, db) > 6) return null;
      return db <= da ? 'b' : 'a';
    };
    lane.addEventListener('pointerdown', e => {
      const edge = e.button === 0 && edgeAt(e.clientX);
      if (!edge) return;
      e.preventDefault();
      e.stopImmediatePropagation();                         // not a scrub
      lane.setPointerCapture(e.pointerId);
      drag = edge;
      document.body.classList.add('loop-drag');
    }, true);
    lane.addEventListener('pointermove', e => {
      if (!drag) { lane.classList.toggle('on-loop-edge', !!edgeAt(e.clientX)); return; }
      e.stopImmediatePropagation();
      const bar = Math.round(timeAt(e.clientX) / barLen());
      const lp = state.loop;
      const next = drag === 'a'
        ? { ...lp, a: clamp(bar, 0, lp.b - 1) }
        : { ...lp, b: clamp(bar, lp.a + 1, maxBar()) };
      if (next.a !== lp.a || next.b !== lp.b) { state.loop = next; updateLoopUi(); redrawAll(); }
    }, true);
    const end = e => {
      if (!drag) return;
      e.stopImmediatePropagation();
      drag = null;
      document.body.classList.remove('loop-drag');
      loopEverSet = true;
      loopChanged();
    };
    lane.addEventListener('pointerup', end, true);
    lane.addEventListener('pointercancel', end, true);
  }

  function updateTransport() {
    $('#btnPlay').classList.toggle('active', state.mode === 'playing');
    $('#btnRec').classList.toggle('active', state.mode === 'recording');
    $('#playhead').classList.toggle('recording', state.mode === 'recording');
    const play = $('#miniBar .mini-play');
    play.classList.toggle('active', state.mode === 'playing');
    play.textContent = state.mode === 'playing' ? '■ Stop' : '▶ Play';
    const rec = $('#miniBar .mini-rec');
    rec.classList.toggle('active', state.mode === 'recording');
    rec.textContent = state.mode === 'recording' ? '■ Stop' : '● Rec';
  }

  // ---------- floating mini player ----------
  // Once the top bar's Play/Rec scroll out of view, a small bar pinned to the bottom of the screen
  // offers the same controls, so you can play or record while looking at any layer or the pads.
  function initMiniBar() {
    const bar = $('#miniBar');
    new IntersectionObserver(([entry]) => {
      bar.classList.toggle('show', !entry.isIntersecting);
    }).observe($('.transport'));
    bar.addEventListener('click', e => {
      const b = e.target.closest('button[data-mini]');
      if (!b) return;
      b.blur();                                            // keep Space/Enter for the transport
      ({
        rewind: () => seek(0),
        play: () => (state.mode === 'playing' ? stop() : start('playing')),
        rec: () => (state.mode === 'recording' ? stop() : start('recording')),
        loop: toggleLoop,
        top: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
      })[b.dataset.mini]();
    });
  }

  // ---------- playing sounds ----------
  function hit(id) {
    Sounds.init();
    const held = { voice: Sounds.hold(id, armed()?.id), at: Sounds.ctx.currentTime, ev: null, layer: null };
    flashPad(id);
    if (state.mode !== 'recording') return held;
    const layer = armed();
    // During the count-in, only a hit just ahead of the downbeat counts (it lands on the start).
    if (!layer || Sounds.ctx.currentTime < state.countInEnd - beatLen() / 2) return held;
    held.at = Math.max(held.at, state.t0);                 // a note played early starts on the downbeat
    let t = snapT(now());
    const L = loopRange();
    // Snapped onto the loop end = meant for the downbeat of the next pass.
    if (L && t >= L.b - 1e-6 && t < L.b + beatLen()) t = roundMs(L.a + (t - L.b));
    if (t >= DURATION) return held;
    // With snap on, playing the same sound on the same grid spot again doesn't stack a duplicate.
    if (state.snap && layer.events.some(e => e.s === id && Math.abs(e.t - t) < 0.001)) return held;
    // First hit of a new loop pass: snapshot first, so ⌘Z takes back one pass at a time
    // (passes where you play nothing don't add an undo step).
    if (state.passUndo && Sounds.ctx.currentTime >= state.t0) {
      state.passUndo = false;
      pushUndo();
    }
    const ev = { t, s: id };
    layer.events.push(ev);
    // Looping: if the next pass is already being scheduled and hasn't reached this spot, play it there.
    if (L && t > state.schedPos && t < L.b) {
      let i = state.qi;
      while (i < state.queue.length && state.queue[i].t <= t) i++;
      state.queue.splice(i, 0, { t, s: id, layer, ev });
    }
    updateCount(layer);
    dirty.add(layer);
    Object.assign(held, { ev, layer });
    return held;
  }

  // ---------- holding a key or pad: the note lasts as long as you hold it ----------
  const MIN_LEN = 0.05;
  const holding = new Map();                              // key or pad → what hit() returned
  function press(src, id) {
    letGoOf(src);
    holding.set(src, hit(id));
  }
  // Seconds a held note has lasted, as a note length (on the grid when Snap is on).
  function heldLen(h, snap) {
    let d = Sounds.ctx.currentTime - h.at;
    const step = gridStep();
    if (snap && step) d = Math.max(step, snapT(h.ev.t + d) - h.ev.t);
    return roundMs(clamp(d, MIN_LEN, DURATION - h.ev.t));
  }
  function letGoOf(src) {
    const h = holding.get(src);
    if (!h) return;
    holding.delete(src);
    h.voice?.release();
    if (h.ev && Sounds.canHold(h.ev.s)) {
      h.ev.d = heldLen(h, true);
      dirty.add(h.layer);
      save();
    }
  }
  const letGoOfAll = () => [...holding.keys()].forEach(letGoOf);

  // One set of pads shows at a time: the drum pads, or a piano keyboard for the bass or melody
  // instrument. Pads are keyed by keyboard key.
  const TABS = ['drums', 'bass', 'melody'];
  let padByKey = {};
  // The pad on screen that plays this sound's note (none if it belongs to another tab).
  const padFor = id => {
    const s = Sounds.byId[id];
    return s && s.group.toLowerCase() === state.tab ? padByKey[Sounds.keyFor(id, state)] : undefined;
  };
  function renderPads() {
    const box = $('#pads'), drums = state.tab === 'drums';
    padByKey = {};
    // "Select instrument" dropdown for the bass or melody tab.
    const pick = (which, list, label) =>
      `<select class="inst-select" data-inst="${which}" title="${label}" aria-label="${label}">` +
      list.map((inst, i) => `<option value="${i}">${inst.name}</option>`).join('') + '</select>';
    box.innerHTML = '<div class="group"><div class="pad-head"><div class="tabs" role="tablist">' +
      TABS.map(t => `<button role="tab" data-tab="${t}" aria-selected="${t === state.tab}" ` +
        `title="Show the ${t} pads (1 switches tabs)">${t[0].toUpperCase() + t.slice(1)}</button>`).join('') + '</div>' +
      (drums ? '' :
        (state.tab === 'bass' ? pick('bass', Sounds.BASS_INSTRUMENTS, 'Bass sound (Tab)')
          : pick('melody', Sounds.MELODY_INSTRUMENTS, 'Melody instrument (Tab)')) +
        '<span class="octave"><button data-oct="-1" title="Octave down (,)">−</button>' +
        '<b class="oct"></b><button data-oct="1" title="Octave up (.)">+</button></span>') +
      `</div><div class="${drums ? 'grid' : 'piano'}"></div></div>`;
    const grid = box.querySelector(drums ? '.grid' : '.piano');
    let white = 0;
    for (const key of drums ? Sounds.DRUM_KEYS : Sounds.PIANO_KEYS) {
      const b = document.createElement('button');
      b.className = 'pad';
      b.innerHTML = `<span class="key">${key}</span><span class="nm"></span>`;
      if (!drums) {                                        // a black key sits between two white ones
        const black = /[♯♭]/.test(Sounds.byId[Sounds.soundForKey(key, state)].short);
        b.classList.add(black ? 'black' : 'white');
        b.style.gridColumn = `${black ? white * 2 : white++ * 2 + 1} / span 2`;
        b.style.gridRow = black ? 1 : 2;
      }
      b.addEventListener('pointerdown', e => {
        e.preventDefault();
        const id = Sounds.soundForKey(key, state);
        press(b, id);
        startPadDrag(e, id);
      });
      for (const type of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(type, () => letGoOf(b));
      grid.appendChild(b);
      padByKey[key] = b;
    }
    box.onclick = e => {
      const b = e.target.closest('button[data-oct], button[data-tab]');
      if (!b) return;
      b.blur();
      if (b.dataset.tab) setTab(b.dataset.tab);
      else shiftOctave(+b.dataset.oct);
    };
    box.onchange = e => {
      const sel = e.target.closest('select[data-inst]');
      if (!sel) return;
      sel.blur();                                          // keep the keyboard for playing
      setInst(sel.dataset.inst, +sel.value);
    };
    refreshPads();
  }

  function setTab(tab) {
    if (tab === state.tab) return;
    letGoOfAll();                                          // the held pads are about to disappear
    hoverId = null;
    state.tab = tab;
    renderPads();
    save();
  }

  const octaveKey = () => (state.tab === 'bass' ? 'bassOctave' : 'octave');

  // Relabel and recolor the pads for the current instrument and octave.
  function refreshPads() {
    for (const [key, b] of Object.entries(padByKey)) {
      const s = Sounds.byId[Sounds.soundForKey(key, state)];
      b.style.setProperty('--c', s.color);
      b.querySelector('.nm').textContent = s.short;
      b.title = s.name;
    }
    if (state.tab !== 'drums') {
      const o = state[octaveKey()];
      $('#pads [data-inst]').value = state.tab === 'bass' ? state.bassInst : state.melodyInst;
      $('#pads .oct').textContent = o ? `Oct ${o > 0 ? '+' : '−'}1` : 'Oct 0';
      $('#pads [data-oct="-1"]').disabled = o <= Sounds.OCTAVES[0];
      $('#pads [data-oct="1"]').disabled = o >= Sounds.OCTAVES[Sounds.OCTAVES.length - 1];
    }
    markSelectedPads();
  }

  // Swap the instrument on the bass or melody row (wraps around).
  function cycleInst(which, step) {
    const list = which === 'bass' ? Sounds.BASS_INSTRUMENTS : Sounds.MELODY_INSTRUMENTS;
    const k = which === 'bass' ? 'bassInst' : 'melodyInst';
    setInst(which, (state[k] + step + list.length) % list.length);
  }
  function setInst(which, i) {
    state[which === 'bass' ? 'bassInst' : 'melodyInst'] = i;
    refreshPads();
    save();
  }
  function shiftOctave(d) {
    if (state.tab === 'drums') return;
    const lo = Sounds.OCTAVES[0], hi = Sounds.OCTAVES[Sounds.OCTAVES.length - 1];
    const k = octaveKey(), o = Math.max(lo, Math.min(hi, state[k] + d));
    if (o === state[k]) return;
    state[k] = o;
    refreshPads();
    save();
  }

  function flashPad(id) {
    const b = padFor(id);
    if (!b) return;
    b.classList.add('hit');
    clearTimeout(b._t);
    b._t = setTimeout(() => b.classList.remove('hit'), 110);
  }

  // ---------- zoom: which part of the beat is on screen ----------
  // view.start..view.start+view.span seconds fill the lane width. Whole beat = zoomed out.
  const MIN_SPAN = 4;                                     // most zoomed in: ~2 bars at 120 BPM
  const view = { start: 0, span: DURATION };
  const tToX = (t, w) => ((t - view.start) / view.span) * w;
  const xToT = (x, w) => view.start + (x / w) * view.span;
  const laneWidth = () => $('#ruler').getBoundingClientRect().width || 1;

  function setView(start, span) {
    span = clamp(span, MIN_SPAN, DURATION);
    start = clamp(start, 0, DURATION - span);
    if (Math.abs(start - view.start) < 1e-6 && Math.abs(span - view.span) < 1e-6) return;
    view.start = start;
    view.span = span;
    redrawAll();
  }
  // Zoom by `factor` (<1 = in) keeping time `anchor` at the same spot on screen.
  function zoomBy(factor, anchor = zoomAnchor()) {
    const span = clamp(view.span * factor, MIN_SPAN, DURATION);
    const frac = (anchor - view.start) / view.span;
    setView(anchor - frac * span, span);
  }
  // Buttons and keys zoom around the time bar when it's on screen, else around the middle.
  function zoomAnchor() {
    const pos = Math.min(now(), DURATION);
    return pos >= view.start && pos <= view.start + view.span ? pos : view.start + view.span / 2;
  }
  const zoomAll = () => setView(0, DURATION);
  function panBy(seconds) { setView(view.start + seconds, view.span); }
  // Bring time `t` into view (after Home, a seek, or starting playback off screen).
  function reveal(t) {
    if (t < view.start || t > view.start + view.span) setView(t - view.span * 0.1, view.span);
  }

  function redrawAll() {
    state.layers.forEach(l => dirty.add(l));
    drawRuler();
    updateZoomUi();
  }
  function updateZoomUi() {
    const zoomed = view.span < DURATION - 1e-6;
    $('#zoomLabel').textContent = zoomed ? `${(DURATION / view.span).toFixed(view.span > 20 ? 1 : 0)}×` : '1×';
    $('#btnZoomIn').disabled = view.span <= MIN_SPAN + 1e-6;
    $('#btnZoomOut').disabled = $('#btnZoomAll').disabled = !zoomed;
    const bar = $('#viewbar');
    bar.classList.toggle('zoomed', zoomed);
    const th = $('#viewThumb');
    th.style.left = `${(view.start / DURATION) * 100}%`;
    th.style.width = `${(view.span / DURATION) * 100}%`;
  }

  // ⌘/Ctrl + scroll (or a trackpad pinch) zooms at the mouse; sideways scroll or Shift + scroll pans.
  function onTimelineWheel(e) {
    const r = $('#ruler').getBoundingClientRect();
    if (e.clientX < r.left) return;                       // over the layer heads: normal page scroll
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const anchor = clamp(xToT(e.clientX - r.left, r.width), 0, DURATION);
      zoomBy(Math.exp(clamp(e.deltaY, -60, 60) * 0.01), anchor);
      return;
    }
    const dx = e.shiftKey ? (e.deltaX || e.deltaY) : e.deltaX;
    if (!dx || (!e.shiftKey && Math.abs(e.deltaX) < Math.abs(e.deltaY))) return;   // up/down scrolls the page
    e.preventDefault();
    if (view.span < DURATION) panBy((dx / r.width) * view.span);
  }

  // The strip under the timeline: the bright part is what's on screen. Drag it, or click to jump there.
  function initViewbar() {
    const bar = $('#viewbar'), thumb = $('#viewThumb');
    let drag = null;
    bar.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      const r = bar.getBoundingClientRect();
      if (e.target !== thumb) setView(((e.clientX - r.left) / r.width) * DURATION - view.span / 2, view.span);
      drag = { x: e.clientX, start: view.start, w: r.width };
      bar.setPointerCapture(e.pointerId);
    });
    bar.addEventListener('pointermove', e => {
      if (drag) setView(drag.start + ((e.clientX - drag.x) / drag.w) * DURATION, view.span);
    });
    const end = () => { drag = null; };
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
  }

  // ---------- touch: no keyboard on a phone or tablet ----------
  // Pinch to zoom and two-finger drag to move along; double-tap zooms in where you tap; a two-finger
  // tap zooms out. One finger keeps doing what the mouse does (select, move, scrub, arm).
  function initTouch() {
    const tl = $('#timeline');
    const touches = new Map();                             // pointerId -> { x, y, x0, y0, t0 }
    let pinch = null, lastTap = null;
    const timeAtX = x => {
      const r = $('#ruler').getBoundingClientRect();
      return clamp(xToT(x - r.left, r.width), 0, DURATION);
    };
    const pair = () => {
      const [a, b] = [...touches.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2 };
    };
    tl.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() });
      if (pinch) { e.stopImmediatePropagation(); return; }   // a third finger: ignore
      if (touches.size === 2 && !scrub) {
        if (edit) {                                          // drop what the first finger started
          const selecting = edit.kind === 'select';
          onLaneUp({ type: 'pointercancel' });
          if (selecting) clearSelection();                   // no half-made section left behind
        }
        hideTip();
        const { d, cx } = pair();
        pinch = { d0: d, cx0: cx, span0: view.span, anchor: timeAtX(cx), t0: performance.now(), moved: false };
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);
    tl.addEventListener('pointermove', e => {
      const p = e.pointerType === 'touch' && touches.get(e.pointerId);
      if (!p) return;
      p.x = e.clientX; p.y = e.clientY;
      if (!pinch) return;
      e.stopImmediatePropagation();
      if (touches.size < 2) return;
      const { d, cx } = pair();
      if (Math.abs(d - pinch.d0) > 8 || Math.abs(cx - pinch.cx0) > 8) pinch.moved = true;
      if (!pinch.moved) return;
      const r = $('#ruler').getBoundingClientRect();
      const span = clamp((pinch.span0 * pinch.d0) / d, MIN_SPAN, DURATION);
      setView(pinch.anchor - ((cx - r.left) / r.width) * span, span);   // the pinched spot stays under the fingers
    }, true);
    const up = e => {
      const p = e.pointerType === 'touch' && touches.get(e.pointerId);
      if (!p) return;
      touches.delete(e.pointerId);
      if (pinch) {
        e.stopImmediatePropagation();
        if (!touches.size) {
          const tap = !pinch.moved && e.type === 'pointerup' && performance.now() - pinch.t0 < 350;
          if (tap) zoomBy(2, pinch.anchor);                  // two-finger tap: zoom out
          pinch = null;
        }
        return;
      }
      if (e.type !== 'pointerup') return;
      const t = performance.now();
      const quick = t - p.t0 < 260 && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 10;
      if (!quick) { lastTap = null; return; }
      if (lastTap && t - lastTap.t < 330 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
        zoomBy(0.5, timeAtX(e.clientX));                     // double-tap: zoom in right there
        lastTap = null;
      } else {
        lastTap = { t, x: e.clientX, y: e.clientY };
      }
    };
    tl.addEventListener('pointerup', up, true);
    tl.addEventListener('pointercancel', up, true);
  }

  // ---------- drawing ----------
  function fitCanvas(cv) {
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { g, w, h };
  }

  // Musical grid in the lanes: a line per beat, stronger on each bar (4 beats). The ruler keeps seconds.
  function drawGrid(g, w, h) {
    const beat = beatLen(), end = view.start + view.span;
    const pxBeat = (beat / view.span) * w;
    // Zoomed in far enough, the snap grid (8ths/16ths) shows too, as faint dotted lines.
    const sub = state.snap > 1 && pxBeat / state.snap >= 10 ? state.snap : 1;
    for (let k = Math.floor(view.start / beat * sub); k * beat / sub <= end; k++) {
      const t = (k * beat) / sub;
      if (t > DURATION) break;
      const x = Math.round(tToX(t, w)) + 0.5;
      const onBeat = k % sub === 0, beatNo = k / sub;
      g.strokeStyle = !onBeat ? '#1e2129' : beatNo % 4 === 0 ? '#3d4356' : '#23262f';
      g.setLineDash(onBeat ? [] : [2, 3]);
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
    }
    g.setLineDash([]);
  }

  // Each sound gets its own height in the lane.
  const hitY = (s, h) => 4 + (Sounds.byId[s].index / (Sounds.SLOTS - 1)) * (h - 12);

  function drawHit(g, t, s, w, h, selected, len = 0) {
    const x = tToX(t, w), y = hitY(s, h);
    const x1 = len ? Math.max(tToX(t + len, w), x + 3) : x;
    if (x1 < -8 || x > w + 8) return;                     // off screen while zoomed in
    const color = Sounds.byId[s].color, a = g.globalAlpha;
    if (len) {                                            // the note's length: a bar with an end cap
      if (selected) { g.fillStyle = '#fff'; g.fillRect(x - 2, y - 2, x1 - x + 4, 10); }
      g.fillStyle = color;
      g.globalAlpha = a * 0.5;
      g.fillRect(x, y + 1, x1 - x, 4);
      g.globalAlpha = a;
      g.fillRect(x1 - 2, y, 2, 6);
    } else if (selected) { g.fillStyle = '#fff'; g.fillRect(x - 3, y - 2, 7, 10); }
    g.fillStyle = color;
    g.fillRect(x - 1, y, 3, 6);
  }

  function drawLane(layer) {
    const li = state.layers.indexOf(layer);
    const { g, w, h } = fitCanvas(layer.canvas);
    g.globalAlpha = 1;
    g.fillStyle = layer.on ? '#181b23' : '#121419';
    g.fillRect(0, 0, w, h);
    drawGrid(g, w, h);
    const L = loopRange();
    if (L) {                                                   // dim what's outside the loop
      const x0 = tToX(L.a, w), x1 = tToX(L.b, w);
      g.fillStyle = 'rgba(0, 0, 0, .28)';
      if (x0 > 0) g.fillRect(0, 0, x0, h);
      if (x1 < w) g.fillRect(x1, 0, w - x1, h);
      g.fillStyle = 'rgba(255, 181, 71, .55)';
      g.fillRect(Math.round(x0), 0, 1, h);
      g.fillRect(Math.round(x1) - 1, 0, 1, h);
    }
    for (const [a, b] of layer.mutes) drawMuteBand(g, tToX(a, w), tToX(b, w), h);
    // The section being selected (while dragging) or the one selected (after letting go).
    const sec = edit?.kind === 'select' && edit.moved
      ? (li >= edit.la && li <= edit.lb ? [edit.ta, edit.tb] : null)
      : (range && range.ids.includes(layer.id) ? [range.ta, range.tb] : null);
    if (sec) {
      const x0 = tToX(sec[0], w), x1 = tToX(sec[1], w);
      g.fillStyle = 'rgba(79, 195, 247, .15)';
      g.fillRect(x0, 0, x1 - x0, h);
      g.strokeStyle = 'rgba(79, 195, 247, .8)';
      g.strokeRect(x0 + 0.5, 0.5, x1 - x0, h - 1);
    }
    const dragging = edit?.kind === 'move' && edit.moved;
    const base = layer.on ? 1 : 0.25;
    for (const ev of layer.events) {
      if (dragging && !edit.copy && selection.has(ev)) continue;   // being moved: drawn at the new spot
      g.globalAlpha = isMuted(layer, ev.t) ? base * 0.3 : base;    // muted hits stay visible, dimmed
      drawHit(g, ev.t, ev.s, w, h, selection.has(ev), Sounds.noteLen(ev));
    }
    if (dragging) {                                                  // preview of where the drop lands
      g.globalAlpha = 0.85;
      for (const m of edit.group) if (m.li + edit.dl === li) drawHit(g, m.ev.t + edit.dt, m.ev.s, w, h, true, Sounds.noteLen(m.ev));
    }
    if (padDrag?.moved && padDrag.layer === layer) {                // a pad being dragged onto this lane
      g.globalAlpha = 0.85;
      g.fillStyle = Sounds.byId[padDrag.id].color;
      g.fillRect(Math.round(tToX(padDrag.t, w)), 0, 1, h);
      drawHit(g, padDrag.t, padDrag.id, w, h, true, 0);
    }
    if (!layer.on) {
      g.globalAlpha = 1;
      g.fillStyle = '#8a90a2';
      g.font = '12px sans-serif';
      g.fillText('track OFF', 8, 16);
    }
  }

  // A muted segment: darkened, with diagonal stripes and red edges.
  function drawMuteBand(g, x0, x1, h) {
    g.save();
    g.beginPath();
    g.rect(x0, 0, x1 - x0, h);
    g.clip();
    g.fillStyle = 'rgba(6, 7, 10, .6)';
    g.fillRect(x0, 0, x1 - x0, h);
    g.strokeStyle = 'rgba(255, 93, 115, .22)';
    g.lineWidth = 1;
    for (let x = x0 - h; x < x1; x += 8) {
      g.beginPath(); g.moveTo(x, h); g.lineTo(x + h, 0); g.stroke();
    }
    g.restore();
    g.fillStyle = 'rgba(255, 93, 115, .7)';
    g.fillRect(x0, 0, 1, h);
    g.fillRect(x1 - 1, 0, 1, h);
    if (x1 - x0 > 44) {
      g.fillStyle = 'rgba(255, 170, 182, .9)';
      g.font = '10px sans-serif';
      g.fillText('muted', x0 + 4, h - 5);
    }
  }

  function drawRuler() {
    const cv = $('#ruler');
    const { g, w, h } = fitCanvas(cv);
    g.clearRect(0, 0, w, h);
    g.font = '11px ui-monospace, Menlo, monospace';
    const pxSec = w / view.span, end = view.start + view.span;
    // Label every 1, 2, 5 or 10 seconds, whichever leaves room for the text.
    const every = [1, 2, 5, 10].find(n => n * pxSec >= 44) || 10;
    // The loop's "⟳ n bars" tag sits at its left edge; time labels under it are skipped, not overprinted.
    const L = loopRange();
    const tagged = L && tToX(L.b, w) - tToX(L.a, w) > 60;
    const tagX = tagged ? tToX(L.a, w) : 0, tagEnd = tagX + 62;
    const tick = pxSec >= 80 ? 0.5 : 1;                  // half-second ticks when zoomed in
    for (let i = Math.floor(view.start / tick); i * tick <= Math.min(end, DURATION); i++) {
      const s = i * tick, x = Math.round(tToX(s, w)) + 0.5;
      const tall = Number.isInteger(s) && s % every === 0;
      g.strokeStyle = tall ? '#6b7186' : '#3a3f4f';
      g.beginPath(); g.moveTo(x, h); g.lineTo(x, h - (tall ? 12 : Number.isInteger(s) ? 5 : 3)); g.stroke();
      g.fillStyle = '#8a90a2';
      const underTag = tagged && x + 3 < tagEnd && x + 33 > tagX;
      if (tall && s < DURATION && !underTag) g.fillText(`0:${String(s).padStart(2, '0')}`, x + 3, 12);
    }
    if (L) {
      const x0 = tToX(L.a, w), x1 = tToX(L.b, w);
      g.fillStyle = 'rgba(255, 181, 71, .18)';
      g.fillRect(x0, 0, x1 - x0, h);
      g.fillStyle = '#ffb547';
      g.fillRect(x0, 0, x1 - x0, 3);
      g.fillRect(x0 - 1, 0, 3, h);                          // edge handles
      g.fillRect(x1 - 2, 0, 3, h);
      if (tagged) {
        g.font = '600 10px -apple-system, sans-serif';
        g.fillText(`⟳ ${state.loop.b - state.loop.a} bar${state.loop.b - state.loop.a > 1 ? 's' : ''}`, x0 + 6, 13);
      }
      g.font = '11px ui-monospace, Menlo, monospace';
    }
    // Bar numbers once bars are wide enough to read (zoomed in).
    const bar = beatLen() * 4;
    if (bar * pxSec >= 40) {
      g.font = '10px ui-monospace, Menlo, monospace';
      g.fillStyle = '#4fc3f7';
      for (let b = Math.floor(view.start / bar); b * bar <= Math.min(end, DURATION); b++) {
        const x = Math.round(tToX(b * bar, w)) + 0.5;
        g.fillRect(x, h - 4, 1, 4);
        g.fillText(`bar ${b + 1}`, x + 3, h - 3);
      }
    }
  }

  function fmt(sec) {
    const m = Math.floor(sec / 60), s = sec - m * 60;
    return `${m}:${s.toFixed(1).padStart(4, '0')}`;
  }
  // To the millisecond, for a single hit's time.
  function fmtMs(sec) {
    const m = Math.floor(sec / 60), s = sec - m * 60;
    return `${m}:${s.toFixed(3).padStart(6, '0')}`;
  }

  // ---------- what is this hit? (hover label + pad highlight) ----------
  // e.g. "808 Kick · 0:02.500 · key A"
  const describeHit = (ev, layer) =>
    `${Sounds.byId[ev.s].name} · ${fmtMs(ev.t)}` +
    (Sounds.canHold(ev.s) ? ` · ${Sounds.noteLen(ev).toFixed(2)} s` : '') +
    (Sounds.keyFor(ev.s, state) ? ` · key ${Sounds.keyFor(ev.s, state).toUpperCase()}` : '') +
    (layer && isMuted(layer, ev.t) ? ' · muted' : '');

  let hoverId = null;
  function showTip(ev, layer, e) {
    const tip = $('#hitTip');
    tip.textContent = describeHit(ev, layer);
    tip.style.setProperty('--c', Sounds.byId[ev.s].color);
    tip.style.left = `${e.clientX + 14}px`;
    tip.style.top = `${e.clientY + 16}px`;
    tip.hidden = false;
    setHoverPad(ev.s);
  }
  function hideTip() {
    $('#hitTip').hidden = true;
    setHoverPad(null);
  }
  function setHoverPad(id) {
    if (id === hoverId) return;
    if (hoverId) padFor(hoverId)?.classList.remove('hover');
    hoverId = id;
    if (id) padFor(id)?.classList.add('hover');
  }
  // Outline the pads of every sound in the selection, so you can see which keys play them.
  function markSelectedPads() {
    const pads = new Set([...selection].map(e => padFor(e.s)));
    for (const el of Object.values(padByKey)) el.classList.toggle('sel', pads.has(el));
  }

  let lastPos = 0;
  function frame() {
    const pos = Math.min(now(), DURATION);
    // While playing zoomed in, page along when the time bar nears the right edge (unless you scrolled away).
    if (state.mode !== 'stopped' && !scrub && view.span < DURATION &&
        pos >= view.start && pos > view.start + view.span * 0.92 && pos < view.start + view.span + 0.5) {
      setView(pos - view.span * 0.08, view.span);
    }
    if (state.mode !== 'stopped' && pos < lastPos - 0.25 && view.span < DURATION) reveal(pos);   // looped back
    lastPos = pos;
    const ph = $('#playhead'), shown = pos >= view.start - 1e-6 && pos <= view.start + view.span + 1e-6;
    ph.style.display = shown ? '' : 'none';
    ph.style.left = `${((pos - view.start) / view.span) * 100}%`;
    const counting = state.countInEnd && Sounds.ctx.currentTime < state.countInEnd;
    $('#clock').textContent = counting
      ? `Count-in ${Math.min(4, Math.ceil((state.countInEnd - Sounds.ctx.currentTime) / beatLen()))}…`
      : fmt(pos);
    $('#clock').classList.toggle('counting', !!counting);
    const mini = $('#miniClock');
    mini.textContent = $('#clock').textContent;
    mini.classList.toggle('counting', !!counting);
    for (const h of holding.values()) {
      if (h.ev && Sounds.canHold(h.ev.s)) { h.ev.d = heldLen(h, false); dirty.add(h.layer); }
    }
    for (const l of dirty) if (state.layers.includes(l)) drawLane(l);
    dirty.clear();
    requestAnimationFrame(frame);
  }

  // ---------- dragging the time bar ----------
  // Press on the ruler or the bar and drag left/right. Playback/recording pauses while you drag
  // and carries on from where you let go.
  let scrub = null;
  function scrubTo(e) {
    const r = $('#ruler').getBoundingClientRect();
    state.position = clamp(xToT(e.clientX - r.left, r.width), 0, DURATION);
  }
  function makeScrubbable(el) {
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      el.setPointerCapture(e.pointerId);
      scrub = { resume: state.mode };
      if (state.mode !== 'stopped') stop();
      scrubTo(e);
      document.body.classList.add('scrubbing');
    });
    el.addEventListener('pointermove', e => { if (scrub) scrubTo(e); });
    const end = () => {
      if (!scrub) return;
      const mode = scrub.resume;
      scrub = null;
      document.body.classList.remove('scrubbing');
      if (mode !== 'stopped') start(mode);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  // ---------- editing hits: select, move, copy, cut, paste, delete, undo ----------
  // In a lane: drag on empty space to select a section (every hit in that time span, in every lane
  // the drag crosses). Drag a hit to move it, along with the rest of the selection, in time and/or
  // to another layer. Hold Option (Alt) when you let go to drop a copy and keep the originals.
  let selection = new Set();     // selected hit objects (the same objects that live in layer.events)
  let clipboard = null;          // [{ t, s, dl }] relative to the earliest hit / top layer
  let edit = null;               // the lane drag in progress
  let range = null;              // the section last drag-selected: { ta, tb, ids: [layer ids] }
  const undoStack = [], redoStack = [];
  const DRAG_PX = 4;             // movement before a press counts as a drag
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const owner = ev => state.layers.find(l => l.events.includes(ev));
  const allDirty = () => state.layers.forEach(l => dirty.add(l));

  function snapshot() {
    return {
      armedId: state.armedId, bpm: state.bpm, metronome: state.metronome,
      layers: state.layers.map(l => ({
        id: l.id, name: l.name, on: l.on, vol: l.vol ?? 1,
        events: l.events.map(e => ({ ...e })), mutes: l.mutes.map(([a, b]) => [a, b]),
      })),
    };
  }
  function pushUndo() {
    undoStack.push(snapshot());
    if (undoStack.length > 100) undoStack.shift();
    redoStack.length = 0;
    updateEditBar();
  }
  function restore(from, to) {
    if (!from.length) return;
    if (state.mode === 'recording') stop();
    to.push(snapshot());
    const snap = from.pop();
    range = null;
    state.layers = snap.layers;
    state.armedId = snap.armedId;
    state.bpm = snap.bpm;
    state.metronome = snap.metronome;
    $('#optBpm').value = state.bpm;
    $('#optMetro').checked = state.metronome;
    nextId =Math.max(nextId, ...state.layers.map(l => l.id + 1));
    selection = new Set();
    renderLayers();
    afterEdit();
  }
  function undo() { restore(undoStack, redoStack); }
  function redo() { restore(redoStack, undoStack); }

  // Tidy up after any change to hits: sort, counts, redraw, save, and requeue if playing.
  function afterEdit() {
    for (const l of state.layers) { l.events.sort((a, b) => a.t - b.t); updateCount(l); }
    const live = new Set(state.layers.flatMap(l => l.events));
    for (const ev of selection) if (!live.has(ev)) selection.delete(ev);
    allDirty();
    save();
    updateEditBar();
    if (state.mode !== 'stopped') buildQueue();
  }

  function timeAt(clientX) {
    const r = $('#ruler').getBoundingClientRect();
    return clamp(xToT(clientX - r.left, r.width), 0, DURATION);
  }
  function laneIndexAt(clientY) {
    let i = 0;
    while (i < state.layers.length - 1 && clientY >= state.layers[i].canvas.getBoundingClientRect().bottom) i++;
    return i;
  }
  // What's under the pointer: { ev, part } where part is 'head' (the start), 'body' (along the bar)
  // or 'end' (the end of a note's bar, which stretches it). null if nothing.
  function grabAt(layer, cx, cy) {
    const r = layer.canvas.getBoundingClientRect();
    const px = cx - r.left, py = cy - r.top;
    const edge = matchMedia('(pointer: coarse)').matches ? 12 : 6;
    let best = null, bestD = Infinity;
    for (const ev of layer.events) {
      const dy = Math.abs(py - (hitY(ev.s, r.height) + 3));
      if (dy > 6) continue;
      const x0 = tToX(ev.t, r.width), len = Sounds.noteLen(ev);
      const x1 = len ? Math.max(tToX(ev.t + len, r.width), x0 + 3) : x0;
      let part = null, d = 0;
      if (len && x1 - x0 >= 8 && px > x0 + 3 && Math.abs(px - x1) <= edge) { part = 'end'; d = Math.abs(px - x1); }
      else if (Math.abs(px - x0) <= 5) { part = 'head'; d = Math.abs(px - x0); }
      else if (len && px > x0 && px < x1) { part = 'body'; d = 6; }
      if (part && d + dy < bestD) { bestD = d + dy; best = { ev, part }; }
    }
    return best;
  }
  const hitTest = (layer, cx, cy) => grabAt(layer, cx, cy)?.ev ?? null;

  function onLaneDown(e) {
    const lane = e.target.closest('.lane');
    if (!lane || e.button !== 0) return;
    const li = state.layers.findIndex(l => l.el.contains(lane));
    const layer = state.layers[li];
    e.preventDefault();
    $('#layers').setPointerCapture(e.pointerId);
    range = null;                                          // any new press replaces the selected section
    const grab = grabAt(layer, e.clientX, e.clientY), ev = grab?.ev;
    if (grab?.part === 'end') {                            // stretch: the selected notes change length together
      if (!selection.has(ev)) selection = new Set([ev]);
      const group = [...selection].filter(x => Sounds.canHold(x.s)).map(x => ({ ev: x, d0: Sounds.noteLen(x) }));
      edit = { kind: 'stretch', x0: e.clientX, y0: e.clientY, ev, d0: Sounds.noteLen(ev), group, moved: false };
    } else if (ev) {
      Sounds.init();
      Sounds.play(ev.s, undefined, Math.min(Sounds.noteLen(ev), 1.5), layer.id);   // hear what you grabbed
      if (e.shiftKey) selection.has(ev) ? selection.delete(ev) : selection.add(ev);
      else if (!selection.has(ev)) selection = new Set([ev]);
      edit = { kind: 'move', x0: e.clientX, y0: e.clientY, li0: li, ev, shift: e.shiftKey, moved: false, dt: 0, dl: 0 };
    } else {
      edit = { kind: 'select', x0: e.clientX, y0: e.clientY, li0: li, t0: timeAt(e.clientX), layer,
               base: e.shiftKey ? new Set(selection) : new Set(), moved: false };
      if (!e.shiftKey) selection = new Set();
    }
    allDirty();
    updateEditBar();
  }

  function onLaneMove(e) {
    if (!edit) {                                           // hover: show what a press would do
      const lane = e.target.closest('.lane');
      const layer = lane && state.layers.find(l => l.el.contains(lane));
      const grab = layer && grabAt(layer, e.clientX, e.clientY), ev = grab?.ev;
      if (layer) lane.style.cursor = grab?.part === 'end' ? 'ew-resize' : ev ? 'grab' : 'crosshair';
      if (ev) showTip(ev, layer, e); else hideTip();
      return;
    }
    if (edit.kind !== 'stretch') hideTip();                // no label while dragging (stretch shows the length)
    if (!edit.moved) {
      if (Math.hypot(e.clientX - edit.x0, e.clientY - edit.y0) < DRAG_PX) return;
      edit.moved = true;
      if (edit.kind === 'stretch') pushUndo();
      if (edit.kind === 'move') {
        edit.group = [...selection].map(ev => ({ ev, li: state.layers.indexOf(owner(ev)) }));
        if (!edit.group.length) { edit = null; return; }
        // Keep the whole group inside the beat and inside the layer stack.
        const ts = edit.group.map(m => m.ev.t), ls = edit.group.map(m => m.li);
        edit.dtMin = -Math.min(...ts);
        edit.dtMax = DURATION - 0.001 - Math.max(...ts);
        edit.dlMin = -Math.min(...ls);
        edit.dlMax = state.layers.length - 1 - Math.max(...ls);
      }
    }
    if (edit.kind === 'stretch') {
      // The grabbed note's end follows the pointer (onto the grid unless ⌘ is held); the others
      // in the selection get longer or shorter by the same amount.
      let d = timeAt(e.clientX) - edit.ev.t;
      if (state.snap && !e.metaKey) d = snapT(edit.ev.t + d) - edit.ev.t;
      const delta = Math.max(d, MIN_LEN) - edit.d0;
      for (const m of edit.group) m.ev.d = roundMs(clamp(m.d0 + delta, MIN_LEN, DURATION - m.ev.t));
      showTip(edit.ev, owner(edit.ev), e);
    } else if (edit.kind === 'move') {
      let dt = timeAt(e.clientX) - timeAt(edit.x0);
      // Snap: the hit you grabbed lands on the grid and the rest keep their spacing. Hold ⌘ for free.
      if (state.snap && !e.metaKey) dt = snapT(edit.ev.t + dt) - edit.ev.t;
      edit.dt = clamp(dt, edit.dtMin, edit.dtMax);
      edit.dl = clamp(laneIndexAt(e.clientY) - edit.li0, edit.dlMin, edit.dlMax);
      setCopy(e.altKey);
    } else {
      const t1 = timeAt(e.clientX), l1 = laneIndexAt(e.clientY);
      Object.assign(edit, {
        ta: Math.min(edit.t0, t1), tb: Math.max(edit.t0, t1),
        la: Math.min(edit.li0, l1), lb: Math.max(edit.li0, l1),
      });
      selection = new Set(edit.base);
      for (let i = edit.la; i <= edit.lb; i++)
        for (const ev of state.layers[i].events) if (ev.t >= edit.ta && ev.t <= edit.tb) selection.add(ev);
      updateEditBar();
    }
    allDirty();
  }

  function setCopy(copy) {
    if (edit?.kind !== 'move' || !edit.moved) return;
    edit.copy = copy;
    document.body.dataset.drag = copy ? 'copy' : 'move';
    allDirty();
  }

  function onLaneUp(e) {
    if (!edit) return;
    const ed = edit;
    edit = null;
    delete document.body.dataset.drag;
    if (ed.kind === 'stretch') {
      hideTip();
      if (ed.moved && e.type !== 'pointerup') {           // cancelled (a second finger): put it back
        for (const m of ed.group) m.ev.d = m.d0;
        undoStack.pop();
      }
      if (ed.moved) afterEdit();
    } else if (e.type === 'pointerup') {
      if (ed.kind === 'move') {
        if (ed.moved && ed.group) { if (ed.dt || ed.dl) drop(ed); }
        else if (!ed.shift) selection = new Set([ed.ev]);   // plain click on a hit selects just it
      } else if (!ed.moved) {
        arm(ed.layer);                                       // plain click on empty lane arms the layer
        save();
      } else if (ed.tb - ed.ta > 0.001) {                    // remember the section (for Mute section)
        range = { ta: ed.ta, tb: ed.tb, ids: state.layers.slice(ed.la, ed.lb + 1).map(l => l.id) };
      }
    }
    allDirty();
    updateEditBar();
  }

  function drop(ed) {
    pushUndo();
    if (!ed.copy) {
      const moving = new Set(ed.group.map(m => m.ev));
      for (const l of state.layers) l.events = l.events.filter(ev => !moving.has(ev));
    }
    const placed = new Set();
    for (const m of ed.group) {
      const t = Math.round((m.ev.t + ed.dt) * 1000) / 1000;
      const ev = ed.copy ? { ...m.ev, t } : Object.assign(m.ev, { t });
      state.layers[m.li + ed.dl].events.push(ev);
      placed.add(ev);
    }
    selection = placed;                                      // the dropped hits stay selected
    afterEdit();
  }

  // ---------- drag a pad onto a track: adds that hit, no recording needed ----------
  // Mouse or pen only: a finger swiping across the pads has to keep scrolling the page.
  let padDrag = null;            // { id, pointer, x0, y0, moved, layer, t }
  function startPadDrag(e, id) {
    if (e.pointerType === 'touch' || e.button !== 0 || state.mode === 'recording') return;
    padDrag = { id, pointer: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false, layer: null, t: 0 };
  }
  // The track lane under a screen point, with the time there. null if the point isn't on a lane
  // (or something like a menu is covering it).
  function spotAt(x, y) {
    if (!document.elementFromPoint(x, y)?.closest('#timeline')) return null;
    const layer = state.layers.find(l => {
      const r = l.canvas.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
    return layer ? { layer, t: timeAt(x) } : null;
  }
  function onPadDragMove(e) {
    const d = padDrag;
    if (!d || e.pointerId !== d.pointer) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < DRAG_PX) return;
      d.moved = true;
      document.body.dataset.drag = 'copy';
    }
    const spot = spotAt(e.clientX, e.clientY);
    d.layer = spot?.layer ?? null;
    // Snap onto the grid unless ⌘ is held, like dragging a hit that's already there.
    if (spot) d.t = clamp(e.metaKey ? roundMs(spot.t) : snapT(spot.t), 0, DURATION - 0.001);
    const tip = $('#hitTip');
    tip.textContent = Sounds.byId[d.id].name +
      (d.layer ? ` → ${d.layer.name} · ${fmtMs(d.t)}` : ' · drop it on a track');
    tip.style.setProperty('--c', Sounds.byId[d.id].color);
    tip.style.left = `${e.clientX + 14}px`;
    tip.style.top = `${e.clientY + 16}px`;
    tip.hidden = false;
    allDirty();
  }
  function endPadDrag(e) {
    const d = padDrag;
    if (!d || (e && e.pointerId !== d.pointer)) return;
    padDrag = null;
    if (!d.moved) return;                                  // a plain click just played the sound
    delete document.body.dataset.drag;
    hideTip();
    if (e?.type === 'pointerup' && d.layer && state.layers.includes(d.layer)) addHit(d.layer, d.t, d.id);
    allDirty();
  }
  function addHit(layer, t, s) {
    const same = layer.events.find(e => e.s === s && Math.abs(e.t - t) < 0.001);
    if (same) { selection = new Set([same]); updateEditBar(); return; }   // already there: don't stack it
    pushUndo();
    const ev = { t, s };
    layer.events.push(ev);
    range = null;
    selection = new Set([ev]);
    afterEdit();
  }

  function copySel() {
    if (!selection.size) return false;
    const items = [...selection].map(ev => ({ ev, li: state.layers.indexOf(owner(ev)) }));
    const t0 = Math.min(...items.map(i => i.ev.t)), l0 = Math.min(...items.map(i => i.li));
    clipboard = items.map(i => ({ t: i.ev.t - t0, s: i.ev.s, d: i.ev.d, dl: i.li - l0 }));
    updateEditBar();
    return true;
  }
  function deleteSel() {
    if (!selection.size) return;
    pushUndo();
    for (const l of state.layers) l.events = l.events.filter(ev => !selection.has(ev));
    selection = new Set();
    afterEdit();
  }
  function cutSel() { if (copySel()) deleteSel(); }
  // Where the mouse is, so ⌘V can paste under it.
  let mouse = null;
  // Paste under the mouse if it's over a track; otherwise (the menu or bar buttons, touch) at the
  // time bar on the armed layer. A multi-layer copy keeps its layer spacing below that.
  function paste() {
    if (!clipboard?.length) return;
    const spot = mouse && spotAt(mouse.x, mouse.y);
    pushUndo();
    const at = snapT(spot ? spot.t : now());
    const base = Math.max(0, state.layers.indexOf(spot ? spot.layer : armed()));
    const placed = new Set();
    for (const c of clipboard) {
      const t = Math.round((at + c.t) * 1000) / 1000;
      if (t >= DURATION) continue;
      const ev = c.d != null ? { t, s: c.s, d: c.d } : { t, s: c.s };
      state.layers[Math.min(base + c.dl, state.layers.length - 1)].events.push(ev);
      placed.add(ev);
    }
    selection = placed;
    afterEdit();
  }
  // Move the selected hits (or, with nothing selected, the armed layer) onto the grid. Uses the
  // Snap setting, or 1/16 notes when Snap is off. Hits that end up doubled on one spot are merged.
  function snapSel() {
    const targets = selection.size ? selection : new Set(armed()?.events || []);
    if (!targets.size) return;
    pushUndo();
    const step = gridStep() || beatLen() / 4;
    for (const ev of targets) ev.t = Math.min(snapT(ev.t, step), roundMs(DURATION - step));
    for (const l of state.layers) {
      const seen = new Set();
      l.events = l.events.filter(e => {
        const k = `${e.s}@${e.t}`;
        return seen.has(k) ? false : seen.add(k);
      });
    }
    afterEdit();
  }

  function selectAll() {
    selection = new Set(armed()?.events || []);
    allDirty();
    updateEditBar();
  }
  function clearSelection() {
    if (!selection.size && !range) return;
    selection = new Set();
    range = null;
    allDirty();
    updateEditBar();
  }

  // The span Mute/Unmute act on: the drag-selected section, or else the time from the first to the
  // last selected hit, on the layers those hits are in. With snap on it widens out to grid lines.
  function muteTarget() {
    let ta, tb, layers;
    if (range) {
      ({ ta, tb } = range);
      layers = state.layers.filter(l => range.ids.includes(l.id));
    } else if (selection.size) {
      const ts = [...selection].map(e => e.t);
      ta = Math.min(...ts);
      tb = Math.max(...ts) + (gridStep() || 0.05);         // include the last hit itself
      layers = [...new Set([...selection].map(owner))].filter(Boolean);
    } else return null;
    const step = gridStep();
    if (step) { ta = Math.floor(ta / step + 1e-6) * step; tb = Math.ceil(tb / step - 1e-6) * step; }
    return { a: clamp(ta, 0, DURATION), b: clamp(tb, 0, DURATION), layers };
  }

  function muteSection(mute) {
    const m = muteTarget();
    if (!m || m.b - m.a <= 0.001 || !m.layers.length) return;
    pushUndo();
    for (const l of m.layers) (mute ? addMute : removeMute)(l, m.a, m.b);
    afterEdit();
  }

  // One hit: "808 Kick · 0:02.500 · key A · on Drums". Several: "6 hits: 4 × 808 Kick, 2 × Snare".
  function selectionSummary() {
    const hits = [...selection];
    if (hits.length === 1) {
      const layer = owner(hits[0]);
      return `${describeHit(hits[0], layer)}${layer ? ` · on ${layer.name}` : ''}`;
    }
    const counts = new Map();
    for (const ev of hits) counts.set(ev.s, (counts.get(ev.s) || 0) + 1);
    const parts = [...counts].sort((a, b) => b[1] - a[1] || Sounds.byId[a[0]].index - Sounds.byId[b[0]].index)
      .map(([id, c]) => `${c} × ${Sounds.byId[id].name}`);
    const shown = parts.slice(0, 4).join(', ') + (parts.length > 4 ? `, +${parts.length - 4} more sounds` : '');
    return `${hits.length} hits: ${shown}`;
  }

  function refreshSelInst() {
    const sel = $('#selInst'), used = instrumentsOf([...selection]);
    let html = '<option value="">🎹 Instrument…</option>';
    for (const group of ['Melody', 'Bass']) {
      if (!used[group].size) continue;
      html += `<optgroup label="${group}">` +
        INST_LISTS[group]().map(i => `<option value="${group}:${i.id}">${i.name}${used[group].size === 1 && used[group].has(i.id) ? ' ✓' : ''}</option>`).join('') +
        '</optgroup>';
    }
    sel.innerHTML = html;
    sel.value = '';
    sel.disabled = !used.Melody.size && !used.Bass.size;
  }

  function updateEditBar() {
    const n = selection.size;
    const hits = `${n} hit${n === 1 ? '' : 's'}`;
    $('#selInfo').textContent = range
      ? `${fmt(range.ta)}–${fmt(range.tb)} · ${range.ids.length} track${range.ids.length === 1 ? '' : 's'} · ${hits}`
      : n === 1 ? selectionSummary() : n ? hits : '';
    $('#selbar').classList.toggle('show', !!(n || range));
    $('#btnSnapSel').disabled = !n;
    refreshSelInst();
    $('#btnFitSel').disabled = n < 4;
    $('#btnLoopSel').disabled = !n && !range;
    markSelectedPads();
    $('#btnMute').disabled = $('#btnUnmute').disabled = !n && !range;
    $('#btnCopy').disabled = $('#btnCut').disabled = $('#btnDelete').disabled = !n;
    $('#btnPaste').disabled = !clipboard?.length;
    $('#btnUndo').disabled = !undoStack.length;
    $('#btnRedo').disabled = !redoStack.length;
  }

  // ---------- download / upload a beat (.json file) ----------
  const FILE_FORMAT = 1;

  function downloadBeat() {
    const data = {
      app: 'DesktopBeats', format: FILE_FORMAT, version: VERSION, saved: new Date().toISOString(),
      bpm: state.bpm, metronome: state.metronome,
      layers: state.layers.map(l => ({
        name: l.name, on: l.on, ...((l.vol ?? 1) !== 1 ? { vol: l.vol } : {}),
        events: [...l.events].sort((a, b) => a.t - b.t).map(({ t, s, d }) => (d != null ? { t, s, d } : { t, s })),
        mutes: l.mutes.map(([a, b]) => [a, b]),
      })),
    };
    saveBlob(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), `${stamp()}.json`);
  }

  function stamp() {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    return `beat-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  }

  function saveBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------- export audio ----------
  // Renders the layers that are ON (no metronome) to a WAV, from 0:00 to the last hit plus 2 s so
  // its sound can ring out, capped at 1:02.
  let exporting = false;
  async function exportWav() {
    if (exporting) return;
    const events = state.layers.filter(l => l.on && volGain(l) > 0)
      .flatMap(l => l.events.filter(e => !isMuted(l, e.t)).map(e => ({ ...e, g: volGain(l) })));
    if (!events.length) {
      ask({ title: 'Nothing to export', message: 'There are no unmuted hits on tracks that are ON.', cancel: null });
      return;
    }
    const seconds = Math.min(DURATION, Math.max(...events.map(e => e.t + Sounds.noteLen(e)))) + 2;
    const btn = $('#btnExport'), label = btn.textContent;
    exporting = true;
    btn.disabled = true;
    btn.textContent = 'Rendering…';
    try {
      saveBlob(await Sounds.renderWav(events, seconds), `${stamp()}.wav`);
    } catch (err) {
      ask({ title: 'Export failed', message: `The browser couldn't render the audio: ${err.message}`, cancel: null });
    } finally {
      exporting = false;
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  // Check an uploaded file and turn it into layers; returns null if it isn't a DesktopBeats beat.
  function parseBeat(text) {
    let data;
    try { data = JSON.parse(text); } catch (e) { return null; }
    if (!data || data.app !== 'DesktopBeats' || !Array.isArray(data.layers) || !data.layers.length) return null;
    let skipped = 0;
    const layers = data.layers.slice(0, 64).map((l, i) => {
      const events = [];
      for (const e of Array.isArray(l?.events) ? l.events : []) {
        const t = +e?.t;
        if (Sounds.byId[e?.s] && t >= 0 && t < DURATION) {
          const ev = { t: Math.round(t * 1000) / 1000, s: e.s }, d = +e.d;
          if (Sounds.canHold(e.s) && d > 0) ev.d = roundMs(Math.min(Math.max(d, MIN_LEN), DURATION - ev.t));
          events.push(ev);
        } else skipped++;
      }
      return {
        name: String(l?.name || `Track ${i + 1}`).slice(0, 24), on: l?.on !== false, vol: cleanVol(l?.vol ?? 1), events,
        mutes: cleanMutes(l?.mutes),                        // files from before 0.6.0 have none
      };
    });
    return { layers, skipped, bpm: clamp(+data.bpm || 120, 40, 240), metronome: !!data.metronome };
  }

  async function uploadBeat(file) {
    const beat = parseBeat(await file.text());
    if (!beat) {
      ask({ title: "Can't open that file", message: `"${file.name}" isn't a DesktopBeats beat file.`, cancel: null });
      return;
    }
    if (!(await replaceBeat(beat, `Opening "${file.name}"`, 'Open'))) return;
    if (beat.skipped) {
      ask({ title: 'Opened with changes', message: `${beat.skipped} hits in the file were unknown sounds or past 0:${DURATION} and were left out.`, cancel: null });
    }
  }

  // Swap in a whole new beat (asks first if the timeline has hits). Undoable. Resolves true if done.
  async function replaceBeat(beat, what, okLabel) {
    const total = state.layers.reduce((n, l) => n + l.events.length, 0);
    if (total && !(await ask({
      title: 'Replace current beat?',
      message: `${what} replaces the ${total} hits on the timeline now. (Undo with ⌘Z.)`,
      ok: okLabel, danger: true,
    }))) return false;
    stop(true);
    pushUndo();
    state.layers = beat.layers.map(l => ({
      id: nextId++, on: l.on !== false, vol: cleanVol(l.vol ?? 1), name: l.name, events: l.events, mutes: l.mutes || [],
    }));
    state.armedId = state.layers[0].id;
    state.bpm = beat.bpm;
    state.metronome = !!beat.metronome;
    $('#optBpm').value = state.bpm;
    $('#optMetro').checked = state.metronome;
    selection = new Set();
    renderLayers();
    afterEdit();
    return true;
  }

  // ---------- starter beats ----------
  function loadStarter() {
    const key = $('#starterStyle').value;
    const style = Starters.STYLES[key];
    const beat = Starters.make(key, DURATION);
    replaceBeat(beat, `A ${style.label} starter beat`, 'Replace').then(done => {
      if (!done) return;
      if (style.bars) {                                    // a short sample: loop it, seamlessly
        state.loop = { on: true, a: 0, b: Starters.loopBars(key) };
        loopEverSet = true;
        loopChanged();
      }
      if (!beat.inst) return;
      // Put the matching instruments on the keys so you can play along (accordion for norteño).
      const m = Sounds.MELODY_INSTRUMENTS.findIndex(i => i.id === beat.inst.melody);
      const b = Sounds.BASS_INSTRUMENTS.findIndex(i => i.id === beat.inst.bass);
      if (m >= 0) state.melodyInst = m;
      if (b >= 0) state.bassInst = b;
      refreshPads();
      save();
    });
  }

  // ---------- input ----------
  // ---------- ☰ menu ----------
  function toggleMenu(open = $('#menu').hidden) {
    $('#menu').hidden = !open;
    $('#btnMenu').setAttribute('aria-expanded', String(open));
    $('#btnMenu').classList.toggle('open', open);
    if (open) closeLayerMenu();
  }
  const closeMenu = () => { if (!$('#menu').hidden) toggleMenu(false); };

  // ---------- tutorial drawer ----------
  const TUT_KEY = 'desktopBeats.tutorialSeen';
  function toggleTutorial(open = !$('#tutorial').classList.contains('open')) {
    const d = $('#tutorial');
    d.classList.toggle('open', open);
    d.setAttribute('aria-hidden', String(!open));
    $('#btnTutorial').classList.toggle('open', open);
    document.body.classList.toggle('tut-open', open);
    if (open) { try { localStorage.setItem(TUT_KEY, '1'); } catch (e) { /* private mode */ } }
  }
  // "Show me": scroll the control a step talks about into view and make it pulse.
  function showMe(sel) {
    const el = document.querySelector(sel);
    if (!el) return;
    if (el.closest('#menu')) toggleMenu(true);             // it lives in the ☰ menu: open it first
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('tut-flash');
    void el.offsetWidth;                                   // restart the animation
    el.classList.add('tut-flash');
    clearTimeout(el._tut);
    el._tut = setTimeout(() => el.classList.remove('tut-flash'), 2100);
  }

  // Start over: one empty Drums layer at default settings (asks first if there are hits; ⌘Z undoes).
  async function newBeat() {
    if (!(await replaceBeat({ bpm: 120, metronome: false, layers: [{ name: 'Drums', events: [] }] },
      'A new beat', 'Start new'))) return;
    state.melodyInst = 0; state.bassInst = 0; state.octave = 0; state.bassOctave = 0;   // Piano, 808, middle octaves
    refreshPads();
    save();
    seek(0);
  }

  function onKey(e) {
    if (closeDialog) {                       // dialog open: no pads/transport; Enter/Space press the focused button
      if (e.key === 'Escape') closeDialog(false);
      if (e.key === 'Tab') {                 // keep focus inside the dialog
        e.preventDefault();
        const btns = [...document.querySelectorAll('#dialog button:not([hidden])')];
        btns[(btns.indexOf(document.activeElement) + 1) % btns.length].focus();
      }
      return;
    }
    if (e.target.matches?.('input[type=text], input[type=number]')) {   // typing a name or BPM
      if (e.key === 'Enter' || e.key === 'Escape') e.target.blur();
      return;
    }
    if (e.key === 'Escape' && padDrag?.moved) return endPadDrag();   // cancel the drag
    if (e.key === 'Escape' && (!$('#menu').hidden || !$('#layerMenu').hidden)) { closeMenu(); return closeLayerMenu(); }
    if (e.key === 'Escape' && $('#tutorial').classList.contains('open')) return toggleTutorial(false);
    if (e.key === '?') return toggleTutorial();
    if (e.key === 'Alt') return setCopy(true);
    if (e.metaKey || e.ctrlKey) {
      const act = { z: e.shiftKey ? redo : undo, y: redo, c: copySel, x: cutSel, v: paste, a: selectAll, s: downloadBeat }[e.key.toLowerCase()];
      if (act) { e.preventDefault(); act(); }
      return;
    }
    if (e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === ' ') { e.preventDefault(); return state.mode === 'stopped' ? start('playing') : stop(); }
    if (key === 'enter') { e.preventDefault(); return state.mode === 'recording' ? stop() : start('recording'); }
    if (key === 'escape') { clearSelection(); return stop(); }
    if (key === 'delete' || key === 'backspace') { e.preventDefault(); return deleteSel(); }
    if (key === 'home') return seek(0);
    if (key === '=' || key === '+') return zoomBy(0.5);
    if (key === '-' || key === '_') return zoomBy(2);
    if (key === '0' && state.tab === 'drums') return zoomAll();          // else 0 is a note
    if (key === 'l') return toggleLoop();
    if (key === 'k') { if (!e.repeat) tapTempo(); return; }
    if (key === 'tab') { e.preventDefault(); return state.tab !== 'drums' && cycleInst(state.tab, e.shiftKey ? -1 : 1); }
    if (key === '1') return setTab(TABS[(TABS.indexOf(state.tab) + 1) % TABS.length]);
    if (key === ',' || key === '<') return shiftOctave(-1);
    if (key === '.' || key === '>') return shiftOctave(1);
    const id = Sounds.soundForKey(key, state);
    if (id && !e.repeat) { e.preventDefault(); press('key:' + key, id); }
  }

  function init() {
    $('#version').textContent = 'v' + VERSION;
    load();
    renderPads();
    renderLayers();

    $('#btnPlay').onclick = e => { e.currentTarget.blur(); state.mode === 'playing' ? stop() : start('playing'); };
    $('#btnRec').onclick = e => { e.currentTarget.blur(); state.mode === 'recording' ? stop() : start('recording'); };
    $('#btnStop').onclick = e => { e.currentTarget.blur(); stop(state.mode === 'stopped'); };
    $('#btnRewind').onclick = e => { e.currentTarget.blur(); seek(0); };
    $('#btnAddLayer').onclick = e => {
      e.currentTarget.blur();
      addLayer();
      renderLayers();
      save();
    };
    makeScrubbable($('#ruler').parentElement);
    makeScrubbable($('#playhead'));

    const editButtons = {
      btnUndo: undo, btnRedo: redo, btnCut: cutSel, btnCopy: copySel, btnPaste: paste, btnDelete: deleteSel,
      btnDownload: downloadBeat, btnUpload: () => $('#fileInput').click(), btnStarter: loadStarter,
      btnSnap: snapSel, btnExport: exportWav, btnNew: newBeat, btnTutorial: () => toggleTutorial(),
      btnLoop: toggleLoop, btnFill: fillFromLoop, btnZoomIn: () => zoomBy(0.5), btnZoomOut: () => zoomBy(2), btnZoomAll: zoomAll,
      btnMute: () => muteSection(true), btnUnmute: () => muteSection(false),
      btnSnapSel: snapSel, btnLoopSel: toggleLoop, btnTap: tapTempo, btnFit: fitToBeat, btnFitSel: fitToBeat, btnDeselect: clearSelection, btnMenu: () => toggleMenu(),
    };
    $('#tutClose').onclick = () => toggleTutorial(false);
    $('#tutorial').addEventListener('click', e => {
      const b = e.target.closest('button.show');
      if (!b) return;
      b.blur();                                            // keep Space/Enter for the transport
      showMe(b.dataset.show);
    });
    let seen = null;
    try { seen = localStorage.getItem(TUT_KEY); } catch (e) { /* private mode */ }
    if (!seen) toggleTutorial(true);                       // first visit: open the tutorial once
    const styleSel = $('#starterStyle');
    for (const [key, s] of Object.entries(Starters.STYLES)) styleSel.add(new Option(s.label, key));
    styleSel.value = FIRST_BEAT;
    styleSel.onchange = () => styleSel.blur();              // keep the keyboard for playing
    for (const [id, fn] of Object.entries(editButtons)) {
      $('#' + id).onclick = e => {
        e.currentTarget.blur();
        if (id !== 'btnMenu' && e.currentTarget.closest('#menu')) closeMenu();   // a menu item was chosen
        fn();
      };
    }
    $('#layerInst').addEventListener('change', e => {
      const sel = e.target.closest('select[data-group]');
      if (!sel || !menuLayer || !sel.value) return;
      changeInstrument(menuLayer.events, sel.dataset.group, sel.value);
      refreshLayerInst(menuLayer);
      sel.blur();                                          // keep the keyboard for playing
    });
    $('#selInst').addEventListener('change', e => {
      const [group, instId] = e.target.value.split(':');
      e.target.blur();
      if (instId) changeInstrument([...selection], group, instId);
      updateEditBar();
    });
    $('#layerMenu').addEventListener('click', e => {
      const b = e.target.closest('button[data-layer-act]');
      if (!b || !menuLayer) return;
      const layer = menuLayer;
      closeLayerMenu();
      layerAction(b.dataset.layerAct, layer);
    });
    // Clicking anywhere else closes the menus; so does scrolling (the layer menu is pinned to its button).
    document.addEventListener('pointerdown', e => {
      if (!e.target.closest('.menu-wrap')) closeMenu();
      if (!e.target.closest('#layerMenu, .layer .more')) closeLayerMenu();
    }, true);
    window.addEventListener('scroll', closeLayerMenu, { passive: true });
    $('#fileInput').onchange = e => {
      const file = e.target.files[0];
      e.target.value = '';                                   // so the same file can be picked again
      if (file) uploadBeat(file);
    };

    const box = $('#layers');
    box.addEventListener('click', onLayerClick);
    box.addEventListener('pointerdown', onLaneDown);
    box.addEventListener('pointermove', onLaneMove);
    box.addEventListener('pointerup', onLaneUp);
    box.addEventListener('pointercancel', onLaneUp);
    box.addEventListener('pointerleave', () => { if (!edit) hideTip(); });
    const volLayer = el => state.layers.find(l => l.id === +el.closest('.layer').dataset.id);
    let volDrag = null;
    box.addEventListener('input', e => {
      if (!e.target.closest('.vol')) return;
      const layer = volLayer(e.target);
      if (volDrag !== layer) { pushUndo(); volDrag = layer; }   // one undo step per drag
      setVol(layer, +e.target.value);
    });
    box.addEventListener('change', e => {
      if (!e.target.closest('.vol')) return;
      volDrag = null;
      e.target.blur();                                       // keep the keyboard for playing
    });
    box.addEventListener('dblclick', e => {
      if (!e.target.closest('.vol')) return;
      const layer = volLayer(e.target);
      if ((layer.vol ?? 1) === 1) return;
      pushUndo();
      setVol(layer, 100);
    });
    window.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') mouse = { x: e.clientX, y: e.clientY };
      onPadDragMove(e);
    });
    window.addEventListener('pointerup', endPadDrag);
    window.addEventListener('pointercancel', endPadDrag);
    document.documentElement.addEventListener('pointerleave', () => { mouse = null; });
    window.addEventListener('keyup', e => {
      if (e.key === 'Alt') setCopy(false);
      letGoOf('key:' + e.key.toLowerCase());
    });
    window.addEventListener('blur', letGoOfAll);           // a key let go in another window
    box.addEventListener('change', e => {
      if (!e.target.classList.contains('name')) return;
      const layer = state.layers.find(l => l.id === +e.target.closest('.layer').dataset.id);
      layer.name = e.target.value.trim() || `Track ${layer.id}`;
      e.target.value = layer.name;
      save();
    });

    const metro = $('#optMetro'), bpm = $('#optBpm');
    metro.checked = state.metronome;
    bpm.value = state.bpm;
    // Blur so Space goes back to play/stop instead of toggling the checkbox again.
    metro.onchange = () => { state.metronome = metro.checked; metro.blur(); save(); };
    bpm.onchange = () => setBpm(+bpm.value || 120);

    const snapSelEl = $('#optSnap'), countIn = $('#optCountIn');
    snapSelEl.value = state.snap;
    countIn.checked = state.countIn;
    snapSelEl.onchange = () => { state.snap = +snapSelEl.value; snapSelEl.blur(); save(); };
    countIn.onchange = () => { state.countIn = countIn.checked; countIn.blur(); save(); };

    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', redrawAll);
    // The lanes change width without a window resize too (the tutorial drawer pushes the app over).
    new ResizeObserver(redrawAll).observe($('#ruler'));
    $('#timeline').addEventListener('wheel', onTimelineWheel, { passive: false });
    initViewbar();
    updateZoomUi();
    initLoopEdges();
    initTouch();
    initMiniBar();
    // iPhone/iPad only allow sound to start from a touch: wake the audio on the first one.
    for (const type of ['touchend', 'pointerdown', 'keydown']) {
      window.addEventListener(type, () => Sounds.init(), { once: true, capture: true });
    }
    loopEverSet = state.loop.on || state.loop.a !== 0 || state.loop.b !== 4;
    updateLoopUi();
    setInterval(tick, 25);
    drawRuler();
    updateEditBar();
    requestAnimationFrame(frame);
  }

  init();
  window.DesktopBeats = {
    fitToBeat, detectTempo, tapTempo, setBpm,
    state, hit, start, stop, seek, VERSION, duplicateLayer, snapSel, exportWav, muteSection, undo, redo, paste, downloadBeat, uploadBeat, parseBeat, loadStarter,
    view, setView, zoomBy, zoomAll, toggleLoop, fillFromLoop, loopRange, now,
    get selection() { return selection; },
  };   // handy for console poking/tests
})();
