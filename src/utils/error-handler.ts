/**
 * Custom error class for review operations
 */
export class ReviewError extends Error {
  constructor(
    message: string,
    public code: string,
    public metadata?: Record<string, unknown>
  ) {
    super(message);

    this.name = 'ReviewError';

    Error.captureStackTrace(this, ReviewError);
  }
}

/**
 * Error codes for the review system
 */
export const ErrorCodes = {
  // Configuration errors
  MISSING_API_KEY: 'MISSING_API_KEY',
  MISSING_GITHUB_TOKEN: 'MISSING_GITHUB_TOKEN',
  INVALID_CONFIG: 'INVALID_CONFIG',

  // GitHub errors
  PR_NOT_FOUND: 'PR_NOT_FOUND',
  FILE_NOT_FOUND: 'FILE_NOT_FOUND',
  GITHUB_API_ERROR: 'GITHUB_API_ERROR',
  RATE_LIMITED: 'RATE_LIMITED',

  // Agent errors
  AGENT_TIMEOUT: 'AGENT_TIMEOUT',
  AGENT_FAILED: 'AGENT_FAILED',
  STRUCTURED_OUTPUT_FAILED: 'STRUCTURED_OUTPUT_FAILED',

  // General errors
  RETRY_EXHAUSTED: 'RETRY_EXHAUSTED',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  UNKNOWN_ERROR: 'UNKNOWN_ERROR'
} as const;

/**
 * Error code type
 */
export type ErrorCode =
  typeof ErrorCodes[keyof typeof ErrorCodes];

/**
 * Utility function to wait for a specified duration
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Retry utility with exponential backoff
 *
 * Algorithm:
 * 1. Execute the function.
 * 2. Return the result if successful.
 * 3. On failure, retry using exponential backoff.
 * 4. Add random jitter between 0 and 100ms.
 * 5. Throw RETRY_EXHAUSTED after all attempts fail.
 *
 * @param fn - Async function to retry
 * @param maxRetries - Maximum retries (default: 3)
 * @param delayMs - Base delay in milliseconds (default: 1000)
 * @returns Successful function result
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries: number = 3,
  delayMs: number = 1000
): Promise<T> {

  /**
   * Validate retry configuration
   */
  if (
    !Number.isInteger(maxRetries) ||
    maxRetries < 0
  ) {
    throw new ReviewError(
      'maxRetries must be a non-negative integer.',
      ErrorCodes.INVALID_CONFIG,
      { maxRetries }
    );
  }

  if (
    !Number.isFinite(delayMs) ||
    delayMs < 0
  ) {
    throw new ReviewError(
      'delayMs must be a non-negative number.',
      ErrorCodes.INVALID_CONFIG,
      { delayMs }
    );
  }

  let lastError: unknown;

  /**
   * Initial attempt + configured retries
   */
  for (
    let attempt = 0;
    attempt <= maxRetries;
    attempt++
  ) {

    try {

      /**
       * Execute the provided function
       */
      const result = await fn();

      return result;

    } catch (error) {

      lastError = error;

      /**
       * Stop when retries are exhausted
       */
      if (attempt === maxRetries) {
        break;
      }

      /**
       * Calculate exponential backoff
       *
       * Retry 1: delayMs * 2^0
       * Retry 2: delayMs * 2^1
       * Retry 3: delayMs * 2^2
       */
      const backoffDelay =
        delayMs * Math.pow(2, attempt);

      /**
       * Random jitter between 0 and 100ms
       */
      const jitter = Math.random() * 100;

      /**
       * Total waiting time
       */
      const totalDelay =
        backoffDelay + jitter;

      /**
       * Wait before retrying
       */
      await sleep(totalDelay);
    }
  }

  /**
   * All retries exhausted
   */
  throw new ReviewError(
    `Operation failed after ${maxRetries + 1} attempts.`,
    ErrorCodes.RETRY_EXHAUSTED,
    {
      maxRetries,
      delayMs,
      attempts: maxRetries + 1,
      lastError:
        lastError instanceof Error
          ? lastError.message
          : String(lastError)
    }
  );
}

/**
 * Wrap an async function with timeout
 *
 * Uses Promise.race to execute the function
 * against a timeout promise.
 *
 * @param fn - Async function to execute
 * @param timeoutMs - Timeout duration in milliseconds
 * @param errorMessage - Custom timeout error message
 * @returns Function result if completed before timeout
 * @throws ReviewError with AGENT_TIMEOUT code
 */
export async function withTimeout<T>(
  fn: () => Promise<T>,
  timeoutMs: number,
  errorMessage: string = 'Operation timed out',
  abortController?: AbortController
): Promise<T> {

  /**
   * Validate timeout duration
   */
  if (
    !Number.isFinite(timeoutMs) ||
    timeoutMs <= 0
  ) {
    throw new ReviewError(
      'timeoutMs must be a positive number.',
      ErrorCodes.INVALID_CONFIG,
      { timeoutMs }
    );
  }

  /**
   * Store timer reference for cleanup
   */
  let timeoutId:
    ReturnType<typeof setTimeout> | undefined;

  /**
   * Create a promise that rejects after timeoutMs
   */
  const timeoutPromise = new Promise<never>(
    (_, reject) => {

      timeoutId = setTimeout(() => {
        reject(
          new ReviewError(
            errorMessage,
            ErrorCodes.AGENT_TIMEOUT,
            {
              timeoutMs
            }
          )
        );
        abortController?.abort();
      }, timeoutMs);
    }
  );

  try {

    /**
     * Race the operation against the timeout
     */
    const result = await Promise.race([
      Promise.resolve().then(fn),
      timeoutPromise
    ]);

    return result;

  } finally {

    /**
     * Clear timeout when operation finishes
     */
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}

/**
 * Check if an error is a ReviewError
 */
export function isReviewError(
  error: unknown
): error is ReviewError {

  return error instanceof ReviewError;
}

/**
 * Format error for logging/display
 */
export function formatError(
  error: unknown
): string {

  if (isReviewError(error)) {
    return `[${error.code}] ${error.message}`;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}