import { describe, expect, it } from 'vitest';

import { parseYoutube, parseYoutubeOrId } from './youtube';

describe('parseYoutube', () => {
  it('reads the usual links', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=G-6cc0sr_gY',
      'https://youtube.com/watch?v=G-6cc0sr_gY&t=30s',
      'https://m.youtube.com/watch?feature=share&v=G-6cc0sr_gY',
      'https://youtu.be/G-6cc0sr_gY?si=abc',
      'https://www.youtube.com/embed/G-6cc0sr_gY',
      'https://www.youtube.com/live/G-6cc0sr_gY',
      'youtube.com/watch?v=G-6cc0sr_gY',
    ])
      expect(parseYoutube(url)).toEqual({ id: 'G-6cc0sr_gY', vertical: false });
  });

  it('reads Shorts as vertical', () => {
    expect(parseYoutube('https://youtube.com/shorts/G-6cc0sr_gY')).toEqual({ id: 'G-6cc0sr_gY', vertical: true });
    expect(parseYoutube('https://www.youtube.com/shorts/G-6cc0sr_gY?feature=share')).toEqual({
      id: 'G-6cc0sr_gY',
      vertical: true,
    });
  });

  it('takes a bare id too (older Hangulatvideó blocks)', () => {
    expect(parseYoutubeOrId('lOyTSWtWcwY')).toEqual({ id: 'lOyTSWtWcwY', vertical: false });
    expect(parseYoutubeOrId('https://youtube.com/shorts/G-6cc0sr_gY')).toEqual({ id: 'G-6cc0sr_gY', vertical: true });
    expect(parseYoutubeOrId('nem jó')).toBeNull();
  });

  it('refuses what is not a video link', () => {
    for (const url of [
      '',
      'https://www.youtube.com/@morpheus',
      'https://vimeo.com/123',
      'nem link',
      'https://youtube.com/shorts/short',
    ])
      expect(parseYoutube(url)).toBeNull();
  });
});
