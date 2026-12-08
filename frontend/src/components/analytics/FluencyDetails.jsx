import {Info} from 'lucide-react';
import {metricLabel, numeric} from '../../lib/assessment';
import {Popover, PopoverContent, PopoverTrigger} from '../ui/popover';

export const FLUENCY_METRICS = [
  ['wpm', 'Kecepatan ujaran', 'kata/menit'],
  ['articulation_rate_syllables_per_sec', 'Laju artikulasi', 'suku kata/detik'],
  ['mlr_syllables_per_run', 'Panjang rata-rata rangkaian ujaran', 'suku kata/rangkaian'],
  ['pause_frequency_per_min', 'Frekuensi jeda', 'jeda/menit'],
  ['mean_pause_duration_sec', 'Durasi rata-rata jeda', 'detik'],
];

export function FluencyDetails({fluency: f = {}}) {
  return (
    <details className="panel details-list mb-20">
      <summary>Kelancaran ujaran & deteksi suara (VAD)</summary>
      <div className="fluency-head mt-20">
        <p className="muted" style={{margin: 0}}>
          Berdasarkan rekaman dan transkrip otomatis asli (tanpa hening awal/akhir).
        </p>
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className="info-dot-btn" aria-label="Catatan metode VAD">
              <Info size={15} />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="analytics-popover">
            <strong>Metode & keterbatasan VAD</strong>
            <p>
              Metode: {f?.method_version || 'Belum tersedia'}. Sumber: {f?.transcript_source || 'Belum tersedia'}.
              Suku kata diperkirakan dari ejaan, bukan pengukuran fonem. Segmen/waveform VAD tidak disimpan.
            </p>
          </PopoverContent>
        </Popover>
      </div>
      <div className="table-wrap mt-20">
        <table className="data-table">
          <thead>
            <tr>
              <th>Metrik</th>
              <th>Hasil</th>
              <th>Satuan</th>
            </tr>
          </thead>
          <tbody>
            {FLUENCY_METRICS.map(([key, label, unit]) => (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td>{numeric(f?.[key]) ? metricLabel(f[key]) : 'Belum tersedia'}</td>
                <td>{unit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="detail-kv-grid mt-20">
        {[
          ['utterance_duration_sec', 'Rentang ujaran (detik)'],
          ['articulation_duration_sec', 'Durasi suara aktif (detik)'],
          ['run_count', 'Rangkaian ujaran'],
          ['long_pause_count', 'Jeda VAD ≥0,5 detik'],
        ].map(([key, label]) => (
          <div className="detail-kv-item" key={key}>
            <span>{label}</span>
            <strong>{numeric(f?.[key]) ? metricLabel(f[key]) : 'Belum tersedia'}</strong>
          </div>
        ))}
      </div>
      {!!f?.qc_flags?.length && (
        <p className="readable-note">Catatan kualitas: {f.qc_flags.join(', ')}</p>
      )}
    </details>
  );
}
