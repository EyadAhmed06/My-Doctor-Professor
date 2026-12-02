import {StudentStudyPlan} from '@/components/student-study-plan';
import {ProtectedRoute} from '@/components/protected-route';
export default function Page(){return <ProtectedRoute roles={['STUDENT']} label="Opening your study plan"><StudentStudyPlan/></ProtectedRoute>;}
