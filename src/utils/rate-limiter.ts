/**
 * Rate Limiter for API requests and token usage
 *
 * Features:
 * - Sliding window (60 seconds)
 * - Requests per minute limiting
 * - Tokens per minute limiting
 * - Concurrent request limiting
 * - Waiting queue
 */

export interface RateLimiterConfig {
  maxRequestsPerMinute: number;
  maxTokensPerMinute: number;
  maxConcurrent: number;
}

export const DEFAULT_RATE_LIMITS: RateLimiterConfig = {
  maxRequestsPerMinute: 50,
  maxTokensPerMinute: 100000,
  maxConcurrent: 5
};

interface RequestRecord {
  timestamp: number;
  tokens: number;
}

/**
 * Sliding-window rate limiter
 */
export class RateLimiter {
  private config: RateLimiterConfig;

  private requestHistory: RequestRecord[] = [];

  private activeRequests = 0;

  private waitQueue: Array<() => void> = [];

  /**
   * Serializes acquisitions to prevent
   * simultaneous requests from exceeding limits.
   */
  private acquisitionQueue: Promise<void> =
    Promise.resolve();

  constructor(config: Partial<RateLimiterConfig> = {}) {
    this.config = {
      ...DEFAULT_RATE_LIMITS,
      ...config
    };

    for (const [key, value] of Object.entries(this.config)) {
      if (!Number.isSafeInteger(value) || value <= 0) {
        throw new Error(
          `${key} must be a positive integer.`
        );
      }
    }
  }

  /**
   * Validate estimated token usage.
   */
  private validateTokens(tokens: number): void {
    if (!Number.isSafeInteger(tokens) || tokens < 0) {
      throw new Error(
        'Token count must be a non-negative integer.'
      );
    }

    if (tokens > this.config.maxTokensPerMinute) {
      throw new Error(
        'Estimated tokens exceed maxTokensPerMinute.'
      );
    }
  }

  /**
   * Sleep utility
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => {
      setTimeout(resolve, ms);
    });
  }

  /**
   * Remove records older than 60 seconds.
   */
  private pruneOldRecords(): void {
    const cutoff = Date.now() - 60000;

    this.requestHistory = this.requestHistory.filter(
      record => record.timestamp > cutoff
    );
  }

  /**
   * Check if request can proceed immediately.
   */
  canProceed(estimatedTokens: number = 1000): boolean {
    this.validateTokens(estimatedTokens);

    this.pruneOldRecords();

    const concurrentAllowed =
      this.activeRequests < this.config.maxConcurrent;

    const requestsAllowed =
      this.requestHistory.length <
      this.config.maxRequestsPerMinute;

    const tokensInWindow =
      this.requestHistory.reduce(
        (sum, record) => sum + record.tokens,
        0
      );

    const tokensAllowed =
      tokensInWindow + estimatedTokens <=
      this.config.maxTokensPerMinute;

    return (
      concurrentAllowed &&
      requestsAllowed &&
      tokensAllowed
    );
  }

  /**
   * Wait for a concurrent request slot.
   */
  private async waitForSlot(): Promise<void> {
    return new Promise<void>(resolve => {
      this.waitQueue.push(resolve);
    });
  }

  /**
   * Wait until request/token limits allow execution.
   *
   * Called while the acquisition queue is held.
   */
  private async waitForRateLimit(
    estimatedTokens: number
  ): Promise<void> {
    while (true) {
      this.pruneOldRecords();

      const tokensInWindow =
        this.requestHistory.reduce(
          (sum, record) => sum + record.tokens,
          0
        );

      const requestsAllowed =
        this.requestHistory.length <
        this.config.maxRequestsPerMinute;

      const tokensAllowed =
        tokensInWindow + estimatedTokens <=
        this.config.maxTokensPerMinute;

      if (requestsAllowed && tokensAllowed) {
        return;
      }

      if (this.requestHistory.length === 0) {
        throw new Error(
          'Rate limit cannot be satisfied.'
        );
      }

      const oldestRequest = this.requestHistory[0];

if (!oldestRequest) {
  continue;
}

const oldestTimestamp = oldestRequest.timestamp;

      const expirationTime =
        oldestTimestamp + 60000;

      const waitTime =
        expirationTime - Date.now() + 100;

      const sleepTime = Math.min(
        Math.max(100, waitTime),
        5000
      );

      await this.sleep(sleepTime);
    }
  }

  /**
   * Acquire permission to execute a request.
   */
  async acquire(
    estimatedTokens: number = 1000
  ): Promise<void> {
    this.validateTokens(estimatedTokens);

    /**
     * Serialize acquisition operations.
     */
    const previous = this.acquisitionQueue;

    let unlock!: () => void;

    this.acquisitionQueue = new Promise<void>(
      resolve => {
        unlock = resolve;
      }
    );

    await previous;

    try {
      /**
       * Wait for concurrent request availability.
       */
      while (
        this.activeRequests >=
        this.config.maxConcurrent
      ) {
        await this.waitForSlot();
      }

      /**
       * Wait for rate limit availability.
       */
      await this.waitForRateLimit(estimatedTokens);

      /**
       * Reserve request slot.
       */
      this.activeRequests++;

      /**
       * Record request usage.
       */
      this.requestHistory.push({
        timestamp: Date.now(),
        tokens: estimatedTokens
      });

    } finally {
      unlock();
    }
  }

  /**
   * Release an active request slot.
   *
   * @param actualTokens Actual token usage
   */
  release(actualTokens?: number): void {
    if (this.activeRequests <= 0) {
      return;
    }

    if (actualTokens !== undefined) {
      this.validateTokens(actualTokens);
    }

    this.activeRequests--;

    /**
     * Update the latest request estimate.
     *
     * For concurrent requests, precise accounting
     * requires tracking individual request IDs.
     */
    if (
      actualTokens !== undefined &&
      this.requestHistory.length > 0
    ) {
      const lastRequest = this.requestHistory.at(-1);

if (lastRequest !== undefined && actualTokens !== undefined) {
  lastRequest.tokens = actualTokens;
}
    }

    /**
     * Wake the next waiting request.
     */
    const next = this.waitQueue.shift();

    if (next) {
      next();
    }
  }

  /**
   * Get current rate limit status.
   */
  getStatus(): {
    activeRequests: number;
    requestsInWindow: number;
    tokensInWindow: number;
    availableRequests: number;
    availableTokens: number;
  } {
    this.pruneOldRecords();

    const requestsInWindow =
      this.requestHistory.length;

    const tokensInWindow =
      this.requestHistory.reduce(
        (sum, record) => sum + record.tokens,
        0
      );

    return {
      activeRequests: this.activeRequests,

      requestsInWindow,

      tokensInWindow,

      availableRequests: Math.max(
        0,
        this.config.maxRequestsPerMinute -
          requestsInWindow
      ),

      availableTokens: Math.max(
        0,
        this.config.maxTokensPerMinute -
          tokensInWindow
      )
    };
  }
}

/**
 * Wrap an async function with rate limiting.
 */
export async function withRateLimit<T>(
  rateLimiter: RateLimiter,
  fn: () => Promise<T>,
  estimatedTokens: number = 1000
): Promise<T> {
  /**
   * Acquire permission before executing.
   */
  await rateLimiter.acquire(estimatedTokens);

  try {
    return await fn();
  } finally {
    /**
     * Always release after a successful acquisition,
     * including when fn() throws.
     */
    rateLimiter.release();
  }
}

/**
 * Global rate limiter instance.
 */
export const globalRateLimiter = new RateLimiter();