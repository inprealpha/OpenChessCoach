/** The buttons of a Lesson that the Coach may send a Player to, so that it never names one the screen doesn't have. */
export const LESSON_BUTTONS = {
  hint: 'Hint',
  /** The Hint button's name once it has given its Hint. */
  show: 'Show the move',
  /** After another move than the Lesson's. */
  lessonMove: 'Lesson’s move',
  next: 'Continue',
} as const;
