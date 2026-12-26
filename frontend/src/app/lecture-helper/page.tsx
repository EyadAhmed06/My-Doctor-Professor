import { Suspense } from "react";
import { LectureHelperPage } from "@/components/lecture-helper-page";
import { ProtectedRoute } from "@/components/protected-route";

export default function Page() {
  return (
    <ProtectedRoute label="Opening your lecture flashcards">
      <Suspense>
        <LectureHelperPage />
      </Suspense>
    </ProtectedRoute>
  );
}
