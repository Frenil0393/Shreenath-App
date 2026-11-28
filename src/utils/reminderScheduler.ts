/** One active cycle; updates wake the queue without overlapping or remounting it. */
export function createReminderScheduler(run: () => Promise<void>, onError: (error: unknown) => void) {
  let stopped = false;
  let running = false;
  let wakePending = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function schedule(delay: number) {
    clearTimeout(timer);
    timer = setTimeout(tick, delay);
  }
  async function tick() {
    timer = undefined;
    if (stopped || running) return;
    running = true;
    wakePending = false;
    try {
      await run();
    } catch (error) {
      onError(error);
    } finally {
      running = false;
      if (!stopped) schedule(wakePending ? 0 : 10000);
    }
  }
  return {
    wake() {
      if (stopped) return;
      if (running) wakePending = true;
      else schedule(0);
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
