// Shared fetch-based HTTP primitive. Mimics the pieces of axios's request/
// response/error shape (response.data, error.response.status/data) that the
// rest of the app already depends on, so callers didn't need to change when
// api.ts and authService.ts moved off axios.

export interface HttpConfig {
    params?: Record<string, any>;
    headers?: Record<string, string>;
    timeout?: number;
}

export interface HttpResponse<T = any> {
    data: T;
    status: number;
    headers: Headers;
}

export class HttpError extends Error {
    response?: { status: number; data: any; headers?: Headers };
    code?: string;

    constructor(message: string, opts: { response?: HttpError['response']; code?: string } = {}) {
        super(message);
        this.name = 'HttpError';
        this.response = opts.response;
        this.code = opts.code;
    }
}

export function isFormDataBody(data: any): boolean {
    return !!data && (
        data instanceof FormData ||
        (typeof data === 'object' && (data.constructor?.name === 'FormData' || '_parts' in data))
    );
}

function buildUrl(baseURL: string, url: string, params?: Record<string, any>): string {
    const full = `${baseURL}${url}`;
    if (!params) return full;
    const query = Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== null)
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&');
    return query ? `${full}?${query}` : full;
}

export async function fetchJson<T = any>(
    baseURL: string,
    method: string,
    url: string,
    data: any,
    config: HttpConfig,
    defaultTimeout: number
): Promise<HttpResponse<T>> {
    const fullUrl = buildUrl(baseURL, url, config.params);
    const headers: Record<string, string> = { Accept: 'application/json', ...config.headers };

    let body: BodyInit | undefined;
    const dataIsFormData = isFormDataBody(data);
    if (data !== undefined) {
        if (dataIsFormData) {
            // Let fetch set the multipart boundary itself.
            delete headers['Content-Type'];
            delete headers['content-type'];
            body = data;
        } else {
            headers['Content-Type'] = 'application/json';
            body = JSON.stringify(data);
        }
    }

    const timeoutMs = config.timeout ?? defaultTimeout;

    let status: number;
    let text: string;
    let responseHeaders: Headers;

    if (dataIsFormData) {
        // Multipart uploads go through XMLHttpRequest, not fetch. Expo's global
        // fetch (SDK 53+) builds multipart bodies itself and does not support the
        // React Native `{ uri, name, type }` file part ("Unsupported FormDataPart
        // implementation"); React Native's own networking layer behind XHR does.
        try {
            const result = await sendMultipart(method, fullUrl, headers, data, timeoutMs);
            status = result.status;
            text = result.text;
            responseHeaders = result.headers;
        } catch (err: any) {
            if (err?.code === 'ETIMEDOUT') {
                throw new HttpError('The server is still waking up. Please wait and try again.', { code: 'ECONNABORTED' });
            }
            throw new HttpError(
                `Network error at ${method} ${url}. Please check your connection and ensure the backend is reachable.`,
                { code: 'ERR_NETWORK' }
            );
        }
    } else {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

        let response: Response;
        try {
            response = await fetch(fullUrl, { method, headers, body, signal: controller.signal });
        } catch (err: any) {
            if (err.name === 'AbortError') {
                throw new HttpError('The server is still waking up. Please wait and try again.', { code: 'ECONNABORTED' });
            }
            throw new HttpError(
                `Network error at ${method} ${url}. Please check your connection and ensure the backend is reachable.`,
                { code: 'ERR_NETWORK' }
            );
        } finally {
            clearTimeout(timeoutId);
        }

        status = response.status;
        responseHeaders = response.headers;
        text = await response.text();
    }

    let parsed: any = null;
    if (text) {
        try {
            parsed = JSON.parse(text);
        } catch {
            parsed = text;
        }
    }

    if (status < 200 || status >= 300) {
        throw new HttpError(parsed?.message || `Request failed with status ${status}`, {
            response: { status, data: parsed, headers: responseHeaders },
        });
    }

    return { data: parsed as T, status, headers: responseHeaders };
}

// Sends a FormData body with XMLHttpRequest. Content-Type is deliberately not set
// so the multipart boundary is generated for us.
function sendMultipart(
    method: string,
    fullUrl: string,
    headers: Record<string, string>,
    formData: any,
    timeoutMs: number
): Promise<{ status: number; text: string; headers: Headers }> {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open(method, fullUrl);
        xhr.timeout = timeoutMs;

        Object.entries(headers).forEach(([key, value]) => {
            if (key.toLowerCase() !== 'content-type') xhr.setRequestHeader(key, value);
        });

        xhr.onload = () => {
            const responseHeaders = new Headers();
            (xhr.getAllResponseHeaders() || '')
                .trim()
                .split(/[\r\n]+/)
                .forEach((line) => {
                    const idx = line.indexOf(':');
                    if (idx > 0) {
                        try {
                            responseHeaders.append(line.slice(0, idx).trim(), line.slice(idx + 1).trim());
                        } catch {
                            // ignore malformed header lines
                        }
                    }
                });
            resolve({ status: xhr.status, text: xhr.responseText || '', headers: responseHeaders });
        };
        xhr.onerror = () => reject(Object.assign(new Error('Network error'), { code: 'ERR_NETWORK' }));
        xhr.ontimeout = () => reject(Object.assign(new Error('Timeout'), { code: 'ETIMEDOUT' }));
        xhr.onabort = () => reject(Object.assign(new Error('Aborted'), { code: 'ERR_NETWORK' }));

        xhr.send(formData);
    });
}
