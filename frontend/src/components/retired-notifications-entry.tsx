"use client";
import {useEffect} from 'react';
import {useRouter} from 'next/navigation';
import {useAuth} from './auth-provider';
export function RetiredNotificationsEntry(){const {user,loading}=useAuth();const router=useRouter();useEffect(()=>{if(loading)return;router.replace(!user?'/login':`${user.role==='SYSTEM_ADMIN'?'/admin':user.role==='INSTRUCTOR'?'/instructor':'/dashboard'}?notifications=1`);},[loading,router,user]);return <p role="status">Opening notifications…</p>;}
