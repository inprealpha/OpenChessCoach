import { isPhoneOrTablet } from '@chess-coach/shared/devices';
import { PROTOCOL_VERSION } from '@chess-coach/shared/protocol';
import { AppError } from '../errors.ts';
import { systemPromptWarning } from '../firewall.ts';
import { pairUrl, qrSvg } from '../network.ts';
import { askAgain, phoneStatus, remindLater } from '../phone.ts';
import { getSettings, updateSettings } from '../settings.ts';
import type { HandlerMap } from './index.ts';

export const systemHandlers: HandlerMap<
  'hello' | 'app.stop' | 'pairing.info' | 'pairing.reset' | 'pairing.remindLater' | 'settings.get' | 'settings.update' | 'tempting.retry' | 'tempting.status'
> = {
  hello: async (req, { app, device }) => {
    // Only towards a phone or tablet: an iPad that paired as a Mac before the app told them apart
    // counts once it connects. Never away from one, so a tablet whose browser later calls itself a
    // desktop, such as an Android tablet in desktop mode with a trackpad, stays a phone.
    const name = req.deviceName;
    if (typeof name === 'string' && name !== device.name && isPhoneOrTablet(name)) app.pairing.rename(device.id, name);
    const coachProviders = app.coach.listProviders();
    return {
      protocol: PROTOCOL_VERSION,
      version: app.version,
      verify: app.verify,
      deviceId: device.id,
      coach: await app.coach.status(),
      ...(coachProviders ? { coachProviders } : {}),
      temptingMoves: app.temptingMoves.status(),
      ...(app.stop ? { canStop: true } : {}),
    };
  },

  'app.stop': async (_req, { app }) => {
    if (!app.stop) throw new AppError('bad-request', 'Press Ctrl+C in the terminal the app was started in.');
    // After the answer has gone out.
    setTimeout(app.stop, 200);
    return { stopping: true };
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
      phone: phoneStatus(app.db, app.clock),
      systemPrompt: systemPromptWarning() ?? null,
    };
  },

  'pairing.reset': async (_req, { app, device, setToken }) => {
    const hadPhone = phoneStatus(app.db, app.clock).paired;
    const { token } = app.pairing.reset(device.name);
    if (hadPhone) askAgain(app.db);
    if (!token) throw new AppError('internal', 'Could not issue a new token.');
    setToken(token);
    app.revalidate();
    app.broadcast({ kind: 'pairing-reset' });
    app.log('Pairing was reset: every other device must scan the new QR code.');
    return { token };
  },

  'pairing.remindLater': async (req, { app }) => remindLater(app.db, app.clock, req.never === true),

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
    }
    // Asked for while it is on but stopped, as "Connect another way" does after a failure: try again.
    const stopped = ['off', 'error'].includes(app.tunnel.state().status);
    if (next.tunnelEnabled && (!before.tunnelEnabled || (req.tunnelEnabled === true && stopped))) {
      app.tunnel.start().catch((err: unknown) => app.log(`Tunnel failed: ${String(err)}`));
    } else if (!next.tunnelEnabled && before.tunnelEnabled) await app.tunnel.stop();
    return app.coach.settings();
  },
};
