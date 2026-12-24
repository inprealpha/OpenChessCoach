// The app's own device name works out outside a browser too, so a unit test can import code that uses it.
import { expect, it } from 'vitest';

it('imports without matchMedia, as a plain browser that is not a phone', async () => {
  expect(typeof (globalThis as { matchMedia?: unknown }).matchMedia).toBe('undefined');
  const { onPhoneOrTablet, thisDeviceName } = await import('../src/lib/this-device.ts');
  expect(thisDeviceName).toBe('Browser');
  expect(onPhoneOrTablet).toBe(false);
});

it('names the browser and its device for a report', async () => {
  const { browserName } = await import('../src/lib/this-device.ts');
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';
  const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
  const named = [
    [`${mac} Version/18.1.1 Safari/605.1.15`, 'Mac browser', 'Safari 18.1 on Mac'],
    [windows, 'Windows browser', 'Chrome 143 on Windows'],
    [`${windows} Edg/143.0.0.0`, 'Windows browser', 'Edge 143 on Windows'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Linux browser', 'Firefox 140 on Linux'],
    [`${iphone} CriOS/143.0.7499.38 Mobile/15E148 Safari/604.1`, 'iPhone or iPad browser', 'Chrome 143 on iPhone or iPad'],
    [`${iphone} FxiOS/140.0 Mobile/15E148 Safari/605.1.15`, 'iPhone or iPad browser', 'Firefox 140 on iPhone or iPad'],
    // Opened from the Home Screen, Safari leaves its name out.
    [`${iphone} Mobile/15E148`, 'iPhone or iPad browser', 'Browser on iPhone or iPad'],
    ['Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36', 'Android browser', 'Chrome 143 on Android'],
    ['', 'Browser', 'Browser'],
  ] as const;
  for (const [agent, device, name] of named) expect(browserName(agent, device)).toBe(name);
});
