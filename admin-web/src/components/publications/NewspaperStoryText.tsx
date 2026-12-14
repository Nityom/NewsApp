import { useLayoutEffect, useRef, useState } from 'react';
import { toEditorHtml } from '../../lib/richTextFormat';

export interface NewspaperObstacle {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface StorySegment {
  html: string;
  gap: number;
}

const photoClearance = 10;
const segmentClass = 'pub-rich-page-content flow-root';

function splitToFit(html: string, available: number, measure: HTMLDivElement) {
  const measuredHeight = () => parseFloat(getComputedStyle(measure).height);
  measure.innerHTML = html;
  const fullHeight = measuredHeight();
  if (fullHeight <= available) return [html, '', fullHeight] as const;
  if (available <= 0) return ['', html, 0] as const;

  const source = document.createElement('div');
  source.innerHTML = html;
  const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
  const boundaries: { node: Node; offset: number }[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    for (const space of text.matchAll(/\s+/g)) {
      boundaries.push({ node, offset: space.index + space[0].length });
    }
    if (!node.nextSibling && node.parentElement?.matches('p, h2, h3, li, blockquote')) {
      boundaries.push({ node, offset: text.length });
    }
  }

  const range = document.createRange();
  range.selectNodeContents(source);
  const fragment = document.createElement('div');
  let low = 0;
  let high = boundaries.length - 1;
  let lastFit = -1;
  let first = '';
  let height = 0;
  // Measure the actual HTML fragment so inline formatting and line height
  // match the text that will be painted above the photo.
  while (low <= high) {
    const middle = (low + high) >>> 1;
    const { node, offset } = boundaries[middle];
    range.setEnd(node, offset);
    fragment.replaceChildren(range.cloneContents());
    measure.innerHTML = fragment.innerHTML;
    const candidateHeight = measuredHeight();
    if (candidateHeight <= available) {
      lastFit = middle;
      first = fragment.innerHTML;
      height = candidateHeight;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }

  if (lastFit < 0) return ['', html, 0] as const;
  range.selectNodeContents(source);
  range.setStart(boundaries[lastFit].node, boundaries[lastFit].offset);
  fragment.replaceChildren(range.cloneContents());
  return [first, fragment.innerHTML, height] as const;
}

export function NewspaperStoryText({ content, interactive, obstacles }: {
  content?: string;
  interactive: boolean;
  obstacles: NewspaperObstacle[];
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<{ fontSize: number; segments: StorySegment[]; overflows: boolean } | null>(null);
  const html = toEditorHtml(content ?? '');

  useLayoutEffect(() => {
    const element = containerRef.current;
    const origin = element?.closest<HTMLElement>('.pub-page-inner');
    if (!element || !origin) return;

    const measure = document.createElement('div');
    measure.className = segmentClass;
    measure.style.cssText = 'position:absolute;inset:0 0 auto;visibility:hidden;pointer-events:none;';

    const fit = () => {
      const pageRect = origin.getBoundingClientRect();
      const bodyRect = element.getBoundingClientRect();
      if (!pageRect.height || !pageRect.width) return;
      // Draggable boxes use unscaled pixels relative to pub-page-inner.
      const scaleY = pageRect.height / origin.offsetHeight;
      const scaleX = pageRect.width / origin.offsetWidth;
      const bodyTop = (bodyRect.top - pageRect.top) / scaleY;
      const bodyLeft = (bodyRect.left - pageRect.left) / scaleX;
      const bodyWidth = bodyRect.width / scaleX;
      const bodyHeight = bodyRect.height / scaleY;
      const bands = obstacles
        .filter(({ x, width }) => x < bodyLeft + bodyWidth && x + width > bodyLeft)
        .map(({ y, height }) => ({ top: y - bodyTop - photoClearance, bottom: y + height - bodyTop + photoClearance }))
        .filter(({ top, bottom }) => top < bodyHeight && bottom > 0)
        .sort((a, b) => a.top - b.top);

      element.appendChild(measure);
      try {
        for (let fontSize = 11.5; fontSize >= 9; fontSize -= 0.5) {
          measure.style.fontSize = `${fontSize}px`;
          let remaining = html;
          let cursor = 0;
          let gap = 0;
          const segments: StorySegment[] = [];
          for (const band of bands) {
            if (!remaining) break;
            const [before, after, height] = splitToFit(remaining, band.top - cursor, measure);
            if (before) segments.push({ html: before, gap });
            if (before) gap = 0;
            remaining = after;
            const next = Math.max(cursor + height, band.bottom);
            gap += next - cursor - height;
            cursor = next;
          }
          measure.innerHTML = remaining;
          const overflows = Boolean(remaining) && cursor + parseFloat(getComputedStyle(measure).height) > bodyHeight + 1;
          if (!overflows || fontSize === 9) {
            if (remaining) segments.push({ html: remaining, gap });
            setLayout({ fontSize, segments, overflows });
            break;
          }
        }
      } finally {
        measure.remove();
      }
    };

    const observer = new ResizeObserver(fit);
    observer.observe(element);
    document.fonts?.addEventListener('loadingdone', fit);
    fit();
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener('loadingdone', fit);
    };
  }, [html, obstacles]);

  return (
    <div className="relative h-full min-h-0">
      <div ref={containerRef} className="pub-matter-text relative h-full overflow-hidden break-words text-justify font-serif" style={{ fontSize: layout?.fontSize ?? 11.5, lineHeight: 1.36 }}>
        {(layout?.segments ?? [{ html, gap: 0 }]).map((segment, index) => (
          <div key={index} style={{ paddingTop: segment.gap }}>
            <div className={segmentClass} dangerouslySetInnerHTML={{ __html: segment.html }} />
          </div>
        ))}
      </div>
      {interactive && layout?.overflows && <div className="absolute inset-x-0 bottom-0 bg-amber-100 px-1 py-0.5 text-[9px] font-semibold text-amber-950">Text exceeds this page. Continue it on another page.</div>}
    </div>
  );
}
