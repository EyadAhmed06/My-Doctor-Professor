"use client";
import Link from "next/link";
import { scopedTeachingHref } from "./teaching-scope";
import "./instructor-refinement.css";
import { useTeachingScope } from "./teaching-scope";

import { DrugReferenceManager } from "./drug-reference-manager";
import { ContentRecordActions } from "./content-record-actions";
import { ChangeEvent, DragEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FiBookOpen, FiCheckCircle, FiEdit3, FiFile, FiImage, FiRefreshCw, FiTrash2, FiUploadCloud, FiVideo, FiArrowLeft, FiArrowRight, FiX, FiEye, FiLayers } from "react-icons/fi";
import { apiBaseUrl } from "@/lib/api";
import { useAuth } from "./auth-provider";
import { EmptyState, ErrorState, PageSkeleton } from "./async-state";
import { Panel, ProductShell, Progress } from "./product-shell";
import { useUx } from "./ux-provider";
import { weekHeading, weekLabel } from "@/lib/week-label";

type ResourceType="PDF"|"IMAGE"|"VIDEO";
type Resource={id:string;resourceName:string;resourceType:ResourceType;uploadStatus:string;fileSize:string|null;mimeType:string|null;description:string|null;originalFilename:string|null};
type Lecture={id:string;lectureNumber:number;title:string;isPublished:boolean;resources?:Resource[]};
type Week={id:string;weekNumber:number; showNumber?: boolean;title:string|null;lectures:Lecture[]};
type Semester={semesterNumber:number;title?:string|null};
type Course={id:string;courseCode:string;courseName:string;semester?:Semester;weeks?:Week[]};
type PageResponse<T>={data:T[]};

type UploadResult={status:number;message:string|null};

const maxBytes=52_428_800;
const accept="application/pdf,image/png,image/jpeg,image/webp,video/mp4,video/webm";

function typeFor(file:File):ResourceType|null{
  if(file.type==="application/pdf")return "PDF";
  if(["image/png","image/jpeg","image/webp"].includes(file.type))return "IMAGE";
  if(["video/mp4","video/webm"].includes(file.type))return "VIDEO";
  return null;
}
function sizeLabel(value:number){if(value<1024)return `${value} B`;if(value<1024*1024)return `${(value/1024).toFixed(1)} KB`;return `${(value/1024/1024).toFixed(1)} MB`;}
function uploadMessage(xhr:XMLHttpRequest){
  try{const payload=JSON.parse(xhr.responseText) as {message?:string|string[]};return Array.isArray(payload.message)?payload.message.join(". "):payload.message||null;}
  catch{return xhr.responseText?.trim()||null;}
}

export function ResourceUploadPage({ embedded = false }: { embedded?: boolean }){
  const { scope, ready, updateScope, refresh: refreshTeaching } = useTeachingScope();
  const {user,request,accessToken,refreshAccessToken}=useAuth();
  const {notify}=useUx();
  const inputRef=useRef<HTMLInputElement>(null);
  const activeUpload = useRef<XMLHttpRequest | null>(null);
  const uploadCancelled = useRef(false);
  const [courses,setCourses]=useState<Course[]>([]),[courseId,setCourseId]=useState(""),[course,setCourse]=useState<Course|null>(null),[lectureId,setLectureId]=useState("");
  const [resources,setResources]=useState<Resource[]>([]),[file,setFile]=useState<File|null>(null),[name,setName]=useState(""),[description,setDescription]=useState("");
  const [dragging,setDragging]=useState(false),[loading,setLoading]=useState(true),[detailLoading,setDetailLoading]=useState(false),[uploading,setUploading]=useState(false),[changingPublication,setChangingPublication]=useState(false),[progress,setProgress]=useState(0),[error,setError]=useState<string|null>(null);

  const [previewUrl, setPreviewUrl] = useState("");
  useEffect(() => { if (!file) { setPreviewUrl(""); return; } // Rebuild the preview with an explicit media MIME type instead of trusting
  // user-supplied File metadata when creating a navigable URL.
  const previewType = file.type === "application/pdf" ? "application/pdf"
    : file.type === "image/png" ? "image/png"
    : file.type === "image/jpeg" ? "image/jpeg"
    : file.type === "image/webp" ? "image/webp"
    : file.type === "video/mp4" ? "video/mp4"
    : file.type === "video/webm" ? "video/webm" : null;
  if (!previewType) { setPreviewUrl(""); return; }
  const url = URL.createObjectURL(new Blob([file], { type: previewType })); setPreviewUrl(url); return () => URL.revokeObjectURL(url); }, [file]);
  useEffect(() => () => { activeUpload.current?.abort(); }, []);

  const allowed=user?.role==="INSTRUCTOR"||user?.role==="SYSTEM_ADMIN";
  const lectures=useMemo(()=>course?.weeks?.flatMap(week=>week.lectures.map(lecture=>({...lecture,week})))||[],[course]);
  const selectedLecture=lectures.find(item=>item.id===lectureId)||null;

  useEffect(() => { if (ready && scope.course_id) setCourseId(scope.course_id); if (ready && scope.lecture_id) setLectureId(scope.lecture_id); }, [ready, scope.course_id, scope.lecture_id]);
  const loadCourses=useCallback(async()=>{
    if(!allowed)return;setLoading(true);setError(null);
    try{
      const rows=await request<PageResponse<Course>>("/academic/courses?limit=100");
      setCourses(rows.data);
      const requestedCourseId=new URLSearchParams(window.location.search).get("course_id");
      setCourseId(current=>requestedCourseId&&rows.data.some(item=>item.id===requestedCourseId)?requestedCourseId:current||rows.data[0]?.id||"");
    }
    catch(cause){setError(cause instanceof Error?cause.message:"Unable to load courses.");}
    finally{setLoading(false);}
  },[allowed,request]);
  useEffect(()=>{void loadCourses();},[loadCourses]);

  useEffect(()=>{if(!courseId)return;let active=true;setDetailLoading(true);setError(null);void request<Course>(`/academic/courses/${courseId}`).then(value=>{if(!active)return;setCourse(value);const allLectures=value.weeks?.flatMap(week=>week.lectures)||[];const first=allLectures[0];const requestedLectureId=new URLSearchParams(window.location.search).get("lecture_id");setLectureId(current=>requestedLectureId&&allLectures.some(lecture=>lecture.id===requestedLectureId)?requestedLectureId:allLectures.some(lecture=>lecture.id===current)?current:first?.id||"");}).catch(cause=>{if(active)setError(cause instanceof Error?cause.message:"Unable to load course hierarchy.");}).finally(()=>{if(active)setDetailLoading(false);});return()=>{active=false};},[courseId,request]);

  const loadResources=useCallback(async()=>{if(!lectureId)return;try{setResources(await request<Resource[]>(`/academic/lectures/${lectureId}/resources`));}catch(cause){setError(cause instanceof Error?cause.message:"Unable to load lecture resources.");}},[lectureId,request]);
  useEffect(()=>{void loadResources();},[loadResources]);

  function chooseFile(next:File|null){
    setError(null);setProgress(0);
    if(!next){setFile(null);return;}
    const resourceType=typeFor(next);
    if(!resourceType){setFile(null);if(inputRef.current)inputRef.current.value="";setError("That file type is not supported. Choose a PDF, PNG, JPEG, WebP, MP4, or WebM file.");return;}
    if(next.size<=0||next.size>maxBytes){setFile(null);if(inputRef.current)inputRef.current.value="";setError("The selected file must be non-empty and no larger than 50 MB.");return;}
    const derivedName=next.name.replace(/\.[^.]+$/,"").slice(0,200);
    setFile(next);setName(current=>current.trim()?current:derivedName);
  }
  function openFilePicker(){inputRef.current?.click();}
  function drop(event:DragEvent<HTMLDivElement>){event.preventDefault();setDragging(false);chooseFile(event.dataTransfer.files[0]||null);}
  function browse(event:ChangeEvent<HTMLInputElement>){chooseFile(event.target.files?.[0]||null);}

  const sendUpload=useCallback((body:FormData,token:string)=>new Promise<UploadResult>((resolve,reject)=>{
    if (uploadCancelled.current) { reject(new Error("Upload cancelled. Your file and details are ready to retry.")); return; }
    const xhr=new XMLHttpRequest();
    activeUpload.current = xhr;
    xhr.onabort = () => reject(new Error("Upload cancelled. Your file and details are ready to retry."));
    xhr.open("POST",`${apiBaseUrl}/academic/lectures/${lectureId}/resources/upload`);
    xhr.setRequestHeader("Authorization",`Bearer ${token}`);
    xhr.upload.onprogress=value=>{if(value.lengthComputable)setProgress(Math.round(value.loaded/value.total*100));};
    xhr.onerror=()=>reject(new Error("Upload connection failed."));
    xhr.onload=()=>resolve({status:xhr.status,message:uploadMessage(xhr)});
    xhr.send(body);
  }),[lectureId]);

  async function returnSelectedLectureToDraft(){
    if(!selectedLecture||changingPublication)return false;
    setChangingPublication(true);setError(null);
    try{
      const lectureToUpdate=selectedLecture.id;
      await request(`/academic/lectures/${lectureToUpdate}`,{method:"PUT",body:{is_published:false}});
      setCourse(current=>current?{...current,weeks:current.weeks?.map(week=>({...week,lectures:week.lectures.map(lecture=>lecture.id===lectureToUpdate?{...lecture,isPublished:false}:lecture)}))}:current);
      notify({title:"Lecture returned to draft",description:"Your selected file, resource name, and description were preserved. You can upload now.",tone:"success"});
      return true;
    }catch(cause){const message=cause instanceof Error?cause.message:"Unable to return the lecture to draft.";setError(message);notify({title:"Could not return lecture to draft",description:message,tone:"error"});return false;}
    finally{setChangingPublication(false);}
  }

  async function upload(event:FormEvent){
    event.preventDefault();if(!file||!lectureId||uploading)return;
    const resourceType=typeFor(file);if(!resourceType)return;
    uploadCancelled.current=false;setUploading(true);setProgress(0);setError(null);
    const body=new FormData();body.set("file",file);body.set("resource_name",name.trim());body.set("resource_type",resourceType);if(description.trim())body.set("description",description.trim());
    try{
      if(selectedLecture?.isPublished){const ready=await returnSelectedLectureToDraft();if(!ready)return;}
      if (uploadCancelled.current) throw new Error("Upload cancelled. Your file and details are ready to retry.");
      let token=accessToken||await refreshAccessToken();
      if(!token)throw new Error("Your session has expired. Sign in again before uploading.");
      let result=await sendUpload(body,token);
      if(result.status===401){
        token=await refreshAccessToken();
        if(!token)throw new Error("Your session expired while preparing the upload. Sign in again.");
        setProgress(0);
        result=await sendUpload(body,token);
      }
      if(result.status<200||result.status>=300)throw new Error(result.message||`Upload failed (${result.status})`);
      setProgress(100);setFile(null);setName("");setDescription("");if(inputRef.current)inputRef.current.value="";await loadResources();refreshTeaching();notify({title:"Resource uploaded",description:"The server verified the file signature and stored it as a managed lecture resource.",tone:"success"});
    }catch(cause){const message=cause instanceof Error?cause.message:"Unable to upload resource.";setError(message);notify({title:"Upload failed",description:message,tone:"error"});}
    finally{activeUpload.current=null;setUploading(false);setProgress(0);}
  }

  async function remove(resource:Resource){
    if(selectedLecture?.isPublished)return;
    try{await request(`/academic/resources/${resource.id}`,{method:"DELETE"});await loadResources();notify({title:"Resource deleted",tone:"success"});}
    catch(cause){setError(cause instanceof Error?cause.message:"Unable to delete resource.");}
  }

  if(!user||!allowed)return embedded ? <ErrorState title="Instructor access required" description="Sign in as an instructor to manage lecture resources." /> : <ProductShell><main className="pp-page"><ErrorState title="Access restricted" description="Resource upload is available to instructors and system administrators."/></main></ProductShell>;
  const destination = <Panel title="Destination" className="resource-destination-panel">
    <div className="resource-destination-heading"><FiLayers /><div><b>{selectedLecture?.title || "Choose a lecture"}</b><p>{course?.courseName || "Choose a course"}{selectedLecture ? ` / ${weekLabel(selectedLecture.week)} / Lecture ${selectedLecture.lectureNumber}` : ""}</p></div>{selectedLecture && <Link className="teaching-back-link" href={scopedTeachingHref("/instructor/courses", { ...scope, course_id: courseId, week_id: selectedLecture.week.id, lecture_id: lectureId })}>Open lecture <FiArrowRight /></Link>}</div>
    <div className="resource-destination-grid">
      <label>Course<select value={courseId} disabled={embedded || uploading} onChange={event=>{setCourseId(event.target.value);setLectureId("");setResources([]);updateScope({course_id:event.target.value});}}>{courses.map(item=><option key={item.id} value={item.id}>{item.courseCode} · {item.courseName}{item.semester?.semesterNumber && !item.courseName.toLowerCase().includes(`semester ${item.semester.semesterNumber}`) ? ` · Semester ${item.semester.semesterNumber}` : ""}</option>)}</select></label>
      <label>Week<select value={selectedLecture?.week.id || ""} disabled={embedded || detailLoading || uploading} onChange={event => { const next = course?.weeks?.find(item => item.id === event.target.value); const first = next?.lectures[0]?.id || ""; setLectureId(first); setResources([]); updateScope({ week_id: event.target.value, lecture_id: first, topic_id: "" }); }}><option value="" disabled>Select week</option>{course?.weeks?.map(item => <option key={item.id} value={item.id}>{weekHeading(item)}</option>)}</select></label>
      <label>Lecture<select value={lectureId} onChange={event=>{setLectureId(event.target.value);setResources([]);updateScope({week_id:course?.weeks?.find(week=>week.lectures.some(lecture=>lecture.id===event.target.value))?.id||"",lecture_id:event.target.value,topic_id:""});}} disabled={embedded || detailLoading || uploading}>{lectures.filter(item => !selectedLecture || item.week.id === selectedLecture.week.id).map(item=><option key={item.id} value={item.id}>{item.lectureNumber}. {item.title}{item.isPublished?" · published":""}</option>)}</select></label>
    </div>
    {selectedLecture?.isPublished && <div className="resource-publish-warning"><FiBookOpen/><div><b>Lecture is published</b><p>Uploading returns this lecture to draft. Review its files before publishing again.</p></div><button className="pp-button secondary resource-draft-action" type="button" disabled={changingPublication||uploading} onClick={()=>void returnSelectedLectureToDraft()}><FiEdit3/>{changingPublication?"Changing status…":"Return to draft now"}</button></div>}
  </Panel>;
  const content = <>
    {!embedded && <><Link className="teaching-back-link" href={scopedTeachingHref("/instructor/courses", scope)}><FiArrowLeft /> Curriculum</Link><header className="teaching-workspace-heading"><div><p className="teaching-eyebrow">TEACHING LIBRARY</p><h1>Resource upload</h1><p>Add a file to its lecture. Name it, review it, and keep teaching in the same context.</p></div><button className="teaching-quiet-button" onClick={()=>void loadCourses()} disabled={uploading}><FiRefreshCw/> Refresh</button></header></>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    {loading ? <PageSkeleton variant="workspace" label="Loading resource workspace"/> : <div className="resource-upload-layout resource-studio-layout">
      {destination}
      <Panel title="Add a resource" className="resource-composer"><form onSubmit={upload} className="resource-upload-form">
        <div className={`resource-dropzone ${dragging?"dragging":""}`} onDragOver={event=>{event.preventDefault();if (!uploading) setDragging(true)}} onDragLeave={()=>setDragging(false)} onDrop={event => { if (uploading) { event.preventDefault(); return; } drop(event); }} onClick={uploading ? undefined : openFilePicker} role="button" aria-label={file ? `Replace ${file.name}` : "Choose a resource file"} aria-disabled={uploading} tabIndex={uploading ? -1 : 0} onKeyDown={event=>{if(!uploading && (event.key==="Enter"||event.key===" ")){event.preventDefault();openFilePicker();}}}>
          <FiUploadCloud/><b>{file?file.name:"Drop your file here"}</b><span>{file?"Click to replace this file":"or browse your computer"}</span><small>{file?`${typeFor(file)} · ${sizeLabel(file.size)}`:"PDF, images or video · up to 50 MB per file"}</small><input ref={inputRef} hidden type="file" accept={accept} disabled={uploading} onChange={browse}/>
        </div>
        {file && <div className="resource-file-actions"><span className="teaching-state"><FiCheckCircle /> Ready to upload</span>{previewUrl && <a href={previewUrl} target="_blank" rel="noopener noreferrer"><FiEye /> Preview file</a>}<button type="button" disabled={uploading} onClick={() => { chooseFile(null); if (inputRef.current) inputRef.current.value=""; }}><FiX /> Remove file</button></div>}
        <div className="resource-upload-fields"><label>Resource name<input required maxLength={200} value={name} disabled={uploading} placeholder="A clear name for students" onChange={event=>setName(event.target.value)}/></label><label>Description <small>Optional</small><textarea maxLength={5000} rows={3} value={description} disabled={uploading} placeholder="What does this file cover?" onChange={event=>setDescription(event.target.value)}/></label></div>
        {uploading&&<div className="resource-upload-progress" role="status"><Progress value={progress}/><span>{progress<100?`${progress}% sent`:"Sent · verifying…"}</span><button type="button" className="teaching-quiet-button" onClick={() => { uploadCancelled.current=true; activeUpload.current?.abort(); }}>Cancel upload</button></div>}
        <div className="resource-submit-row"><span>{selectedLecture ? `To: ${selectedLecture.title}` : "Select a lecture to continue"}</span><button className="pp-button" type={file?"submit":"button"} onClick={file?undefined:openFilePicker} disabled={!lectureId||detailLoading||uploading||changingPublication||(Boolean(file)&&!name.trim())}><FiUploadCloud/> {uploading?"Uploading…":!file?"Choose a file":selectedLecture?.isPublished?"Return to draft & upload":"Upload resource"}</button></div>
      </form></Panel>
      <Panel title={`Lecture resources · ${resources.length}`} className="resource-library-panel"><p className="resource-library-description">Files linked to this lecture. They stay with it wherever the lecture is used.</p><div className="resource-managed-list">{resources.length?resources.map(resource=>{const Icon=resource.resourceType==="IMAGE"?FiImage:resource.resourceType==="VIDEO"?FiVideo:FiFile;return <article key={resource.id}><span><Icon/></span><div><b>{resource.resourceName}</b><small>{resource.resourceType} · {resource.fileSize?sizeLabel(Number(resource.fileSize)):"External file"}</small><p>{resource.description||resource.originalFilename||"No description"}</p><span className="resource-upload-status"><FiCheckCircle/> {resource.uploadStatus}</span></div>{!selectedLecture?.isPublished && <ContentRecordActions kind="resource" name={resource.resourceName} nameField="resource_name" description={resource.description || null} endpoint={`/academic/resources/${resource.id}`} afterChange={loadResources} />}<button className="danger" disabled={Boolean(selectedLecture?.isPublished)} onClick={()=>void remove(resource)} aria-label={`Delete resource ${resource.resourceName}`} title="Delete resource"><FiTrash2/></button></article>;}):<EmptyState title="No resources in this lecture" description="Add a file here or open Resources directly from a lecture."/>}</div></Panel>
    </div>}
    {!embedded && user.role === "INSTRUCTOR" && <div className="resource-reference-footer"><DrugReferenceManager /></div>}
  </>;
  return embedded ? <section className="resource-upload-page resource-studio embedded">{content}</section> : <ProductShell search="Search courses and resources"><main className="pp-page resource-upload-page resource-studio">{content}</main></ProductShell>;
}
