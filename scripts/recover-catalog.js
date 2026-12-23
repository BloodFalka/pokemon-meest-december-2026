(() => {
  const attempt = '_reload';
  let recovering = false;

  function retry() {
    const url = new URL(location.href);
    url.searchParams.set(attempt, Date.now());
    location.replace(url.href);
  }

  function recover() {
    const status = document.querySelector('#root > [data-app-start]');
    if (!status && document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', recover, {once: true});
      return;
    }
    if (!status || recovering) return;
    recovering = true;
    if (!new URL(location.href).searchParams.has(attempt)) {
      retry();
      return;
    }

    status.textContent = 'Не вдалося завантажити сторінку.';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Перезавантажити';
    button.addEventListener('click', retry);
    status.append(' ', button);
  }

  window.addEventListener('error', event => {
    const resource = event.target;
    const source = resource instanceof HTMLScriptElement && resource.type === 'module' ? resource.src
      : resource instanceof HTMLLinkElement && resource.rel === 'modulepreload' ? resource.href : '';
    if (source && new URL(source).origin === location.origin) recover();
  }, true);
  window.addEventListener('vite:preloadError', recover);
})();
