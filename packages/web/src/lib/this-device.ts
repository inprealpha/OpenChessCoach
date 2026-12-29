// This device's name, as it pairs and as it connects, and whether that makes it a phone or tablet.
// Outside a browser, such as in a unit test, it is a plain "Browser".
import { deviceName, isPhoneOrTablet } from '@chess-coach/shared/devices';

const matches = (query: string) => typeof matchMedia === 'function' && matchMedia(query).matches;

/** Touch is the only pointer, as on a phone or tablet; a touch-screen laptop has a touchpad too. */
const touchOnly = matches('(any-pointer: coarse)') && !matches('(any-pointer: fine)');

const agent = typeof navigator === 'undefined' ? { userAgent: '', maxTouchPoints: 0 } : navigator;

/** "Safari 18 on iPhone or iPad", from what the browser says about itself. */
export function browserName(userAgent: string, device: string): string {
  const [, name = 'Browser', version = ''] =
    /(Edg|Firefox|FxiOS)[A-Za-z]*\/(\d+)/.exec(userAgent) ?? /(Chrome|CriOS)\/(\d+)/.exec(userAgent) ?? /(Version)\/(\d+(?:\.\d+)?).* Safari/.exec(userAgent) ?? [];
  const known: Record<string, string> = { Edg: 'Edge', FxiOS: 'Firefox', CriOS: 'Chrome', Version: 'Safari' };
  const system = device.replace(/ ?browser$/i, '');
  return `${known[name] ?? name}${version && ` ${version}`}${system && ` on ${system}`}`;
}

export const thisDeviceName = deviceName(agent.userAgent, { points: agent.maxTouchPoints ?? 0, only: touchOnly });

/** A phone or tablet never asks the Player to pair one. */
export const onPhoneOrTablet = isPhoneOrTablet(thisDeviceName);

/** Opened from an iPhone's Home Screen, where iOS gives the app a storage of its own: Safari's pairing isn't in it. */
export const fromHomeScreen = typeof navigator !== 'undefined' && 'standalone' in navigator && navigator.standalone === true;

export const thisBrowser = browserName(agent.userAgent, thisDeviceName);
