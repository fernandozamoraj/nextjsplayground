// DesktopBeats: synthesized sound kit (Web Audio, no sample files).
// Every voice is built from oscillators and noise so the app is one folder of plain files.
// The voices live in an "engine" that can be made for any audio context: the live one for the
// speakers, or an OfflineAudioContext to render the beat to a WAV file.
'use strict';

const Sounds = (() => {
  const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B', 'C'];
  const DRUM_KEYS = ['a', 's', 'd', 'f', 'g', 'h'];
  // Bass and melody are played like a piano, one key per semitone, low to high: Z to M is the first
  // octave (black keys on the row above, S D G H J), Q to P carries on upward (black keys on the
  // number row). 29 notes, C up to the E two octaves higher.
  const PIANO_KEYS = [...'zsxdcvgbhnjm', ...'q2w3er5t6y7ui9o0p'];
  // The semitones of C natural minor, then the high C. Their ids end in the scale step (bass0…bass7),
  // as in beats saved before there were 12 notes; the notes in between end in x + semitone (bassx4).
  const SCALE = [0, 2, 3, 5, 7, 8, 10, 12];
  // Where each semitone sits in a lane, in scale steps (the in-between notes sit halfway).
  const STEP = [0, 0.5, 1, 2, 2.5, 3, 3.5, 4, 5, 5.5, 6, 6.5, 7];
  const OCTAVES = [-1, 0, 1];                       // bass and melody octave shift (, and . keys)
  const BASE = { Bass: 36, Melody: 60 };            // MIDI number of the Z key at octave shift 0

  // Instrument banks. Bass and melody each play one instrument at a time, picked from the dropdown
  // (or Tab / Shift+Tab). `voice` is the synth recipe in makeEngine. The first entry
  // of each keeps the original sound ids (bass0…, piano0…) so older beats still load.
  const MELODY_INSTRUMENTS = [
    { id: 'piano',     name: 'Piano',      voice: 'piano',     hue: 190, sat: 85 },
    { id: 'lead',      name: 'Synth Lead', voice: 'lead',      hue: 28,  sat: 95 },
    { id: 'accordion', name: 'Accordion',  voice: 'accordion', hue: 120, sat: 60 },
    { id: 'organ',     name: 'Organ',      voice: 'organ',     hue: 48,  sat: 90 },
    { id: 'pluck',     name: 'Pluck',      voice: 'pluck',     hue: 320, sat: 80 },
    { id: 'strings',   name: 'Strings',    voice: 'strings',   hue: 250, sat: 70 },
  ];
  const BASS_INSTRUMENTS = [
    { id: 'bass',  name: '808',        voice: 'bass',      hue: 270, sat: 80 },
    { id: 'sbass', name: 'Synth Bass', voice: 'synthbass', hue: 8,   sat: 85 },
    { id: 'pbass', name: 'Pluck Bass', voice: 'pluckbass', hue: 38,  sat: 70 },
    { id: 'sub',   name: 'Deep Sub',   voice: 'sub',       hue: 228, sat: 75 },
  ];

  // Height slots in a lane: drums 0–5, bass notes 6–12, melody notes 13–20 (any instrument/octave).
  const SLOTS = 21;

  const SOUNDS = [
    { id: 'kick',  name: '808 Kick',   key: 'a', group: 'Drums', color: '#ff5d73', type: 'kick' },
    { id: 'snare', name: 'Snare',      key: 's', group: 'Drums', color: '#ffb547', type: 'snare' },
    { id: 'clap',  name: 'Clap',       key: 'd', group: 'Drums', color: '#ffd84d', type: 'clap' },
    { id: 'hat',   name: 'Closed Hat', key: 'f', group: 'Drums', color: '#7ee081', type: 'hat', decay: 0.05 },
    { id: 'ohat',  name: 'Open Hat',   key: 'g', group: 'Drums', color: '#4fd1a5', type: 'hat', decay: 0.45 },
    { id: 'tom',   name: 'Low Tom',    key: 'h', group: 'Drums', color: '#ff8a4c', type: 'tom' },
  ].map((s, i) => Object.assign(s, { index: i, short: s.name }));

  const noteId = (inst, semi, oct) => {
    const step = SCALE.indexOf(semi);
    return `${inst.id}${step >= 0 ? step : `x${semi}`}${oct ? `o${oct}` : ''}`;
  };

  // group, instruments, MIDI number and octave number of its low C, first lane slot, color lightness
  for (const [group, bank, lowOct, slot, light] of [
    ['Bass', BASS_INSTRUMENTS, 2, 6, 58],
    ['Melody', MELODY_INSTRUMENTS, 4, 13, 55],
  ]) {
    for (const inst of bank) {
      // The upper keys reach two octaves above the shift. Semitone 12 (the next C) has its own id
      // because older beats use it.
      for (const oct of [-1, 0, 1, 2, 3]) {
        STEP.forEach((step, semi) => {
          const short = `${NOTE_NAMES[semi]}${lowOct + oct + (semi === 12 ? 1 : 0)}`;
          SOUNDS.push({
            id: noteId(inst, semi, oct), name: `${inst.name} ${short}`, short, group,
            inst: inst.id, type: inst.voice, midi: BASE[group] + semi + 12 * oct,
            // The bass's high C is squeezed in just above the first melody slot.
            index: slot + (group === 'Bass' ? Math.min(step, 6.8) : step),
            color: `hsl(${inst.hue + step * (group === 'Bass' ? 6 : 5)} ${inst.sat}% ${Math.min(light + step * 2 + oct * 9, 85)}%)`,
          });
        });
      }
    }
  }

  const byId = Object.fromEntries(SOUNDS.map(s => [s.id, s]));

  // How long each bass/melody voice is held when a note has no length of its own (older beats,
  // starter beats). Sustained voices hold this long; DECAYS voices ring out over about this long.
  const HOLD = {
    lead: 0.6, accordion: 0.75, organ: 0.8, strings: 1.3, synthbass: 0.45, sub: 0.9,
    piano: 2.1, pluck: 0.7, bass: 1.5, pluckbass: 0.6,
  };
  const DECAYS = new Set(['piano', 'pluck', 'bass', 'pluckbass']);   // a long note can't ring past this
  const RELEASE = {
    lead: 0.25, accordion: 0.12, organ: 0.08, strings: 0.45, synthbass: 0.12, sub: 0.3,
    piano: 0.25, pluck: 0.12, bass: 0.1, pluckbass: 0.1,
  };
  const MAX_HOLD = 30;                                  // a key held down: at most the whole beat
  const canHold = id => byId[id]?.type in HOLD;
  // Seconds a note lasts on the timeline: its own length, or the voice's usual one (0 for drums).
  const noteLen = ev => (canHold(ev.s) ? ev.d ?? HOLD[byId[ev.s].type] : 0);
  const hz = midi => 440 * Math.pow(2, (midi - 69) / 12);

  // The same note on another instrument of its group (bass → bass, melody → melody). Drums, and
  // instruments of the other group, leave the id as it is.
  function swapInstrument(id, instId) {
    const s = byId[id];
    if (!s || s.group === 'Drums') return id;
    const inst = (s.group === 'Bass' ? BASS_INSTRUMENTS : MELODY_INSTRUMENTS).find(i => i.id === instId);
    const to = inst && inst.id + id.slice(s.inst.length);    // keep the note: "3" or "3o1"
    return to && byId[to] ? to : id;
  }

  // Which sound a keyboard key plays on the current tab, with its instrument and octave (null if
  // not a sound key there).
  function soundForKey(key, sel) {
    if (sel.tab === 'drums') {
      const i = DRUM_KEYS.indexOf(key);
      return i >= 0 ? SOUNDS[i].id : null;
    }
    const semi = PIANO_KEYS.indexOf(key);
    if (semi < 0) return null;
    const bass = sel.tab === 'bass';
    const inst = bass ? BASS_INSTRUMENTS[sel.bassInst] : MELODY_INSTRUMENTS[sel.melodyInst];
    return noteId(inst, semi % 12, (bass ? sel.bassOctave : sel.octave) + Math.floor(semi / 12));
  }

  // The keyboard key that plays this sound's pitch at the current octave (undefined if out of reach).
  function keyFor(id, sel) {
    const s = byId[id];
    if (!s || s.group === 'Drums') return s?.key;
    return PIANO_KEYS[s.midi - BASE[s.group] - 12 * (s.group === 'Bass' ? sel.bassOctave : sel.octave)];
  }

  // Soft-clip curve that gives the 808 bass its growl.
  const SHAPER = new Float32Array(1024);
  for (let i = 0; i < SHAPER.length; i++) {
    const x = (i / (SHAPER.length - 1)) * 2 - 1;
    SHAPER[i] = Math.tanh(2.5 * x) / Math.tanh(2.5);
  }

  // Last-resort safety: straight (no change) up to 0.9, then rounds off smoothly so it never reaches
  // ±1. With the limiter in front it only touches the odd transient the limiter is too slow for.
  const SAFETY = new Float32Array(2048);
  for (let i = 0; i < SAFETY.length; i++) {
    const x = (i / (SAFETY.length - 1)) * 2 - 1, a = Math.abs(x);
    SAFETY[i] = a <= 0.9 ? x : Math.sign(x) * (0.9 + 0.09 * Math.tanh((a - 0.9) / 0.09));
  }

  function compressor(ac, { threshold, knee, ratio, attack, release }) {
    const c = ac.createDynamicsCompressor();
    Object.assign(c.threshold, { value: threshold });
    Object.assign(c.knee, { value: knee });
    Object.assign(c.ratio, { value: ratio });
    Object.assign(c.attack, { value: attack });
    Object.assign(c.release, { value: release });
    return c;
  }

  // Build the voices on audio context `ac`. Returns { play(id, t), click(t, accent) }.
  // Output chain: master → glue compressor → limiter → safety soft-clip → speakers (or the WAV).
  // Stacked hits (kick + 808 + chord) used to sum to ~2× full scale and clip.
  function makeEngine(ac) {
    const master = ac.createGain();
    master.gain.value = 0.7;
    const glue = compressor(ac, { threshold: -10, knee: 6, ratio: 4, attack: 0.005, release: 0.2 });
    const limiter = compressor(ac, { threshold: -4, knee: 0, ratio: 20, attack: 0.001, release: 0.12 });
    const safety = ac.createWaveShaper();
    safety.curve = SAFETY;
    safety.oversample = '2x';
    master.connect(glue).connect(limiter).connect(safety).connect(ac.destination);

    const noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    const chokeGroups = {}; // last gain node per choke group (mono 808, hat choke)

    // One volume bus per layer (any key), so a layer's level can change while its notes sound.
    // `dest` is where the note being built goes: its layer's bus, or straight to master.
    const buses = new Map();
    let dest = master;
    function bus(key, gain = 1) {
      let b = buses.get(key);
      if (!b) {
        b = ac.createGain();
        b.gain.value = gain;
        b.level = gain;
        b.connect(master);
        buses.set(key, b);
      } else if (b.level !== gain) {
        b.level = gain;
        b.gain.setTargetAtTime(gain, ac.currentTime, 0.015);   // smooth, no clicks while dragging
      }
      return b;
    }

    function noise() {
      const s = ac.createBufferSource();
      s.buffer = noiseBuf;
      return s;
    }

    function filter(type, freq, q = 0.7) {
      const f = ac.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      return f;
    }

    // Gain node with an instant attack and exponential decay.
    function decayGain(t, peak, decay) {
      const g = ac.createGain();
      g.gain.setValueAtTime(peak, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + decay);
      return g;
    }

    // Cut the previous voice in a group (one 808 note at a time; closed hat chokes open hat).
    function choke(group, t, g) {
      const prev = chokeGroups[group];
      if (prev && prev.end > t) {
        const p = prev.gain.gain;
        if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t);
        else { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); }
        p.linearRampToValueAtTime(0.0001, t + 0.015);
      }
      if (g) chokeGroups[group] = g;
    }

    const voices = {
      kick(t) {
        const o = ac.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(150, t);
        o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
        const g = decayGain(t, 1.0, 0.8);
        o.connect(g).connect(dest);
        o.start(t); o.stop(t + 0.85);

        const n = noise(), hp = filter('highpass', 3000), ng = decayGain(t, 0.25, 0.02);
        n.connect(hp).connect(ng).connect(dest);
        n.start(t); n.stop(t + 0.03);
      },
      snare(t) {
        const n = noise(), hp = filter('highpass', 1200), ng = decayGain(t, 0.7, 0.18);
        n.connect(hp).connect(ng).connect(dest);
        n.start(t); n.stop(t + 0.2);

        const o = ac.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(190, t);
        o.frequency.exponentialRampToValueAtTime(150, t + 0.1);
        const og = decayGain(t, 0.55, 0.1);
        o.connect(og).connect(dest);
        o.start(t); o.stop(t + 0.12);
      },
      clap(t) {
        const n = noise(), bp = filter('bandpass', 1100, 1.2), g = ac.createGain();
        const p = g.gain;
        p.setValueAtTime(0.0001, t);
        for (const off of [0, 0.011, 0.023]) {           // three hands, slightly apart
          p.setValueAtTime(0.9, t + off);
          p.exponentialRampToValueAtTime(0.1, t + off + 0.009);
        }
        p.setValueAtTime(0.9, t + 0.034);
        p.exponentialRampToValueAtTime(0.001, t + 0.26);
        n.connect(bp).connect(g).connect(dest);
        n.start(t); n.stop(t + 0.28);
      },
      hat(t, s) {
        const n = noise(), hp = filter('highpass', 7000), bp = filter('bandpass', 10000, 0.8);
        const g = decayGain(t, 0.35, s.decay);
        choke('hat', t, s.id === 'ohat' ? { gain: g, end: t + s.decay } : null);
        n.connect(hp).connect(bp).connect(g).connect(dest);
        n.start(t); n.stop(t + s.decay + 0.02);
      },
      tom(t) {
        const o = ac.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(140, t);
        o.frequency.exponentialRampToValueAtTime(85, t + 0.3);
        const g = decayGain(t, 0.75, 0.45);
        o.connect(g).connect(dest);
        o.start(t); o.stop(t + 0.5);
      },
      bass(t, s, out, len) {
        const f = hz(s.midi);
        const o = ac.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(f * 1.6, t);                    // pitch "punch" into the note
        o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
        const drive = ac.createGain(); drive.gain.value = 1.8;
        const ws = ac.createWaveShaper(); ws.curve = SHAPER;
        const lp = filter('lowpass', 900);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.6, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
        choke('bass', t, { gain: g, end: t + 1.5 });
        o.connect(drive).connect(ws).connect(lp).connect(g).connect(out);
        o.start(t); o.stop(t + 1.55);
        track(o, t + 1.55);
      },
      piano(t, s, out) {
        const f = hz(s.midi);
        const mix = ac.createGain(); mix.gain.value = 0.32;
        const lp = filter('lowpass', 4000);
        mix.connect(lp).connect(out);
        const amps = [1, 0.45, 0.25, 0.12, 0.06];
        amps.forEach((a, i) => {
          const k = i + 1;
          const o = ac.createOscillator();
          o.type = 'sine';
          o.frequency.value = f * k * (1 + 0.0004 * k * k);       // slight string inharmonicity
          const dec = 1.8 / k + 0.3;
          const g = ac.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(a, t + 0.004);
          g.gain.exponentialRampToValueAtTime(0.001, t + dec);
          o.connect(g).connect(mix);
          o.start(t); o.stop(t + dec + 0.05);
          track(o, t + dec + 0.05);
        });
      },

      // ----- melody instruments -----
      // Synth lead: two detuned saws through a resonant filter that opens on each note.
      lead(t, s, out, len) {
        const f = hz(s.midi);
        const { g, end } = adsr(t, 0.2, 0.008, 0.25, 0.55, len ?? HOLD.lead, 0.25);
        const lp = filter('lowpass', f * 2, 5);
        lp.frequency.setValueAtTime(f * 2, t);
        lp.frequency.exponentialRampToValueAtTime(Math.min(f * 8, 8000), t + 0.02);
        lp.frequency.exponentialRampToValueAtTime(f * 3, t + 0.4);
        lp.connect(g).connect(out);
        for (const c of [-7, 7]) osc('sawtooth', f, c, t, end).connect(lp);
      },
      // Accordion: three slightly detuned reeds (the "musette" shimmer) plus a gentle bellows tremolo.
      // Accordion: free reeds, not a synth. Each reed is a narrow pulse (nasal, rich in harmonics),
      // two middle reeds tuned a few cents apart give the "wet" musette shimmer of a norteño button
      // accordion, a quieter reed an octave down adds body, and a resonance near 1.4 kHz the honk.
      accordion(t, s, out, len) {
        const f = hz(s.midi);
        const { g, end } = adsr(t, 0.17, 0.03, 0.12, 0.85, len ?? HOLD.accordion, 0.08);
        const hp = filter('highpass', 140), lp = filter('lowpass', 4800, 0.5);
        const honk = filter('peaking', 1400, 1.1); honk.gain.value = 5;
        hp.connect(honk).connect(lp).connect(g).connect(out);
        for (const [mult, cents, lvl] of [[1, 0, 1], [1, 14, 0.7], [0.5, 0, 0.4]]) {
          const o = osc('sine', f * mult, cents, t, end);
          o.setPeriodicWave(reedWave());
          const a = ac.createGain(); a.gain.value = lvl;
          o.connect(a).connect(hp);
        }
      },
      // Organ: stacked sine "drawbars" with a little vibrato, like a rotating speaker.
      organ(t, s, out, len) {
        const f = hz(s.midi);
        const { g, end } = adsr(t, 0.12, 0.01, 0.05, 0.95, len ?? HOLD.organ, 0.08);
        g.connect(out);
        const vib = lfo(6.5, 6, t, end);
        [[1, 1], [2, 0.7], [3, 0.5], [4, 0.3], [6, 0.2]].forEach(([k, a]) => {
          const o = osc('sine', f * k, 0, t, end);
          vib.connect(o.detune);
          const lvl = ac.createGain(); lvl.gain.value = a;
          o.connect(lvl).connect(g);
        });
      },
      // Pluck: a bright saw whose filter snaps shut, like a plucked string or a synth "pluck".
      pluck(t, s, out, len) {
        const f = hz(s.midi);
        const lp = filter('lowpass', f * 12, 2);
        lp.frequency.setValueAtTime(Math.min(f * 12, 9000), t);
        lp.frequency.exponentialRampToValueAtTime(f * 1.2, t + 0.3);
        const g = decayGain(t, 0.65, 0.7);
        lp.connect(g).connect(out);
        osc('sawtooth', f, 0, t, t + 0.75).connect(lp);
      },
      // Strings: four detuned saws, slow attack, vibrato that fades in.
      strings(t, s, out, len) {
        const f = hz(s.midi);
        const { g, end } = adsr(t, 0.09, 0.25, 0.3, 0.8, len ?? HOLD.strings, 0.45);
        const lp = filter('lowpass', 2600);
        lp.connect(g).connect(out);
        const vib = lfo(5.5, 0, t, end);
        vib.depth.setValueAtTime(0, t);
        vib.depth.linearRampToValueAtTime(7, t + 0.5);
        for (const c of [-10, -3, 4, 11]) {
          const o = osc('sawtooth', f, c, t, end);
          vib.connect(o.detune);
          o.connect(lp);
        }
      },

      // ----- bass instruments (one note at a time, like the 808) -----
      // Synth bass: saw + square through a squelchy resonant filter.
      synthbass(t, s, out, len) {
        const f = hz(s.midi);
        const { g, end } = adsr(t, 0.3, 0.005, 0.25, 0.5, len ?? HOLD.synthbass, 0.12);
        const lp = filter('lowpass', f * 1.5, 7);
        lp.frequency.setValueAtTime(f * 1.5, t);
        lp.frequency.exponentialRampToValueAtTime(Math.min(f * 10, 2500), t + 0.015);
        lp.frequency.exponentialRampToValueAtTime(f * 2, t + 0.35);
        choke('bass', t, { gain: g, end });
        lp.connect(g).connect(out);
        osc('sawtooth', f, 0, t, end).connect(lp);
        osc('square', f, 5, t, end).connect(lp);
      },
      // Pluck bass: round triangle tone with a quick filter decay, like a picked electric bass.
      pluckbass(t, s, out, len) {
        const f = hz(s.midi);
        const lp = filter('lowpass', 1800, 1.5);
        lp.frequency.setValueAtTime(1800, t);
        lp.frequency.exponentialRampToValueAtTime(250, t + 0.3);
        const g = decayGain(t, 0.75, 0.6);
        choke('bass', t, { gain: g, end: t + 0.6 });
        lp.connect(g).connect(out);
        osc('triangle', f, 0, t, t + 0.65).connect(lp);
        osc('sine', f, 0, t, t + 0.65).connect(lp);
      },
      // Deep sub: a clean sine with a touch of saturation so it still shows up on laptop speakers.
      sub(t, s, out, len) {
        const f = hz(s.midi);
        const { g, end } = adsr(t, 0.3, 0.01, 0.2, 0.8, len ?? HOLD.sub, 0.3);
        const drive = ac.createGain(); drive.gain.value = 1.3;
        const ws = ac.createWaveShaper(); ws.curve = SHAPER;
        choke('bass', t, { gain: g, end });
        drive.connect(ws).connect(g).connect(out);
        osc('sine', f, 0, t, end).connect(drive);
      },
    };

    // Envelope: rise to `peak` over `a`, fall to `sus`×peak over `d`, hold until `len`, then fade over `r`.
    // A note shorter than a + d lets go partway through the decay.
    function adsr(t, peak, a, d, sus, len, r) {
      const g = ac.createGain(), p = g.gain, hold = Math.max(peak * sus, 0.0002);
      len = Math.max(len, a);
      p.setValueAtTime(0.0001, t);
      p.exponentialRampToValueAtTime(peak, t + a);
      if (len > a + d) {
        p.exponentialRampToValueAtTime(hold, t + a + d);
        p.setValueAtTime(hold, t + len);
      } else if (len > a) {
        p.exponentialRampToValueAtTime(peak * Math.pow(sus, (len - a) / d), t + len);
      }
      p.exponentialRampToValueAtTime(0.0001, t + len + r);
      return { g, end: t + len + r };
    }

    // Free-reed waveform (made once): a narrow pulse, the buzz of a reed opening and closing.
    let reed = null;
    function reedWave() {
      if (reed) return reed;
      const n = 48, re = new Float32Array(n), im = new Float32Array(n), duty = 0.16;
      for (let k = 1; k < n; k++) im[k] = Math.sin(Math.PI * k * duty) / k * Math.exp(-k / 30);
      reed = ac.createPeriodicWave(re, im);
      return reed;
    }

    // An oscillator that starts at t and stops at end; `cents` detunes it.
    function osc(type, freq, cents, t, end) {
      const o = ac.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = cents;
      o.start(t);
      o.stop(end + 0.02);
      return track(o, end + 0.02);
    }

    // The voice being built: its sources, so a held note can stop them early when it is let go.
    let building = null;
    function track(src, end) {
      if (building) building.push([src, end]);
      return src;
    }
    // Let go of a note at `at`: fade its gate over `r` and stop its sources once silent.
    function letGo(v, at, r) {
      if (v.done) return;
      v.done = true;
      const p = v.gate.gain;
      p.setValueAtTime(1, at);
      p.linearRampToValueAtTime(0, at + r);
      for (const [src, end] of v.srcs) if (at + r + 0.02 < end) src.stop(at + r + 0.02);
    }

    // A slow sine "wobble" for vibrato/tremolo. Returns its depth gain node (connect it to a param);
    // `.depth` is that same node's gain param, for fading the wobble in.
    function lfo(rate, depth, t, end) {
      const o = osc('sine', rate, 0, t, end);
      const d = ac.createGain();
      d.gain.value = depth;
      o.connect(d);
      d.depth = d.gain;
      return d;
    }

    return {
      // len: how long the note is held, in seconds (undefined = the instrument's usual length).
      // Infinity holds it until the returned voice's release() is called (a key or pad held down).
      // Returns null for drums, which always play out.
      // busKey: the layer it belongs to (see bus()); gain: that layer's level.
      play(id, t, len, busKey, gain = 1) {
        const s = byId[id];
        if (!s) return null;
        dest = busKey == null ? master : bus(busKey, gain);
        if (!(s.type in HOLD)) { voices[s.type](t, s); return null; }
        const gate = ac.createGain();
        gate.connect(dest);
        const sustained = !DECAYS.has(s.type);
        const held = len === Infinity;
        building = [];
        voices[s.type](t, s, gate, sustained ? (held ? MAX_HOLD : len) : undefined);
        const v = { gate, srcs: building, done: false };
        building = null;
        const r = RELEASE[s.type];
        if (!held && len != null && !sustained) letGo(v, t + Math.max(len, 0.02), r);   // cut a ringing note
        return {
          release(at) {
            if (at >= t) return letGo(v, Math.max(at, t + 0.02), r);
            if (v.done) return;                             // let go before it began: it never sounds
            v.done = true;
            gate.gain.setValueAtTime(0, at);
            for (const [src] of v.srcs) src.stop(at);
          },
        };
      },
      bus,
      // Metronome tick; accent on the first beat of the bar. Returns its gain node so a
      // pending tick (e.g. a count-in that was stopped) can be silenced.
      click(t, accent) {
        const o = ac.createOscillator();
        o.type = 'square';
        o.frequency.value = accent ? 1600 : 1000;
        const g = decayGain(t, accent ? 0.2 : 0.12, 0.03);
        o.connect(g).connect(master);
        o.start(t); o.stop(t + 0.05);
        return g;
      },
    };
  }

  // ---------- live playback ----------
  let ctx = null, live = null;

  function init() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      live = makeEngine(ctx);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  // Layer levels (gain per bus key), kept here so they apply as soon as the audio starts.
  const levels = {};
  function setLevel(key, gain) {
    levels[key] = gain;
    if (live) live.bus(key, gain);
  }
  // busKey: the layer the note belongs to, so it plays at that layer's level (optional).
  function play(id, when, len, busKey) {
    if (!live) return null;
    return live.play(id, Math.max(when ?? ctx.currentTime, ctx.currentTime), len, busKey, levels[busKey] ?? 1);
  }
  // Start a note now and keep it sounding until the returned voice is released (null for drums).
  function hold(id, busKey) {
    const v = play(id, undefined, Infinity, busKey);
    return v && { release: () => v.release(ctx.currentTime) };
  }

  function click(when, accent) {
    return live ? live.click(Math.max(when, ctx.currentTime), accent) : null;
  }

  // ---------- render to WAV ----------
  // events: [{ t, s, d?, g? }] (d = note length, g = its layer's level), seconds: length of the file. Resolves to a 16-bit stereo 44.1 kHz WAV Blob.
  async function renderWav(events, seconds) {
    return encodeWav(await renderBuffer(events, seconds));
  }

  // Render through the same engine chain as live playback (so it also measures what the speakers get).
  async function renderBuffer(events, seconds) {
    const rate = 44100;
    const oc = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate);
    const eng = makeEngine(oc);
    for (const ev of [...events].sort((a, b) => a.t - b.t)) {               // in order, for chokes
      const g = ev.g ?? 1;
      eng.play(ev.s, ev.t, ev.d, g === 1 ? null : `g${g}`, g);
    }
    return oc.startRendering();
  }

  function encodeWav(buf) {
    const ch = buf.numberOfChannels, len = buf.length, size = 44 + len * ch * 2;
    const dv = new DataView(new ArrayBuffer(size));
    const str = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); dv.setUint32(4, size - 8, true); str(8, 'WAVE');
    str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);          // PCM
    dv.setUint16(22, ch, true); dv.setUint32(24, buf.sampleRate, true);
    dv.setUint32(28, buf.sampleRate * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
    str(36, 'data'); dv.setUint32(40, len * ch * 2, true);
    const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
    // Stacked hits can sum past full scale. Turn the whole file down to -1 dBFS if so, so it never clips.
    let peak = 0;
    for (const d of data) for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
    const CEILING = 0.891;                                    // -1 dBFS
    const gain = peak > CEILING ? CEILING / peak : 1;
    let o = 44;
    for (let i = 0; i < len; i++) {
      for (let c = 0; c < ch; c++) {
        const v = Math.max(-1, Math.min(1, data[c][i] * gain));
        dv.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
        o += 2;
      }
    }
    return new Blob([dv], { type: 'audio/wav' });
  }

  return {
    SOUNDS, SLOTS, byId, soundForKey, keyFor, DRUM_KEYS, PIANO_KEYS, OCTAVES,
    MELODY_INSTRUMENTS, BASS_INSTRUMENTS, init, play, hold, setLevel, click, renderWav, renderBuffer, canHold, noteLen, swapInstrument,
    get ctx() { return ctx; },
  };
})();
