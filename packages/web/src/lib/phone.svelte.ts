// Asking a desktop Player to pair their phone, where most people play chess: first run's second
// step. A phone or tablet never asks. This keeps the QR code to show with it, and whether a phone
// is paired.
import type { PairingInfo } from '@chess-coach/shared/protocol';
import { api } from './api.svelte.ts';

class PhoneState {
  /** The QR code and whether a phone is paired; null until loaded, and always on a phone or tablet. */
  info = $state<PairingInfo | null>(null);

  async load(): Promise<void> {
    try {
      this.info = await api.request('pairing.info', {});
    } catch {
      // Keep the last answer: asking again waits for the next connection.
    }
  }
}

export const phone = new PhoneState();

// The QR codes don't change when a device pairs, so the event's answer is all a screen needs.
api.onDevicePaired = (status) => {
  if (phone.info) phone.info.phone = status;
};
