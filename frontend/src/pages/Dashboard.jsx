import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Clock,
  Edit3,
  Eye,
  History,
  Mic,
  Plus,
  Target,
  Trash2,
  Users,
  Volume2,
} from 'lucide-react';
import { toast } from 'sonner';
import { AssessmentProgress } from '../components/analytics/AssessmentProgress';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../components/ui/dialog';
import { useAuth } from '../components/Auth';
import { api, dateLabel, message } from '../lib/api';
import { Action, Empty, Loading, Notice, PageHeading } from '../components/Common';

const QUALITY_LABELS = {
  layak: 'Layak',
  parsial: 'Parsial',
  tidak_cukup: 'Belum cukup',
};

const PRACTICE_KINDS = {
  pronunciation: ['Pelafalan', Mic],
  gaze_game: ['Ikuti Kata', Eye],
  sound_game: ['Cocokkan Bunyi', Volume2],
};

function renderPracticeDetail(practice) {
  if (practice.kind === 'pronunciation') {
    return (
      <>
        <strong>{practice.word}</strong>
        <p>Terdengar: {practice.transcript || '—'}</p>
      </>
    );
  }
  if (practice.kind === 'gaze_game') {
    return (
      <>
        Level {practice.level} · {practice.words_hit}/{practice.words_total}{' '}
        kata ditemukan
        {practice.mean_time_ms ? (
          <p>rata-rata {(practice.mean_time_ms / 1000).toFixed(1)} detik/kata</p>
        ) : null}
      </>
    );
  }
  return <>{practice.score} dari 5 bunyi cocok</>;
}

function renderPracticeResult(practice) {
  if (practice.kind === 'pronunciation') {
    if (practice.metrics?.accuracy == null) {
      return 'Tidak terdengar';
    }
    const assessment = practice.assessment;
    const verdict = assessment?.verdict;
    let badgeClass = 'tidak_cukup';
    let label = 'Cocok';
    if (verdict === 'tepat') {
      badgeClass = 'layak';
      label = 'Tepat';
    } else if (verdict === 'hampir') {
      badgeClass = 'parsial';
      label = 'Hampir';
    } else if (assessment) {
      label = 'Perlu latihan';
    }
    return (
      <span className={`badge ${badgeClass}`}>
        {Math.round(practice.metrics.accuracy)} · {label}
      </span>
    );
  }
  if (practice.kind === 'gaze_game') {
    return `${practice.score} poin`;
  }
  return `${practice.stars} bintang`;
}

export default function Dashboard({ teacher = false }) {
  const { user, refreshUser } = useAuth();
  const isTeacher = user?.role === 'teacher';
  const teacherView = teacher || isTeacher;

  const [data, setData] = useState(null);
  const [students, setStudents] = useState([]);
  const [, setTexts] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [tab, setTab] = useState('sessions');
  const [modal, setModal] = useState('');
  const [editingStudent, setEditingStudent] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [audit, setAudit] = useState([]);
  const [invitationCode, setInvitationCode] = useState('');
  const [studentCode, setStudentCode] = useState('');

  const load = useCallback(async () => {
    try {
      const requests = [
        api.get('/dashboard'),
        api.get('/students'),
        api.get('/texts'),
      ];
      if (isTeacher) {
        requests.push(api.get('/students/accounts'));
      }
      const results = await Promise.all(requests);
      setData(results[0].data);
      setStudents(results[1].data);
      setTexts(results[2].data);
      setAccounts(isTeacher ? results[3].data : []);
      setError('');
    } catch (err) {
      setError(message(err));
    }
  }, [isTeacher]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    const values = Object.fromEntries(new FormData(event.target));
    try {
      if (modal === 'student' || modal === 'student-edit') {
        const body = { ...values, grade: +values.grade };
        if (modal === 'student-edit') {
          await api.patch(`/students/${editingStudent.id}`, body);
        } else {
          await api.post('/students', body);
        }
      } else {
        await api.post('/texts', { ...values, level: +values.level });
      }
      setModal('');
      setEditingStudent(null);
      await load();
      toast.success('Data berhasil disimpan.');
    } catch (err) {
      toast.error(message(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api.delete(`/${deleting.type}/${deleting.id}`);
      setDeleting(null);
      await load();
      toast.success('Data berhasil dihapus.');
    } catch (err) {
      toast.error(message(err));
    } finally {
      setBusy(false);
    }
  };

  const pickTab = async nextTab => {
    setTab(nextTab);
    if (nextTab === 'audit') {
      try {
        const response = await api.get('/audit');
        setAudit(response.data);
      } catch (err) {
        toast.error(message(err));
      }
    }
  };

  const createInvitation = async () => {
    setBusy(true);
    try {
      const response = await api.post('/auth/invitations');
      setInvitationCode(response.data.code);
      toast.success('Kode undangan berhasil dibuat.');
    } catch (err) {
      toast.error(message(err));
    } finally {
      setBusy(false);
    }
  };

  const connectTeacher = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.post('/auth/connect-teacher', { code: studentCode });
      setStudentCode('');
      await refreshUser();
      await load();
      toast.success('Akun berhasil terhubung dengan guru.');
    } catch (err) {
      toast.error(message(err));
    } finally {
      setBusy(false);
    }
  };

  const openStudentModal = student => {
    setEditingStudent(student || null);
    setModal(student ? 'student-edit' : 'student');
  };

  if (error && !data) {
    return (
      <div className="page">
        <p className="error" data-testid="dashboard-error">
          {error}
        </p>
        <Action data-testid="dashboard-retry" onClick={load}>
          Coba lagi
        </Action>
      </div>
    );
  }

  if (!data) {
    return <Loading />;
  }

  const sessions = data.sessions.filter(
    session =>
      (!filter || session.student_id === filter) &&
      `${session.student_alias} ${session.text_title}`
        .toLowerCase()
        .includes(search.toLowerCase())
  );

  const groupedProfileIds = new Set(
    accounts.flatMap(account => account.profiles.map(profile => profile.id))
  );
  const standaloneStudents = isTeacher
    ? students.filter(student => !groupedProfileIds.has(student.id))
    : students;

  const stats = [
    { label: 'Profil pembaca', value: data.students, icon: Users },
    { label: 'Sesi membaca', value: data.session_count, icon: BookOpen },
    {
      label: 'Ketepatan rata-rata',
      value: data.average_accuracy === null ? '—' : `${data.average_accuracy}%`,
      icon: Target,
    },
    { label: 'Menit membaca', value: data.reading_minutes, icon: Clock },
  ];

  const tabs = [
    ['sessions', 'Riwayat Sesi'],
    ['practices', 'Riwayat Latihan'],
    ['students', 'Profil Pembaca'],
    ['trends', 'Perkembangan'],
    ...(isTeacher ? [['audit', 'Jejak Aktivitas']] : []),
  ];

  return (
    <div className={teacherView ? 'page teacher-dashboard' : 'page'}>
      <PageHeading
        eyebrow={teacherView ? 'RUANG GURU' : 'SETIAP LANGKAH BERARTI'}
        title={
          teacherView ? 'Analitik Pembelajaran' : 'Perjalanan belajarmu.'
        }
        description={
          teacherView
            ? 'Pantau aktivitas, riwayat, dan kemajuan kemampuan membaca siswa.'
            : 'Cerita, latihan, dan keberanianmu tersimpan di sini.'
        }
      >
        <div className="button-row">
          <Link
            data-testid="dashboard-start-session"
            to={isTeacher ? '/classes' : '/reading'}
            className="action"
          >
            <Plus size={16} style={{ display: 'inline', marginRight: 5 }} />
            {isTeacher ? 'Kelola kelas' : 'Sesi baru'}
          </Link>
        </div>
      </PageHeading>

      <div className="stats-grid">
        {stats.map((stat, index) => (
          <div className="stat" key={stat.label}>
            <span className="stat-icon">
              <stat.icon size={21} />
            </span>
            <div>
              <strong data-testid={`dashboard-stat-${index}`}>
                {stat.value}
              </strong>
              <small>{stat.label}</small>
            </div>
          </div>
        ))}
      </div>

      <div className="tab-row">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            data-testid={`dashboard-tab-${id}`}
            className={tab === id ? 'active' : ''}
            onClick={() => pickTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'sessions' && (
        <>
          <div className="section-toolbar">
            <h2>Sesi membaca</h2>
            <div className="button-row">
              <select
                className="field"
                data-testid="filter-student"
                value={filter}
                onChange={event => setFilter(event.target.value)}
              >
                <option value="">Semua pembaca</option>
                {students.map(student => (
                  <option key={student.id} value={student.id}>
                    {student.alias}
                  </option>
                ))}
              </select>
              <input
                className="field"
                data-testid="session-search"
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder="Cari sesi…"
                aria-label="Cari sesi"
              />
            </div>
          </div>
          {sessions.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Pembaca / materi</th>
                    <th>Tanggal</th>
                    <th>Profil sesi</th>
                    <th>Kualitas</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {sessions.map(session => (
                    <tr key={session.id} data-testid={`session-row-${session.id}`}>
                      <td>
                        <strong>{session.student_alias}</strong>
                        <p>{session.text_title}</p>
                      </td>
                      <td>{dateLabel(session.created_at)}</td>
                      <td>{session.profile}</td>
                      <td>
                        <span className={`badge ${session.quality}`}>
                          {QUALITY_LABELS[session.quality] || 'Belum cukup'}
                        </span>
                      </td>
                      <td>
                        <div className="button-row">
                          <Link
                            data-testid={`view-session-${session.id}`}
                            to={`/results/${session.id}`}
                            title="Lihat hasil"
                          >
                            <span>
                              {isTeacher ? 'Analisis & PDF' : 'Lihat hasil'}
                            </span>
                          </Link>
                          <button
                            className="icon-button"
                            data-testid={`delete-session-${session.id}`}
                            title="Hapus sesi"
                            onClick={() =>
                              setDeleting({
                                type: 'sessions',
                                id: session.id,
                                name: 'sesi ini',
                              })
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              icon={BookOpen}
              title={
                search || filter
                  ? 'Tidak ada sesi yang cocok'
                  : 'Cerita pertamamu belum dimulai'
              }
            >
              Hasil akan muncul setelah sesi membaca diselesaikan. Tidak ada
              data contoh.
            </Empty>
          )}
        </>
      )}

      {tab === 'practices' && (
        <>
          <div className="section-toolbar">
            <h2>Latihan pelafalan & permainan</h2>
            <Link className="text-button" to="/games">
              Buka Game Center
            </Link>
          </div>
          {data.practices?.length ? (
            <div className="table-wrap">
              <table className="data-table" data-testid="practice-table">
                <thead>
                  <tr>
                    <th>Jenis</th>
                    <th>Detail</th>
                    <th>Hasil</th>
                    <th>Tanggal</th>
                  </tr>
                </thead>
                <tbody>
                  {data.practices.map(practice => {
                    const [kindLabel, Icon] = PRACTICE_KINDS[practice.kind] || [
                      practice.kind,
                      History,
                    ];
                    return (
                      <tr
                        key={practice.id}
                        data-testid={`practice-row-${practice.id}`}
                      >
                        <td>
                          <strong
                            style={{
                              display: 'flex',
                              gap: 7,
                              alignItems: 'center',
                            }}
                          >
                            <Icon size={15} />
                            {kindLabel}
                          </strong>
                        </td>
                        <td>{renderPracticeDetail(practice)}</td>
                        <td>{renderPracticeResult(practice)}</td>
                        <td>{dateLabel(practice.created_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty icon={Mic} title="Belum ada latihan">
              Hasil latihan Pelafalan, Ikuti Kata, dan Cocokkan Bunyi akan
              muncul di sini.
            </Empty>
          )}
        </>
      )}

      {tab === 'students' && (
        <>
          {isTeacher ? (
            <section className="panel mb-20">
              <div className="section-toolbar">
                <div>
                  <h2>Akun siswa terhubung</h2>
                  <p className="muted">
                    Setiap akun dan profilnya hanya dapat dilihat oleh guru
                    penghubung.
                  </p>
                </div>
                <Action
                  kind="small"
                  data-testid="create-invitation"
                  busy={busy}
                  onClick={createInvitation}
                >
                  <Plus size={16} />
                  Buat kode undangan
                </Action>
              </div>
              {invitationCode && (
                <div className="notice" data-testid="invitation-code">
                  <strong>Kode undangan: {invitationCode}</strong>
                  <p>
                    Berikan kode ini kepada siswa. Kode hanya dapat digunakan
                    satu kali.
                  </p>
                </div>
              )}
              {accounts.length ? (
                accounts.map(account => (
                  <div
                    className="panel mb-20"
                    key={account.id}
                    data-testid={`linked-account-${account.id}`}
                  >
                    <div className="section-toolbar">
                      <div>
                        <h3>{account.name}</h3>
                        <p className="muted">{account.email}</p>
                      </div>
                      <span className="badge layak">
                        {account.profiles.length} profil
                      </span>
                    </div>
                    {account.profiles.length ? (
                      <div className="table-wrap">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Profil membaca</th>
                              <th>Kelas</th>
                              <th>Sesi</th>
                              <th>Aksi</th>
                            </tr>
                          </thead>
                          <tbody>
                            {account.profiles.map(profile => (
                              <tr
                                key={profile.id}
                                data-testid={`account-profile-${profile.id}`}
                              >
                                <td>
                                  <strong>{profile.alias}</strong>
                                </td>
                                <td>{profile.grade}</td>
                                <td>
                                  {
                                    data.sessions.filter(
                                      session =>
                                        session.student_id === profile.id
                                    ).length
                                  }
                                </td>
                                <td>
                                  <div className="button-row">
                                    <button
                                      className="text-button"
                                      onClick={() => {
                                        setFilter(profile.id);
                                        setTab('sessions');
                                      }}
                                    >
                                      Riwayat
                                    </button>
                                    <button
                                      className="text-button"
                                      onClick={() => {
                                        setFilter(profile.id);
                                        setTab('trends');
                                      }}
                                    >
                                      Perkembangan
                                    </button>
                                    <button
                                      className="icon-button"
                                      title="Ubah profil"
                                      onClick={() => openStudentModal(profile)}
                                    >
                                      <Edit3 size={15} />
                                    </button>
                                    <button
                                      className="icon-button"
                                      title="Hapus profil dan seluruh sesinya"
                                      onClick={() =>
                                        setDeleting({
                                          type: 'students',
                                          id: profile.id,
                                          name: `profil ${profile.alias} dan seluruh sesinya`,
                                        })
                                      }
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="muted">
                        Akun ini belum memiliki profil membaca.
                      </p>
                    )}
                  </div>
                ))
              ) : (
                <Empty icon={Users} title="Belum ada akun siswa terhubung">
                  Buat kode undangan untuk menghubungkan akun siswa.
                </Empty>
              )}
            </section>
          ) : (
            <section className="panel mb-20">
              <h2>Hubungkan akun dengan guru</h2>
              {user.teacher_id ? (
                <Notice>
                  Akun ini sudah terhubung dengan guru. Profil membaca akun ini
                  akan otomatis tersedia di dashboard guru.
                </Notice>
              ) : (
                <>
                  <p className="muted">
                    Masukkan kode undangan dari dashboard guru satu kali untuk
                    menghubungkan akun dan seluruh profil membacamu.
                  </p>
                  <form className="form-inline" onSubmit={connectTeacher}>
                    <label>
                      Kode undangan
                      <input
                        data-testid="student-invitation-code"
                        value={studentCode}
                        onChange={event => setStudentCode(event.target.value)}
                        required
                        minLength={8}
                        maxLength={64}
                        autoComplete="off"
                      />
                    </label>
                    <Action
                      data-testid="connect-teacher"
                      busy={busy}
                      type="submit"
                    >
                      Hubungkan akun
                    </Action>
                  </form>
                </>
              )}
            </section>
          )}

          <div className="section-toolbar">
            <h2>
              {isTeacher
                ? 'Profil yang belum dikelompokkan'
                : 'Profil pembaca'}
            </h2>
            <Action
              kind="small"
              data-testid="add-student"
              onClick={() => openStudentModal(null)}
            >
              <Plus size={16} />
              Tambah pembaca
            </Action>
          </div>
          {standaloneStudents.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Nama panggilan / alias</th>
                    <th>Kelas</th>
                    <th>Sesi</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {standaloneStudents.map(student => (
                    <tr
                      key={student.id}
                      data-testid={`student-row-${student.id}`}
                    >
                      <td>
                        <strong>{student.alias}</strong>
                      </td>
                      <td>{student.grade}</td>
                      <td>
                        {
                          data.sessions.filter(
                            session => session.student_id === student.id
                          ).length
                        }
                      </td>
                      <td>
                        <div className="button-row">
                          <button
                            className="text-button"
                            onClick={() => {
                              setFilter(student.id);
                              setTab('sessions');
                            }}
                          >
                            Riwayat
                          </button>
                          <button
                            className="text-button"
                            onClick={() => {
                              setFilter(student.id);
                              setTab('trends');
                            }}
                          >
                            Perkembangan
                          </button>
                          <button
                            className="icon-button"
                            title="Ubah profil"
                            onClick={() => openStudentModal(student)}
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            title="Hapus profil dan seluruh sesinya"
                            className="icon-button"
                            data-testid={`delete-student-${student.id}`}
                            onClick={() =>
                              setDeleting({
                                type: 'students',
                                id: student.id,
                                name: `profil ${student.alias} dan seluruh sesinya`,
                              })
                            }
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty icon={Users} title="Setiap pembaca punya cerita">
              Tambahkan nama panggilan dan kelas. Profil siswa terhubung
              ditampilkan pada kelompok akun di atas.
            </Empty>
          )}
        </>
      )}

      {tab === 'trends' && (
        <AssessmentProgress
          sessions={data.sessions}
          students={students}
          selected={filter}
          onSelect={setFilter}
        />
      )}

      {tab === 'audit' && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Waktu</th>
                <th>Aktivitas</th>
                <th>Referensi</th>
              </tr>
            </thead>
            <tbody>
              {audit.map(entry => (
                <tr key={entry.id} data-testid={`audit-${entry.id}`}>
                  <td>{dateLabel(entry.created_at)}</td>
                  <td>{entry.action}</td>
                  <td>{entry.target || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog
        open={!!modal}
        onOpenChange={open => {
          if (!open) {
            setModal('');
            setEditingStudent(null);
          }
        }}
      >
        <DialogContent data-testid="create-modal">
          <DialogTitle>
            {modal === 'student-edit'
              ? 'Ubah profil pembaca'
              : modal === 'student'
              ? 'Kenalan dengan pembaca baru'
              : 'Tambah cerita baru'}
          </DialogTitle>
          <DialogDescription>
            {modal === 'student' || modal === 'student-edit'
              ? 'Nama panggilan dan kelas profil membaca.'
              : 'Materi bacaan untuk sesi bersama pendamping.'}
          </DialogDescription>
          <form className="form-stack" onSubmit={submit}>
            {modal === 'student' || modal === 'student-edit' ? (
              <>
                <label>
                  Nama panggilan / alias
                  <input
                    data-testid="student-alias"
                    name="alias"
                    required
                    minLength={2}
                    maxLength={50}
                    defaultValue={editingStudent?.alias || ''}
                  />
                </label>
                <label>
                  Kelas
                  <select
                    data-testid="student-grade"
                    name="grade"
                    defaultValue={editingStudent?.grade || 1}
                  >
                    {[1, 2, 3, 4, 5, 6].map(n => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <>
                <label>
                  Judul
                  <input
                    data-testid="text-title"
                    name="title"
                    required
                    minLength={3}
                    maxLength={120}
                  />
                </label>
                <label>
                  Level
                  <select data-testid="text-level" name="level">
                    {[1, 2, 3, 4, 5, 6].map(n => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Isi bacaan
                  <textarea
                    data-testid="text-content"
                    name="content"
                    minLength={5}
                    maxLength={8000}
                    required
                  />
                </label>
              </>
            )}
            <Action data-testid="save-create" busy={busy} type="submit">
              Simpan
            </Action>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={() => setDeleting(null)}>
        <DialogContent data-testid="delete-modal">
          <DialogTitle>Hapus data ini?</DialogTitle>
          <DialogDescription>
            {deleting?.name} akan dihapus permanen. Tindakan ini tidak dapat
            dibatalkan.
          </DialogDescription>
          <div className="button-row">
            <Action
              kind="ghost"
              data-testid="cancel-delete"
              onClick={() => setDeleting(null)}
            >
              Batal
            </Action>
            <Action
              kind="danger"
              data-testid="confirm-delete"
              busy={busy}
              onClick={remove}
            >
              Ya, hapus
            </Action>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
