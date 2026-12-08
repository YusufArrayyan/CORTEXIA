export const METRIC_HELP = {
  accuracy: 'Persentase kata bacaan yang terucap tepat (100% − WER). Di bawah 80% disarankan latihan ketepatan kata.',
  wpm: 'Jumlah kata yang terucap per menit. Di bawah 60 kata/menit disarankan latihan kelancaran (aturan awal, bukan norma usia).',
  on_text_percent: 'Porsi titik tatapan yang jatuh di area teks. Di bawah 65% berarti pandangan sering keluar dari bacaan.',
};

export const GLOSSARY = [
  ['WER (word error rate)', 'Persentase kata yang tertukar, terlewat, atau tertambah dibanding teks bacaan. Semakin kecil semakin baik.'],
  ['WPM', 'Kata per menit: jumlah kata terucap dibagi durasi rekaman.'],
  ['Keyakinan transkripsi', 'Rerata keyakinan kata dari model transkripsi. Di bawah 60% transkrip perlu didengar ulang pendamping.'],
  ['Cakupan gaze', 'Jumlah sampel tatapan dibanding target 8 sampel/detik. Minimal 30% agar pola tatapan layak dibaca.'],
  ['Pandangan di area teks', 'Porsi sampel tatapan yang jatuh di dalam area bacaan.'],
  ['Regresi', 'Perpindahan pandangan kembali ke kata atau baris sebelumnya.'],
  ['Galat membaca vs ASR WER', 'Sebelum koreksi, WER mencampur salah dengar mesin dan salah baca anak. Setelah pendamping mengoreksi transkrip, galat membaca dihitung dari transkrip tinjauan dan ASR WER mengukur galat mesin.'],
  ['Kualitas sesi', 'Layak: suara andal dan tatapan memadai. Parsial: hanya salah satu. Belum cukup: keduanya belum memenuhi syarat.'],
  ['Bukti gabungan', 'Kata yang salah diucap sekaligus lama ditatap (≥1,5× median) atau dikunjungi ulang. Kecocokan = porsi kata salah ucap yang juga sulit menurut tatapan.'],
];

export const QUALITY_LABELS = {
  layak: 'Data layak',
  parsial: 'Data parsial',
  tidak_cukup: 'Data belum cukup',
};

export function metricStatus(id, value) {
  if (value == null || !Number.isFinite(value)) {
    return {tone: 'neutral', label: 'Belum dapat dinilai'};
  }
  if (id === 'accuracy') {
    return value < 80
      ? {tone: 'warn', label: 'Perlu latihan · target ≥ 80%'}
      : {tone: 'ok', label: 'Memenuhi target (≥ 80%)'};
  }
  if (id === 'wpm') {
    return value < 60
      ? {tone: 'warn', label: 'Perlu kelancaran · target ≥ 60'}
      : {tone: 'ok', label: 'Lancar · target ≥ 60'};
  }
  return value < 65
    ? {tone: 'warn', label: 'Sering keluar teks · target ≥ 65%'}
    : {tone: 'ok', label: 'Fokus baik · target ≥ 65%'};
}

export function splitQualityReason(text) {
  const raw = String(text || '').trim().replace(/\.$/, '');
  const ok = raw.startsWith('Suara memadai') || raw.startsWith('Tatapan memadai');
  const paren = raw.match(/^([^(]+)\((.+)\)$/);
  if (paren) {
    return {ok, title: paren[1].trim(), detail: paren[2].trim()};
  }
  const colon = raw.match(/^([^:]+):\s*(.+)$/);
  if (colon) {
    return {ok, title: colon[1].trim(), detail: colon[2].trim()};
  }
  return {ok, title: raw, detail: ''};
}

const LIMITATION_TOPICS = [
  ['Akurasi kata', 'Akurasi kata'],
  ['Keyakinan transkripsi', 'Keyakinan transkrip'],
  ['Kepercayaan pelafalan', 'Model pelafalan'],
  ['Batas 20% WER', 'Ambang latihan awal'],
  ['Fiksasi webcam', 'Pelacakan webcam'],
  ['Fusi suara', 'Bukti gabungan'],
  ['Sebelum koreksi', 'Pemisahan galat WER'],
  ['Data suara yang belum andal', 'Kelayakan suara'],
];

export function limitationTopic(text, index) {
  const found = LIMITATION_TOPICS.find(([prefix]) => String(text || '').startsWith(prefix));
  return found ? found[1] : `Catatan ${index + 1}`;
}

export function fusionTakeaway(fused) {
  if (!fused?.multimodal_complete) {
    return fused?.explanation || '';
  }
  const s = fused.signals || {};
  if (s.word_accuracy_low && fused.concordant) {
    return 'Kesulitan ucapan dan tatapan muncul pada kata yang sama.';
  }
  if (s.word_accuracy_low && s.gaze_irregular) {
    return 'Temuan suara dan tatapan dicatat terpisah karena jarang terjadi di kata yang sama.';
  }
  if (s.word_accuracy_low) {
    return 'Hambatan lebih dominan pada ketepatan ucapan, sementara alur tatapan relatif teratur.';
  }
  if (s.fluency_low && s.gaze_irregular) {
    return 'Ketepatan kata baik, tetapi tempo baca lambat disertai alur tatapan tidak teratur.';
  }
  if (s.fluency_low) {
    return 'Ketepatan kata dan alur tatapan baik, namun kecepatan baca masih di bawah target.';
  }
  if (s.gaze_irregular) {
    return 'Ucapan sudah tepat, namun fokus pandangan pada baris bacaan masih perlu dibantu.';
  }
  return 'Tidak ada hambatan menonjol pada suara maupun tatapan.';
}
