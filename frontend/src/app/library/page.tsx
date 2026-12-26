import { Suspense } from "react";
import { LibraryPage } from "@/components/library-page";
import { ProtectedRoute } from "@/components/protected-route";

export default function Page() {
  return (
    <ProtectedRoute label="Opening MyDoctor Library">
      <Suspense>
        <LibraryPage />
      </Suspense>
    </ProtectedRoute>
  );
}
