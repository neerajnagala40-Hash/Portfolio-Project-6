// Emails and activity rows are written after the response; tests wait for them.
export async function waitFor(check, { timeoutMs = 2000, intervalMs = 10 } = {}) {
  const started = Date.now();
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() - started > timeoutMs) throw new Error('Timed out waiting for condition');
    await new Promise(function pause(resolve) { setTimeout(resolve, intervalMs); });
  }
}
