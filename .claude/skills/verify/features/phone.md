# Play on your phone

Most people play chess on their phone, so a desktop browser asks the Player to pair one, once: as the
second step of first run. Nothing asks again. Settings pairs a phone at any time, and a phone or tablet is never asked.

**Reached from:** the first visit after pairing on a fresh install (`npm run verify -- --seed
empty`), on a desktop browser.

## Sub-features

- A phone is a device paired under the name `iPhone or iPad browser` or `Android browser`
  (`packages/shared/src/devices.ts`). An iPad whose Safari calls itself a Mac is told by its touch
  screen; an Android tablet whose Chrome asks for desktop sites, and so calls itself Linux, by touch
  being its only pointer. Desktop browsers, `coachctl` and `verify-handshake` are not phones.
- The web app gives its name at `hello` too, and the desktop renames the device to it when that is
  a phone or tablet's name: an iPad that paired as a Mac before the app told them apart counts as a
  phone once it connects. It never renames a device away from a phone name, so a tablet whose
  browser later calls itself a desktop stays a phone.
- First run asks while no phone is paired and not revoked: `pairing.info` returns `phone: { paired }`.
- First run on a desktop: the region `Play on your phone` ("Step 2 of 2", after "Where do
  you play?" or the level) with three steps, the
  figure `Pairing QR code`, a note to keep the app running, and `No link appears?` (a disclosure
  with the Wi-Fi address and the pairing code, `data-testid="phone-pairing-code"`). A linked
  Player also sees their rating and how many games are in. On a phone, or with a phone paired, first
  run has the one step, with no step numbers.
- When a phone pairs, every desktop showing the QR code says "Your phone is paired." in its
  `status`, without a reload (the `device-paired` event carries `phone`), and the QR code goes.
  First run then offers `Continue here`, to the main menu or the Lesson picked. The phone opens the
  main menu: the Player has answered already.
- `I’ll do it later` goes on to the main menu, which never asks. The step says `The code is in Settings too.`
- A phone the desktop's firewall, a guest Wi-Fi or a VPN keeps out gets no answer, and the desktop
  can't test for it (#31). So once the QR code has been on screen for two minutes (`NO_PHONE_MS`)
  with no phone paired, the step says
  `Phone can’t open it?` with the button `Connect another way`. It saves `tunnelEnabled` like
  Settings' Away from home checkbox, and once the tunnel runs the figure `Pairing QR code` shows the
  tunnel's code (`data-way="tunnel"`, else `wifi`), the Wi-Fi step goes, `No link appears?` names the
  tunnel's address, and the text (`data-testid="another-way"`) says the address changes each time
  the app starts. If the tunnel fails, it says so with `Try again`, which starts it again.
- On a Windows or macOS desktop, a line beside the steps says to allow Node.js when the system asks
  (`pairing.info`'s `systemPrompt`, the same words as the start-up message).
  `CHESS_COACH_DESKTOP_SYSTEM=windows` pretends, for verify mode and the journeys.
- Settings still shows the QR code for any device (`pairing.md`).

## Drive

```bash
npm run verify -- --seed empty
C="npm run -s coachctl --"
$C screenshot --route "#/" --width 1280 --height 800 --wait 1500   # first run
```

In the browser: on `--seed empty`, open `pairUrl`, answer the first question, then on the phone
step open the same `pairUrl` in a second browser with an iPhone's user agent: the desktop says "Your
phone is paired.", the phone opens the main menu.

## Proof

- `devices` has an `iPhone or iPad browser` row with `revoked_at: null` after the phone scans.
- `pairing.info`'s `phone` is `{ paired: false }` on `empty`, `{ paired: true }` on `default`
  (`packages/backend/test/phone.test.ts`).
- A month after `I’ll do it later` the main menu shows no dialog and no word about a phone (`phone.spec.ts`).
- `Connect another way`: `settings` row `tunnelEnabled` = `true`, and the figure's `data-way` is
  `tunnel` (verify mode's fake tunnel, `https://verify-mode.trycloudflare.com`). The journeys move
  the page's clock on with `page.clock.fastForward('02:00')`.
- `phone.spec.ts` drives the sub-features above in the browser, at 1280px and 390px; the renaming
  at `hello` is in `phone.test.ts` only. A phone that connects is a paired phone, so the desktop
  stops asking for everyone: the journeys show what a phone sees, not that it would hold back alone.

## Gotchas

- The `default` and `many-games` seeds have a phone paired (a device row nobody holds the token for).
- `empty` asks on first run: a journey that goes through first run on a desktop calls
  `phoneLater(page)` (`e2e/fixtures/app.ts`) first.
- In verify mode the app listens on 127.0.0.1, so the QR code's address only works on the same
  machine; drive the phone with a second browser context, not a real phone.
