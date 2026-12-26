import { youtubeId, YoutubeService } from './youtube.service';

describe('youtubeId', () => {
  it.each([
    'https://www.youtube.com/watch?v=abcDEF_12-3&t=40s',
    'youtube.com/watch?list=PL1&v=abcDEF_12-3',
    'https://youtu.be/abcDEF_12-3?si=x',
    'https://m.youtube.com/shorts/abcDEF_12-3',
    'https://www.youtube.com/live/abcDEF_12-3',
  ])('reads %s', (link) => expect(youtubeId(link)).toBe('abcDEF_12-3'));

  it.each([
    'https://www.youtube.com/playlist?list=PL123',
    'https://youtube.com.evil.test/watch?v=abcDEF_12-3',
    'https://evil.test/?u=https://youtu.be/abcDEF_12-3',
    'https://youtu.be/short',
    'javascript:alert(1)',
    'heart failure',
  ])('refuses %s', (link) => expect(youtubeId(link)).toBeNull());
});

describe('YoutubeService', () => {
  const answer = (status: number, body: unknown = {}) =>
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(body), { status }));
  afterEach(() => jest.restoreAllMocks());

  it('takes the title and channel from YouTube', async () => {
    const call = answer(200, { title: ' Heart failure ', author_name: 'Dr A' });
    await expect(new YoutubeService().look('abcDEF_12-3')).resolves.toEqual({
      status: 'OK',
      title: 'Heart failure',
      channel: 'Dr A',
    });
    expect(String(call.mock.calls[0][0])).toMatch(
      /^https:\/\/www\.youtube\.com\/oembed\?/,
    );
  });
  it.each([
    [404, 'MISSING'],
    [400, 'MISSING'],
    [401, 'NOT_ALLOWED'],
    [403, 'NOT_ALLOWED'],
    [500, 'NO_ANSWER'],
    [200, 'NO_ANSWER'],
  ])('turns %i into %s', async (status, expected) => {
    answer(status);
    expect((await new YoutubeService().look('abcDEF_12-3')).status).toBe(
      expected,
    );
  });
  it('copes when YouTube cannot be reached', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('offline'));
    expect((await new YoutubeService().look('abcDEF_12-3')).status).toBe(
      'NO_ANSWER',
    );
  });
});
