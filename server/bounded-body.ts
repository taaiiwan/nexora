/**
 * Reads at most `cap` bytes of a response body and never throws.
 *
 * `await res.arrayBuffer()` loads the whole body before anything can look at it, so a hostile or
 * broken endpoint could make the server hold hundreds of megabytes. This reads chunk by chunk,
 * keeps at most `cap` bytes, and cancels the rest.
 *
 *  - A declared Content-Length above the cap is not read at all.
 *  - A body that ends within the cap is drained fully, so the connection can be reused.
 *  - A longer body, or one that fails or is aborted part-way, is cancelled (`truncated` / `failed`).
 */
export interface BoundedBody {
  bytes: Uint8Array;
  /** More than `cap` bytes were on offer (or declared). `bytes` holds the first `cap` at most. */
  truncated: boolean;
  /** The stream broke or was aborted before the end. `bytes` holds what had arrived. */
  failed: boolean;
}

/** How much of a provider's error body is ever looked at. */
export const ERROR_BODY_CAP_BYTES = 8192;

export async function readBounded(res: Response, cap: number): Promise<BoundedBody> {
  if (!res.body) return { bytes: new Uint8Array(0), truncated: false, failed: false };
  const reader = res.body.getReader();
  const declared = Number(res.headers.get('content-length'));
  const chunks: Uint8Array[] = [];
  let size = 0;
  let truncated = false;
  let failed = false;
  try {
    if (Number.isFinite(declared) && declared > cap) {
      truncated = true;
    } else {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const room = cap - size;
        if (value.byteLength > room) {
          if (room > 0) chunks.push(value.subarray(0, room));
          size += Math.max(room, 0);
          truncated = true;
          break;
        }
        chunks.push(value);
        size += value.byteLength;
      }
    }
  } catch {
    failed = true;
  } finally {
    if (truncated || failed) await reader.cancel().catch(() => undefined);
    try {
      reader.releaseLock();
    } catch {
      /* a lock still held by a pending read: nothing to release */
    }
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  return { bytes, truncated, failed };
}
