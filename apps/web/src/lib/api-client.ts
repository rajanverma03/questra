export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
}

export async function apiFetch<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const { body, headers, ...rest } = options;
  const init: RequestInit = {
    credentials: "include",
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    ...rest,
  };

  if (body !== undefined) {
    init.body = JSON.stringify(body);
  }

  const apiBase = import.meta.env.VITE_API_URL?.replace(/\/$/, "") ?? "";
  const url = path.startsWith("http") ? path : `${apiBase}${path}`;
  const response = await fetch(url, init);

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!response.ok) {
    const errObj =
      parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    const nestedError =
      errObj.error && typeof errObj.error === "object"
        ? (errObj.error as Record<string, unknown>)
        : null;
    const message =
      (typeof nestedError?.message === "string" && nestedError.message) ||
      (typeof errObj.message === "string" && errObj.message) ||
      (typeof errObj.error === "string" && errObj.error) ||
      `Request failed with status ${response.status}`;
    const code =
      (typeof nestedError?.code === "string" && nestedError.code) ||
      (typeof errObj.code === "string" && errObj.code) ||
      undefined;
    throw new ApiError(message, response.status, code, parsed);
  }

  return parsed as T;
}
