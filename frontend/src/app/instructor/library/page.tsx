"use client";
import { useEffect, useState } from "react";
import { ProductShell } from "@/components/product-shell";
import { useAuth } from "@/components/auth-provider";
import { SheetLibrary, importCourses } from "@/components/sheet-library";

export default function InstructorLibrary() {
  const { request } = useAuth();
  const [courses, setCourses] = useState<{ id: string; courseName: string }[]>(
    [],
  );
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    importCourses<{ id: string; courseName: string }>(request)
      .then((rows) => {
        if (active) setCourses(rows);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [request]);
  return (
    <ProductShell search="Find teaching content">
      <main className="pp-page">
        <h1>My PDF library</h1>
        {error && (
          <p role="alert">
            Courses could not load. Refresh the page to try again.
          </p>
        )}
        <SheetLibrary courses={courses} mode="Library" disabled={false} />
      </main>
    </ProductShell>
  );
}
