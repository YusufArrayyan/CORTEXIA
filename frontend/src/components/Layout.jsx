import { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Eye,
  Gamepad2,
  LayoutDashboard,
  LibraryBig,
  LogOut,
  Menu,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { useAuth } from './Auth';
import { Action } from './Common';

const TEACHER_ROUTES = [
  '/',
  '/teacher',
  '/progress',
  '/classes',
  '/materials',
  '/games',
  '/reading',
  '/pronunciation',
  '/results',
];

export const Layout = ({ children }) => {
  const { user, login, logout } = useAuth();
  const [menu, setMenu] = useState(false);
  const [activities, setActivities] = useState(true);
  const location = useLocation();
  const isTeacher = user?.role === 'teacher';
  const teacherRoute =
    isTeacher &&
    TEACHER_ROUTES.some(
      prefix =>
        location.pathname === prefix ||
        location.pathname.startsWith(`${prefix}/`)
    );

  if (teacherRoute) {
    return (
      <div className="app-shell teacher-app">
        <aside className={menu ? 'teacher-sidebar open' : 'teacher-sidebar'}>
          <Link to="/teacher" className="sidebar-brand">
            <img
              src={`${process.env.PUBLIC_URL}/assets/logo.png`}
              alt="CORTEXIA"
            />
          </Link>
          <nav className="teacher-nav" aria-label="Navigasi dashboard guru">
            <button
              className="teacher-nav-parent"
              type="button"
              onClick={() => setActivities(prev => !prev)}
              aria-expanded={activities}
            >
              <span>
                <LayoutDashboard size={18} />
                Pusat Aktivitas
              </span>
              {activities ? (
                <ChevronDown size={16} />
              ) : (
                <ChevronRight size={16} />
              )}
            </button>
            {activities && (
              <div className="teacher-submenu">
                <NavLink to="/games">
                  <Gamepad2 size={16} />
                  Game Center
                </NavLink>
                <NavLink to="/">
                  <Eye size={16} />
                  Kalibrasi
                </NavLink>
              </div>
            )}
            <NavLink
              to="/classes"
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              <UserRound size={18} />
              Kelas dan siswa
            </NavLink>
            <NavLink
              to="/materials"
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              <LibraryBig size={18} />
              Materi Bacaan
            </NavLink>
            <NavLink
              to="/progress"
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              <BookOpen size={18} />
              Analitik Pembelajaran
            </NavLink>
          </nav>
          <div className="sidebar-profile">
            <span className="sidebar-avatar">
              <UserRound size={18} />
            </span>
            <div>
              <strong>{user.name.split(' ')[0]}</strong>
              <small>Guru</small>
            </div>
            <button
              className="icon-button"
              onClick={logout}
              title="Keluar"
              data-testid="logout-button"
            >
              <LogOut size={17} />
            </button>
          </div>
        </aside>
        <button
          className="icon-button mobile-menu teacher-mobile-menu"
          onClick={() => setMenu(prev => !prev)}
          aria-label="Buka navigasi"
        >
          {menu ? <X /> : <Menu />}
        </button>
        <main className="teacher-main">{children}</main>
      </div>
    );
  }

  return (
    <div
      className={
        location.pathname.startsWith('/results/')
          ? 'app-shell assessment-shell'
          : 'app-shell'
      }
    >
      <header className="site-header">
        <Link to="/" data-testid="brand-link" className="brand">
          <img
            src={`${process.env.PUBLIC_URL}/assets/logo.png`}
            alt="CORTEXIA · Teman Baca Seru"
          />
        </Link>
        <nav
          className={menu ? 'navigation open' : 'navigation'}
          aria-label="Navigasi utama"
        >
          <NavLink
            to="/"
            end
            data-testid="nav-features"
            onClick={() => setMenu(false)}
          >
            Pilih Fitur
          </NavLink>
          <NavLink
            to="/games"
            data-testid="nav-games"
            onClick={() => setMenu(false)}
          >
            Game Center
          </NavLink>
          {user && (
            <NavLink
              to="/classes"
              data-testid="nav-classes"
              onClick={() => setMenu(false)}
            >
              Kelas
            </NavLink>
          )}
          <NavLink
            to="/progress"
            data-testid="nav-progress"
            onClick={() => setMenu(false)}
          >
            {isTeacher ? 'Perkembangan siswa' : 'Perkembanganku'}
          </NavLink>
        </nav>
        <div className="header-actions">
          <span className="student-label" data-testid="student-space-label">
            <BookOpen size={19} aria-hidden="true" />
            <span>{isTeacher ? 'Ruang Guru' : 'Ruang Murid'}</span>
          </span>
          {user ? (
            <>
              <span className="user-name" data-testid="user-name">
                <UserRound size={17} />
                {user.name.split(' ')[0]}
              </span>
              <button
                className="icon-button"
                onClick={logout}
                title="Keluar"
                data-testid="logout-button"
              >
                <LogOut size={18} />
              </button>
            </>
          ) : (
            <Action data-testid="login-button" kind="small" onClick={login}>
              Yuk, Mulai!
            </Action>
          )}
          <button
            className="icon-button mobile-menu"
            data-testid="mobile-menu"
            aria-label="Buka navigasi"
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main>{children}</main>
      <footer className="site-footer">
        <div>
          <img src={`${process.env.PUBLIC_URL}/assets/corti.png`} alt="" />
          <span>
            CORTEXIA <span className="footer-muted">· Teman Baca Seru</span>
          </span>
        </div>
        <span className="footer-privacy">
          <ShieldCheck size={14} /> Profil belajar, bukan diagnosis.
        </span>
      </footer>
    </div>
  );
};
