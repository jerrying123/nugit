/**
 * Thrown when the user presses Backspace / Esc from the stack picker
 * to return to the review-hub repository list (`nugit review` only).
 */
export class ReviewHubBackError extends Error {
  constructor() {
    super("Back to review hub");
    this.name = "ReviewHubBackError";
  }
}
