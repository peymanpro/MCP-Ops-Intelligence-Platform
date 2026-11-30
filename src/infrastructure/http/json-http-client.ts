export interface JsonHttpClientOptions {
  readonly timeoutMs?: number;
  readonly maxAttempts?: number;
  readonly maxRetryDelayMs?: number;
  readonly fetchImpl?: typeof fetch;
}

export class HttpRequestError extends Error {
  constructor(
    message: string,
    readonly statusCode?: number,
    options?: ErrorOptions
  ) {
    super(message, options);
    this.name = "HttpRequestError";
  }
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;

  const seconds = Number(value);
  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1000);
  }

  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return undefined;
  return Math.max(0, timestamp - Date.now());
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function assertSafeHttpsUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new HttpRequestError("Only credential-free HTTPS URLs are allowed.");
  }
  return url;
}

/**
 * Small bounded GET-only JSON client. Redirects are rejected so a provider
 * cannot silently redirect a trusted request to another host.
 */
export class JsonHttpClient {
  private readonly timeoutMs: number;
  private readonly maxAttempts: number;
  private readonly maxRetryDelayMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: JsonHttpClientOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 5_000;
    this.maxAttempts = options.maxAttempts ?? 2;
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? 2_000;
    this.fetchImpl = options.fetchImpl ?? fetch;

    if (this.timeoutMs < 1 || this.maxAttempts < 1) {
      throw new RangeError("HTTP client timeout and attempts must be positive.");
    }
  }

  async getJson(
    urlValue: string,
    headers: Readonly<Record<string, string>> = {}
  ): Promise<unknown> {
    const url = assertSafeHttpsUrl(urlValue);
    let lastError: unknown;

    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      try {
        const response = await this.fetchImpl(url, {
          method: "GET",
          redirect: "error",
          headers: {
            accept: "application/json",
            ...headers
          },
          signal: AbortSignal.timeout(this.timeoutMs)
        });

        if (!response.ok) {
          const retryable = [429, 502, 503, 504].includes(response.status);
          const retryAfter = parseRetryAfter(
            response.headers.get("retry-after")
          );
          const delay = retryAfter ?? 200;

          if (
            retryable &&
            attempt < this.maxAttempts &&
            delay <= this.maxRetryDelayMs
          ) {
            await wait(delay);
            continue;
          }

          throw new HttpRequestError(
            "Provider returned HTTP " + response.status + ".",
            response.status
          );
        }

        try {
          return (await response.json()) as unknown;
        } catch (error) {
          throw new HttpRequestError(
            "Provider returned an invalid JSON response.",
            response.status,
            { cause: error }
          );
        }
      } catch (error) {
        if (error instanceof HttpRequestError) throw error;

        lastError = error;
        if (attempt < this.maxAttempts) {
          await wait(150 * attempt);
        }
      }
    }

    throw new HttpRequestError(
      "HTTPS GET request failed after the configured attempts.",
      undefined,
      { cause: lastError }
    );
  }
}
