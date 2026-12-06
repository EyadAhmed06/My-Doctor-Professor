import { Suspense } from "react";
import { FeedbackWorkspace } from "@/components/feedback-workspace";
export default function Page() {
  return (
    <Suspense fallback={<p role="status">Loading inbox…</p>}>
      <FeedbackWorkspace admin />
    </Suspense>
  );
}
