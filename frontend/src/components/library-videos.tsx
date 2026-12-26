"use client";

import { useEffect, useState } from "react";
import { FiExternalLink, FiPlay, FiTrash2 } from "react-icons/fi";
import { useAuth } from "./auth-provider";
import { libraryText, type LibraryLecture, type LibraryVideo } from "./library-model";
import { useLocale } from "./locale-provider";
import "./library.css";

/** Pictures first; YouTube's player only loads for the video someone chooses. */
export function VideoList({ videos, onRemove }: { videos: LibraryVideo[]; onRemove?: (video: LibraryVideo) => void }) {
  const { locale } = useLocale();
  const [playing, setPlaying] = useState<string | null>(null);
  return <>
    <ul className="lib-videos">
      {videos.map(video => <li key={video.id}>
        <div className="lib-frame">
          {playing === video.id
            // YouTube refuses to play when it cannot see which site is asking, and this site hides that by default.
            ? <iframe src={`https://www.youtube-nocookie.com/embed/${video.youtube_id}?autoplay=1&rel=0&playsinline=1`} title={video.title} referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen />
            : <button type="button" aria-label={libraryText(locale, "Play {title}", { title: video.title })} onClick={() => setPlaying(video.id)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own picture, already small. */}
              <img src={`https://i.ytimg.com/vi/${video.youtube_id}/hqdefault.jpg`} alt="" loading="lazy" />
              <span aria-hidden="true"><FiPlay /></span>
            </button>}
        </div>
        <div className="lib-about">
          <div><h3 dir="auto">{video.title}</h3>{video.channel && <small dir="auto">{video.channel}</small>}</div>
          <a href={`https://www.youtube.com/watch?v=${video.youtube_id}`} target="_blank" rel="noopener noreferrer" aria-label={libraryText(locale, "Open on YouTube")} title={libraryText(locale, "Open on YouTube")}><FiExternalLink aria-hidden="true" /></a>
          {onRemove && <button type="button" data-phase5-confirmed="true" aria-label={libraryText(locale, "Remove {title}", { title: video.title })} onClick={() => onRemove(video)}><FiTrash2 aria-hidden="true" /></button>}
        </div>
      </li>)}
    </ul>
    <p className="lib-muted">{libraryText(locale, "Videos on YouTube belong to their channels.")}</p>
  </>;
}

/** On a lecture's own page: its videos, or nothing at all when there are none. */
export function LectureVideos({ lectureId }: { lectureId: string }) {
  const { request } = useAuth();
  const { locale } = useLocale();
  const [videos, setVideos] = useState<LibraryVideo[]>([]);
  useEffect(() => {
    let active = true;
    void request<LibraryLecture>(`/library/lectures/${lectureId}`)
      .then(value => { if (active) setVideos(value?.videos ?? []); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [lectureId, request]);
  if (!videos.length) return null;
  return <section className="lib-inline"><h2>{libraryText(locale, "Videos for this lecture")}</h2><VideoList videos={videos} /></section>;
}
