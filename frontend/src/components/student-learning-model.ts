export type LearningBundle = {id:string;slug?:string;title:string;description?:string|null;semesterNumber?:number|null;semester_number?:number|null;status?:string;accessible?:boolean;read_only?:boolean;isFree?:boolean};
export type StudySession = {id:string;scheduledDate:string;itemType:'QUESTIONS'|'FLASHCARDS'|'LECTURE'|'REVIEW'|'REST';status:'PLANNED'|'COMPLETED'|'SKIPPED';targetCount:number|null;durationMinutes:number;lectureId?:string|null;lecture?:{title:string}|null;metadata?:{title?:string;locked?:boolean}};
export type StudyCalendar = {from:string;to:string;data:StudySession[]};
export type StudyPreferences = {available_days?:number[];rest_day?:number;questions_minutes?:number;flashcards_minutes?:number;[key:string]:unknown};
export type StudyPlan = {dailyQuestionTarget:number;weeklyHoursTarget:number;dailyFlashcardTarget:number;preferences:StudyPreferences;generatedAt:string|null;scheduleVersion:number};
export type SchedulePreview = {from:string;to:string;generated_count:number;replacing_planned:number;preserved_locked:number;sample:StudySession[]};
export function dateKey(date=new Date()){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;}
export function shiftDate(key:string,days:number){const d=new Date(`${key}T12:00:00`);d.setDate(d.getDate()+days);return dateKey(d);}
export function sessionTitle(item:StudySession){return item.lecture?.title||item.metadata?.title||({QUESTIONS:'Question practice',FLASHCARDS:'Flashcard review',LECTURE:'Lecture',REVIEW:'Review',REST:'Rest day'}[item.itemType]);}
export function sessionHref(item:StudySession){return item.itemType==='LECTURE'&&item.lectureId?`/learn?lecture=${encodeURIComponent(item.lectureId)}`:item.itemType==='QUESTIONS'?'/assessments':item.itemType==='FLASHCARDS'||item.itemType==='REVIEW'?'/flashcards':'/bundles?tab=curriculum';}
export function bundleHref(bundle:LearningBundle){return `/bundles?bundle=${encodeURIComponent(bundle.slug||bundle.id)}&tab=curriculum`;}
