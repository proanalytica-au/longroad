/** Small REST client shared by the scripts. Runs with plain `node`, no build step. */
export function api(server: string, token: string) {
  const call = async (method: string, path: string, body?: unknown) => {
    const raw = body instanceof Uint8Array;
    const response = await fetch(`${server.replace(/\/$/, '')}/api/v1/${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(raw ? {} : { 'content-type': 'application/json' }) },
      body: raw ? (body as BodyInit) : body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await response.json()) as { data?: any; error?: string };
    if (!response.ok) throw new Error(`${method} ${path}: ${json.error ?? response.status}`);
    return json.data;
  };
  return {
    list: (resource: string) => call('GET', resource) as Promise<any[]>,
    create: (resource: string, data: object) => call('POST', resource, data),
    upload: (bytes: Uint8Array) => call('POST', 'upload', bytes) as Promise<{ url: string; width?: number; height?: number }>,
  };
}

export function argument(name: string, fallback?: string): string | undefined {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
}
