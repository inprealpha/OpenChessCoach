// The list of signs, opened over whatever is on the screen from a game's or a Review's menu.
export const SIGNS = 'How to read moves and signs';

class SignsShown {
  open = $state(false);
  private back = () => {};

  /** `back` gives the focus back to the menu it was opened from. */
  show(back: () => void): void {
    this.back = back;
    this.open = true;
  }

  closed(): void {
    this.open = false;
    this.back();
  }
}
export const signs = new SignsShown();
