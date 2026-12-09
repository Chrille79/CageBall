import type { Rgb } from '../../content/palette';

/** A palette color as the browser writes it, for text and backgrounds on top of the game. */
export const cssColor = (rgb: Rgb): string =>
  `rgb(${rgb.map((part) => Math.round(Math.min(1, part) * 255)).join(' ')})`;
