import type { IconType } from "react-icons";
import { PiBoneDuotone, PiBooksDuotone, PiBrainDuotone, PiFlaskDuotone, PiHeartbeatDuotone, PiMicroscopeDuotone, PiStethoscopeDuotone, PiPillDuotone, PiEyeDuotone, PiEarDuotone, PiDropDuotone, PiDnaDuotone, PiBabyDuotone, PiGenderFemaleDuotone, PiFirstAidDuotone, PiVirusDuotone, PiShieldPlusDuotone, PiToothDuotone, PiHandHeartDuotone, PiPersonDuotone } from "react-icons/pi";
import { GiStomach, GiLiver, GiKidneys } from "react-icons/gi";
import { TbLungs } from "react-icons/tb";

// Subject rules precede generic words such as "doctor" and "medicine".
const subjects: Array<{ pattern: RegExp; Icon: IconType; kind: string; label: string }> = [
  { pattern: /orthop|rheumat|musculoskel|عظام|روماتيزم/i, Icon: PiBoneDuotone, kind: "musculoskeletal", label: "Bones & joints" },
  { pattern: /neuro|أعصاب/i, Icon: PiBrainDuotone, kind: "neurology", label: "Nervous system" },
  { pattern: /psych|mental|نفسي/i, Icon: PiHandHeartDuotone, kind: "psychiatry", label: "Mental health" },
  { pattern: /cardio|heart|vascular|قلب|أوعية/i, Icon: PiHeartbeatDuotone, kind: "cardiology", label: "Heart & circulation" },
  { pattern: /respirat|pulmon|صدر|تنفس/i, Icon: TbLungs, kind: "respiratory", label: "Respiratory system" },
  { pattern: /ophthal|vision|eye|عيون/i, Icon: PiEyeDuotone, kind: "ophthalmology", label: "Vision" },
  { pattern: /otolaryn|\bent\b|\bear\b|أنف|أذن/i, Icon: PiEarDuotone, kind: "otolaryngology", label: "Ear, nose & throat" },
  { pattern: /dental|dentist|tooth|أسنان/i, Icon: PiToothDuotone, kind: "dentistry", label: "Dental medicine" },
  { pattern: /pediatr|paediatr|child|أطفال/i, Icon: PiBabyDuotone, kind: "pediatrics", label: "Child health" },
  { pattern: /obstet|gynae|gyne|women|نساء|توليد/i, Icon: PiGenderFemaleDuotone, kind: "obstetrics", label: "Women's health" },
  { pattern: /haemat|hemat|blood|دم/i, Icon: PiDropDuotone, kind: "hematology", label: "Blood" },
  { pattern: /nephro|renal|kidney|كلى/i, Icon: GiKidneys, kind: "renal", label: "Renal medicine" },
  { pattern: /immun|مناعة/i, Icon: PiShieldPlusDuotone, kind: "immunology", label: "Immune system" },
  { pattern: /microb|infect|virol|parasit|ميكروب|طفيليات/i, Icon: PiVirusDuotone, kind: "microbiology", label: "Microbes & infection" },
  { pattern: /genet|molecul|وراث/i, Icon: PiDnaDuotone, kind: "genetics", label: "Genes & molecules" },
  { pattern: /pharma|drug|دواء|أدوية/i, Icon: PiPillDuotone, kind: "pharmacology", label: "Medicines" },
  { pattern: /histo|patho|أنسجة|باثولوج/i, Icon: PiMicroscopeDuotone, kind: "pathology", label: "Cells & tissues" },
  { pattern: /biochem|chem|metabol|كيمياء/i, Icon: PiFlaskDuotone, kind: "biochemistry", label: "Biochemistry" },
  { pattern: /surg|emergen|trauma|جراح|طوارئ/i, Icon: PiFirstAidDuotone, kind: "surgery", label: "Surgery & acute care" },
  { pattern: /anatom|physiol|تشريح|فسيولوج/i, Icon: PiPersonDuotone, kind: "human-body", label: "Human body" },
  { pattern: /gastro|digest|هضم/i, Icon: GiStomach, kind: "gastroenterology", label: "Digestive system" },
  { pattern: /hepat|liver|كبد/i, Icon: GiLiver, kind: "hepatology", label: "Liver" },
  { pattern: /endocr|dermat|medic|clinic|doctor|طب/i, Icon: PiStethoscopeDuotone, kind: "medicine", label: "Clinical medicine" },
];

export function TeachingIdentity({ name, compact = false }: { name: string; compact?: boolean }) {
  const subject = subjects.find(item => item.pattern.test(name));
  const Icon = subject?.Icon ?? PiBooksDuotone;
  return <span className={`teaching-subject-mark${compact ? " compact" : ""}`} data-subject={subject?.kind ?? "curriculum"} title={subject?.label ?? name} aria-hidden="true"><Icon /></span>;
}
