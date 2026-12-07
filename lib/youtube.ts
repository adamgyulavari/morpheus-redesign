/**
 * A YouTube link as the editors paste it: the video's id, and whether it's a Short (vertical, 9:16).
 * Accepts watch?v=, youtu.be/, embed/, shorts/ and live/ links (www., m., music. too); null otherwise.
 */
export type YoutubeVideo = { id: string; vertical: boolean };

/** A link, or (as older blocks store it) the bare 11-character id: a normal video. */
export const parseYoutubeOrId = (value: string | null | undefined): YoutubeVideo | null => {
  const v = value?.trim();
  if (v && /^[\w-]{11}$/.test(v)) return { id: v, vertical: false };
  return parseYoutube(v);
};

/** An admin field's check: empty, or a link parseYoutube reads. */
export const validYoutubeLink = (value: string | null | undefined) =>
  !value || parseYoutube(value)
    ? true
    : 'Ezt nem ismerem fel YouTube-videóként. Másold be a videó címét (pl. https://www.youtube.com/watch?v=… vagy https://youtube.com/shorts/…).';

export function parseYoutube(url: string | null | undefined): YoutubeVideo | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url.trim().startsWith('http') ? url.trim() : `https://${url.trim()}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  const valid = (id: string | null | undefined) => (id && /^[\w-]{11}$/.test(id) ? id : null);
  if (host === 'youtu.be') {
    const id = valid(u.pathname.split('/')[1]);
    return id ? { id, vertical: false } : null;
  }
  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null;
  const [kind, rest] = u.pathname.split('/').filter(Boolean);
  if (kind === 'watch') {
    const id = valid(u.searchParams.get('v'));
    return id ? { id, vertical: false } : null;
  }
  if (kind === 'shorts' || kind === 'embed' || kind === 'live') {
    const id = valid(rest);
    return id ? { id, vertical: kind === 'shorts' } : null;
  }
  return null;
}
