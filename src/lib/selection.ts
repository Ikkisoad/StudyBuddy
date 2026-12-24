/** Longer selections are passages: they can be translated, but aren't words to look up. */
export const MAX_LOOKUP_LENGTH = 60;
/** More than this is a whole page, and no button is offered. */
const MAX_SELECTION_LENGTH = 1000;

const JAPANESE = '[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}ー々〆、。]';

/** Tidies selected text for the dictionary. A Japanese word broken over two lines is joined. */
export function lookupText(selected: string): string {
  const text = selected.trim().replace(/\s+/g, ' ')
    .replace(new RegExp(`(?<=${JAPANESE}) (?=${JAPANESE})`, 'gu'), '');
  return text.length <= MAX_SELECTION_LENGTH ? text : '';
}

/** What is selected inside one element, if the whole selection is in it. */
export function selectionInside(element: Element | null | undefined): { text: string; range: Range } | null {
  const selection = window.getSelection();
  if (!element || !selection || selection.isCollapsed || !element.contains(selection.anchorNode) || !element.contains(selection.focusNode)) return null;
  const text = lookupText(selection.toString());
  return text ? { text, range: selection.getRangeAt(0) } : null;
}
