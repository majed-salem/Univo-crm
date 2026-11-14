// Event delegation: elements declare data-act="name"; modules register handlers here.
// Keeps views as plain HTML strings and avoids per-element listeners that leak on re-render.

const clickHandlers = {};
const changeHandlers = [];
const inputHandlers = [];

/** Register click handlers: { name(el, event) {...} } */
export const onClick = (handlers) => Object.assign(clickHandlers, handlers);
/** Register a change/input listener: fn(el, event) returns true when it handled the event. */
export const onChange = (fn) => changeHandlers.push(fn);
export const onInput = (fn) => inputHandlers.push(fn);

const outsideClickHooks = [];
/** Called on every click (before actions) so popovers can close when clicking elsewhere. */
export const onAnyClick = (fn) => outsideClickHooks.push(fn);

export function installDelegation() {
  document.addEventListener('click', (e) => {
    for (const fn of outsideClickHooks) fn(e);
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const fn = clickHandlers[el.dataset.act];
    if (!fn) return;
    if (el.tagName === 'A' && el.getAttribute('href') === '#') e.preventDefault();
    fn(el, e);
  });
  document.addEventListener('change', (e) => { for (const fn of changeHandlers) if (fn(e.target, e)) return; });
  document.addEventListener('input', (e) => { for (const fn of inputHandlers) if (fn(e.target, e)) return; });
}
