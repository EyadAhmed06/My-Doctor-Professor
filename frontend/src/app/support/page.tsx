import { Suspense } from "react";
import { SupportPage } from "@/components/feedback-workspace";
export default function Page() {
  return (
    <Suspense fallback={<p role="status">Loading support…</p>}>
      <SupportPage />
    </Suspense>
  );
}
