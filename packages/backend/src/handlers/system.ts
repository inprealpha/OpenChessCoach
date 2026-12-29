import { isPhoneOrTablet } from '@chess-coach/shared/devices';
import { PROTOCOL_VERSION } from '@chess-coach/shared/protocol';
import { AppError } from '../errors.ts';
import { systemPromptWarning } from '../firewall.ts';
import { pairUrl, qrSvg } from '../network.ts';
import { phoneStatus } from '../phone.ts';
import { getProfile } from '../profile.ts';
import { getSettings, updateSettings } from '../settings.ts';
import { aboutDesktop } from '../support.ts';
import type { HandlerMap } from './index.ts';

export const systemHandlers: HandlerMap<
  'hello' | 'app.stop' | 'app.atLogin' | 'pairing.info' | 'pairing.reset' | 'settings.get' | 'settings.update' | 'tempting.retry' | 'tempting.status'
> = {
  hello: async (req, { app, device }) => {
    // Only towards a phone or tablet: an iPad that paired as a Mac before the app told them apart
    // counts once it connects. Never away from one, so a tablet whose browser later calls itself a
    // desktop, such as an Android tablet in desktop mode with a trackpad, stays a phone.
    const name = req.deviceName;
    if (typeof name === 'string' && name !== device.name && isPhoneOrTablet(name)) app.pairing.rename(device.id, name);
    const coachProviders = app.coach.listProviders();
    const newer = app.newest.newer();
    return {
      protocol: PROTOCOL_VERSION,
      version: app.version,
      verify: app.verify,
      deviceId: device.id,
      profile: getProfile(app.db),
      coach: await app.coach.status(),
      ...(coachProviders ? { coachProviders } : {}),
      temptingMoves: app.temptingMoves.status(),
      ...(app.stop ? { canStop: true } : {}),
      about: aboutDesktop(),
      ...(newer ? { newer } : {}),
    };
  },

  'app.stop': async (_req, { app }) => {
    if (!app.stop) throw new AppError('bad-request', 'Press Ctrl+C in the terminal the app was started in.');
    // After the answer has gone out.
    setTimeout(app.stop, 200);
    return { stopping: true };
  },

  'app.atLogin': async (req, { app }) => {
    if (typeof req.on !== 'boolean') throw new AppError('bad-request', 'Say whether to start the app at login.');
    if (!app.atLogin) throw new AppError('bad-request', 'Only an installed app can start when you log in.');
    await app.atLogin.set(req.on).catch((err: unknown) => {
      app.log(`Starting at login: ${String(err)}`);
      throw new AppError('internal', 'This desktop didn’t accept the change.');
    });
    return { on: app.atLogin.on() };
  },

  'pairing.info': async (_req, { app }) => {
    const url = pairUrl(app.lanUrl, app.pairing.code);
    const tunnel = app.tunnel.state();
    const tunnelPairUrl = tunnel.url ? pairUrl(tunnel.url, app.pairing.code) : null;
    return {
      lanUrl: app.lanUrl,
      pairUrl: url,
      qrSvg: await qrSvg(url),
      tunnel,
      tunnelPairUrl,
      tunnelQrSvg: tunnelPairUrl ? await qrSvg(tunnelPairUrl) : null,
      phone: phoneStatus(app.db),
      systemPrompt: systemPromptWarning() ?? null,
      ...(app.atLogin ? { atLogin: app.atLogin.on() } : {}),
    };
  },

  'pairing.reset': async (_req, { app, device, setToken }) => {
    const { token } = app.pairing.reset(device.name);
    if (!token) throw new AppError('internal', 'Could not issue a new token.');
    setToken(token);
    app.revalidate();
    app.broadcast({ kind: 'pairing-reset' });
    app.log('Pairing was reset: every other device must scan the new QR code.');
    return { token };
  },

  'settings.get': async (_req, { app }) => app.coach.settings(),

  'tempting.retry': async (_req, { app }) => app.temptingMoves.retry(),
  'tempting.status': async (_req, { app }) => app.temptingMoves.status(),

  'settings.update': async (req, { app }) => {
    if (app.coach.lockedOff && (req.coachProvider !== undefined || req.quality !== undefined)) {
      throw new AppError('coach-unavailable', 'Restart the app without --coach off to choose a Coach.');
    }
    const before = getSettings(app.db);
    const next = updateSettings(app.db, req);
    if (next.coachProvider !== before.coachProvider) {
      await app.coach.switchProvider(next.coachProvider);
    } else if (next.quality !== before.quality || next.otherQuality !== before.otherQuality) await app.coach.announce();
    // Asked for while it is on but stopped, as "Connect another way" does after a failure: try again.
    const stopped = ['off', 'error'].includes(app.tunnel.state().status);
    if (next.tunnelEnabled && (!before.tunnelEnabled || (req.tunnelEnabled === true && stopped))) {
      app.tunnel.start().catch((err: unknown) => app.log(`Tunnel failed: ${String(err)}`));
    } else if (!next.tunnelEnabled && before.tunnelEnabled) await app.tunnel.stop();
    return app.coach.settings();
  },
};
