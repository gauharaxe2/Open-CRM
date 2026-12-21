export class HttpError extends Error {
  status: number;
  details?: Record<string, unknown>;

  constructor(status: number, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.details = details;
  }
}

export function isHttpError(error: unknown): error is HttpError {
  if (error instanceof HttpError) return true;
  if (!error || typeof error !== "object") return false;
  const value = error as { name?: unknown; status?: unknown; message?: unknown };
  return value.name === "HttpError" && typeof value.status === "number" && typeof value.message === "string";
}
