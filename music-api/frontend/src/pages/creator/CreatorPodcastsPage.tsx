import CreatorNav from '../../components/creator/CreatorNav'

function CreatorPodcastsPage() {
  return (
    <>
      <header className="topbar">
        <div>
          <p className="eyebrow">
            SALEMX CREATOR
          </p>
          <h2>Podcast Analytics</h2>
        </div>
      </header>

      <CreatorNav />

      <section className="section">
        <section className="content-panel">
          <p>Episode performance, listening and completion analytics will appear here.</p>
        </section>
      </section>
    </>
  )
}

export default CreatorPodcastsPage
