"use client";
import Link from 'next/link';
import {useCallback,useEffect,useState} from 'react';
import {FiArrowRight,FiBookOpen} from 'react-icons/fi';
import {useAuth} from './auth-provider';
import {useLocale} from './locale-provider';

type Pearl={id:string;title:string;content:string;noteType:string};
export function DashboardPearlPreview(){
 const {request}=useAuth();const {translate}=useLocale();
 const [pearl,setPearl]=useState<Pearl|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 const reload=useCallback(()=>setRetry(value=>value+1),[]);
 useEffect(()=>{let current=true;setError(false);
  void request<{data:Pearl[]}>('/notebook/notes?note_type=PEARL&limit=1').then(result=>{if(current)setPearl(result.data?.find(note=>note.noteType==='PEARL')||null);}).catch(()=>{if(current)setError(true);});
  return ()=>{current=false;};
 },[request,retry]);
 if(!pearl&&!error)return null;
 return <section className="student-pearl-preview" aria-label={translate("Professor's Pearls")}>
  <header><FiBookOpen/><h2>{translate("Professor's Pearls")}</h2><Link href="/notebook">{translate('Open notebook')}<FiArrowRight/></Link></header>
  {error?<p role="status">{translate('Your saved pearls could not load.')} <button type="button" onClick={reload}>{translate('Try again')}</button></p>:pearl&&<><h3>{pearl.title}</h3><p>{pearl.content}</p><Link href={`/notebook/pearl?note=${encodeURIComponent(pearl.id)}`}>{translate('Open pearl')}<FiArrowRight/></Link></>}
 </section>;
}
