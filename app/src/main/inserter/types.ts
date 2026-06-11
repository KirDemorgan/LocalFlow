export interface TextInserter {
  /** Insert text at the cursor position of the currently focused window. */
  insert(text: string): Promise<void>
  /** Process name of the foreground window, for history annotation. */
  getActiveAppName(): string | null
}
