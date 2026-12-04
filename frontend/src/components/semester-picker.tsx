"use client";
import { FiCheck } from "react-icons/fi";
import { useLocale } from "./locale-provider";
export function SemesterPicker({value,onChange}:{value:number;onChange:(value:number)=>void}) {
  const {locale}=useLocale();
  return <fieldset className="journey-semesters"><legend>{locale==="ar"?"اختر الفصل الدراسي":"Choose your semester"}</legend>{[1,2,3,4].map(year=><div className="journey-year" key={year}><span>{locale==="ar"?"السنة":"Year"} {year}</span>{[year*2-1,year*2].map(semester=><label key={semester} className={value===semester?"is-selected":""}><input type="radio" name="current_semester" value={semester} checked={value===semester} onChange={()=>onChange(semester)}/><span>{locale==="ar"?"الفصل":"Semester"} {semester}</span>{value===semester&&<FiCheck aria-hidden="true"/>}</label>)}</div>)}</fieldset>;
}
