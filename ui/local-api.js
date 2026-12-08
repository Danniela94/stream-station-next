export async function requestJsonWithTimeout(url, options = {}, timeoutMs = 4000, fetchImpl = globalThis.fetch) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromCaller = () => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) abortFromCaller();
  else options.signal?.addEventListener('abort', abortFromCaller, { once: true });
  try {
    const response = await fetchImpl(url, { ...options, signal: controller.signal });
    let data = null;
    try { data = await response.json(); } catch (error) {
      if (controller.signal.aborted) throw error;
      /* Preserve the HTTP status for callers when a non-JSON response arrives. */
    }
    return { response, data };
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abortFromCaller);
  }
}
