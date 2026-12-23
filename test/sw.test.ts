import { afterEach, describe, expect, it, vi } from 'vitest';
import template from '../tools/sw-template.js?raw';
import { renderServiceWorker } from '../tools/sw-plugin.mjs';
import { canRegister, type SwEnv } from '../src/register-sw';

const ORIGIN = 'https://sja.test';
const href = (u: string | { url: string }) => new URL(typeof u === 'string' ? u : u.url, ORIGIN).href;

interface FakeRequest { url: string; method: string; mode: string }
interface FakeEvent {
  request?: FakeRequest;
  waitUntil(p: Promise<unknown>): void;
  respondWith(p: Promise<Response>): void;
}
type Store = Map<string, Response>;

/** Runs the real worker source against an in-memory cache and a switchable network. */
function setup(urls = ['/', '/index.html', '/assets/a.js'], version = 'v2') {
  const handlers = new Map<string, (event: FakeEvent) => void>();
  const stores = new Map<string, Store>();
  const net = { online: true, hang: false, status: 200, calls: [] as string[] };

  const fetchFake = async (req: string | { url: string }): Promise<Response> => {
    net.calls.push(href(req));
    if (net.hang) return new Promise<Response>(() => {});
    if (!net.online) throw new TypeError('offline');
    return new Response('net:' + href(req), { status: net.status });
  };
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name)!;
    return {
      addAll: async (list: string[]) => { for (const u of list) store.set(href(u), await fetchFake(u)); },
      put: async (req: string | { url: string }, res: Response) => { store.set(href(req), res); },
      match: async (req: string | { url: string }) => store.get(href(req))?.clone(),
    };
  };
  const cachesFake = {
    open,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const self = { location: { origin: ORIGIN }, addEventListener: (type: string, fn: (e: FakeEvent) => void) => handlers.set(type, fn) };

  const code = renderServiceWorker(template, version, urls);
  new Function('self', 'caches', 'fetch', code)(self, cachesFake, fetchFake);

  async function run(type: string, request?: FakeRequest, opts: { skipWaits?: boolean } = {}) {
    const waits: Promise<unknown>[] = [];
    let responded: Promise<Response> | undefined;
    const event: FakeEvent = {
      waitUntil: (p) => { waits.push(p); },
      respondWith: (p) => { responded = p; },
      ...(request ? { request } : {}),
    };
    handlers.get(type)!(event);
    const response = responded ? await responded : undefined;
    if (!opts.skipWaits) await Promise.all(waits);
    return { handled: responded !== undefined, response };
  }
  const get = (path: string, mode = 'no-cors', method = 'GET'): FakeRequest => ({ url: href(path), method, mode });
  return { run, get, stores, net };
}

afterEach(() => { vi.useRealTimers(); });

describe('service worker', () => {
  it('installs by caching every listed file under a versioned name', async () => {
    const { run, stores } = setup(['/', '/index.html', '/assets/a.js'], 'v2');
    await run('install');
    expect([...stores.get('sja-v2')!.keys()]).toEqual([`${ORIGIN}/`, `${ORIGIN}/index.html`, `${ORIGIN}/assets/a.js`]);
  });

  it('on activate deletes older versions of its own caches and nothing else', async () => {
    const { run, stores } = setup([], 'v2');
    stores.set('sja-v1', new Map());
    stores.set('sja-v2', new Map());
    stores.set('someone-else', new Map());
    await run('activate');
    expect([...stores.keys()]).toEqual(['sja-v2', 'someone-else']);
  });

  it('serves a page from the network and keeps a fresh copy for offline', async () => {
    const { run, get, stores } = setup();
    const { response } = await run('fetch', get('/?utm=x', 'navigate'));
    expect(await response!.text()).toBe(`net:${ORIGIN}/?utm=x`);
    expect(await stores.get('sja-v2')!.get(`${ORIGIN}/`)!.text()).toBe(`net:${ORIGIN}/?utm=x`);
  });

  it('falls back to the cached page for any navigation when offline', async () => {
    const { run, get, net } = setup();
    await run('install');
    net.online = false;
    const { response } = await run('fetch', get('/some/path?x=1', 'navigate'));
    expect(await response!.text()).toBe(`net:${ORIGIN}/`);
  });

  it('opens the cached page after 3s when the network does not answer, and waits for the network when nothing is cached', async () => {
    vi.useFakeTimers();
    const { run, get, net } = setup();
    await run('install');
    net.hang = true;
    const answer = run('fetch', get('/', 'navigate'), { skipWaits: true });
    await vi.advanceTimersByTimeAsync(2999);
    let settled = false;
    void answer.then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await (await answer).response!.text()).toBe(`net:${ORIGIN}/`);
    // With no cached copy there is nothing to fall back to, so the page keeps waiting.
    const fresh = setup();
    fresh.net.hang = true;
    let freshSettled = false;
    void fresh.run('fetch', fresh.get('/', 'navigate'), { skipWaits: true }).then(() => { freshSettled = true; });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(freshSettled).toBe(false);
  });

  it('does not cache an error page', async () => {
    const { run, get, net, stores } = setup();
    net.status = 404;
    await run('fetch', get('/', 'navigate'));
    await run('fetch', get('/assets/missing.js'));
    expect(stores.get('sja-v2')!.size).toBe(0);
  });

  it('serves a cached file without touching the network', async () => {
    const { run, get, net } = setup();
    await run('install');
    net.online = false;
    net.calls.length = 0;
    const { response } = await run('fetch', get('/assets/a.js'));
    expect(await response!.text()).toBe(`net:${ORIGIN}/assets/a.js`);
    expect(net.calls).toEqual([]);
  });

  it('fetches a file it does not have yet and keeps it', async () => {
    const { run, get, net } = setup();
    await run('fetch', get('/assets/b.css'));
    net.online = false;
    const { response } = await run('fetch', get('/assets/b.css'));
    expect(await response!.text()).toBe(`net:${ORIGIN}/assets/b.css`);
  });

  it('leaves other requests alone: not GET, another site, or the worker file itself', async () => {
    const { run, get } = setup();
    expect((await run('fetch', get('/assets/a.js', 'cors', 'POST'))).handled).toBe(false);
    expect((await run('fetch', { url: 'https://example.com/x.js', method: 'GET', mode: 'no-cors' })).handled).toBe(false);
    expect((await run('fetch', get('/sw.js'))).handled).toBe(false);
  });

  it('never takes over an open page: no skipWaiting and no clients.claim', () => {
    const code = template.split('\n').filter((l) => !/^\s*(\/\*|\*|\/\/)/.test(l) && !l.includes('*/')).join('\n');
    expect(code).not.toMatch(/skipWaiting|clients\.claim/);
  });
});

describe('renderServiceWorker', () => {
  it('writes the version and the file list into the template', () => {
    const out = renderServiceWorker(template, 'abc123', ['/', '/assets/a.js']);
    expect(out).toContain('const VERSION = "abc123";');
    expect(out).toContain('const PRECACHE = ["/","/assets/a.js"];');
  });

  it('refuses a template that lost its placeholder lines', () => {
    expect(() => renderServiceWorker('self.x = 1;', 'v', [])).toThrow(/missing/);
  });
});

describe('canRegister', () => {
  const base: SwEnv = { prod: true, mode: 'production', protocol: 'https:', hostname: 'sja.cgbuen.io', serviceWorker: { register: async () => undefined } };
  it('registers on https in a production build', () => expect(canRegister(base)).toBe(true));
  it('registers on localhost over http (for vite preview)', () => expect(canRegister({ ...base, protocol: 'http:', hostname: 'localhost' })).toBe(true));
  it('does not register from file://', () => expect(canRegister({ ...base, protocol: 'file:', hostname: '' })).toBe(false));
  it('does not register on plain http elsewhere', () => expect(canRegister({ ...base, protocol: 'http:', hostname: 'example.com' })).toBe(false));
  it('does not register in the dev server or the offline build', () => {
    expect(canRegister({ ...base, prod: false })).toBe(false);
    expect(canRegister({ ...base, mode: 'offline' })).toBe(false);
  });
  it('does not register where the browser has no service workers', () => expect(canRegister({ ...base, serviceWorker: undefined })).toBe(false));
});
