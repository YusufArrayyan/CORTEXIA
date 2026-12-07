import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Database,
  Layers,
  Play,
  Upload,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, dateLabel, message } from '../lib/api';
import { useAuth } from '../components/Auth';
import { Action, Back, Loading, Notice, PageHeading } from '../components/Common';
import { Heatmap } from '../components/Heatmap';

const TASKS = {
  T1_Syllables: 'Suku kata',
  T4_Meaningful_Text: 'Teks bermakna',
  T5_Pseudo_Text: 'Teks semu',
};

const TUREAD_LABELS = {
  median_baseline: 'Median data latih',
  eye_only: 'Tatapan',
  speech_only: 'Durasi artikulasi',
  multimodal: 'Tatapan dan durasi artikulasi',
};

function DatasetQualityCard({ quality }) {
  const labelSummary = Object.entries(quality.class_participants)
    .map(([label, count]) => `${label}: ${count}`)
    .join(' · ');

  return (
    <section className="panel mt-20" data-testid="dataset-quality">
      <h2 className="section-title" style={{ marginTop: 0 }}>
        Pemeriksaan kualitas dataset
      </h2>
      <p className="readable-note">
        Ringkasan ini tidak mengubah atau membuang data; gunakan untuk memahami
        batas evaluasi.
      </p>
      <div className="dataset-meta">
        <div>
          <b>Nilai fitur kosong</b>
          {quality.missing_feature_cells} dari {quality.feature_cells} (
          {quality.missing_feature_percent}%)
        </div>
        <div>
          <b>Fitur dengan nilai kosong</b>
          {quality.features_with_missing}
        </div>
        <div>
          <b>Label peserta bertentangan</b>
          {quality.participants_with_conflicting_labels}
        </div>
        <div>
          <b>Baris peserta–tugas duplikat</b>
          {quality.duplicate_subject_task_rows}
        </div>
        <div>
          <b>Peserta per label</b>
          {labelSummary}
        </div>
      </div>
    </section>
  );
}

function ParticipantMetricsCard({ metrics, folds }) {
  return (
    <section className="panel mt-20" data-testid="participant-level-metrics">
      <h2 className="section-title" style={{ marginTop: 0 }}>
        Evaluasi tingkat peserta
      </h2>
      <p className="readable-note">
        Probabilitas rekaman peserta dirata-ratakan sebelum klasifikasi. Ini
        melengkapi metrik per rekaman dan bukan hasil diagnosis.
      </p>
      <div className="dataset-meta">
        <div>
          <b>Macro-F1</b>
          {metrics.macro_f1.toFixed(4)} · baseline{' '}
          {metrics.baseline_macro_f1.toFixed(4)}
        </div>
        <div>
          <b>Akurasi</b>
          {(metrics.accuracy * 100).toFixed(2)}%
        </div>
        <div>
          <b>Peserta</b>
          {metrics.participants}
        </div>
      </div>
      {folds?.some(fold => fold.participant_level) && (
        <div className="table-wrap mt-20">
          <table className="data-table" data-testid="participant-fold-results">
            <thead>
              <tr>
                <th>Fold</th>
                <th>Peserta uji</th>
                <th>Macro-F1 peserta</th>
                <th>Akurasi peserta</th>
              </tr>
            </thead>
            <tbody>
              {folds.map(fold => (
                <tr key={fold.fold}>
                  <td>{fold.fold}</td>
                  <td>{fold.test_participants}</td>
                  <td>
                    {fold.participant_level
                      ? fold.participant_level.macro_f1.toFixed(4)
                      : '—'}
                  </td>
                  <td>
                    {fold.participant_level
                      ? `${(fold.participant_level.accuracy * 100).toFixed(2)}%`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function Research() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [algorithm, setAlgorithm] = useState('logistic');
  const [busy, setBusy] = useState(false);
  const [selectedModel, setSelectedModel] = useState('');
  const [subject, setSubject] = useState('1003');
  const [task, setTask] = useState('T4_Meaningful_Text');
  const [detail, setDetail] = useState(null);
  const [file, setFile] = useState(null);
  const [tab, setTab] = useState('models');

  const load = useCallback(async () => {
    try {
      const response = await api.get('/research');
      setData(response.data);
      setError('');
    } catch (err) {
      setError(message(err));
    }
  }, []);

  useEffect(() => {
    if (user.role === 'teacher') {
      load();
    }
  }, [load, user.role]);

  useEffect(() => {
    if (data?.job.status !== 'running') {
      return undefined;
    }
    const timer = setInterval(load, 2500);
    return () => clearInterval(timer);
  }, [data?.job.status, load]);

  const detailLoad = useCallback(() => {
    setDetail(null);
    api
      .get(`/research/subjects/${subject}`, { params: { task } })
      .then(response => setDetail(response.data))
      .catch(err => toast.error(message(err)));
  }, [subject, task]);

  useEffect(() => {
    if (tab === 'explore') {
      detailLoad();
    }
  }, [tab, detailLoad]);

  const train = async () => {
    setBusy(true);
    try {
      await api.post('/research/train', { algorithm });
      await load();
      toast.success('Pelatihan dimulai.');
    } catch (err) {
      toast.error(message(err));
    } finally {
      setBusy(false);
    }
  };

  const upload = async () => {
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      await api.post('/research/import', form);
      await load();
      toast.success('CSV tervalidasi. Pelatihan dimulai.');
    } catch (err) {
      toast.error(message(err));
    } finally {
      setBusy(false);
    }
  };

  if (user.role !== 'teacher') {
    return (
      <div className="page">
        <Back />
        <Notice warning>
          Laboratorium dataset hanya tersedia bagi guru/pendamping.
        </Notice>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="page">
        <Back />
        <p data-testid="research-error" className="error">
          {error}
        </p>
        <Action data-testid="retry-research" onClick={load}>
          Coba lagi
        </Action>
      </div>
    );
  }

  if (!data) {
    return <Loading />;
  }

  const report =
    data.reports.find(item => item.id === selectedModel) || data.reports[0];
  const running = data.job.status === 'running';
  const tabs = [
    ['models', 'Model & evaluasi'],
    ...(data.turead ? [['turead', 'TURead']] : []),
    ['explore', 'Jelajahi rekaman'],
    ['import', 'Impor dataset'],
  ];

  const stats = [
    [Users, data.participants, 'Peserta asli'],
    [Database, data.recordings, 'Rekaman'],
    [Layers, data.features, 'Fitur numerik'],
    [Activity, '250 Hz', 'Eye-tracker'],
  ];

  let trainingStatusText =
    'Pemrosesan CPU lokal · tidak menggunakan layanan AI berbayar.';
  if (running) {
    trainingStatusText = 'Memproses lima fold, peserta tidak saling bocor.';
  } else if (data.job.status === 'failed') {
    trainingStatusText = data.job.message;
  }

  return (
    <div className="page">
      <Back to="/teacher" text="Kembali ke ruang guru" />
      <PageHeading
        eyebrow="LABORATORIUM CORTEXIA"
        title="Data nyata. Proses terbuka."
        description="Eksplorasi, latih, dan tinjau model penelitian lokal."
      />

      {tab !== 'turead' && (
        <>
          <Notice warning>
            ETDD70 menggunakan eye-tracker 250 Hz pada anak berbahasa Ceko,
            bukan webcam Indonesia. Evaluasi riset ini tidak digunakan untuk
            mendiagnosis atau menentukan profil siswa.
          </Notice>
          <div className="stats-grid">
            {stats.map(([Icon, value, label], index) => (
              <div className="stat" key={label}>
                <span className="stat-icon">
                  <Icon size={21} />
                </span>
                <div>
                  <strong data-testid={`dataset-stat-${index}`}>{value}</strong>
                  <small>{label}</small>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="tab-row">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            className={tab === id ? 'active' : ''}
            data-testid={`research-tab-${id}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'models' && data.dataset_quality && (
        <DatasetQualityCard quality={data.dataset_quality} />
      )}

      {tab === 'models' && report?.participant_level && (
        <ParticipantMetricsCard
          metrics={report.participant_level}
          folds={report.folds}
        />
      )}

      {tab === 'models' && (
        <>
          <div className="research-intro">
            <div className="panel dataset-info">
              <span className="eyebrow">DATASET TERINTEGRASI</span>
              <h2 data-testid="dataset-name">ETDD70 v2</h2>
              <div className="dataset-tags">
                <span className="badge">Suku kata</span>
                <span className="badge">Teks bermakna</span>
                <span className="badge">Teks semu</span>
              </div>
              <div className="dataset-meta">
                <div>
                  <b>Partisipan</b>
                  {data.age} · Bahasa {data.language}
                </div>
                <div>
                  <b>Keseimbangan label</b>35 : 35 peserta
                </div>
                <div>
                  <b>Sumber</b>
                  {data.source}
                </div>
                <div>
                  <b>Modalitas</b>Tatapan mata · tanpa audio
                </div>
              </div>
              <p className="readable-note" data-testid="dataset-citation">
                {data.citation}
              </p>
              <div className="model-controls">
                <select
                  data-testid="training-algorithm"
                  className="field"
                  value={algorithm}
                  onChange={event => setAlgorithm(event.target.value)}
                  disabled={running}
                >
                  <option value="logistic">Logistic Regression</option>
                  <option value="forest">Random Forest</option>
                </select>
                <Action
                  data-testid="train-model"
                  busy={busy || running}
                  onClick={train}
                >
                  <Play size={15} />
                  {running ? 'Melatih…' : 'Latih model'}
                </Action>
              </div>
              <p className="readable-note" data-testid="training-status">
                {trainingStatusText}
              </p>
            </div>

            {report && (
              <div className="panel">
                <div className="section-toolbar" style={{ marginTop: 0 }}>
                  <h2>Hasil validasi</h2>
                  <span className="badge complete">Out-of-fold</span>
                </div>
                <select
                  className="field"
                  data-testid="select-model"
                  value={report.id}
                  onChange={event => setSelectedModel(event.target.value)}
                >
                  {data.reports.map(model => (
                    <option key={model.id} value={model.id}>
                      {model.model_name} · {model.version}
                    </option>
                  ))}
                </select>
                <div className="research-score" data-testid="model-f1">
                  {report.macro_f1.toFixed(4)}
                </div>
                <p className="muted">
                  Macro-F1 · baseline mayoritas{' '}
                  {report.baseline_macro_f1.toFixed(4)}
                </p>
                <div className="dataset-meta">
                  <div>
                    <b>Akurasi</b>
                    <span data-testid="model-accuracy">
                      {(report.accuracy * 100).toFixed(2)}%
                    </span>
                  </div>
                  <div>
                    <b>Data pelatihan</b>
                    {report.participants} peserta · {report.samples} rekaman
                  </div>
                </div>
                <p
                  className="readable-note"
                  data-testid="model-validation-method"
                >
                  {report.evaluation}
                </p>
                <p className="readable-note">
                  Sumber: {report.dataset} · Model {report.model_name} ·{' '}
                  {dateLabel(report.created_at)}
                </p>
              </div>
            )}
          </div>

          {report && (
            <>
              <div className="two-columns mt-20">
                <section>
                  <h2 className="section-title">Kontribusi fitur model</h2>
                  <div className="feature-bars">
                    {report.feature_importance.slice(0, 6).map((feat, index) => {
                      const topValue = report.feature_importance[0].value;
                      const width = topValue ? (feat.value / topValue) * 100 : 0;
                      return (
                        <div
                          className="feature-bar"
                          key={feat.feature}
                          data-testid={`feature-importance-${index}`}
                        >
                          {feat.feature}
                          <div>
                            <span style={{ width: `${width}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section>
                  <h2 className="section-title">Confusion matrix</h2>
                  <div className="table-wrap">
                    <table
                      className="data-table"
                      data-testid="confusion-matrix"
                    >
                      <thead>
                        <tr>
                          <th>Aktual ↓ / Prediksi →</th>
                          <th>Label 0</th>
                          <th>Label 1</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.confusion_matrix.map((row, rowIndex) => (
                          <tr key={rowIndex}>
                            <td>Label {rowIndex}</td>
                            {row.map((value, colIndex) => (
                              <td key={colIndex}>{value}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="readable-note">
                    Label penelitian asli: 0 = non-dyslexic, 1 = dyslexic. Bukan
                    label peserta aplikasi.
                  </p>
                </section>
              </div>

              <h2 className="section-title">Validasi per fold</h2>
              <div className="table-wrap">
                <table className="data-table" data-testid="fold-results">
                  <thead>
                    <tr>
                      <th>Fold</th>
                      <th>Peserta pelatihan</th>
                      <th>Peserta uji</th>
                      <th>Irisan peserta</th>
                      <th>Macro-F1</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.folds.map(fold => (
                      <tr key={fold.fold}>
                        <td>{fold.fold}</td>
                        <td>{fold.train_participants}</td>
                        <td>{fold.test_participants}</td>
                        <td>{fold.overlap}</td>
                        <td>{fold.macro_f1.toFixed(4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      {tab === 'turead' && data.turead && (
        <section className="panel">
          <h2>Estimasi kecepatan membaca TURead</h2>
          <p>
            {data.turead.selected_rows.toLocaleString('id-ID')} observasi
            membaca nyaring dari {data.turead.selected_participants} peserta.
            Evaluasi menggunakan lima fold dengan peserta terpisah, pada
            percobaan dengan kata target dibaca benar.
          </p>
          <table className="data-table">
            <thead>
              <tr>
                <th>Masukan model</th>
                <th>MAE (kata/menit)</th>
              </tr>
            </thead>
            <tbody>
              {data.turead.metrics.map(row => (
                <tr key={row.model}>
                  <td>{TUREAD_LABELS[row.model]}</td>
                  <td>
                    {row.mae.toLocaleString('id-ID', {
                      minimumFractionDigits: 3,
                      maximumFractionDigits: 3,
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            Target adalah WPM teks stimulus. Galat lebih kecil berarti estimasi
            lebih dekat ke WPM teramati. Selisih antarmodel belum diuji
            signifikansinya. Penerapan pada pembaca Indonesia dengan webcam
            memerlukan validasi tersendiri.
          </p>
        </section>
      )}

      {tab === 'explore' && (
        <>
          <div className="form-row form-stack">
            <label>
              ID peserta dataset
              <select
                data-testid="dataset-subject"
                value={subject}
                onChange={event => setSubject(event.target.value)}
              >
                {data.subjects.map(item => (
                  <option key={item} value={item}>
                    Peserta {item}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Tugas membaca
              <select
                data-testid="dataset-task"
                value={task}
                onChange={event => setTask(event.target.value)}
              >
                {Object.entries(TASKS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {detail ? (
            <>
              <h2 className="section-title" data-testid="fixation-count">
                {detail.fixations.length} fiksasi asli
              </h2>
              <Heatmap points={detail.fixations} dataset />
              {detail.prediction && (
                <div className="panel mt-20">
                  <h2 className="section-title" style={{ marginTop: 0 }}>
                    Prediksi pada fold uji
                  </h2>
                  <div className="dataset-meta" data-testid="subject-prediction">
                    <div>
                      <b>Label asli</b>
                      {detail.prediction.label}
                    </div>
                    <div>
                      <b>Prediksi model</b>
                      {detail.prediction.prediction}
                    </div>
                    <div>
                      <b>Probabilitas label 1</b>
                      {(detail.prediction.probability * 100).toFixed(1)}%
                    </div>
                    <div>
                      <b>Evaluasi</b>
                      {detail.prediction_type}
                    </div>
                  </div>
                  <p className="readable-note">Model: {detail.model_id}</p>
                </div>
              )}
            </>
          ) : (
            <Loading />
          )}
        </>
      )}

      {tab === 'import' && (
        <section>
          <h2 className="section-title">Bawa dataset penelitianmu</h2>
          <p className="muted">
            CSV fitur teragregasi · maksimum 5 MB · tanpa nama atau identitas
            langsung.
          </p>
          <div className="upload-area">
            <p className="muted" data-testid="import-requirements">
              Kolom wajib: <b>subject_id</b>, <b>label</b> (0/1), serta fitur
              numerik. Minimal 5 peserta per kelas; satu label konsisten per
              peserta. Kolom task bersifat opsional.
            </p>
            <input
              type="file"
              accept=".csv"
              data-testid="dataset-file"
              onChange={event => setFile(event.target.files?.[0] || null)}
            />
            <Action
              data-testid="import-dataset"
              disabled={!file || running}
              busy={busy || running}
              onClick={upload}
            >
              <Upload size={17} />
              Validasi & latih lokal
            </Action>
          </div>
          <p className="readable-note">
            File diproses untuk evaluasi, tidak digabungkan dengan ETDD70.
            Riwayat model impor hanya tersedia pada akun ini.
          </p>
        </section>
      )}
    </div>
  );
}
