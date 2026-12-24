// A fake layout for jsdom, which has none: the table box is `boxHeight` tall, rows are 30px tall in order, and scrollTop holds its value.
export function fakeLayout(boxHeight = 100) {
  const tops = new WeakMap<HTMLElement, number>();
  const proto = HTMLElement.prototype;
  const saved = {
    rect: proto.getBoundingClientRect,
    client: Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight'),
    top: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop'),
  };
  proto.getBoundingClientRect = function (this: HTMLElement) {
    if (this.classList.contains('table-wrap')) return { top: 0, bottom: boxHeight, height: boxHeight } as DOMRect;
    if (this.tagName === 'THEAD') return { top: 0, bottom: 0, height: 0 } as DOMRect;
    const body = this.closest('tbody');
    const i = body ? [...body.children].indexOf(this) : 0;
    const scrolled = tops.get(this.closest('.table-wrap') as HTMLElement) ?? 0;
    return { top: i * 30 - scrolled, bottom: i * 30 + 30 - scrolled, height: 30 } as DOMRect;
  };
  Object.defineProperty(Element.prototype, 'clientHeight', { configurable: true, get() { return (this as HTMLElement).classList.contains('table-wrap') ? boxHeight : 0; } });
  Object.defineProperty(Element.prototype, 'scrollTop', { configurable: true, get() { return tops.get(this as HTMLElement) ?? 0; }, set(v: number) { tops.set(this as HTMLElement, v); } });
  return () => {
    proto.getBoundingClientRect = saved.rect;
    if (saved.client) Object.defineProperty(Element.prototype, 'clientHeight', saved.client); else delete (Element.prototype as unknown as Record<string, unknown>).clientHeight;
    if (saved.top) Object.defineProperty(Element.prototype, 'scrollTop', saved.top); else delete (Element.prototype as unknown as Record<string, unknown>).scrollTop;
  };
}

