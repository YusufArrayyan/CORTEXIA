import {Action} from './Common';
import {AssessmentAnalytics} from './analytics/AssessmentAnalytics';

export function StudentAnalysisDetail({onSummary, ...props}) {
  return <section className="analysis-view"><Action kind="ghost" onClick={onSummary} data-testid="back-to-summary">Kembali ke ringkasan</Action><h1 tabIndex={-1} id="analysis-heading">Detail analisis siswa</h1><p className="muted">Baca hasil ini bersama pendamping.</p><AssessmentAnalytics {...props}/></section>;
}
