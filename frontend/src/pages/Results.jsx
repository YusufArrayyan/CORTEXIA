import {useState,useEffect,useRef} from 'react';
import {useParams,useSearchParams} from 'react-router-dom';
import {toast} from 'sonner';
import {api,message} from '../lib/api';
import {normalizeSession} from '../lib/assessment';
import {useAuth} from '../components/Auth';
import {Back,Loading} from '../components/Common';
import {StudentResultSummary} from '../components/StudentResultSummary';
import {StudentAnalysisDetail} from '../components/StudentAnalysisDetail';
import {TeacherAssessmentView} from '../components/TeacherAssessmentView';
import '../assessment.css';

export default function Results(){
 const {id}=useParams(),{user}=useAuth(),[query,setQuery]=useSearchParams();
 const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const detail=query.get('view')==='analysis';
 const previousDetail=useRef(detail);
 useEffect(()=>{let active=true;setData(null);setError('');api.get(`/sessions/${id}`).then(r=>{if(active)setData(normalizeSession(r.data));}).catch(e=>{if(active)setError(message(e));});return()=>{active=false;};},[id]);
 const download=async()=>{try{const r=await api.get(`/sessions/${id}/report`,{responseType:'blob'});const url=URL.createObjectURL(r.data);const a=document.createElement('a');a.href=url;a.download=`CORTEXIA-${id.slice(0,8)}.pdf`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){toast.error(message(e));}};
 const review=async e=>{e.preventDefault();setBusy(true);try{const r=await api.patch(`/sessions/${id}/review`,Object.fromEntries(new FormData(e.target)));setData(normalizeSession(r.data));toast.success('Transkripsi dan metrik diperbarui.');return true;}catch(e){toast.error(message(e));return false;}finally{setBusy(false);}};
 const showDetail=value=>{const next=new URLSearchParams(query);if(value)next.set('view','analysis');else next.delete('view');setQuery(next);};
 useEffect(()=>{if(previousDetail.current!==detail){previousDetail.current=detail;const heading=document.getElementById(detail?'analysis-heading':'summary-heading');heading?.focus();heading?.scrollIntoView?.({block:'start'});}},[detail]);
 if(error)return <div className="page"><Back to="/progress"/><p className="error" data-testid="results-error">{error}</p></div>;
 if(!data)return <Loading/>;
 const shared={session:data,download,review,busy,canReview:user?.role==='teacher'};
 return <div className="page assessment-page"><Back to={user?.role==='teacher'?'/teacher':'/progress'} text={user?.role==='teacher'?'Kembali ke dashboard guru':'Kembali ke perkembangan'}/>
 {user?.role==='teacher'?<TeacherAssessmentView key={id} {...shared}/>:detail?<StudentAnalysisDetail key={id} {...shared} onSummary={()=>showDetail(false)}/>:<StudentResultSummary session={data} onDetails={()=>showDetail(true)}/>}</div>;
}
