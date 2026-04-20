export interface RetryOptions {
  retries: number;
  delayMs: number;
  shouldRetry?: (error: unknown, attempt: number) => boolean;
}

function wait(delayMs: number) {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

export async function withRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions
) {
  let lastError: unknown;

  for (let attempt = 1; attempt <= options.retries + 1; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (error) {
      lastError = error;

      const shouldRetry =
        attempt <= options.retries &&
        (options.shouldRetry ? options.shouldRetry(error, attempt) : true);

      if (!shouldRetry) {
        throw error;
      }

      await wait(options.delayMs * attempt);
    }
  }

  throw lastError;
}
