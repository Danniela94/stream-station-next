import assert from 'node:assert/strict';
import test from 'node:test';
import { requestJsonWithTimeout } from '../ui/local-api.js';

test('aborts a stalled local request so callers can release busy state', async () => {
  let capturedSignal;
  const stalledFetch = (_url, { signal }) => {
    capturedSignal = signal;
    return new Promise((resolve, reject) => {
      const abort = () => reject(signal.reason || new DOMException('Aborted', 'AbortError'));
      if (signal.aborted) abort();
      else signal.addEventListener('abort', abort, { once: true });
    });
  };

  await assert.rejects(
    requestJsonWithTimeout('/api/system/stats', {}, 100, stalledFetch),
    (error) => error?.name === 'AbortError'
  );
  assert.equal(capturedSignal.aborted, true);
});

test('returns the HTTP response and parsed JSON before the deadline', async () => {
  const response = new Response(JSON.stringify({ cpu: 12 }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  });
  const { response: result, data } = await requestJsonWithTimeout('/api/system/stats', {}, 1000, async () => response);
  assert.equal(result.status, 200);
  assert.deepEqual(data, { cpu: 12 });
});
