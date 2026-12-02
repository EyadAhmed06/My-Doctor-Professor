"use client";

import { useSearchParams } from "next/navigation";
import { BundleCreateWorkspace } from "./bundle-create-workspace";
import { InstructorTeachingWorkspace } from "./instructor-teaching-workspace";
import { AdvancedBundlesPage } from "./advanced-bundles-page";
import { PageSkeleton } from "./async-state";
import { useAuth } from "./auth-provider";

export function AuthenticatedBundlesPage() {
  const { user, loading } = useAuth();
  const query = useSearchParams();

  if (loading || !user) {
    return <main className="product-auth-loading"><PageSkeleton variant="workspace" label="Loading your bundles" /></main>;
  }

  return user.role === "INSTRUCTOR" ? query.get("create") === "1" ? <BundleCreateWorkspace /> : <InstructorTeachingWorkspace bundlesMode /> : <AdvancedBundlesPage />;
}