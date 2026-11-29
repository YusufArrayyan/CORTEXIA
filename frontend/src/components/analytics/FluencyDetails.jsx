import {metricLabel, numeric} from '../../lib/assessment';

export const FLUENCY_METRICS = [
  ['wpm', 'Kecepatan ujaran', 'kata/menit'],
  ['articulation_rate_syllables_per_sec', 'Laju artikulasi', 'suku kata/detik'],
  ['mlr_syllables_per_run', 'Panjang rata-rata rangkaian ujaran', 'suku kata/rangkaian'],
  ['pause_frequency_per_min', 'Frekuensi jeda', 'jeda/menit'],
  ['mean_pause_duration_sec', 'Durasi rata-rata jeda', 'detik']
];
export function FluencyDetails({fluency: f = {}}) {
  return <details className="panel details-list" open><summary>Kelancaran ujaran & deteksi suara (VAD)</summary>
    <p>Berdasarkan rekaman dan transkrip otomatis asli. Kecepatan ujaran mengecualikan hening awal dan akhir; berbeda dari kecepatan pada ringkasan.</p>
    <div className="table-wrap"><table className="data-table"><thead><tr><th>Metrik</th><th>Hasil</th><th>Satuan</th></tr></thead><tbody>{FLUENCY_METRICS.map(([key, label, unit]) => <tr key={key}><th scope="row">{label}</th><td>{numeric(f?.[key]) ? metricLabel(f[key]) : 'Belum tersedia'}</td><td>{unit}</td></tr>)}</tbody></table></div>
    <dl className="glossary">{[['utterance_duration_sec', 'Rentang ujaran (detik)'], ['articulation_duration_sec', 'Durasi suara aktif (detik)'], ['run_count', 'Rangkaian ujaran'], ['long_pause_count', 'Jeda VAD ≥0,5 detik']].map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{numeric(f?.[key]) ? metricLabel(f[key]) : 'Belum tersedia'}</dd></div>)}</dl>
    <p className="readable-note">Metode tersimpan: {f?.method_version || 'Belum tersedia'}. Sumber transkrip: {f?.transcript_source || 'Belum tersedia'}. Suku kata diperkirakan dari ejaan, bukan pengukuran fonem. Segmen/waveform VAD tidak disimpan; tidak ada grafik suara rekonstruksi.</p>
    {!!f?.qc_flags?.length && <p>Catatan kualitas: {f.qc_flags.join(', ')}</p>}
  </details>;
}
