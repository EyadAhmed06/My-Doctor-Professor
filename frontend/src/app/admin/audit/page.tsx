import { Suspense } from "react";
import { AdminActivityPage } from "@/components/admin-activity-page";

export default function Page() {
  return <Suspense fallback={null}><AdminActivityPage /></Suspense>;
}
