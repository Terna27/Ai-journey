import CreatorNav from '../../components/creator/CreatorNav'

function CreatorLivePage() {
  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">
            SALEMX CREATOR
          </p>
          <h2>Live Analytics</h2>
        </div>
      </header>

      <CreatorNav />

      <section className="section">
        <section className="content-panel">
          <p>Broadcast performance and listener analytics will appear here.</p>
        </section>
      </section>
    </>
  )
}

export default CreatorLivePage
