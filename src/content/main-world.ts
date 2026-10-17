import { PageEvent } from '../shared/enums';

enum PatchedSheetMethod {
  InsertRule = 'insertRule',
  DeleteRule = 'deleteRule',
  AddRule = 'addRule',
  RemoveRule = 'removeRule',
  ReplaceSync = 'replaceSync',
}

enum PatchedProperty {
  AdoptedStyleSheets = 'adoptedStyleSheets',
}

(() => {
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
  for (const method of Object.values(PatchedSheetMethod)) {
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
    void (async () => {
      await Promise.allSettled([result]);
      notify();
    })();
    return result;
  };

  for (const target of [Document.prototype, ShadowRoot.prototype]) {
    const descriptor = Object.getOwnPropertyDescriptor(target, PatchedProperty.AdoptedStyleSheets);
    if (!descriptor?.set || !descriptor.get) continue;
    const { get, set } = descriptor;
    Object.defineProperty(target, PatchedProperty.AdoptedStyleSheets, {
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
