/**
 * Word counting and truncation helpers for article bodies.
 *
 * Uses Unicode combining marks (`\p{M}`) and joiners (`\u200C`, `\u200D`) so
 * Devanagari/Marathi words with matras, halants, anusvaras, and eyelash-ra
 * are counted as whole words rather than split per syllable/cluster.
 */

export const ARTICLE_WORD_PATTERN =
  /[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}\u200C\u200D]*(?:['’][\p{L}\p{M}\p{N}\u200C\u200D]+)*/gu;

const MARKUP_OR_WORD_SOURCE =
  '(\\[\\/?center\\]|\\[color=#[0-9a-f]{6}\\]|\\[\\/color\\]|<\\/?u>|\\*\\*|~~|_|\\[[^\\]]+\\]\\([^)]+\\)|[\\p{L}\\p{M}\\p{N}][\\p{L}\\p{M}\\p{N}\\u200C\\u200D]*(?:[\'’][\\p{L}\\p{M}\\p{N}\\u200C\\u200D]+)*)';

function updateOpenTag(openTags: string[], closeTag: string, isClosing: boolean) {
  if (isClosing) {
    const idx = openTags.lastIndexOf(closeTag);
    if (idx !== -1) openTags.splice(idx, 1);
  } else {
    openTags.push(closeTag);
  }
}

function toggleSymmetricTag(openTags: string[], tag: string, value: string, afterIndex: number) {
  const idx = openTags.lastIndexOf(tag);
  if (idx !== -1) {
    openTags.splice(idx, 1);
  } else if (value.indexOf(tag, afterIndex) !== -1) {
    openTags.push(tag);
  }
}

function processArticleTokens(value: string, maxWords?: number): { count: number; truncated?: string } {
  const pattern = new RegExp(MARKUP_OR_WORD_SOURCE, 'giu');
  const openTags: string[] = [];
  let count = 0;
  let cutoffResult: string | undefined;

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(value)) !== null) {
    const token = match[0];
    const lower = token.toLowerCase();
    const tokenStart = match.index;
    const tokenEnd = tokenStart + token.length;

    if (lower === '[center]') {
      updateOpenTag(openTags, '[/center]', false);
      continue;
    }
    if (lower === '[/center]') {
      updateOpenTag(openTags, '[/center]', true);
      continue;
    }
    if (lower.startsWith('[color=')) {
      updateOpenTag(openTags, '[/color]', false);
      continue;
    }
    if (lower === '[/color]') {
      updateOpenTag(openTags, '[/color]', true);
      continue;
    }
    if (lower === '<u>') {
      updateOpenTag(openTags, '</u>', false);
      continue;
    }
    if (lower === '</u>') {
      updateOpenTag(openTags, '</u>', true);
      continue;
    }
    if (token === '**' || token === '~~' || token === '_') {
      toggleSymmetricTag(openTags, token, value, tokenEnd);
      continue;
    }
    if (token.startsWith('[') && token.includes('](') && token.endsWith(')')) {
      const splitIdx = token.indexOf('](');
      const label = token.slice(1, splitIdx);
      const urlSuffix = token.slice(splitIdx);
      const labelWords = Array.from(label.matchAll(ARTICLE_WORD_PATTERN));
      for (const labelWord of labelWords) {
        count += 1;
        if (maxWords !== undefined) {
          if (count > maxWords) {
            return { count, truncated: cutoffResult };
          }
          if (count === maxWords) {
            const labelWordEnd = tokenStart + 1 + (labelWord.index ?? 0) + labelWord[0].length;
            const closing = [...openTags].reverse().join('');
            cutoffResult = `${value.slice(0, labelWordEnd)}${urlSuffix}${closing}`.trimEnd();
          }
        }
      }
      continue;
    }

    count += 1;
    if (maxWords !== undefined) {
      if (count > maxWords) {
        return { count, truncated: cutoffResult };
      }
      if (count === maxWords) {
        const closing = [...openTags].reverse().join('');
        cutoffResult = `${value.slice(0, tokenEnd)}${closing}`.trimEnd();
      }
    }
  }

  return { count };
}

export function countArticleWords(value: string): number {
  if (!value) return 0;
  return processArticleTokens(value).count;
}

export function limitArticleWords(value: string, maxWords: number): string {
  if (maxWords <= 0) return '';
  if (!value) return value;
  const result = processArticleTokens(value, maxWords);
  return result.truncated ?? value;
}

export function truncatePlainWords(plainText: string, maxWords: number): string {
  if (maxWords <= 0) return '';
  const matches = Array.from(plainText.matchAll(ARTICLE_WORD_PATTERN));
  if (matches.length <= maxWords) return plainText;
  const lastWord = matches[maxWords - 1];
  const end = (lastWord.index ?? 0) + lastWord[0].length;
  return `${plainText.slice(0, end).trimEnd()}…`;
}
