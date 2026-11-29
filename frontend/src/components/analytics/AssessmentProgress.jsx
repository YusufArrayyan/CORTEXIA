import {Link} from 'react-router-dom';
import {LineChart,Line,XAxis,YAxis,Tooltip,ResponsiveContainer,CartesianGrid} from 'recharts';
import {dateLabel} from '../../lib/api';
import {numeric,metricLabel} from '../../lib/assessment';
import {Empty,Notice} from '../Common';
import {BookOpen} from 'lucide-react';

const measures = [['accuracy','Ketepatan kata','%'],['wpm','Kecepatan membaca','kata/menit'],['on_text_percent','Tatapan pada teks','%']];
export function AssessmentProgress({sessions,students,selected,onSelect}) {
  // Never connect measurements from different children into one development curve.
  const rows = selected ? sessions.filter(s=>s.student_id===selected).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)) : [];
  const points = rows.map((s,i)=>({session:i+1,date:dateLabel(s.created_at),title:s.text_title,
    ...Object.fromEntries(measures.map(([key])=>[key, numeric(s.metrics?.[key]) && (key==='on_text_percent' ? s.metrics?.gaze_usable : s.metrics?.speech_reliable || s.reviewed) ? s.metrics[key] : null]))}));
  return <section><div className="section-toolbar"><h2>Perkembangan setiap pembaca</h2><label>Profil membaca <select className="field" data-testid="trends-filter" value={selected} onChange={e=>onSelect(e.target.value)}><option value="">Pilih pembaca</option>{students.map(s=><option key={s.id} value={s.id}>{s.alias}</option>)}</select></label></div>
    {!selected ? <Empty icon={BookOpen} title="Pilih satu profil membaca">Grafik mengikuti sesi dari pembaca yang sama.</Empty> : !rows.length ? <Empty title="Belum ada asesmen">Perkembangan akan tampil setelah siswa menyelesaikan sesi.</Empty> : <>
      {measures.map(([key,label,unit])=><section className="panel mb-20" key={key}><h3>{label}</h3>{points.some(p=>p[key]!=null)?<div className="progress-chart" data-testid={`progress-chart-${key}`}><ResponsiveContainer width="100%" height="100%" initialDimension={{width:600,height:230}}><LineChart data={points}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="session" allowDecimals={false} label={{value:'Urutan sesi',position:'insideBottom',offset:-2}}/><YAxis domain={unit==='%'?[0,100]:[0,'auto']} width={55}/><Tooltip labelFormatter={(v,p)=>p?.[0]?.payload?`${p[0].payload.date} · ${p[0].payload.title}`:`Sesi ${v}`} formatter={v=>[`${metricLabel(v)} ${unit}`,label]}/><Line dataKey={key} name={label} stroke="#6653a5" strokeWidth={3} dot={{r:4}} connectNulls={false} isAnimationActive={false}/></LineChart></ResponsiveContainer></div>:<p>Belum ada data yang memenuhi syarat untuk grafik ini.</p>}</section>)}
      <details className="panel"><summary>Data sesi dan rekomendasi latihan</summary><div className="table-wrap"><table className="data-table"><thead><tr><th>Tanggal / bacaan</th>{measures.map(([key,label])=><th key={key}>{label}</th>)}<th>Tindak lanjut</th></tr></thead><tbody>{rows.map(s=><tr key={s.id}><th scope="row">{dateLabel(s.created_at)}<p>{s.text_title}</p></th>{measures.map(([key,,unit])=><td key={key}>{numeric(s.metrics?.[key])?`${metricLabel(s.metrics[key])} ${unit}`:'Belum tersedia'}</td>)}<td><p>{s.recommendations?.[0]||'Tinjau kualitas data bersama pendamping.'}</p><Link to={`/results/${s.id}?view=analysis`}>Detail sesi & PDF</Link></td></tr>)}</tbody></table></div></details>
    </>}
    <Notice>Grafik hanya memakai modalitas yang memenuhi syarat. Data lain tetap tersedia pada detail sesi. Perbedaan bacaan, status tinjauan, dan kualitas rekaman perlu dipertimbangkan; ini bukan norma usia.</Notice>
  </section>;
}
