import type { Clip } from '@/types/content';
import {
  aspectValue,
  clipDuration,
  embedUrl,
  parseTimeParam,
  parseVideoUrl,
  platformLabel,
  resolveAspect,
  resolveVideoId,
  thumbnailUrl,
} from '../platforms';

const ID = 'dQw4w9WgXcQ';

function clip(patch: Partial<Clip>): Clip {
  return {
    id: 'c1',
    platform: 'youtube',
    url: `https://www.youtube.com/watch?v=${ID}`,
    sourceTitle: 'Titre',
    sourceName: 'Source',
    sourceType: 'interview',
    publishedAt: '2026-12-01',
    summary: 'Résumé.',
    verified: true,
    ...patch,
  };
}

describe('parseTimeParam', () => {
  it.each([
    ['90', 90],
    ['90s', 90],
    ['1m30s', 90],
    ['1h2m3s', 3723],
    ['2m', 120],
    ['1h', 3600],
    ['1:30', 90],
    ['01:02:03', 3723],
    ['12.7', 12],
  ])('%s → %d', (input, expected) => {
    expect(parseTimeParam(input)).toBe(expected);
  });
  it.each(['', 'abc', '1x', undefined, null])('invalide : %s', (input) => {
    expect(parseTimeParam(input as string | undefined)).toBeUndefined();
  });
});

describe('parseVideoUrl — YouTube', () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&list=PL123&index=2`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://music.youtube.com/watch?v=${ID}&feature=share`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=AbCdEfGh123`,
    `https://www.youtube.com/embed/${ID}`,
    `https://www.youtube-nocookie.com/embed/${ID}?rel=0`,
    `https://www.youtube.com/live/${ID}?feature=shared`,
    `https://www.youtube.com/v/${ID}`,
    `http://www.youtube.com/watch?v=${ID}`,
    `www.youtube.com/watch?v=${ID}`,
    `youtu.be/${ID}`,
    `  https://www.youtube.com/watch?feature=youtu.be&v=${ID}  `,
  ])('%s', (url) => {
    const p = parseVideoUrl(url);
    expect(p).not.toBeNull();
    expect(p!.platform).toBe('youtube');
    expect(p!.videoId).toBe(ID);
    expect(p!.url).toBe(`https://www.youtube.com/watch?v=${ID}`);
    expect(p!.aspect).toBeUndefined();
    expect(p!.start).toBeUndefined();
  });

  it('shorts → 9:16', () => {
    for (const url of [
      `https://www.youtube.com/shorts/${ID}`,
      `https://youtube.com/shorts/${ID}?si=xyz`,
      `https://m.youtube.com/shorts/${ID}/`,
    ]) {
      const p = parseVideoUrl(url)!;
      expect(p.platform).toBe('youtube');
      expect(p.videoId).toBe(ID);
      expect(p.aspect).toBe('9:16');
      expect(p.url).toBe(`https://www.youtube.com/shorts/${ID}`);
    }
  });

  it.each([
    [`https://youtu.be/${ID}?t=42`, 42],
    [`https://youtu.be/${ID}?si=abc&t=90`, 90],
    [`https://www.youtube.com/watch?v=${ID}&t=1m30s`, 90],
    [`https://www.youtube.com/watch?v=${ID}&t=1h2m3s`, 3723],
    [`https://www.youtube.com/watch?v=${ID}&t=75s`, 75],
    [`https://www.youtube.com/embed/${ID}?start=33`, 33],
    [`https://www.youtube.com/watch?v=${ID}#t=2m5s`, 125],
  ])('temps de début : %s', (url, start) => {
    expect(parseVideoUrl(url)!.start).toBe(start);
  });

  it('rejette les ID invalides et les pages non vidéo', () => {
    expect(parseVideoUrl('https://www.youtube.com/watch?v=short')).toBeNull();
    expect(parseVideoUrl('https://www.youtube.com/@chaine')).toBeNull();
    expect(parseVideoUrl('https://www.youtube.com/')).toBeNull();
    expect(parseVideoUrl('https://youtu.be/')).toBeNull();
  });
});

describe('parseVideoUrl — TikTok', () => {
  const TT = '7301234567890123456';
  it.each([
    `https://www.tiktok.com/@candidat.officiel/video/${TT}`,
    `https://www.tiktok.com/@candidat.officiel/video/${TT}?is_from_webapp=1&sender_device=pc&lang=fr`,
    `https://m.tiktok.com/@candidat.officiel/video/${TT}/`,
    `http://tiktok.com/@candidat.officiel/video/${TT}#comments`,
  ])('%s', (url) => {
    const p = parseVideoUrl(url)!;
    expect(p.platform).toBe('tiktok');
    expect(p.videoId).toBe(TT);
    expect(p.aspect).toBe('9:16');
    expect(p.url).toBe(`https://www.tiktok.com/@candidat.officiel/video/${TT}`);
  });

  it('URL embed / player', () => {
    expect(parseVideoUrl(`https://www.tiktok.com/embed/v2/${TT}`)!.videoId).toBe(TT);
    expect(parseVideoUrl(`https://www.tiktok.com/player/v1/${TT}?autoplay=1`)!.videoId).toBe(TT);
  });

  it('liens courts : videoId absent', () => {
    for (const url of [
      'https://vm.tiktok.com/ZMabc123/',
      'https://vt.tiktok.com/ZSxyz789/?k=1',
      'https://www.tiktok.com/t/ZTRabc/',
    ]) {
      const p = parseVideoUrl(url)!;
      expect(p.platform).toBe('tiktok');
      expect(p.videoId).toBeUndefined();
      expect(p.aspect).toBe('9:16');
      expect(p.url.startsWith('https://')).toBe(true);
      expect(p.url).not.toContain('?');
    }
  });

  it('rejette les profils', () => {
    expect(parseVideoUrl('https://www.tiktok.com/@candidat.officiel')).toBeNull();
    expect(parseVideoUrl('https://vm.tiktok.com/')).toBeNull();
  });
});

describe('parseVideoUrl — Instagram', () => {
  it.each([
    ['https://www.instagram.com/reel/C1a2B3c4D5e/', 'reel', '9:16'],
    ['https://www.instagram.com/reel/C1a2B3c4D5e', 'reel', '9:16'],
    ['https://www.instagram.com/reels/C1a2B3c4D5e/?igsh=MTIz', 'reel', '9:16'],
    ['https://instagram.com/reel/C1a2B3c4D5e/?utm_source=ig_web_copy_link', 'reel', '9:16'],
    ['https://www.instagram.com/p/C1a2B3c4D5e/', 'p', undefined],
    ['https://www.instagram.com/p/C1a2B3c4D5e/?img_index=1', 'p', undefined],
    ['https://www.instagram.com/tv/C1a2B3c4D5e/', 'tv', '9:16'],
    ['https://www.instagram.com/candidat_officiel/reel/C1a2B3c4D5e/', 'reel', '9:16'],
    ['http://instagr.am/p/C1a2B3c4D5e', 'p', undefined],
  ])('%s', (url, kind, aspect) => {
    const p = parseVideoUrl(url)!;
    expect(p.platform).toBe('instagram');
    expect(p.videoId).toBe('C1a2B3c4D5e');
    expect(p.url).toBe(`https://www.instagram.com/${kind}/C1a2B3c4D5e/`);
    expect(p.aspect).toBe(aspect);
  });

  it('rejette les profils', () => {
    expect(parseVideoUrl('https://www.instagram.com/candidat_officiel/')).toBeNull();
  });
});

describe('parseVideoUrl — Facebook', () => {
  it.each([
    ['https://www.facebook.com/watch/?v=1234567890', 'https://www.facebook.com/watch/?v=1234567890'],
    ['https://www.facebook.com/watch?v=1234567890&ref=sharing', 'https://www.facebook.com/watch/?v=1234567890'],
    ['https://m.facebook.com/watch/?v=1234567890', 'https://www.facebook.com/watch/?v=1234567890'],
    ['https://www.facebook.com/video.php?v=1234567890', 'https://www.facebook.com/watch/?v=1234567890'],
    ['https://www.facebook.com/CandidatOfficiel/videos/1234567890/', 'https://www.facebook.com/CandidatOfficiel/videos/1234567890/'],
    ['https://www.facebook.com/CandidatOfficiel/videos/titre-de-la-video/1234567890/?mibextid=abc', 'https://www.facebook.com/CandidatOfficiel/videos/1234567890/'],
    ['http://facebook.com/CandidatOfficiel/videos/1234567890', 'https://www.facebook.com/CandidatOfficiel/videos/1234567890/'],
    ['https://fb.watch/aBcD123xyz/', 'https://fb.watch/aBcD123xyz/'],
    ['https://fb.watch/aBcD123xyz', 'https://fb.watch/aBcD123xyz/'],
    ['https://www.facebook.com/share/v/1AbCdEf/', 'https://www.facebook.com/share/v/1AbCdEf/'],
  ])('%s', (url, canonical) => {
    const p = parseVideoUrl(url)!;
    expect(p.platform).toBe('facebook');
    expect(p.videoId).toBeUndefined();
    expect(p.url).toBe(canonical);
  });

  it('reel → 9:16', () => {
    const p = parseVideoUrl('https://www.facebook.com/reel/987654321098765?s=yWDuG2')!;
    expect(p.platform).toBe('facebook');
    expect(p.aspect).toBe('9:16');
    expect(p.url).toBe('https://www.facebook.com/reel/987654321098765');
  });

  it('rejette les pages', () => {
    expect(parseVideoUrl('https://www.facebook.com/CandidatOfficiel')).toBeNull();
    expect(parseVideoUrl('https://www.facebook.com/watch/')).toBeNull();
    expect(parseVideoUrl('https://fb.watch/')).toBeNull();
  });
});

describe('parseVideoUrl — vidéo directe', () => {
  it.each([
    'https://cdn.example.org/videos/extrait.mp4',
    'https://cdn.example.org/videos/extrait.MP4?token=abc',
    'https://cdn.example.org/live/index.m3u8',
    'https://cdn.example.org/a.webm',
    'https://cdn.example.org/a.mov',
  ])('%s', (url) => {
    const p = parseVideoUrl(url)!;
    expect(p.platform).toBe('video');
    expect(p.url).toBe(url);
  });

  it('http → https', () => {
    expect(parseVideoUrl('http://cdn.example.org/a.mp4')!.url).toBe('https://cdn.example.org/a.mp4');
  });
});

describe('parseVideoUrl — entrées invalides', () => {
  it.each([
    '',
    '   ',
    'bonjour',
    'hello world',
    'https://example.com/page',
    'https://example.com/video.mp4.html',
    'ftp://cdn.example.org/a.mp4',
    'javascript:alert(1)',
    'mailto:x@example.com',
    'https://',
    'https://www.youtube.com/watch?v=',
  ])('%j → null', (input) => {
    expect(parseVideoUrl(input)).toBeNull();
  });
  it('non-chaîne → null', () => {
    expect(parseVideoUrl(undefined as unknown as string)).toBeNull();
  });
});

describe('embedUrl', () => {
  it('YouTube avec bornes', () => {
    const url = embedUrl(clip({ videoId: ID, start: 62.4, end: 130.2 }))!;
    expect(url.startsWith(`https://www.youtube-nocookie.com/embed/${ID}?`)).toBe(true);
    expect(url).toContain('start=62');
    expect(url).toContain('end=131');
    expect(url).toContain('autoplay=1');
    expect(url).toContain('mute=0');
    expect(url).toContain('playsinline=1');
    expect(url).toContain('enablejsapi=1');
    expect(url).toContain('controls=0');
  });

  it('YouTube : options, ID déduit de l’URL, end invalide ignoré', () => {
    const url = embedUrl(clip({ url: `https://youtu.be/${ID}`, start: 10, end: 5 }), {
      autoplay: false,
      muted: true,
    })!;
    expect(url).toContain(`/embed/${ID}?`);
    expect(url).toContain('autoplay=0');
    expect(url).toContain('mute=1');
    expect(url).not.toContain('end=');
  });

  it('YouTube sans ID → null', () => {
    expect(embedUrl(clip({ url: 'https://example.com' }))).toBeNull();
  });

  it('TikTok', () => {
    const url = embedUrl(
      clip({ platform: 'tiktok', url: 'https://www.tiktok.com/@a/video/7301234567890123456' }),
    )!;
    expect(url.startsWith('https://www.tiktok.com/player/v1/7301234567890123456?autoplay=1')).toBe(true);
    expect(url).toContain('music_info=0');
    expect(url).toContain('rel=0');
    expect(url).toContain('controls=0');
  });

  it('Instagram reel / post', () => {
    expect(
      embedUrl(clip({ platform: 'instagram', url: 'https://www.instagram.com/reel/C1a2B3c4D5e/' })),
    ).toBe('https://www.instagram.com/reel/C1a2B3c4D5e/embed/');
    expect(
      embedUrl(clip({ platform: 'instagram', videoId: 'C1a2B3c4D5e', url: 'https://www.instagram.com/p/C1a2B3c4D5e/' })),
    ).toBe('https://www.instagram.com/p/C1a2B3c4D5e/embed/');
  });

  it('Facebook', () => {
    const fb = 'https://www.facebook.com/watch/?v=1234567890';
    expect(embedUrl(clip({ platform: 'facebook', url: fb }))).toBe(
      `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(fb)}&show_text=false&autoplay=true`,
    );
  });

  it('vidéo directe et texte', () => {
    expect(
      embedUrl(clip({ platform: 'video', url: 'https://ex.org/page', mediaUrl: 'https://ex.org/a.mp4' })),
    ).toBe('https://ex.org/a.mp4');
    expect(embedUrl(clip({ platform: 'video', url: 'https://ex.org/a.m3u8' }))).toBe('https://ex.org/a.m3u8');
    expect(embedUrl(clip({ platform: 'video', url: 'https://ex.org/page' }))).toBeNull();
    expect(embedUrl(clip({ platform: 'text', url: 'https://ex.org/programme' }))).toBeNull();
  });
});

describe('thumbnailUrl', () => {
  it('miniature explicite prioritaire', () => {
    expect(thumbnailUrl(clip({ thumbnail: 'https://ex.org/t.jpg' }))).toBe('https://ex.org/t.jpg');
  });
  it('YouTube déduit', () => {
    expect(thumbnailUrl(clip({}))).toBe(`https://i.ytimg.com/vi/${ID}/hqdefault.jpg`);
    expect(thumbnailUrl(clip({ videoId: 'abcdefghijk' }))).toBe('https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg');
  });
  it('autres plateformes sans miniature → null', () => {
    expect(thumbnailUrl(clip({ platform: 'tiktok', url: 'https://www.tiktok.com/@a/video/7301234567890123456' }))).toBeNull();
    expect(thumbnailUrl(clip({ platform: 'text', url: 'https://ex.org' }))).toBeNull();
  });
});

describe('platformLabel / aspect / durée', () => {
  it('libellés', () => {
    expect(platformLabel('youtube')).toBe('YouTube');
    expect(platformLabel('tiktok')).toBe('TikTok');
    expect(platformLabel('instagram')).toBe('Instagram');
    expect(platformLabel('facebook')).toBe('Facebook');
    expect(platformLabel('video')).toBe('Vidéo');
    expect(platformLabel('text')).toBe('Texte');
  });

  it('resolveAspect et aspectValue', () => {
    expect(resolveAspect(clip({}))).toBe('16:9');
    expect(resolveAspect(clip({ url: `https://www.youtube.com/shorts/${ID}` }))).toBe('9:16');
    expect(resolveAspect(clip({ aspect: '1:1' }))).toBe('1:1');
    expect(resolveAspect(clip({ platform: 'tiktok' }))).toBe('9:16');
    expect(resolveAspect(clip({ platform: 'instagram' }))).toBe('9:16');
    expect(resolveAspect(clip({ platform: 'text' }))).toBeUndefined();
    expect(aspectValue('16:9')).toBeCloseTo(16 / 9);
    expect(aspectValue('4:5')).toBeCloseTo(0.8);
  });

  it('resolveVideoId', () => {
    expect(resolveVideoId(clip({ videoId: 'abcdefghijk' }))).toBe('abcdefghijk');
    expect(resolveVideoId(clip({ url: `https://youtu.be/${ID}` }))).toBe(ID);
    expect(resolveVideoId(clip({ platform: 'tiktok', url: `https://youtu.be/${ID}` }))).toBeUndefined();
    expect(resolveVideoId(clip({ platform: 'facebook', url: 'https://fb.watch/x/' }))).toBeUndefined();
  });

  it('clipDuration', () => {
    expect(clipDuration(clip({ durationSec: 84 }))).toBe(84);
    expect(clipDuration(clip({ start: 10, end: 70 }))).toBe(60);
    expect(clipDuration(clip({ end: 45 }))).toBe(45);
    expect(clipDuration(clip({ start: 10, end: 5 }))).toBeNull();
    expect(clipDuration(clip({}))).toBeNull();
    expect(clipDuration(clip({ durationSec: 30, start: 0, end: 90 }))).toBe(30);
  });
});
