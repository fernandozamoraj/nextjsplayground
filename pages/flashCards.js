import Head from 'next/head';
import BackLink from '../comps/backLink';

// Flash Cards: a plain HTML/JS app in public/flash-cards, shown in an iframe like DesktopBeats,
// so its keys and speech stop cleanly when you leave the page.

const APP = '/flash-cards/index.html';

export default function FlashCardsPage() {
  return (
    <div className="container py-3" style={{ maxWidth: 900 }}>
      <Head>
        <title>Flash Cards</title>
        <meta name="description" content="Picture flash cards for fruits and shapes, with spoken words." />
      </Head>

      <BackLink />

      <div className="d-flex flex-wrap align-items-end justify-content-between mb-2" style={{ gap: '0.75rem' }}>
        <div>
          <h1 style={{ fontWeight: 'bold', marginBottom: '0.25rem' }}>Flash Cards</h1>
          <p className="lead mb-0">Learn fruits and shapes: flip the card for the word, or hear it said.</p>
        </div>
        <a className="btn btn-primary" href={APP} target="_blank" rel="noreferrer">
          Open full screen &#8599;
        </a>
      </div>

      <iframe
        src={APP}
        title="Flash Cards"
        style={{ display: 'block', width: '100%', height: 720, border: '1px solid #ddd', borderRadius: 10 }}
      />
    </div>
  );
}
