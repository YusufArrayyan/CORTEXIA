import {Link} from 'react-router-dom';
import {BookOpen, Eye, Mic, Sparkles, FileSearch} from 'lucide-react';
import {Action} from './Common';
import {dateLabel} from '../lib/api';
import {metricLabel, numeric, practiceTarget, practiceWords} from '../lib/assessment';

export function StudentResultSummary({session, onDetails}) {
  const m = session.metrics, words = practiceWords(session), next = practiceTarget(session);
  const canSuggest = m.speech_reliable || session.reviewed || m.gaze_usable;
  const cards = [
    {id: 'accuracy', label: 'Ketepatan kata', value: m.accuracy, unit: '%', Icon: Mic, percent: true},
    {id: 'wpm', label: 'Kecepatan membaca', value: m.wpm, unit: 'kata/menit', Icon: BookOpen},
    {id: 'on_text_percent', label: 'Tatapan pada teks', value: m.on_text_percent, unit: '%', Icon: Eye, percent: true},
    {id: 'practice_words', label: 'Kata untuk dilatih', value: canSuggest ? words.length : null, unit: 'kata pilihan', Icon: Sparkles}
  ];
  return <section className="student-result" aria-labelledby="summary-heading">
    <header className="student-result-hero">
      <div><span className="eyebrow">SATU LANGKAH HEBAT HARI INI</span><h1 id="summary-heading" tabIndex={-1} data-testid="result-heading">Terima kasih sudah membaca!</h1><p>Ayo, lanjutkan petualanganmu.</p><p className="result-identity" data-testid="result-session-info">{session.student_alias || 'Pembaca'} · {session.text_title || 'Bacaan'} · {dateLabel(session.created_at)}</p></div>
      <img src={`${process.env.PUBLIC_URL}/assets/twirli-corti.png`} alt="TWIRLI dan CORTI menyambutmu dengan ceria" width="256" height="256"/>
    </header>
    <div className="student-metrics">{cards.map(({id, label, value, unit, Icon, percent}) => <article className={`student-metric student-metric-${id}`} key={id}>
      <span className="student-metric-icon"><Icon size={24} aria-hidden="true"/></span><h2>{label}</h2>
      <p className="student-metric-value" data-testid={`metric-${id}`}>{metricLabel(value)}<span>{numeric(value) ? unit : 'Belum tersedia'}</span></p>
      {percent && numeric(value) && value >= 0 && value <= 100 && <progress max="100" value={value} aria-label={label}/>}
      {id === 'accuracy' && numeric(value) && !session.reviewed && <small>Hasil otomatis · cek bersama</small>}
      {id === 'on_text_percent' && numeric(value) && !m.gaze_usable && <small>Perlu dicek bersama</small>}
    </article>)}</div>
    <div className="student-next-grid"><section className="panel student-words"><h2>Kata untuk petualangan berikutnya</h2>
      {words.length ? <><div className="dwell-list">{words.slice(0,6).map(word => <Link className="dwell-chip" key={word} to={`/pronunciation?word=${encodeURIComponent(word)}`}>{word}</Link>)}</div>{words.length>6&&<details className="student-more-words"><summary>Lihat {words.length-6} kata lainnya</summary><div className="dwell-list">{words.slice(6).map(word=><Link className="dwell-chip" key={word} to={`/pronunciation?word=${encodeURIComponent(word)}`}>{word}</Link>)}</div></details>}</> : <p>{canSuggest ? 'Belum ada kata yang ditandai. Ayo, terus berlatih!' : 'Pilih kata latihan bersama pendamping, ya.'}</p>}
    </section><section className="student-practice"><Sparkles size={28} aria-hidden="true"/><h2>Siap mencoba lagi?</h2><p>{next.hint}</p><Link to={next.to} className="action" data-testid="adaptive-next-practice">{next.label}</Link><Link to="/games" className="text-button" data-testid="result-games">Bermain bersama CORTI</Link></section></div>
    <footer className="student-detail-entry"><div><Action kind="ghost" onClick={onDetails} data-testid="show-analysis"><FileSearch size={20}/>Lihat Detail Analisis</Action><p>Lihat hasil lebih lengkap bersama pendamping.</p></div><small>Hasil pengamatan awal, bukan diagnosis klinis.</small></footer>
  </section>;
}
