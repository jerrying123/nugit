/**
 * Thrown when the user chooses Backspace from the inferred PR-group picker
 * to return to the repository selection TUI (`nugit view` repo picker flow only).
 */
export class RepoPickerBackError extends Error {
  constructor() {
    super("Back to repository picker");
    this.name = "RepoPickerBackError";
  }
}
