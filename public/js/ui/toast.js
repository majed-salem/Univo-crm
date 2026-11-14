let timer;
export function toast(message) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { el.hidden = true; }, 2800);
}

/**
 * Runs an API call, refreshes data and shows the outcome.
 * Returns the call's result, or null when it failed (the error is shown to the user).
 */
export async function run(fn, { ok, reload } = {}) {
  try {
    const result = await fn();
    if (reload) await reload();
    if (ok) toast(ok);
    return result ?? true;
  } catch (e) {
    toast(e.message || 'صار خطأ غير متوقع');
    return null;
  }
}
