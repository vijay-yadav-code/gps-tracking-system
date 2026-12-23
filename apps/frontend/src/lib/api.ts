export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type ApiFetchOptions = Omit<RequestInit, 'body' | 'headers'> & {
  body?: unknown;
  headers?: Record<string, string>;
};

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export async function apiFetch<T>(path: string, opts: ApiFetchOptions = {}): Promise<T> {
  const { body, headers, ...rest } = opts;
  const token = typeof window !== 'undefined' ? sessionStorage.getItem('gps_token') : null;

  let serializedBody: string | undefined;
  if (body === undefined || body === null) {
    serializedBody = undefined;
  } else if (typeof body === 'string') {
    serializedBody = body;
  } else {
    serializedBody = JSON.stringify(body);
  }

  const res = await fetch(`${API_BASE}/api/v1${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers ?? {}),
    },
    body: serializedBody,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(
      err?.error?.message ?? `Request failed: ${res.status}`,
      res.status,
      err?.error?.code,
      err?.error?.details
    );
  }
  return res.json() as Promise<T>;
}
