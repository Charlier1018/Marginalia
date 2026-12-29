import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import App from './App';

it('builds a cabin through the journey entry and restores it on return', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  HTMLElement.prototype.scrollTo = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  async function click(label: string) {
    let button: HTMLButtonElement | undefined;
    await vi.waitFor(async () => {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
      button = [...host.querySelectorAll('button')].find(b => !b.disabled &&
        (b.getAttribute('aria-label') === label || b.textContent?.includes(label)));
      expect(button).toBeDefined();
    });
    await act(async () => button!.click());
  }
  async function openWorld() {
    await vi.waitFor(async () => {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
      expect(host.querySelector('.lj-calendar a[href="#/world"]')?.textContent).toContain('进入休闲空间');
    });
    await act(async () => host.querySelector<HTMLAnchorElement>('.lw-entry a')!.click());
  }
  try {
    await act(async () => root.render(<App/>));
    await click('学习历程');
    await openWorld();
    await click('成熟树木');
    await click('砍伐');
    await click('岩石');
    await click('敲碎');
    await click('小木屋');
    await click('确认放置');
    await click('返回学习历程');
    await openWorld();
    await click('小木屋');
    expect(host.querySelectorAll('.lw-scene [aria-label="小木屋"]')).toHaveLength(1);
  } finally {
    await act(async () => root.unmount()); host.remove();
  }
});
