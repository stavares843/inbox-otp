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

export function httpClient(name: string, url: string, options: HttpAdapterOptions): HttpClient {
  const base = url.replace(/\/+$/, '');
  const headers: Record<string, string> = { accept: 'application/json', ...options.headers };
  if (options.auth) headers['authorization'] = 'Basic ' + btoa(`${options.auth.username}:${options.auth.password}`);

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
