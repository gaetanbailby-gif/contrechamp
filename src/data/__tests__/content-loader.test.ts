import AsyncStorage from '@react-native-async-storage/async-storage';

import { fetchContent, getDemoContent, joinUrl, loadContent, readCachedContent, resolveContentUrl, writeCachedContent } from '../content-loader';
import { makeCandidate, makeContent, makeTopic } from '../../neutrality/__tests__/factory';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const remote = makeContent({
  candidates: [makeCandidate('a'), makeCandidate('b')],
  topics: [makeTopic('remote-topic', 'theme-a', ['a', 'b'])],
});
remote.meta.demo = false;

function response(body: string, init: { status?: number; contentType?: string } = {}): Response {
  const status = init.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? (init.contentType ?? 'application/json') : null) },
    text: async () => body,
  } as unknown as Response;
}

const okFetch = jest.fn(async () => response(JSON.stringify(remote)));

beforeEach(async () => {
  await AsyncStorage.clear();
  okFetch.mockClear();
});

describe('joinUrl / resolveContentUrl', () => {
  it('joins without double slashes', () => {
    expect(joinUrl('', 'content.json')).toBe('/content.json');
    expect(joinUrl('/contrechamp/', '/content.json')).toBe('/contrechamp/content.json');
    expect(joinUrl('https://x.org/app', 'content.json')).toBe('https://x.org/app/content.json');
  });

  it('follows the priority settings > env > web default', () => {
    const env = { publicContentUrl: 'https://env.example/content.json', baseUrl: '/base' };
    expect(resolveContentUrl({ contentUrl: null, dataMode: 'demo' }, 'ios', env)).toEqual({ url: null, explicit: false });
    expect(resolveContentUrl({ contentUrl: ' https://mine/c.json ', dataMode: 'auto' }, 'ios', env)).toEqual({
      url: 'https://mine/c.json',
      explicit: true,
    });
    expect(resolveContentUrl({ contentUrl: null, dataMode: 'auto' }, 'ios', env).url).toBe(env.publicContentUrl);
    expect(
      resolveContentUrl({ contentUrl: null, dataMode: 'auto' }, 'web', { baseUrl: '/base/', hasBundledContent: true }),
    ).toEqual({
      url: '/base/content.json',
      explicit: false,
    });
    expect(resolveContentUrl({ contentUrl: null, dataMode: 'auto' }, 'web', { hasBundledContent: true }).url).toBe(
      '/content.json',
    );
    // Build web sans content.json embarqué : aucune requête (pas de 404 dans la console).
    expect(resolveContentUrl({ contentUrl: null, dataMode: 'auto' }, 'web', { baseUrl: '/base/' })).toEqual({
      url: null,
      explicit: false,
    });
    expect(resolveContentUrl({ contentUrl: ' https://mine/c.json ', dataMode: 'auto' }, 'web', {}).url).toBe(
      'https://mine/c.json',
    );
    expect(resolveContentUrl({ contentUrl: null, dataMode: 'auto' }, 'ios', {})).toEqual({ url: null, explicit: false });
  });
});

describe('fetchContent', () => {
  it('returns validated content', async () => {
    const out = await fetchContent('https://x/c.json', { fetchImpl: okFetch });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.content.topics[0].id).toBe('remote-topic');
  });

  it('reports HTTP errors, 404, HTML and invalid content', async () => {
    const e500 = await fetchContent('u', { fetchImpl: async () => response('', { status: 500 }) });
    expect(e500).toMatchObject({ ok: false, notFound: false });
    const e404 = await fetchContent('u', { fetchImpl: async () => response('', { status: 404 }) });
    expect(e404).toMatchObject({ ok: false, notFound: true });
    const html = await fetchContent('u', { fetchImpl: async () => response('<!DOCTYPE html>', { contentType: 'text/html' }) });
    expect(html).toMatchObject({ ok: false, notFound: true });
    const invalid = await fetchContent('u', { fetchImpl: async () => response('{"meta":{"schemaVersion":9}}') });
    expect(invalid).toMatchObject({ ok: false, notFound: false });
  });

  it('times out via AbortController', async () => {
    const hanging = (_u: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    const out = await fetchContent('u', { fetchImpl: hanging, timeoutMs: 20 });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error).toMatch(/Délai/);
  });

  it('handles network errors', async () => {
    const out = await fetchContent('u', {
      fetchImpl: async () => {
        throw new TypeError('Network request failed');
      },
    });
    expect(out).toMatchObject({ ok: false, notFound: false });
  });
});

describe('loadContent', () => {
  it('uses the demo in demo mode or without URL (native)', async () => {
    const demo = await loadContent({ contentUrl: 'https://x', dataMode: 'demo', fetchImpl: okFetch });
    expect(demo).toMatchObject({ source: 'demo' });
    expect(demo.error).toBeUndefined();
    expect(demo.content).toBe(getDemoContent());
    const native = await loadContent({ contentUrl: null, dataMode: 'auto', os: 'ios', env: {}, fetchImpl: okFetch });
    expect(native.source).toBe('demo');
    expect(okFetch).not.toHaveBeenCalled();
  });

  it('loads remote content and caches it', async () => {
    const out = await loadContent({ contentUrl: 'https://x/c.json', dataMode: 'auto', fetchImpl: okFetch });
    expect(out.source).toBe('remote');
    expect(out.content.topics[0].id).toBe('remote-topic');
    expect((await readCachedContent())?.topics[0].id).toBe('remote-topic');
  });

  it('falls back to the cache with an error, and never overwrites the cache with invalid content', async () => {
    await writeCachedContent(remote, 'https://x/c.json');
    const out = await loadContent({
      contentUrl: 'https://x/c.json',
      dataMode: 'auto',
      fetchImpl: async () => response('{"broken":true}'),
    });
    expect(out.source).toBe('cache');
    expect(out.error).toBeTruthy();
    expect((await readCachedContent())?.topics[0].id).toBe('remote-topic');
  });

  it('falls back to the demo with an error when there is no cache', async () => {
    const out = await loadContent({
      contentUrl: 'https://x/c.json',
      dataMode: 'auto',
      fetchImpl: async () => response('', { status: 503 }),
    });
    expect(out.source).toBe('demo');
    expect(out.error).toMatch(/503/);
  });

  it('does not fetch on web when the build has no bundled content.json', async () => {
    const out = await loadContent({ contentUrl: null, dataMode: 'auto', os: 'web', env: {}, fetchImpl: okFetch });
    expect(out).toMatchObject({ source: 'demo', url: null });
    expect(okFetch).not.toHaveBeenCalled();
  });

  it('only falls back to a cache downloaded from the same URL', async () => {
    await writeCachedContent(remote, 'https://a/c.json');
    const out = await loadContent({
      contentUrl: 'https://b/typo.json',
      dataMode: 'auto',
      fetchImpl: async () => response('', { status: 404 }),
    });
    expect(out.source).toBe('demo');
    expect(out.error).toMatch(/404/);
    expect(await readCachedContent('https://b/typo.json')).toBeNull();
    expect((await readCachedContent('https://a/c.json'))?.topics[0].id).toBe('remote-topic');
  });

  it('treats a 404 on the default web URL as "no data yet" (demo, no error)', async () => {
    const out = await loadContent({
      contentUrl: null,
      dataMode: 'auto',
      os: 'web',
      env: { hasBundledContent: true },
      fetchImpl: async () => response('', { status: 404 }),
    });
    expect(out).toMatchObject({ source: 'demo', url: '/content.json' });
    expect(out.error).toBeUndefined();
  });

  it('reports a 404 on an explicit URL as an error', async () => {
    const out = await loadContent({
      contentUrl: 'https://x/missing.json',
      dataMode: 'auto',
      fetchImpl: async () => response('', { status: 404 }),
    });
    expect(out.source).toBe('demo');
    expect(out.error).toMatch(/404/);
  });

  it('ignores an invalid cache', async () => {
    await AsyncStorage.setItem('contrechamp:v1:contentCache', '{not json');
    expect(await readCachedContent()).toBeNull();
  });
});
