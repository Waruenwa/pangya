// Keep async ownership outside React so cancellation/remount races are testable.
export function mountGame({ load, create, onReady, onError }) {
  let cancelled = false;
  let engine;
  Promise.resolve().then(load).then(module => {
    if (cancelled) return;
    engine = create(module);
    onReady();
  }).catch(error => {
    engine?.dispose();
    engine = undefined;
    if (!cancelled) onError(error);
  });
  return () => {
    cancelled = true;
    engine?.dispose();
    engine = undefined;
  };
}
