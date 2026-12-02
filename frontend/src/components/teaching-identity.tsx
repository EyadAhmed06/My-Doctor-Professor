import { PiBoneDuotone, PiBooksDuotone, PiBrainDuotone, PiFlaskDuotone, PiHeartbeatDuotone, PiMicroscopeDuotone, PiStethoscopeDuotone } from "react-icons/pi";

/** A consistent subject symbol, without inventing logos for individual courses. */
export function TeachingIdentity({ name, compact = false }: { name: string; compact?: boolean }) {
  const subject = /anatom|orthop|surg/i.test(name) ? { Icon: PiBoneDuotone, kind: "anatomy" }
    : /card|heart|vascular/i.test(name) ? { Icon: PiHeartbeatDuotone, kind: "cardiology" }
    : /neuro|psych/i.test(name) ? { Icon: PiBrainDuotone, kind: "neurology" }
    : /histo|patho|micro/i.test(name) ? { Icon: PiMicroscopeDuotone, kind: "laboratory" }
    : /pharma|chem|metabol/i.test(name) ? { Icon: PiFlaskDuotone, kind: "pharmacology" }
    : /medic|clinic|doctor/i.test(name) ? { Icon: PiStethoscopeDuotone, kind: "medicine" }
    : { Icon: PiBooksDuotone, kind: "curriculum" };
  return <span className={`teaching-subject-mark${compact ? " compact" : ""}`} data-subject={subject.kind} aria-hidden="true"><subject.Icon /></span>;
}
