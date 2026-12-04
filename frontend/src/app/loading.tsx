import { PageSkeleton } from "@/components/async-state";
import "@/components/app-state.css";
export default function Loading(){return <main className="journey-route-loading"><p role="status">Loading your page…</p><PageSkeleton variant="list" label="Loading page content"/></main>;}
