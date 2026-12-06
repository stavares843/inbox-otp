export interface HttpAdapterOptions {
  /** Base URL of the web UI and API, such as `http://localhost:8025`. */
  url?: string;
  /** Basic auth, when the server is started with it. */
  auth?: { username: string; password: string };
  /** Extra headers sent with every request. */
  headers?: Record<string, string>;
}

export interface HttpClient {
  base: string;
  json<T>(method: string, path: string): Promise<T>;
  send(method: string, path: string, body?: unknown): Promise<void>;
}

// fetch refuses a URL with credentials, and the URL appears in errors, so they move to the auth option.
function splitCredentials(url: string): { url: string; auth?: HttpAdapterOptions['auth'] } {
  const m = /^([a-z][a-z0-9+.-]*:\/\/)([^/@]*)@/i.exec(url);
  if (!m) return { url };
  const [user = '', pass = ''] = m[2]!.split(/:(.*)/s);
  return { url: m[1] + url.slice(m[0].length), auth: { username: decodeURIComponent(user), password: decodeURIComponent(pass) } };
}

export function httpClient(name: string, url: string, options: HttpAdapterOptions): HttpClient {
  const split = splitCredentials(url);
  const base = split.url.replace(/\/+$/, '');
  const auth = options.auth ?? split.auth;
  const headers: Record<string, string> = { accept: 'application/json', ...options.headers };
  if (auth) headers['authorization'] = 'Basic ' + btoa(`${auth.username}:${auth.password}`);

  async function request(method: string, path: string, body?: unknown): Promise<Response> {
    let res: Response;
    try {
      res = await fetch(base + path, {
        method,
        headers: body === undefined ? headers : { ...headers, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      const cause = (e as { cause?: { code?: string; message?: string } }).cause;
      throw new Error(`inbox-otp: cannot reach ${name} at ${base} (${cause?.code ?? cause?.message ?? String(e)}). Is it running?`);
    }
    if (!res.ok) {
      const text = (await res.text().catch(() => '')).slice(0, 200).trim();
      throw new Error(`inbox-otp: ${name} ${method} ${path} returned ${res.status} ${res.statusText}${text ? `: ${text}` : ''}`);
    }
    return res;
  }

  return {
    base,
    async json<T>(method: string, path: string): Promise<T> {
      return (await (await request(method, path)).json()) as T;
    },
    async send(method: string, path: string, body?: unknown): Promise<void> {
      await (await request(method, path, body)).text();
    },
  };
}
