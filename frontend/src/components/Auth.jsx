import { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from './ui/dialog';
import { api, message } from '../lib/api';
import { Action } from './Common';

const AuthContext = createContext();
export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [open, setOpen] = useState(false);
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (sessionStorage.getItem('cortexia-token')) {
      api.get('/auth/me')
        .then(response => setUser(response.data))
        .catch(() => sessionStorage.removeItem('cortexia-token'))
        .finally(() => setReady(true));
    } else {
      setReady(true);
    }
  }, []);

  const refreshUser = async () => {
    const response = await api.get('/auth/me');
    setUser(response.data);
    return response.data;
  };

  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const data = Object.fromEntries(new FormData(event.target));
    try {
      const endpoint = `/auth/${register ? 'register' : 'login'}`;
      const response = await api.post(endpoint, data);
      sessionStorage.setItem('cortexia-token', response.data.token);
      setUser(response.data.user);
      setOpen(false);
      navigate(response.data.user.role === 'teacher' ? '/teacher' : '/progress');
    } catch (requestError) {
      setError(message(requestError));
    } finally {
      setBusy(false);
    }
  };

  const login = () => {
    setError('');
    setRegister(false);
    setOpen(true);
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      sessionStorage.removeItem('cortexia-token');
      setUser(null);
      navigate('/');
    }
  };

  return (
    <AuthContext.Provider value={{ user, ready, refreshUser, login, logout }}>
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="auth-dialog" data-testid="auth-modal">
          <img
            src={`${process.env.PUBLIC_URL}/assets/logo.png`}
            alt="CORTEXIA"
            className="auth-logo"
          />
          <DialogTitle>
            {register ? 'Buat akun CORTEXIA' : 'Masuk ke akunmu'}
          </DialogTitle>
          <DialogDescription>
            {register
              ? 'Guru dan siswa memiliki akun masing-masing.'
              : 'Masuk dengan email dan kata sandi akunmu.'}
          </DialogDescription>
          <form onSubmit={submit} className="form-stack">
            {register && (
              <>
                <label>
                  Nama
                  <input
                    data-testid="register-name"
                    name="name"
                    required
                    minLength={2}
                    maxLength={80}
                    autoComplete="name"
                    placeholder="Nama lengkap"
                  />
                </label>
                <label>
                  Jenis akun
                  <select name="role" data-testid="register-role">
                    <option value="teacher">Guru</option>
                    <option value="student">Siswa</option>
                  </select>
                </label>
              </>
            )}
            <label>
              Email
              <input
                data-testid="auth-email"
                type="email"
                name="email"
                required
                autoComplete="email"
                placeholder="nama@email.com"
              />
            </label>
            <label>
              Kata sandi
              <input
                data-testid="auth-password"
                type="password"
                name="password"
                minLength={8}
                maxLength={72}
                required
                autoComplete={register ? 'new-password' : 'current-password'}
                placeholder="Minimal 8 karakter"
              />
            </label>
            {error && <p role="alert" className="error" data-testid="auth-error">{error}</p>}
            <Action data-testid="auth-submit" busy={busy} type="submit">
              {register ? 'Buat akun' : 'Masuk'}
            </Action>
          </form>
          <button
            className="text-button"
            data-testid="auth-switch"
            onClick={() => {
              setRegister(value => !value);
              setError('');
            }}
          >
            {register ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar'}
          </button>
        </DialogContent>
      </Dialog>
    </AuthContext.Provider>
  );
};

export const RequireAuth = ({ children }) => {
  const { user, login, ready } = useAuth();
  if (!ready) return null;
  return user ? children : (
    <section className="auth-gate">
      <img src={`${process.env.PUBLIC_URL}/assets/corti.png`} alt="CORTI" />
      <h1 data-testid="signin-title">Petualanganmu menanti!</h1>
      <p data-testid="signin-description">
        Masuk untuk menyimpan sesi dan perkembangan belajarmu.
      </p>
      <Action data-testid="open-login" onClick={login}>
        <LogIn size={18} />
        Masuk atau buat akun
      </Action>
    </section>
  );
};

export const RequireTeacher = ({ children }) => {
  const { user, ready } = useAuth();
  if (!ready) return null;
  return user?.role === 'teacher' ? children : <Navigate to="/progress" replace />;
};
