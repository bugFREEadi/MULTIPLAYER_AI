export class AuthError extends Error {
  status: number;
  code?: string;
  details?: Record<string, unknown>;

  constructor(
    message: string,
    status: number,
    opts?: { code?: string; details?: Record<string, unknown> }
  ) {
    super(message);
    this.name = "AuthError";
    this.status = status;
    this.code = opts?.code;
    this.details = opts?.details;
  }
}
