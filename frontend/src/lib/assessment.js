// Presentation helpers only: never infer scores or run assessment algorithms here.
export const numeric = value => typeof value === 'number' && Number.isFinite(value);
export const metricLabel = value => numeric(value) ? value.toLocaleString('id-ID', {maximumFractionDigits: 2}) : '—';

export function practiceWords(session) {
  const m = session.metrics || {}, words = new Map();
  const add = item => {
    const word = item.word?.trim();
    if (word && !words.has(word.toLocaleLowerCase('id-ID'))) words.set(word.toLocaleLowerCase('id-ID'), word);
  };
  (m.multimodal?.agreement_words || []).forEach(add);
  if (m.speech_reliable || session.reviewed) {
    (m.annotations || []).filter(a => ['substitute', 'delete'].includes(a.type)).forEach(add);
    (m.pronunciation?.weak_words || []).forEach(add);
  }
  if (m.gaze_usable) (m.gaze?.longest_dwell || []).forEach(add);
  return [...words.values()];
}

export function practiceTarget(session) {
  const profile = session.profile || '';
  if (profile.includes('ketepatan')) return {to: '/pronunciation', label: 'Ayo, latihan kata!', hint: 'Dengarkan, lalu ucapkan bersama CORTI.'};
  if (profile.includes('fokus')) return {to: '/reading?mode=gaze', label: 'Ayo, ikuti bacaan!', hint: 'Ikuti kata, satu baris setiap kali.'};
  return {to: '/reading', label: 'Ayo, membaca lagi!', hint: 'Baca pelan-pelan bersama pendamping.'};
}

export function normalizeSession(data) {
  const m = data.metrics || {};
  return {...data, recommendations: data.recommendations || [], limitations: data.limitations || [], reviews: data.reviews || [],
    gaze_points: data.gaze_points || [], layouts: data.layouts || [],
    metrics: {...m, annotations: m.annotations || [], multimodal: m.multimodal ? {
      ...m.multimodal, basis: m.multimodal.basis || 'Belum tersedia', agreement_words: m.multimodal.agreement_words || []
    } : null}};
}
