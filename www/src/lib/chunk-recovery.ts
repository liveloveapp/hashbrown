/**
 * Runs before hydration so stale HTML can recover even if the runtime itself
 * fails to load. Keep this function self-contained for inline serialization.
 */
function installChunkRecovery() {
  let handled = false;
  function offerReload() {
    const notice = document.createElement('div');
    notice.setAttribute('role', 'alert');
    notice.style.cssText =
      'position:fixed;bottom:1rem;left:50%;transform:translateX(-50%);z-index:2147483647;width:max-content;max-width:90vw;box-sizing:border-box;padding:10px 14px;background:#292524;color:white;border-radius:10px;font:15px/1.4 system-ui';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Reload';
    button.style.cssText =
      'background:white;color:#292524;border:0;border-radius:6px;padding:8px 12px;cursor:pointer;font:inherit';
    button.onclick = () => location.reload();
    notice.append('Some page features failed to load. ', button);
    document.body.append(notice);
  }
  function recover(src: string) {
    if (handled) return;
    const url = new URL(src);
    if (
      url.origin !== location.origin ||
      !url.pathname.startsWith('/_next/static/chunks/') ||
      !url.pathname.endsWith('.js')
    )
      return;
    handled = true;
    // A reload is never a fresh navigation. No cookies, URL changes or
    // storage access, and no automatic refresh after the page is in use.
    const navigation = performance.getEntriesByType('navigation')[0] as
      PerformanceNavigationTiming | undefined;
    if (
      navigation?.type === 'navigate' &&
      document.readyState !== 'complete' &&
      !window.navigator.userActivation?.hasBeenActive &&
      !document.querySelector('iframe')
    ) {
      location.reload();
    } else if (document.body) {
      offerReload();
    } else {
      window.addEventListener('DOMContentLoaded', offerReload, {
        once: true,
      });
    }
  }
  window.addEventListener(
    'error',
    (event) => {
      const script = event.target;
      if (script instanceof window.HTMLScriptElement && script.src)
        recover(script.src);
    },
    true,
  );
  // Next can stream async scripts ahead of this listener. Check failed
  // requests already recorded for script elements in the current document.
  for (const entry of performance.getEntriesByType('resource')) {
    const { responseStatus, initiatorType, decodedBodySize } =
      entry as PerformanceResourceTiming;
    const dropped =
      responseStatus === 0 &&
      initiatorType === 'script' &&
      decodedBodySize === 0;
    if (
      (responseStatus >= 400 || dropped) &&
      Array.from(document.scripts).some((script) => script.src === entry.name)
    )
      recover(entry.name);
  }
}

/** Bootstrap with no dependency on Next's JavaScript chunks. */
export const chunkRecoveryScript = `(${installChunkRecovery.toString()})();`;
