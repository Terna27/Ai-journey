/**
 * Removes standalone `'n` / `’n` tokens from user-visible labels at display
 * time and collapses redundant spaces while leaving underlying API/filter values intact.
 */
export function formatDisplayLabel(value?: string | null): string {
  if (!value) {
    return "";
  }

  return value
    .replace(/(^|\s)[’']n(?=\s|$)/gi, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}
