// A desktop that takes its time, to see what a Player meets meanwhile.
import type { Page } from '@playwright/test';

/** Holds back the desktop's answers to these questions, from the next load on. Says how many of them have come since. */
export async function late(page: Page, ms: number, ...types: string[]): Promise<() => number> {
  const came = new Set<unknown>();
  await page.routeWebSocket(/\/ws\b/, (ws) => {
    const desktop = ws.connectToServer();
    const held = new Set<number>();
    ws.onMessage((message) => {
      const { id, type } = JSON.parse(String(message)) as { id: number; type: string };
      if (types.includes(type)) held.add(id);
      desktop.send(message);
    });
    desktop.onMessage((message) => {
      const { id } = JSON.parse(String(message)) as { id?: number };
      const slow = id !== undefined && held.has(id);
      setTimeout(() => { ws.send(message); if (slow) came.add(id); }, slow ? ms : 0);
    });
  });
  return () => came.size;
}
