// A visit to another screen from a Review, which stays where it was behind it. The app's header on a
// desktop and the board's own top line on a phone offer the same way back.
class Away {
  /** Closes the visit; unset when the screen wasn't opened from a Review. */
  back = $state.raw<() => void>();
}
export const away = new Away();
