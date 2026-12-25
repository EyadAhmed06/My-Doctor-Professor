/*
 * Runs while the page is still loading. A button tapped before React has taken it
 * over would do nothing, and text typed before then would be cleared, so both are
 * kept and repeated once the element is ready. Links and form submissions are left
 * to the browser.
 */
(() => {
  let waiting = [];
  let timer = 0;
  const ready = (element) => Object.keys(element).some((key) => key.startsWith("__reactProps$"));

  function restore({ kind, element, value }) {
    if (kind === "tap") {
      element.click();
    } else if (element.type === "checkbox") {
      element.checked = !value;
      element.click();
    } else if (element.tagName === "SELECT") {
      element.value = value;
      element.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      // React ignores a value it already knows, so clear it through React and then set it past React.
      const text = element.value || value;
      let caret = null;
      try { caret = element.selectionStart; } catch { /* Not every field has a caret. */ }
      element.value = "";
      const prototype = element.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, text);
      if (caret !== null && document.activeElement === element) {
        try { element.setSelectionRange(caret, caret); } catch { /* As above. */ }
      }
      element.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  function replay() {
    timer = 0;
    const due = [];
    waiting = waiting.filter((item) => {
      if (!item.element.isConnected || Date.now() - item.at > 30000) return false;
      if (!ready(item.element)) return true;
      due.push(item);
      return false;
    });
    due.forEach(restore);
    if (waiting.length && !timer) timer = setTimeout(replay, 40);
  }

  function keep(kind, element, value) {
    const known = waiting.find((item) => item.element === element && item.kind === kind);
    if (known) Object.assign(known, { value, at: Date.now() });
    else waiting.push({ kind, element, value, at: Date.now() });
    if (!timer) timer = setTimeout(replay, 40);
  }

  document.addEventListener("click", ({ target }) => {
    const button = target instanceof Element && target.closest("button");
    if (!button || button.disabled || (button.form && button.type !== "button") || ready(button)) return;
    keep("tap", button);
  }, true);

  for (const name of ["input", "change"]) {
    document.addEventListener(name, ({ target }) => {
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement)) return;
      if (target.type === "file" || target.type === "radio" || ready(target)) return;
      keep("value", target, target.type === "checkbox" ? target.checked : target.value);
    }, true);
  }
})();
