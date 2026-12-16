/**
 * Small helpers shared by forms.
 */

/**
 * Moves focus to the first control that is marked invalid, so a person who
 * submits a form with mistakes (keyboard or screen reader) lands on the first
 * one to fix. Runs after the next paint so the error state has rendered.
 */
export function focusFirstInvalid(root: ParentNode | null): void {
  if (!root) return;
  window.requestAnimationFrame(() => {
    const el = root.querySelector<HTMLElement>('[aria-invalid="true"]');
    el?.focus();
  });
}
