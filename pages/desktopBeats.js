import Head from 'next/head';
import BackLink from '../comps/backLink';

// DesktopBeats: a 30-second layered beat maker (Web Audio synth, no samples). It is a plain
// HTML/JS app kept in fzcode (src/desktop-beats) and copied into public/desktop-beats by that
// folder's publish-to-site.sh, then shown here in an iframe, the same way as Chongie.

const APP = '/desktop-beats/index.html';

const KEYS = [
  ['Drums', 'A S D F G H', 'kick, snare, clap, hats, tom'],
  ['Bass', 'Z X C V B N M', '808, synth, pluck or sub (Shift+Tab swaps)'],
  ['Melody', 'Q W E R T Y U I', 'piano, synth lead, accordion, organ, pluck, strings (Tab or 1–6); hold for long notes'],
  ['Record / play', 'Enter / Space', 'Esc stops, Home goes back to the start'],
  ['Loop', 'L', 'select some bars first; recording adds a layer each pass'],
  ['Tap tempo', 'K', 'tap at your speed to set the BPM; ☰ Menu → Fit lines up what you played'],
  ['Zoom', '⌘ + scroll, = and −', 'or pinch on a phone'],
];

const card = {
  background: '#1d2029',
  color: '#e6e8ef',
  borderRadius: 12,
  padding: '1.1rem 1.4rem',
  marginBottom: '1.25rem',
};

export default function DesktopBeatsPage() {
  return (
    <div className="container-fluid py-3" style={{ maxWidth: 1500 }}>
      <Head>
        <title>DesktopBeats</title>
        <meta name="description" content="Make a beat on your keyboard: layered drums, bass and melody on a 30-second timeline, right in the browser." />
      </Head>

      <BackLink />

      <div className="d-flex flex-wrap align-items-end justify-content-between" style={{ gap: '0.75rem', marginBottom: '0.75rem' }}>
        <div>
          <h1 style={{ fontWeight: 'bold', marginBottom: '0.25rem' }}>DesktopBeats</h1>
          <p className="lead mb-0">
            Make a beat on your keyboard: stack drums, bass and melody layers on a 30-second timeline,
            loop a few bars, then export a WAV.
          </p>
        </div>
        <a className="btn btn-primary" href={APP} target="_blank" rel="noreferrer" style={{ whiteSpace: 'nowrap' }}>
          Open full screen &#8599;
        </a>
      </div>

      <p className="d-block d-md-none" style={{ color: '#b04040', fontWeight: 'bold' }}>
        On a phone? Use &ldquo;Open full screen&rdquo;: it has touch pads, and you pinch the timeline to zoom.
      </p>

      {/* The app is its own page (with its own keyboard handling and audio), so it runs in an
          iframe: leaving this page stops it cleanly. Tall enough for the timeline and the pads;
          it scrolls inside for the rest. */}
      <iframe
        src={APP}
        title="DesktopBeats"
        allow="autoplay; fullscreen"
        style={{
          display: 'block',
          width: '100%',
          height: 'calc(100vh - 150px)',
          minHeight: 640,
          border: '1px solid #333847',
          borderRadius: 10,
          background: '#14161c',
          marginBottom: '0.5rem',
        }}
      />
      <p className="text-muted text-center" style={{ fontSize: '0.9rem' }}>
        Click inside the app once so the keys go to it. New here? Open <strong>☰ Menu → 📖 Tutorial</strong> in
        the app for a step-by-step guide. Your beat autosaves in this browser; use Download to keep a copy.
      </p>

      <div style={card}>
        <h2 style={{ fontSize: '1.3rem' }}>Keys</h2>
        <table className="table table-sm table-dark mb-0" style={{ background: 'transparent' }}>
          <tbody>
            {KEYS.map(([what, keys, note]) => (
              <tr key={what}><td>{what}</td><td><strong>{keys}</strong></td><td className="text-muted">{note}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-muted" style={{ fontSize: '0.85rem' }}>
        Every sound is synthesized in your browser with the Web Audio API, no samples. Code and sounds by
        Fernando Zamora.
      </p>
    </div>
  );
}
