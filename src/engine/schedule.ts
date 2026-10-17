export const createFrameScheduler = (task: () => void, maxDelayMs = 200): (() => void) => {
  let frame = 0;
  let timer = 0;
  const run = (): void => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = 0;
    timer = 0;
    task();
  };
  return () => {
    if (frame || timer) return;
    frame = requestAnimationFrame(run);
    timer = window.setTimeout(run, maxDelayMs);
  };
};
