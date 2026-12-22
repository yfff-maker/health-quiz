export type ErrorCode =
  | "INVALID_JSON"
  | "INVALID_SESSION_ID"
  | "INVALID_STEP_KEY"
  | "VALIDATION_ERROR"
  | "SESSION_NOT_FOUND"
  | "ASSESSMENT_NOT_READY"
  | "INCOMPLETE_STEPS"
  | "UNREALISTIC_GOAL"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details?: unknown;

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    details?: unknown
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}
