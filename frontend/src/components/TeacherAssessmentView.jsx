import {AssessmentAnalytics} from './analytics/AssessmentAnalytics';

export function TeacherAssessmentView(props) {
  return <section className="analysis-view teacher-assessment"><h1 id="analysis-heading">Analisis sesi membaca</h1><p className="muted">Tinjau data, rekomendasi latihan, dan laporan untuk pendampingan siswa.</p><AssessmentAnalytics {...props}/></section>;
}
