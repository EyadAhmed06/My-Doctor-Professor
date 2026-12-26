import { Suspense } from "react";
import { AdvancedAdminUsersPage } from "@/components/advanced-admin-operations";

export default function Page() {
  return <Suspense fallback={null}><AdvancedAdminUsersPage /></Suspense>;
}
