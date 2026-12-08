import {useState} from 'react';
import {Link} from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  Info,
  Mic,
  ShieldAlert,
} from 'lucide-react';
import {dateLabel} from '../../lib/api';
import {Action, Empty, Notice} from '../Common';
import {GazeReplay} from '../GazeReplay';
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from '../ui/dialog';
import {Popover, PopoverContent, PopoverTrigger} from '../ui/popover';
import {FluencyDetails} from './FluencyDetails';
import {
  fusionTakeaway,
  GLOSSARY,
  limitationTopic,
  METRIC_HELP,
  metricStatus,
  QUALITY_LABELS,
  splitQualityReason,
} from './analyticsDisplay';

function MetricCard({id, label, value, unit, Icon}) {
  const status = metricStatus(id, value);
  return (
    <div className="metric-card">
      <div className="metric-card-head">
        <div className="metric-label">
          <Icon size={17} />
          <span>{label}</span>
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="info-dot-btn"
              aria-label={`Penjelasan ${label}`}
              data-testid={`metric-help-trigger-${id}`}
            >
              <Info size={15} />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="analytics-popover">
            <strong>{label}</strong>
            <p data-testid={`metric-help-${id}`}>{METRIC_HELP[id]}</p>
          </PopoverContent>
        </Popover>
      </div>
      <div className="metric-value" data-testid={`metric-${id}`}>
        {value == null ? '—' : value}
        <small>{value == null ? 'Belum dapat dinilai' : unit}</small>
      </div>
      {unit === '%' && Number.isFinite(value) && value >= 0 && value <= 100 && (
        <div className="metric-track">
          <div style={{width: `${value || 0}%`}} />
        </div>
      )}
      <span className={`metric-status-pill ${status.tone}`}>{status.label}</span>
    </div>
  );
}

function FusionPanel({fused, metrics}) {
  const s = fused.signals || {};
  return (
    <div className="panel mt-20" data-testid="fusion-panel">
      <span className="eyebrow">BUKTI GABUNGAN · {fused.basis.toUpperCase()}</span>
      {fused.pattern && (
        <h3 className="fusion-pattern" data-testid="fusion-pattern">
          {fused.pattern}
        </h3>
      )}
      <p className="fusion-takeaway">{fusionTakeaway(fused)}</p>

      {fused.multimodal_complete && (
        <div className="fusion-signals">
          <div className={`fusion-signal-card ${s.word_accuracy_low || s.fluency_low ? 'warn' : 'ok'}`}>
            <small>Suara</small>
            <strong>WER {metrics.wer ?? '—'}%</strong>
            <span>
              {s.word_accuracy_low
                ? 'Banyak kata meleset (> 20%)'
                : s.fluency_low
                  ? `Tempo pelan (${metrics.wpm} kata/mnt)`
                  : 'Pengucapan cukup tepat'}
            </span>
          </div>
          <div className={`fusion-signal-card ${s.gaze_irregular ? 'warn' : 'ok'}`}>
            <small>Tatapan</small>
            <strong>{metrics.on_text_percent ?? '—'}% di teks</strong>
            <span>
              {s.gaze_irregular && s.gaze_reasons?.length
                ? s.gaze_reasons.join(' · ')
                : 'Alur tatapan teratur'}
            </span>
          </div>
          <div
            className={`fusion-signal-card ${fused.concordant ? 'warn' : 'neutral'}`}
            data-testid="fusion-concordance"
          >
            <small>Kecocokan suara–tatapan</small>
            <strong>{fused.concordance != null ? `${fused.concordance}%` : '—'}</strong>
            <span>
              {fused.concordance != null
                ? `${fused.agreement_words.length} dari ${fused.speech_error_words} kata salah ucap sulit ditatap`
                : 'Tidak ada kata salah ucap'}
            </span>
          </div>
        </div>
      )}

      {fused.agreement_words.length > 0 && (
        <div className="dwell-list mt-20">
          {fused.agreement_words.map(w => (
            <Link
              key={w.index}
              className="dwell-chip"
              to={`/pronunciation?word=${encodeURIComponent(w.word)}`}
              data-testid={`agreement-word-${w.index}`}
            >
              <b>{w.word}</b>
              <small>sulit di suara & tatapan · latih</small>
            </Link>
          ))}
        </div>
      )}

      {fused.multimodal_complete && fused.explanation && (
        <details className="inline-disclosure mt-20">
          <summary>Detail penjelasan aturan gabungan</summary>
          <p className="muted" style={{marginTop: 8}}>{fused.explanation}</p>
        </details>
      )}
    </div>
  );
}

export function AssessmentAnalytics({session: data, canReview = false, download, review, busy = false}) {
  const [tab, setTab] = useState('overview');
  const [editing, setEditing] = useState(false);
  const [showAllRecs, setShowAllRecs] = useState(false);
  const [limitationsOpen, setLimitationsOpen] = useState(false);

  const m = data.metrics;
  const g = m.gaze || {};
  const pron = m.pronunciation;
  const weak = new Set((pron?.weak_words || []).map(w => w.index));
  const fused = m.multimodal;
  const recs = data.recommendations || [];
  const visibleRecs = showAllRecs ? recs : recs.slice(0, 3);
  const nextPracticePath = (data.profile || '').includes('ketepatan')
    ? '/pronunciation'
    : (data.profile || '').includes('fokus')
      ? '/reading?mode=gaze'
      : '/reading';

  return (
    <div className="assessment-analytics">
      <p className="result-identity" data-testid="result-session-info">
        {data.student_alias} · {data.text_title} · {dateLabel(data.created_at)}
      </p>

      <Notice>
        Bukan diagnosis klinis — temuan sesi perlu ditinjau bersama guru atau pendamping.
      </Notice>

      <div className="results-summary">
        <div>
          <span className="eyebrow">PENGAMATAN SESI</span>
          <h2 data-testid="result-profile">{data.profile}</h2>
          <div className="meta-pill-row">
            {data.profile_reason && (
              <span className="meta-pill" data-testid="profile-reason">
                Dasar: {data.profile_reason}
              </span>
            )}
            {data.profile_method && (
              <span className="meta-pill subtle" data-testid="profile-method">
                {data.profile_method}
              </span>
            )}
          </div>
        </div>
        <div className="button-row">
          <span className={`badge ${data.quality}`} data-testid="quality-badge">
            {QUALITY_LABELS[data.quality]}
          </span>
          <Action kind="ghost" data-testid="download-report" onClick={download}>
            <Download size={17} />
            Laporan PDF
          </Action>
        </div>
      </div>

      {data.analysis_warnings?.length > 0 && (
        <Notice warning>{data.analysis_warnings.join(' ')}</Notice>
      )}

      <div className="metric-grid">
        <MetricCard id="accuracy" label="Ketepatan kata" value={m.accuracy} unit="%" Icon={Mic} />
        <MetricCard id="wpm" label="Kelancaran membaca" value={m.wpm} unit="kata/menit" Icon={BookOpen} />
        <MetricCard id="on_text_percent" label="Pandangan di area teks" value={m.on_text_percent} unit="%" Icon={Eye} />
      </div>

      <div className="tab-row" aria-label="Bagian analisis">
        {[
          ['overview', 'Ringkasan'],
          ['speech', 'Kata & transkripsi'],
          ['gaze', 'Jejak tatapan'],
          ['details', 'Detail sesi'],
        ].map(([id, label]) => (
          <button
            key={id}
            data-testid={`result-tab-${id}`}
            className={tab === id ? 'active' : ''}
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="two-columns">
          <div>
            <section className="panel">
              <div className="panel-head-row">
                <h2 className="section-title" style={{margin: 0}}>Langkah kecil berikutnya</h2>
                {recs.length > 0 && <span className="meta-pill subtle">{recs.length} saran</span>}
              </div>
              <ol className="action-steps">
                {visibleRecs.map((r, i) => (
                  <li key={i} data-testid={`recommendation-${i}`}>
                    <span className="step-num">{i + 1}</span>
                    <span>{r}</span>
                  </li>
                ))}
              </ol>
              {recs.length > 3 && (
                <button
                  type="button"
                  className="text-button"
                  style={{marginTop: 10}}
                  onClick={() => setShowAllRecs(prev => !prev)}
                >
                  {showAllRecs ? 'Tampilkan lebih ringkas' : `Lihat ${recs.length - 3} saran lainnya`}
                </button>
              )}
              <div className="button-row mt-20">
                <Link to={nextPracticePath} className="action" data-testid="adaptive-next-practice">
                  Lanjutkan latihan
                  <ArrowRight size={16} style={{display: 'inline', marginLeft: 8}} />
                </Link>
                <Link to="/games" className="text-button" data-testid="result-games">
                  Bermain bersama CORTI
                </Link>
              </div>
            </section>

            {fused && <FusionPanel fused={fused} metrics={m} />}
          </div>

          <div className="overview-aside">
            <section className="panel">
              <div className="panel-head-row">
                <h2 className="section-title" style={{margin: 0}}>Kelayakan data & tinjauan</h2>
                <span className={`badge ${data.quality}`}>{QUALITY_LABELS[data.quality] || 'Data belum cukup'}</span>
              </div>

              {data.quality_reasons?.length > 0 && (
                <ul className="status-checklist" data-testid="quality-reasons">
                  {data.quality_reasons.map(reason => {
                    const item = splitQualityReason(reason);
                    return (
                      <li key={reason} className={item.ok ? 'ok' : 'warn'}>
                        {item.ok ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
                        <div>
                          <strong>{item.title}</strong>
                          {item.detail && <small>{item.detail}</small>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className={`review-status-row ${data.reviewed ? 'ok' : 'pending'}`} data-testid="review-status">
                {data.reviewed ? <CheckCircle2 size={17} /> : <Clock size={17} />}
                <div>
                  <strong>{data.reviewed ? 'Transkripsi sudah ditinjau pendamping' : 'Transkripsi belum ditinjau pendamping'}</strong>
                  <small>Keyakinan profil tidak dihitung (aturan observasional awal).</small>
                </div>
                {canReview && !data.reviewed && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setTab('speech');
                      setEditing(true);
                    }}
                  >
                    Tinjau
                  </button>
                )}
              </div>
            </section>

            {data.limitations?.length > 0 && (
              <section className="panel panel-subtle">
                <div className="panel-head-row">
                  <div className="panel-title-icon">
                    <ShieldAlert size={18} />
                    <h2 className="section-title" style={{margin: 0}}>Batasan interpretasi</h2>
                  </div>
                  <span className="meta-pill subtle">{data.limitations.length} poin</span>
                </div>
                <p className="muted" style={{marginTop: 8}}>
                  Cakupan alat ukur webcam, transkripsi otomatis, dan batas aturan awal sebelum pengambilan keputusan.
                </p>
                <Action
                  kind="ghost"
                  className="full-width mt-20"
                  data-testid="limitations-toggle"
                  onClick={() => setLimitationsOpen(true)}
                >
                  Baca {data.limitations.length} batasan interpretasi
                </Action>
              </section>
            )}
          </div>
        </div>
      )}

      {tab === 'speech' && (
        <section>
          <FluencyDetails fluency={m.fluency} />
          {data.speech_error && (
            <Notice warning>
              Suara tidak dianalisis: {data.speech_error} Hasil sesi ini hanya berdasarkan tatapan.
            </Notice>
          )}
          <div className="section-toolbar">
            <h2>Kata dalam bacaan</h2>
            {canReview && (
              <Action kind="secondary" data-testid="edit-transcript" onClick={() => setEditing(!editing)}>
                <Edit3 size={15} />
                Koreksi transkripsi
              </Action>
            )}
          </div>
          <details className="panel mb-20">
            <summary>Teks bacaan asli</summary>
            <p style={{marginTop: 10}}>{data.reference || 'Belum tersedia'}</p>
          </details>
          <div className="legend">
            <span><i style={{background: '#fff1d5'}} />Substitusi</span>
            <span><i style={{background: '#fee9e5'}} />Terlewat</span>
            <span><i style={{background: '#eae7fa'}} />Tambahan</span>
            {pron && <span><i style={{background: '#fde3d3', outline: '1px dashed #e08a5c'}} />Pelafalan kurang jelas</span>}
          </div>
          {m.annotations.length ? (
            <div className="annotations" data-testid="word-alignment">
              {m.annotations.map((a, i) => (
                <span
                  key={i}
                  className={`${a.type} ${a.type === 'equal' && weak.has(a.index) ? 'weak' : ''}`}
                  title={
                    a.type === 'equal'
                      ? weak.has(a.index)
                        ? 'Kata cocok, tetapi pelafalan kurang jelas'
                        : 'Kata cocok'
                      : `Terdengar: ${a.spoken || '—'}`
                  }
                  data-testid={`aligned-word-${i}`}
                >
                  {a.word}{' '}
                </span>
              ))}
            </div>
          ) : (
            <Empty icon={Mic} title="Ucapan belum terdeteksi">
              Kata tidak dinilai tanpa transkripsi yang dapat dibaca.
            </Empty>
          )}

          <div className="panel mt-20">
            <h2 className="section-title" style={{marginTop: 0}}>
              Transkripsi {data.reviewed ? 'hasil tinjauan' : 'otomatis'}
            </h2>
            <p className="muted" data-testid="session-transcript">
              {data.transcript || 'Tidak ada ucapan yang terdeteksi.'}
            </p>

            {pron && (
              <div className="panel mt-20" data-testid="pronunciation-panel">
                <h2 className="section-title" style={{marginTop: 0}}>
                  Kejelasan pelafalan (model anak Bahasa Indonesia)
                </h2>
                <p className="metric-value" style={{margin: '4px 0'}}>
                  {pron.mean_confidence ?? '—'}
                  <small>{pron.mean_confidence != null ? '% rata-rata kepercayaan akustik' : 'Belum dapat dinilai'}</small>
                </p>
                {pron.coverage_percent != null && (
                  <p className="readable-note" data-testid="pronunciation-coverage">
                    Rerata dihitung dari {pron.words_matched} dari {pron.words_total} kata bacaan yang terdengar cocok (cakupan {pron.coverage_percent}%).
                  </p>
                )}
                {pron.weak_words?.length > 0 ? (
                  <div className="dwell-list mt-20">
                    {pron.weak_words.map(w => (
                      <Link key={w.index} className="dwell-chip" to={`/pronunciation?word=${encodeURIComponent(w.word)}`}>
                        <b>{w.word}</b>
                        <small>{Math.round(w.conf * 100)}% kepercayaan model · latih</small>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className="muted">Belum ada kata dengan pelafalan yang ditandai oleh model.</p>
                )}
                <p className="readable-note">
                  Model: {pron.model}. Terdengar oleh model: “{pron.transcript || '—'}”.
                </p>
              </div>
            )}

            <div className="mini-stat-strip mt-20" data-testid="wer-detail">
              <div className="mini-stat">
                <span>
                  WER
                  {m.wer_source === 'transkrip_otomatis'
                    ? ' (otomatis)'
                    : m.wer_source === 'transkrip_manual'
                      ? ' (tinjauan)'
                      : ''}
                </span>
                <strong>{m.wer == null ? '—' : `${m.wer}%`}</strong>
              </div>
              <div className="mini-stat">
                <span>Substitusi</span>
                <strong>{m.substitutions ?? '—'}</strong>
              </div>
              <div className="mini-stat">
                <span>Terlewat</span>
                <strong>{m.deletions ?? '—'}</strong>
              </div>
              <div className="mini-stat">
                <span>Tambahan</span>
                <strong>{m.insertions ?? '—'}</strong>
              </div>
              {m.asr_confidence != null && (
                <div className="mini-stat">
                  <span>Keyakinan transkrip</span>
                  <strong>
                    {m.asr_confidence}%{!m.speech_reliable && ' (tinjau)'}
                  </strong>
                </div>
              )}
            </div>

            {(m.reading_error_rate != null || m.asr_wer != null) && (
              <div className="mini-stat-strip mt-20" data-testid="error-split">
                <div className="mini-stat">
                  <span>Galat membaca (vs tinjauan)</span>
                  <strong>{m.reading_error_rate ?? '—'}%</strong>
                </div>
                <div className="mini-stat">
                  <span>Galat mesin (ASR WER)</span>
                  <strong>{m.asr_wer ?? '—'}%</strong>
                </div>
              </div>
            )}

            {m.asr_uncertain_words?.length > 0 && (
              <p className="readable-note" data-testid="asr-uncertain">
                Kata yang kurang yakin ditranskripsi: {m.asr_uncertain_words.join(', ')}.
              </p>
            )}
          </div>

          {editing && (
            <form
              className="form-stack mt-20"
              onSubmit={async e => {
                if (await review(e)) setEditing(false);
              }}
            >
              <label>
                Transkripsi yang benar-benar terdengar
                <textarea
                  data-testid="corrected-transcript"
                  name="transcript"
                  required
                  defaultValue={data.transcript}
                  maxLength={10000}
                />
              </label>
              <p className="readable-note">
                Ketik ucapan yang benar-benar terdengar, bukan teks yang seharusnya dibaca. Membuka teks bacaan asli di atas dapat membantu membandingkan. Koreksi ini menghitung ulang metrik; transkrip otomatis awal tetap tersimpan.
              </p>
              <label>
                Catatan koreksi (opsional)
                <textarea data-testid="review-note" name="note" maxLength={2000} />
              </label>
              <Action data-testid="save-review" busy={busy} type="submit">
                Simpan & hitung ulang
              </Action>
            </form>
          )}

          {data.reviews.length > 0 && (
            <details className="details-list mt-20">
              <summary data-testid="review-history-toggle">Riwayat {data.reviews.length} koreksi</summary>
              {data.reviews.map((r, i) => (
                <p key={i} data-testid={`review-history-${i}`}>
                  {dateLabel(r.created_at)} — {r.note || 'Transkripsi diperbarui'}
                </p>
              ))}
            </details>
          )}
        </section>
      )}

      {tab === 'gaze' && (
        <section data-testid="gaze-analysis">
          <h2 className="section-title">Analisis pelacakan mata</h2>
          {!m.gaze_analyzable && !m.gaze_usable ? (
            <Empty icon={Eye} title="Tatapan belum terekam cukup">
              Lakukan kalibrasi mata sebelum membaca. Sampel tatapan minimal 20 titik diperlukan untuk analisis.
            </Empty>
          ) : (
            <>
              {!m.gaze_usable && (
                <Notice warning>
                  Kalibrasi/cakupan sampel belum memenuhi syarat ({m.calibration_valid ? 'kalibrasi layak' : 'kalibrasi belum layak'}, cakupan {m.gaze_coverage}%). Pola di bawah hanya gambaran awal.
                </Notice>
              )}
              <div className="stats-grid gaze-stats">
                {[
                  ['Fiksasi', m.fixations ?? '—'],
                  ['Rerata fiksasi', m.mean_fixation_ms != null ? `${Math.round(m.mean_fixation_ms)} ms` : '—'],
                  ['Regresi dalam baris', g.regressions_within_line ?? m.regressions ?? '—'],
                  ['Regresi antar baris', g.regressions_between_line ?? '—'],
                  ['Kata tertatap', g.words_fixated_percent != null ? `${g.words_fixated_percent}%` : '—'],
                  ['Keteraturan alur', g.reading_order_percent != null ? `${g.reading_order_percent}%` : '—'],
                  ['Di area teks', m.on_text_percent != null ? `${m.on_text_percent}%` : '—'],
                  ['Sampel', `${m.gaze_samples} · ${m.gaze_rate_hz ?? '—'} Hz`],
                ].map(([name, v], i) => (
                  <div className="stat" key={name}>
                    <div>
                      <strong data-testid={`gaze-stat-${i}`}>{v}</strong>
                      <small>{name}</small>
                    </div>
                  </div>
                ))}
              </div>
              <GazeReplay session={data} />
              {m.word_observations?.length > 0 && (
                <details className="panel mt-20">
                  <summary>Durasi tatapan dan ucapan per kata ({m.word_observations.length})</summary>
                  <p className="muted" style={{marginTop: 8}}>
                    Pengamatan webcam dan transkrip otomatis asli untuk kata yang dapat dicocokkan.
                  </p>
                  <div className="table-wrap mt-20">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Posisi</th>
                          <th>Kata</th>
                          <th>Fiksasi pertama (ms)</th>
                          <th>Kunjungan pertama (ms)</th>
                          <th>Fiksasi pada kunjungan pertama</th>
                          <th>Total tatapan (ms)</th>
                          <th>Ucapan (ms)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {m.word_observations.map(w => (
                          <tr key={w.display_index}>
                            <td>{w.display_index + 1}</td>
                            <td>{w.word}</td>
                            <td>{w.first_fixation_ms}</td>
                            <td>{w.first_visit_ms}</td>
                            <td>{w.first_visit_fixations}</td>
                            <td>{w.total_fixation_ms}</td>
                            <td>{w.asr_word_duration_ms}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              )}
              {g.longest_dwell?.length > 0 && (
                <section className="panel mt-20">
                  <h3 className="section-title" style={{marginTop: 0}}>Kata yang paling lama ditatap</h3>
                  <p className="muted">Durasi tatap panjang sering menandakan kata yang sedang diurai. Latih kata ini di fitur Pelafalan.</p>
                  <div className="dwell-list mt-20">
                    {g.longest_dwell.map(w => (
                      <Link
                        key={w.index}
                        to={`/pronunciation?word=${encodeURIComponent(w.word)}`}
                        className="dwell-chip"
                        data-testid={`dwell-word-${w.index}`}
                      >
                        <b>{w.word}</b>
                        <small>{Math.round(w.ms)} ms · {w.visits}× dikunjungi</small>
                      </Link>
                    ))}
                  </div>
                </section>
              )}
              <details className="panel mt-20">
                <summary>Detail teknis & sampling webcam</summary>
                <p className="readable-note">
                  Fiksasi dideteksi dengan I-DT (dispersi 80 px, minimal 120 ms) lalu dipetakan ke baris dan kata terdekat. Webcam tidak setara dengan eye-tracker 250 Hz.
                </p>
                {m.gaze_sampling && (
                  <p className="readable-note" data-testid="gaze-sampling">
                    Sampling aktual: {m.gaze_sampling.effective_rate_hz ?? '—'} Hz (target {m.gaze_sampling.expected_hz} Hz) · interval median {m.gaze_sampling.interval_median_ms ?? '—'} ms, p95 {m.gaze_sampling.interval_p95_ms ?? '—'} ms · celah &gt;0,5 detik: {m.gaze_sampling.large_gaps} · dibuang: {m.gaze_sampling.duplicates} duplikat, {m.gaze_sampling.out_of_range} di luar durasi, {m.gaze_sampling.invalid} tidak valid.
                  </p>
                )}
              </details>
            </>
          )}
        </section>
      )}

      {tab === 'details' && (
        <div className="panel details-list" data-testid="session-details">
          <h2 className="section-title" style={{marginTop: 0}}>Metadata sesi</h2>
          <div className="detail-kv-grid">
            <div className="detail-kv-item">
              <span>ID sesi: </span>
              <strong>{data.id}</strong>
            </div>
            <div className="detail-kv-item">
              <span>Durasi: </span>
              <strong>{typeof data.duration === 'number' ? `${data.duration.toFixed(1)} detik` : 'Belum tersedia'}</strong>
            </div>
            <div className="detail-kv-item">
              <span>Modalitas: </span>
              <strong>{data.mode}</strong>
            </div>
            <div className="detail-kv-item">
              <span>Model ucapan: </span>
              <strong>{data.speech_model || 'Tidak digunakan'}</strong>
            </div>
            <div className="detail-kv-item">
              <span>Model pelafalan: </span>
              <strong>{pron?.model || 'Tidak digunakan'}</strong>
            </div>
            <div className="detail-kv-item">
              <span>Kalibrasi mata: </span>
              <strong>
                {data.calibration?.median_error != null
                  ? `galat ${(data.calibration.median_error * 100).toFixed(1)}% · ${data.calibration.validation_samples} sampel`
                  : 'tidak dilakukan'}
              </strong>
            </div>
            <div className="detail-kv-item">
              <span>Jeda ≥0,5 detik: </span>
              <strong>{m.pauses ?? 'Tidak diukur'}</strong>
            </div>
            <div className="detail-kv-item">
              <span>Retensi: </span>
              <strong>{data.retention_days ?? 'Belum tersedia'} hari sejak {dateLabel(data.created_at)}</strong>
            </div>
            <div className="detail-kv-item">
              <span>Data mentah video/audio: </span>
              <strong>Tidak disimpan</strong>
            </div>
          </div>

          <h3 className="section-title">Arti metrik</h3>
          <dl className="glossary-cards" data-testid="metric-glossary">
            {GLOSSARY.map(([term, text]) => (
              <div className="glossary-card" key={term}>
                <dt>{term}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <Dialog open={limitationsOpen} onOpenChange={setLimitationsOpen}>
        <DialogContent className="limitations-dialog" data-testid="limitations-dialog">
          <DialogHeader>
            <DialogTitle>Batasan interpretasi analisis</DialogTitle>
            <DialogDescription>
              Cakupan metode dan aturan awal yang perlu dipertimbangkan saat meninjau hasil bersama siswa.
            </DialogDescription>
          </DialogHeader>
          <div className="limitations-grid">
            {(data.limitations || []).map((l, i) => (
              <div className="limitation-item" key={l}>
                <span className="limitation-badge">{limitationTopic(l, i)}</span>
                <p>{l}</p>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
