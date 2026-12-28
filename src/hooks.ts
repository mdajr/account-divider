import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import type { ColorMode } from './palette';

/** Follows the OS setting. Tokens are structured so a manual toggle can be
 *  added later without touching component code. */
export function useColorMode(): ColorMode {
  const [mode, setMode] = useState<ColorMode>(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light',
  );

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setMode(e.matches ? 'dark' : 'light');
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return mode;
}

/** Live pixel width of an element — the bar needs real pixels to decide whether
 *  a segment label actually fits, since a percentage tells you nothing. */
export function useElementWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(node);
    setWidth(node.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, [ref]);

  return width;
}

const LABEL_FONT = '500 12px "Avenir Next", Avenir, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
let measureContext: CanvasRenderingContext2D | null = null;

/** Width of a 12px chart label, for deciding whether it fits before drawing it. */
export function textWidth(text: string): number {
  if (!measureContext) {
    measureContext = document.createElement('canvas').getContext('2d');
    if (measureContext) measureContext.font = LABEL_FONT;
  }
  return measureContext?.measureText(text).width ?? text.length * 7;
}
