// DesktopBeats: starter beats. Classic hip-hop patterns (genre staples, not copies of any song),
// written as 16-step bars and repeated across the beat (plus an 80s-style norteño polka and a
// norteño ranchera waltz in 3/4, whose bars are 12 steps). Steps can be fractional (trap hat rolls).
// Bass/piano numbers are scale degrees on the keys: 0=C 1=D 2=E♭ 3=F 4=G 5=A♭ 6=B♭ (7=C5 on piano).
'use strict';

const Starters = (() => {
  const STYLES = {
    boombap: {
      label: 'Boom bap · 90 BPM',
      bpm: 90,
      swing16: 0.16,                               // MPC-style 16th swing
      drums: [                                     // 2-bar drum cycle
        { kick: [0, 10], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12], ohat: [14] },
        { kick: [0, 7, 10], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14] },
      ],
      bass: { roots: [0, 5, 3, 4], steps: [[0, 10], [0, 7, 10]] },        // Cm  A♭  Fm  Gm
      keys: { chords: [[0, 2, 4], [2, 5, 7], [3, 5, 7], [1, 4, 6]], steps: [0, 11] },
    },
    trap: {
      label: 'Trap · 140 BPM',
      bpm: 140,
      drums: [
        { kick: [0, 7, 10], clap: [8], snare: [8], hat: [0, 2, 4, 6, 8, 10, 12, 14] },
        { kick: [0, 3, 11], clap: [8], snare: [8],
          hat: [0, 2, 4, 6, 8, 10, 12, 12.5, 13, 13.5, 14, 14.5, 15, 15.5] },   // roll into the next bar
      ],
      bass: { roots: [0, 0, 5, 6], steps: [[0, 7, 10], [0, 3, 11]] },     // 808 follows the kick
      keys: { chords: [[0, 2, 4], [0, 2, 4], [2, 5, 7], [1, 3, 6]], arp: [0, 3, 6, 10] },
    },
    lofi: {
      label: 'Lo-fi · 80 BPM',
      bpm: 80,
      swing8: 0.22,                                // lazy swung 8th-note hats
      drums: [
        { kick: [0, 9], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14] },
        { kick: [0, 3, 9], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], tom: [15] },
      ],
      bass: { roots: [3, 4, 0, 0], steps: [[0, 9], [0, 3, 9]] },          // Fm  Gm  Cm  Cm
      keys: { chords: [[3, 5, 7], [1, 4, 6], [0, 2, 4], [0, 2, 4]], steps: [0, 6] },
    },
    norteno: {
      label: 'Norteño 80s · 116 BPM',
      bpm: 116,
      build: norteno,
    },
    itis: {
      label: 'Itis Boombap · 98 BPM · 20 s',
      bpm: 98,
      bars: 8,                                     // a short sample: 8 bars ≈ 20 seconds
      build: itis,
    },
    ramonayba: {
      label: 'Ramonayba · ranchera vals · 150 BPM · 19 s',
      bpm: 150,
      beats: 3,                                    // 3/4 waltz time: a bar is 3 beats (12 steps)
      bars: 16,                                    // 16 waltz bars = 12 of the app's 4-beat bars ≈ 19 s
      build: ramonayba,
    },
  };

  // ---- Itis Boombap: an original beat in the early-80s drum-machine style ----
  // Hard and straight (no swing): kick, snare and handclap together on 2 and 4, 8th-note hats,
  // short synth-chord stabs, a synth bass that locks to the kick and a piano riff on top, then a tom
  // fill into the loop.
  // Chords are ladder notes (0 = C4 … 7 = C5): Cm for four bars, then Fm, Fm, Gm, Gm.
  const ITIS = {
    chords: [[0, 2, 4], [0, 2, 4], [0, 2, 4], [0, 2, 4], [3, 5, 7], [3, 5, 7], [4, 6, 8], [4, 6, 8]],
    roots: [0, 0, 0, 0, 3, 3, 4, 4],                                      // bass key degrees: C C C C F F G G
    kicks: [[0, 6, 8], [0, 3, 8, 10]],                                    // 2-bar kick cycle
    stabs: [[6, 10], [2, 6, 14]],                                         // chord stabs on the off-beats
    // Piano melody: [16th step, ladder note, seconds held] per bar. A call-and-answer riff on the
    // chord tones (C E♭ G B♭ over Cm, F A♭ C over Fm, G B♭ D over Gm), short notes with a few held ones.
    piano: [
      [[0, 4, 0.3], [3, 6, 0.15], [6, 7, 0.3], [10, 6, 0.15], [12, 4, 0.45]],            // Cm: G B♭ C B♭ G
      [[0, 9, 0.6], [6, 8, 0.15], [8, 7, 0.3], [12, 6, 0.45]],                           //     E♭ D C B♭
      [[0, 4, 0.3], [3, 6, 0.15], [6, 7, 0.3], [10, 9, 0.15], [12, 7, 0.45]],            //     G B♭ C E♭ C
      [[0, 4, 0.75], [8, 2, 0.3], [12, 3, 0.3], [14, 4, 0.15]],                          //     G … E♭ F G
      [[0, 7, 0.3], [3, 5, 0.15], [6, 7, 0.3], [10, 9, 0.15], [12, 7, 0.45]],            // Fm: C A♭ C E♭ C
      [[0, 10, 0.6], [6, 9, 0.15], [8, 7, 0.3], [12, 5, 0.45]],                          //     F E♭ C A♭
      [[0, 8, 0.3], [3, 6, 0.15], [6, 8, 0.3], [10, 10, 0.15], [12, 8, 0.45]],           // Gm: D B♭ D F D
      [[0, 4, 0.6], [6, 6, 0.15], [8, 8, 0.3], [12, 6, 0.3], [14, 8, 0.15]],             //     G B♭ D B♭ D
    ],
  };

  function itis(bars, add) {
    const drums = [], bass = [], stabs = [], piano = [];
    // add() drops notes past the end; these give the ones it kept a length.
    const withLen = (list, b, st, id, d) => {
      const n = list.length;
      add(list, b, st, id);
      if (list.length > n) list[n].d = d;
    };
    for (let b = 0; b < bars; b++) {
      const i = b % ITIS.chords.length, last = i === ITIS.chords.length - 1;
      const kicks = ITIS.kicks[b % 2];
      for (const st of last ? [0, 8] : kicks) add(drums, b, st, 'kick');
      for (const st of [4, 12]) { add(drums, b, st, 'snare'); add(drums, b, st, 'clap'); }
      for (const st of last ? [0, 2, 4, 6, 8] : [0, 2, 4, 6, 8, 10, 12, 14]) add(drums, b, st, 'hat');
      if (b % 2 === 1 && !last) add(drums, b, 14, 'ohat');
      if (last) for (const st of [10, 11, 13, 14, 15]) add(drums, b, st, 'tom');      // fill into the loop
      for (const st of last ? [0, 8] : kicks) withLen(bass, b, st, `sbass${ITIS.roots[i]}`, 0.22);
      for (const st of ITIS.stabs[b % 2]) for (const n of ITIS.chords[i]) withLen(stabs, b, st, ladder('lead', n), 0.12);
      for (const [st, n, d] of ITIS.piano[i]) withLen(piano, b, st, ladder('piano', n), d);
    }
    return {
      inst: { melody: 'piano', bass: 'sbass' },
      layers: [
        { name: 'Drums', events: drums },
        { name: 'Synth Bass', events: bass },
        { name: 'Stabs', events: stabs },
        { name: 'Piano', events: piano },
      ],
    };
  }

  // ---- Norteño (80s conjunto style): an original polka "oom-pah" in E♭ major ----
  // E♭ major uses the same notes as C minor, so it fits the keys. Notes here are steps on the scale
  // ladder: 0 = C4, 1 = D4, 2 = E♭4 … 7 = C5, 9 = E♭5 … 13 = B♭5; negative numbers go down to C3 (-7).
  // Bass alternates root/fifth on the beats, the bajo sexto (Pluck) strums on the off-beats, and the
  // accordion plays runs harmonized a third below, the classic two-row-button-accordion sound.
  const NORTENO = {
    chords: ['Eb', 'Eb', 'Ab', 'Ab', 'Bb', 'Bb', 'Eb', 'Eb'],          // I I IV IV V V I I
    bass: { Eb: [2, 6], Ab: [5, 2], Bb: [6, 3] },                       // [root, fifth] bass key degrees
    strum: { Eb: [-5, -3, -1], Ab: [-2, 0, 2], Bb: [-1, 1, 3] },         // E♭3 G3 B♭3 · A♭3 C4 E♭4 · B♭3 D4 F4
    accordion: [                                                         // [16th step, ladder note] per bar
      [[0, 9], [2, 11], [4, 9], [6, 11], [8, 13], [12, 11], [14, 9]],
      [[0, 8], [2, 9], [4, 11], [8, 9], [10, 6], [12, 4], [14, 6]],
      [[0, 12], [2, 11], [4, 12], [6, 9], [8, 7], [10, 9], [12, 12]],
      [[0, 11], [4, 12], [6, 11], [8, 9], [12, 7], [14, 9]],
      [[0, 10], [2, 8], [4, 10], [6, 13], [8, 12], [10, 10], [12, 8]],
      [[0, 10], [1, 11], [2, 12], [3, 13], [4, 12], [6, 10], [8, 8], [12, 6], [14, 8]],
      [[0, 9], [2, 11], [4, 13], [6, 11], [8, 9], [10, 8], [12, 9]],
      [[0, 9], [4, 9], [8, 6], [10, 8], [12, 9], [14, 11]],
    ],
  };
  // Ladder note → melody sound id for an instrument (degree 0–6 plus octave -1/0/+1).
  const ladder = (inst, n) => {
    const oct = Math.floor(n / 7), deg = n - oct * 7;
    return `${inst}${deg}${oct ? `o${oct}` : ''}`;
  };

  function norteno(bars, add) {
    const drums = [], bass = [], sexto = [], accordion = [];
    for (let b = 0; b < bars; b++) {
      const i = b % NORTENO.chords.length, ch = NORTENO.chords[i];
      add(drums, b, 0, 'kick'); add(drums, b, 8, 'kick');                 // oom … oom
      add(drums, b, 4, 'snare'); add(drums, b, 12, 'snare');              // … pah … pah
      for (const st of [2, 6, 10, 14]) add(drums, b, st, 'hat');
      const [root, fifth] = NORTENO.bass[ch];
      add(bass, b, 0, `pbass${root}`); add(bass, b, 8, `pbass${fifth}`);
      for (const st of [4, 12]) for (const n of NORTENO.strum[ch]) add(sexto, b, st, ladder('pluck', n));
      for (const [st, n] of NORTENO.accordion[i]) {
        add(accordion, b, st, ladder('accordion', n));
        add(accordion, b, st, ladder('accordion', n - 2));               // harmony a third below
      }
    }
    return {
      inst: { melody: 'accordion', bass: 'pbass' },
      layers: [
        { name: 'Drums', events: drums },
        { name: 'Bass', events: bass },
        { name: 'Bajo sexto', events: sexto },
        { name: 'Accordion', events: accordion },
      ],
    };
  }

  // ---- Ramonayba: an original old-school norteño ranchera in 3/4 (vals), E♭ major ----
  // The oom-pa-pa of the conjunto waltz: bass on beat 1 (root, then fifth the next bar), bajo sexto
  // strums and a light snare on beats 2 and 3, and a two-row accordion singing long held notes in
  // thirds, with quick runs (adornos) to connect the phrases. Steps 0–11 per bar (beats at 0, 4, 8);
  // notes are [step, ladder note, seconds held] with the same ladder as the polka above.
  const RAMON = {
    chords: ['Eb', 'Eb', 'Eb', 'Bb', 'Bb', 'Bb', 'Bb', 'Eb', 'Eb', 'Eb', 'Ab', 'Ab', 'Eb', 'Bb', 'Eb', 'Eb'],
    // A singing line that moves on every beat: arpeggios and turns around the chord tones, eighth-note
    // pickups, a held note at the end of each phrase, and runs that carry one phrase into the next.
    accordion: [
      [[0, 9, 0.35], [4, 11, 0.35], [8, 13, 0.35]],                                   // Eb: E♭ G B♭
      [[0, 12, 0.2], [2, 11, 0.2], [4, 10, 0.2], [6, 11, 0.2], [8, 9, 0.35]],         //     A♭ G F G E♭
      [[0, 11, 0.35], [4, 9, 0.2], [6, 11, 0.2], [8, 13, 0.2], [10, 11, 0.2]],        //     G E♭ G B♭ G
      [[0, 10, 0.75], [8, 8, 0.2], [10, 10, 0.2]],                                    // Bb: F … D F
      [[0, 12, 0.35], [4, 10, 0.2], [6, 12, 0.2], [8, 13, 0.35]],                     //     A♭ F A♭ B♭
      [[0, 12, 0.2], [2, 11, 0.2], [4, 10, 0.2], [6, 8, 0.2], [8, 10, 0.35]],         //     A♭ G F D F
      [[0, 8, 0.35], [4, 6, 0.2], [6, 8, 0.2], [8, 10, 0.2], [10, 12, 0.2]],          //     D B♭ D F A♭
      [[0, 11, 0.6], [6, 10, 0.1], [7, 9, 0.1], [8, 8, 0.1], [9, 9, 0.1], [10, 10, 0.1], [11, 12, 0.1]], // Eb: G, run
      [[0, 13, 0.35], [4, 11, 0.2], [6, 13, 0.2], [8, 11, 0.35]],                     //     B♭ G B♭ G
      [[0, 9, 0.2], [2, 11, 0.2], [4, 13, 0.2], [6, 12, 0.2], [8, 11, 0.2], [10, 12, 0.2]], //  E♭ G B♭ A♭ G A♭
      [[0, 12, 0.5], [6, 11, 0.15], [8, 9, 0.2], [10, 7, 0.2]],                       // Ab: A♭ G E♭ C
      [[0, 9, 0.35], [4, 12, 0.35], [8, 11, 0.2], [10, 10, 0.2]],                     //     E♭ A♭ G F
      [[0, 11, 0.35], [4, 9, 0.2], [6, 10, 0.2], [8, 11, 0.2], [10, 13, 0.2]],        // Eb: G E♭ F G B♭
      [[0, 12, 0.2], [2, 11, 0.2], [4, 10, 0.35], [8, 8, 0.2], [10, 6, 0.2]],         // Bb: A♭ G F D B♭
      [[0, 9, 0.75], [8, 11, 0.2], [10, 9, 0.2]],                                     // Eb: E♭ … G E♭
      [[0, 7, 0.35], [4, 4, 0.1], [5, 6, 0.1], [6, 7, 0.1], [7, 8, 0.1], [8, 9, 0.1], [9, 7, 0.1], [10, 6, 0.1], [11, 8, 0.1]], // run back to the top
    ],
  };

  function ramonayba(bars, add) {
    const drums = [], bass = [], sexto = [], accordion = [];
    const withLen = (list, b, st, id, dur) => {
      const n = list.length;
      add(list, b, st, id);
      if (list.length > n) list[n].d = dur;
    };
    for (let b = 0; b < bars; b++) {
      const i = b % RAMON.chords.length, ch = RAMON.chords[i], last = i === RAMON.chords.length - 1;
      add(drums, b, 0, 'kick');                                          // oom
      for (const st of last ? [4, 6, 8, 9, 10, 11] : [4, 8]) add(drums, b, st, 'snare');   // pa pa (a roll into the loop)
      if (!last) for (const st of [4, 8]) add(drums, b, st, 'hat');
      const [root, fifth] = NORTENO.bass[ch];
      withLen(bass, b, 0, `pbass${b % 2 ? fifth : root}`, 0.35);
      for (const st of [4, 8]) for (const n of NORTENO.strum[ch]) withLen(sexto, b, st, ladder('pluck', n), 0.15);
      for (const [st, n, dur] of RAMON.accordion[i]) {
        withLen(accordion, b, st, ladder('accordion', n), dur);
        if (dur > 0.1) withLen(accordion, b, st, ladder('accordion', n - 2), dur);   // a third below (runs stay single)
      }
    }
    return {
      inst: { melody: 'accordion', bass: 'pbass' },
      layers: [                                    // the accordion leads; the band sits under it
        { name: 'Drums', events: drums, vol: 0.85 },
        { name: 'Bass', events: bass, vol: 0.9 },
        { name: 'Bajo sexto', events: sexto, vol: 0.75 },
        { name: 'Accordion', events: accordion, vol: 1.15 },
      ],
    };
  }

  // How many of the app's 4-beat bars a short starter fills (its loop length).
  const loopBars = key => {
    const p = STYLES[key];
    return p.bars ? p.bars * (p.beats || 4) / 4 : 0;
  };

  // Build { bpm, layers: [{ name, events }], inst? } filling `duration` seconds.
  function make(key, duration) {
    const p = STYLES[key];
    const beats = p.beats || 4;                                            // beats per bar (3 for a waltz)
    if (p.bars) duration = Math.min(duration, p.bars * (60 / p.bpm) * beats);   // a short sample
    if (p.build) {
      const bar = 60 / p.bpm * beats, step = bar / (beats * 4);
      const add = (list, b, st, s) => {
        const t = b * bar + st * step;
        if (t < duration) list.push({ t: Math.round(t * 1000) / 1000, s });
      };
      const out = p.build(Math.ceil(duration / bar), add);
      out.layers.forEach(l => l.events.sort((a, b) => a.t - b.t));
      return { bpm: p.bpm, ...out };
    }
    const step = 60 / p.bpm / 4, bar = step * 16;
    const drums = [], bass = [], keys = [];
    const at = (b, st) => {
      let t = b * bar + st * step;
      if (p.swing16 && Number.isInteger(st) && st % 2 === 1) t += p.swing16 * step;
      if (p.swing8 && Number.isInteger(st) && st % 4 === 2) t += p.swing8 * 2 * step;
      return t;
    };
    const add = (list, t, s) => { if (t < duration) list.push({ t: Math.round(t * 1000) / 1000, s }); };

    for (let b = 0; b * bar < duration; b++) {
      for (const [s, steps] of Object.entries(p.drums[b % p.drums.length]))
        for (const st of steps) add(drums, at(b, st), s);

      const root = p.bass.roots[b % p.bass.roots.length];
      for (const st of p.bass.steps[b % p.bass.steps.length]) add(bass, at(b, st), `bass${root}`);

      const chord = p.keys.chords[b % p.keys.chords.length];
      if (p.keys.arp) p.keys.arp.forEach((st, i) => add(keys, at(b, st), `piano${chord[i % chord.length]}`));
      else for (const st of p.keys.steps) for (const n of chord) add(keys, at(b, st), `piano${n}`);
    }
    const sort = list => list.sort((a, b) => a.t - b.t);
    return {
      bpm: p.bpm,
      layers: [
        { name: 'Drums', events: sort(drums) },
        { name: '808 Bass', events: sort(bass) },
        { name: 'Keys', events: sort(keys) },
      ],
    };
  }

  return { STYLES, make, loopBars };
})();
