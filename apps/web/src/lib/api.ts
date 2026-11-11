import { ApiError } from '../types';

export class ApiCustomError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'ApiCustomError';
    this.code = code;
    this.status = status;
  }
}

export async function apiFetch<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'enote');
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(endpoint, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorData: ApiError | null = null;
    try {
      errorData = (await response.json()) as ApiError;
    } catch {}

    const code = errorData?.error?.code || 'INTERNAL';
    const message = errorData?.error?.message || `Request failed with status ${response.status}`;
    throw new ApiCustomError(code, message, response.status);
  }

  return response.json();
}
