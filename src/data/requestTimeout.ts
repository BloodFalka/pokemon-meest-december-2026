export async function withRequestTimeout<T>(
  milliseconds: number,
  parent: AbortSignal | undefined,
  request: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  if (parent?.aborted) throw parent.reason ?? new DOMException('Request cancelled', 'AbortError');

  const controller = new AbortController();
  let rejectRequest!: (reason: unknown) => void;
  const cancelled = new Promise<never>((_, reject) => { rejectRequest = reject; });
  const stop = (reason: unknown) => {
    rejectRequest(reason);
    controller.abort(reason);
  };
  const cancel = () => stop(parent?.reason ?? new DOMException('Request cancelled', 'AbortError'));
  parent?.addEventListener('abort', cancel, {once: true});
  const timer = window.setTimeout(() => {
    stop(new DOMException('Request timed out', 'TimeoutError'));
  }, milliseconds);

  try {
    return await Promise.race([request(controller.signal), cancelled]);
  } finally {
    window.clearTimeout(timer);
    parent?.removeEventListener('abort', cancel);
  }
}
