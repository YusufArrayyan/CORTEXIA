import { Link } from 'react-router-dom';
import { BookOpen, Eye, Gamepad2, Mic } from 'lucide-react';
import { useAuth } from '../components/Auth';

const activities = [
  {
    id: 'eye',
    tag: 'LATIHAN MATA',
    title: 'Eye Tracking',
    desc: 'Latihan fokus dan mengikuti kata.',
    image: 'eye',
    icon: Eye,
    to: '/reading?mode=gaze',
    button: 'Latihan mata',
    color: 'blue',
  },
  {
    id: 'speech',
    tag: 'LATIHAN SUARA',
    title: 'Pelafalan Kata',
    desc: 'Latih bunyi dan pelafalan kata.',
    image: 'speech',
    icon: Mic,
    to: '/pronunciation',
    button: 'Mulai latihan',
    color: 'yellow',
  },
  {
    id: 'reading',
    tag: 'MEMBACA',
    title: 'Reading Assessment',
    desc: 'Berlatih membaca dengan suara dan pandangan.',
    image: 'reading',
    icon: BookOpen,
    to: '/reading',
    button: 'Mulai membaca',
    color: 'orange',
  },
];

export default function Home() {
  const { user } = useAuth();

  return (
    <div className="home-page content-width">
      <div className="welcome-row">
        <span data-testid="greeting">
          Hai, {user ? user.name.split(' ')[0] : 'Sahabat CORTI'}!
        </span>
      </div>
      <section className="home-intro">
        <h1 data-testid="home-title">Mau coba apa hari ini?</h1>
        <p data-testid="home-description">
          Pilih latihan yang ingin kamu mulai.
        </p>
      </section>
      <section className="activity-grid" aria-label="Pilihan aktivitas">
        {activities.map(activity => (
          <article
            key={activity.id}
            className={`activity-card ${activity.color}`}
            data-testid={`activity-${activity.id}`}
          >
            <div className="activity-top">
              <span className="activity-tag">
                <activity.icon size={16} aria-hidden="true" />
                {activity.tag}
              </span>
            </div>
            <div className="activity-art">
              <img
                src={`${process.env.PUBLIC_URL}/assets/${activity.image}.png`}
                alt=""
              />
            </div>
            <div className="activity-copy">
              <h2 data-testid={`activity-title-${activity.id}`}>
                {activity.title}
              </h2>
              <p>{activity.desc}</p>
            </div>
            <Link
              className={`activity-cta ${activity.color}`}
              to={activity.to}
              data-testid={`start-${activity.id}`}
            >
              {activity.button}
            </Link>
          </article>
        ))}
      </section>
      <section className="corti-note">
        <div className="corti-message">
          <img src={`${process.env.PUBLIC_URL}/assets/corti.png`} alt="" />
          <div>
            <strong data-testid="corti-note-title">
              Belajar dengan langkahmu sendiri.
            </strong>
            <p data-testid="corti-note-description">
              Latihan dan perkembangan tersimpan di akunmu.
            </p>
          </div>
        </div>
        <Link className="game-preview" to="/games" data-testid="home-games-link">
          <div>
            <Gamepad2 size={21} aria-hidden="true" />
            <strong>Game Center</strong>
          </div>
          <span className="game-preview-action">Lihat permainan</span>
        </Link>
      </section>
    </div>
  );
}
