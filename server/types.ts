/** Minimal Cloudflare Worker binding types used by the online API. */

export interface D1Result<T = unknown> {
  results: T[]
  success: boolean
  meta: { last_row_id?: number; changes?: number }
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  first<T = unknown>(column?: string): Promise<T | null>
  all<T = unknown>(): Promise<D1Result<T>>
  run(): Promise<D1Result>
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement
}

export interface R2ObjectBody {
  body: ReadableStream
  size: number
  etag: string
}

export interface R2Bucket {
  get(key: string): Promise<R2ObjectBody | null>
  put(
    key: string,
    value: ArrayBuffer | Uint8Array | string,
    options?: { httpMetadata?: { contentType?: string; contentEncoding?: string } },
  ): Promise<unknown>
  delete(key: string): Promise<void>
}

export interface Fetcher {
  fetch(request: Request): Promise<Response>
}

export interface Env {
  ASSETS: Fetcher
  DB: D1Database
  FILES: R2Bucket
}

export interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void
  passThroughOnException(): void
}
