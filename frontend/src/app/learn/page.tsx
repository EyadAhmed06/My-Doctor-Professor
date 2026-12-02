import {Suspense} from 'react';
import {redirect} from 'next/navigation';
import {AdvancedStudyGuidesPage} from '@/components/advanced-study-guides-page';
import {ProtectedRoute} from '@/components/protected-route';
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){const params=await searchParams;if(!params.bundle&&!params.course&&!params.lecture)redirect('/bundles?tab=curriculum');return <ProtectedRoute roles={['STUDENT']} label="Opening your lecture"><Suspense fallback={<p role="status">Opening your lecture…</p>}><AdvancedStudyGuidesPage/></Suspense></ProtectedRoute>;}
