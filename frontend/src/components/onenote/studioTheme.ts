/**
 * Studio theme for the handwritten board. One palette, used by the ribbon, the page list, the
 * tutor panel and the paper, so `/learn` no longer switches to a second (purple) design language.
 *
 * Chrome is dark obsidian with gold as the one action colour. The sheet is warm ivory so the
 * graphite handwriting stays readable. Contrast ratios were measured with the WCAG 2.x formula.
 */

export const STUDIO = {
  /** Obsidian chrome behind the board: ribbon, tutor panel, stage. */
  chrome: "#0e1119",
  chromeRaised: "#151a26",
  chromeBorder: "rgba(255, 255, 255, 0.09)",
  text: "#e2e8f0", // 15.3:1 on chrome
  textMuted: "#94a3b8", // 7.4:1 on chrome
  textDisabled: "#475569", // disabled controls only (2.5:1, exempt from WCAG text contrast)
  /** Gold: the primary action and the active tool. */
  accent: "#f59e0b",
  /** Gold text on dark chrome: 11.3:1. */
  accentBright: "#fbbf24",
  accentSoft: "rgba(245, 158, 11, 0.16)",
  /** Dark ink for text on gold buttons: 8.6:1. */
  accentInk: "#1a1305",
  /** Teal: live and voice status. Text only on chrome (10.0:1). It is 1.8:1 on ivory, so never use it as text on paper. */
  teal: "#00d4b8",
  /** Warm ivory notebook sheet. */
  paper: "#fbf8f1",
  paperRule: "#e6dfd0",
  paperMargin: "#e9b5a8",
  /** Amber text on the ivory sheet (6.7:1) and the page list (6.1:1). */
  paperAccent: "#92400e",
  paperAccentSoft: "#fde9c2",
  paperText: "#1c1917",
  paperSide: "#f3eee2",
  paperMuted: "#57534e", // 6.6:1 on the page list
} as const;
