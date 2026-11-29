import { useCallback, useEffect, useState } from 'react';
import { Copy, Plus, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { Action, Empty, Loading, PageHeading } from '../components/Common';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '../components/ui/dialog';
import { useAuth } from '../components/Auth';
import { api, message, dateLabel } from '../lib/api';

export default function Classes() {
  const { user } = useAuth();
  const isTeacher = user?.role === 'teacher';
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [inviteCode, setInviteCode] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get('/classes');
      setClasses(response.data);
      setError('');
    } catch (requestError) {
      setError(message(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const createClass = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      const values = Object.fromEntries(new FormData(event.target));
      const response = await api.post('/classes', {
        name: values.name,
        grade: values.grade ? Number(values.grade) : null,
      });
      setClasses(current => [response.data, ...current]);
      setCreating(false);
      toast.success('Kelas berhasil dibuat. Bagikan kode undangan kepada siswa.');
    } catch (requestError) {
      toast.error(message(requestError));
    } finally {
      setBusy(false);
    }
  };

  const joinClass = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.post('/classes/join', { invite_code: inviteCode });
      setInviteCode('');
      await load();
      toast.success('Berhasil bergabung ke kelas.');
    } catch (requestError) {
      toast.error(message(requestError));
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async code => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success('Kode undangan disalin.');
    } catch {
      toast.error('Kode tidak dapat disalin. Silakan salin secara manual.');
    }
  };

  const removeMember = async () => {
    setBusy(true);
    try {
      await api.delete(`/classes/${removing.classId}/members/${removing.id}`);
      setRemoving(null);
      await load();
      toast.success('Siswa dikeluarkan dari kelas.');
    } catch (requestError) {
      toast.error(message(requestError));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div className="page class-page">
      <PageHeading
        eyebrow={isTeacher ? 'RUANG GURU' : 'RUANG BELAJAR'}
        title={isTeacher ? 'Kelas dan siswa' : 'Kelas saya'}
        description={isTeacher
          ? 'Buat kelas, bagikan kode undangan, dan pantau aktivitas siswa yang bergabung.'
          : 'Gabung ke kelas dengan kode undangan dari guru.'}
      >
        {isTeacher && (
          <Action onClick={() => setCreating(true)}>
            <Plus size={18} />
            Buat kelas
          </Action>
        )}
      </PageHeading>

      {error && <p className="error" role="alert">{error}</p>}

      {!isTeacher && (
        <section className="panel class-join">
          <div>
            <h2>Gabung ke kelas</h2>
            <p>Masukkan kode yang diberikan oleh guru untuk menghubungkan akunmu.</p>
          </div>
          <form onSubmit={joinClass} className="class-join-form">
            <label htmlFor="class-invite-code">Kode undangan</label>
            <div className="button-row">
              <input
                id="class-invite-code"
                data-testid="class-invite-code"
                className="field invite-code-input"
                value={inviteCode}
                onChange={event => setInviteCode(event.target.value.toUpperCase())}
                autoComplete="off"
                minLength={6}
                maxLength={12}
                required
                placeholder="Contoh: A7K4P9Q2"
              />
              <Action data-testid="join-class" busy={busy} type="submit">Gabung</Action>
            </div>
          </form>
        </section>
      )}

      {classes.length === 0 ? (
        <Empty
          icon={Users}
          title={isTeacher ? 'Buat kelas pertama' : 'Belum bergabung ke kelas'}
        >
          {isTeacher
            ? 'Buat kelas untuk mendapatkan kode undangan yang dapat dibagikan.'
            : 'Setelah bergabung, kelas dan perkembangan belajarmu akan tampil di sini.'}
        </Empty>
      ) : (
        <div className="class-list">
          {classes.map(classroom => (
            <article className="panel class-card" key={classroom.id} data-testid={`class-${classroom.id}`}>
              <div className="class-card-heading">
                <div>
                  <span className="badge complete">Kelas aktif</span>
                  <h2>{isTeacher ? classroom.name : classroom.class_name}</h2>
                  <p>
                    {isTeacher
                      ? `${classroom.student_count} siswa bergabung`
                      : `Guru: ${classroom.teacher_name}`}
                    {classroom.grade ? ` · Kelas ${classroom.grade}` : ''}
                  </p>
                </div>
                {isTeacher && <Users size={24} aria-hidden="true" />}
              </div>

              {isTeacher ? (
                <>
                  <div className="class-invite">
                    <div>
                      <span>Kode undangan</span>
                      <strong data-testid={`invite-code-${classroom.id}`}>{classroom.invite_code}</strong>
                    </div>
                    <Action kind="secondary" onClick={() => copyCode(classroom.invite_code)}>
                      <Copy size={17} />
                      Salin kode
                    </Action>
                  </div>
                  {classroom.members?.length ? (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr><th>Nama siswa</th><th>Status</th><th>Aktivitas</th><th>Gabung</th><th /></tr>
                        </thead>
                        <tbody>
                          {classroom.members.map(member => (
                            <tr key={member.id}>
                              <td><strong>{member.name}</strong></td>
                              <td><span className="badge complete">Aktif</span></td>
                              <td>{member.activity_count} sesi</td>
                              <td>{dateLabel(member.joined_at)}</td>
                              <td>
                                <button
                                  className="icon-button"
                                  title={`Keluarkan ${member.name} dari kelas`}
                                  aria-label={`Keluarkan ${member.name} dari kelas`}
                                  onClick={() => setRemoving({
                                    id: member.id,
                                    classId: classroom.id,
                                    name: member.name,
                                  })}
                                >
                                  <X size={17} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="class-empty">Belum ada siswa yang bergabung. Bagikan kode kelas di atas.</p>
                  )}
                </>
              ) : (
                <p className="class-membership">
                  Status keanggotaan: <strong>Sudah bergabung</strong>
                  <span>Bergabung {dateLabel(classroom.joined_at)}</span>
                </p>
              )}
            </article>
          ))}
        </div>
      )}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent data-testid="create-class-modal">
          <DialogTitle>Buat kelas baru</DialogTitle>
          <DialogDescription>
            Setelah kelas dibuat, bagikan kode undangannya kepada siswa.
          </DialogDescription>
          <form className="form-stack" onSubmit={createClass}>
            <label>
              Nama kelas
              <input
                data-testid="class-name"
                name="name"
                required
                minLength={2}
                maxLength={80}
                placeholder="Contoh: Kelas Membaca 4A"
              />
            </label>
            <label>
              Tingkat kelas
              <select data-testid="class-grade" name="grade" defaultValue="">
                <option value="">Tidak ditentukan</option>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(grade => (
                  <option value={grade} key={grade}>{grade}</option>
                ))}
              </select>
            </label>
            <Action data-testid="save-class" busy={busy} type="submit">Buat kelas</Action>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!removing} onOpenChange={() => setRemoving(null)}>
        <DialogContent>
          <DialogTitle>Keluarkan siswa dari kelas?</DialogTitle>
          <DialogDescription>
            {removing?.name} tidak dapat bergabung kembali tanpa kode undangan yang masih aktif.
          </DialogDescription>
          <div className="button-row">
            <Action kind="ghost" onClick={() => setRemoving(null)}>Batal</Action>
            <Action kind="danger" busy={busy} onClick={removeMember}>Keluarkan siswa</Action>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
