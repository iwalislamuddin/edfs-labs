import { zones } from '../catalog'
import { lang, t } from '../i18n'
import { RoomIcon } from './roomIcons'
import './footer.css'

export default function Lobby() {
  return (
    <div className="lobby wrap">
      <header className="hero">
        <div className="brand">
          <span className="brand-mark">EDFS</span> Labs
        </div>
        <h1>{t('Laboratorium virtual untuk dasar-dasar teknik sipil', 'A virtual lab for the fundamentals of civil engineering')}</h1>
        <p>
          {t(
            'Pegang parameternya, ubah, lalu amati responsnya secara langsung lewat grafik dan angka. Tempat belajar yang menyenangkan bagi mahasiswa, dan alat peraga yang praktis bagi dosen.',
            'Grab a parameter, tweak it, and watch the response unfold live in graphs and numbers. A hands-on place for students to learn, and a practical teaching aid for lecturers.',
          )}
        </p>
      </header>

      {zones.map((z) => (
        <section key={z.id} className="zone" style={{ '--zone': z.color } as React.CSSProperties}>
          <div className="zone-head">
            <span className="zone-dot" />
            <h2>Zone {z.name}</h2>
            <span className="zone-tag">{z.tagline}</span>
          </div>
          <div className="rooms">
            {z.rooms.map((r) =>
              r.state === 'live' ? (
                <a key={r.slug} className="room-card live" href={`#/${r.slug}`}>
                  <span className="room-ico"><RoomIcon slug={r.slug} /></span>
                  <h3>Room {r.name}</h3>
                </a>
              ) : (
                <div key={r.slug} className="room-card" aria-disabled>
                  <span className="room-ico"><RoomIcon slug={r.slug} /></span>
                  <span className="room-state soon">{t('Segera', 'Soon')}</span>
                  <h3>Room {r.name}</h3>
                </div>
              ),
            )}
          </div>
        </section>
      ))}
      <footer className="foot powered">
        <a href={lang === 'en' ? 'https://edifisia.com/en' : 'https://edifisia.com'} target="_blank" rel="noopener">
          <span>Powered by</span>
          <img src="/edifisia-logo.png" alt="Edifisia" width="1080" height="873" />
        </a>
      </footer>
    </div>
  )
}
