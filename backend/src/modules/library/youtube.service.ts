import { Injectable } from '@nestjs/common';

const HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

/** The video's id from any normal YouTube link, or null when it is not one. */
export function youtubeId(link: string): string | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`);
  } catch {
    return null;
  }
  const parts = url.pathname.split('/').filter(Boolean);
  let id: string | null | undefined;
  if (url.hostname === 'youtu.be') id = parts[0];
  else if (HOSTS.has(url.hostname))
    id = ['shorts', 'embed', 'live'].includes(parts[0])
      ? parts[1]
      : parts[0] === 'watch'
        ? url.searchParams.get('v')
        : null;
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

export type YoutubeAnswer =
  | { status: 'OK'; title: string; channel: string | null }
  | { status: 'MISSING' | 'NOT_ALLOWED' | 'NO_ANSWER' };

@Injectable()
export class YoutubeService {
  /** YouTube's free public lookup: no key, and it also says if the video may be shown on other sites. */
  async look(id: string): Promise<YoutubeAnswer> {
    const video = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
    try {
      const response = await fetch(
        `https://www.youtube.com/oembed?format=json&url=${video}`,
        { signal: AbortSignal.timeout(8000), redirect: 'error' },
      );
      if (response.status === 401 || response.status === 403)
        return { status: 'NOT_ALLOWED' };
      if (response.status === 400 || response.status === 404)
        return { status: 'MISSING' };
      if (!response.ok) return { status: 'NO_ANSWER' };
      const body = (await response.json()) as Record<string, unknown>;
      const text = (value: unknown, maximum: number) =>
        typeof value === 'string' ? value.trim().slice(0, maximum) : '';
      const title = text(body.title, 200);
      if (!title) return { status: 'NO_ANSWER' };
      return {
        status: 'OK',
        title,
        channel: text(body.author_name, 120) || null,
      };
    } catch {
      return { status: 'NO_ANSWER' };
    }
  }
}
