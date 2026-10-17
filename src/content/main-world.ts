import { PageEvent } from '../shared/enums';

(() => {
  const marker = Symbol.for('dusk.main-world');
  const globalScope = window as unknown as Record<symbol, boolean>;
  if (globalScope[marker]) return;
  globalScope[marker] = true;

  let queued = false;
  const notify = (): void => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      document.dispatchEvent(new CustomEvent(PageEvent.SheetChanged));
    });
  };

  const proto = CSSStyleSheet.prototype as unknown as Record<string, unknown>;
  for (const method of ['insertRule', 'deleteRule', 'addRule', 'removeRule', 'replaceSync']) {
    const original = proto[method];
    if (typeof original !== 'function') continue;
    proto[method] = function (this: CSSStyleSheet, ...args: unknown[]) {
      const result = original.apply(this, args);
      notify();
      return result;
    };
  }
  const originalReplace = CSSStyleSheet.prototype.replace;
  CSSStyleSheet.prototype.replace = function (this: CSSStyleSheet, text: string) {
    const result = originalReplace.call(this, text);
    void result.then(notify, notify);
    return result;
  };

  for (const target of [Document.prototype, ShadowRoot.prototype]) {
    const descriptor = Object.getOwnPropertyDescriptor(target, 'adoptedStyleSheets');
    if (!descriptor?.set || !descriptor.get) continue;
    const { get, set } = descriptor;
    Object.defineProperty(target, 'adoptedStyleSheets', {
      ...descriptor,
      get,
      set(this: Document | ShadowRoot, value: CSSStyleSheet[]) {
        set.call(this, value);
        notify();
      },
    });
  }

  const originalAttachShadow = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (this: Element, init: ShadowRootInit) {
    const shadow = originalAttachShadow.call(this, init);
    this.dispatchEvent(new CustomEvent(PageEvent.ShadowAttached, { bubbles: true, composed: true }));
    return shadow;
  };
})();
