/** What sheets are drawn on: the pages of a file, or a picture of one of these pages. Lengths are in points. */
import type { Language } from "#domain/Language";

import type { Font } from "./Fonts.ts";

/** A part of a document, for whoever has it read to them: what it is, and what belongs to it. */
export interface Element {
  readonly add: (kind: string, scope?: "Column" | "Row") => Element;
  /** Draws something that belongs to it. */
  readonly draw: (drawing: () => void) => void;
}

/** How a text is written. No font has to be there twice for bold: its outlines are drawn too, and every script has them. */
export interface Writing {
  readonly font: Font;
  readonly size: number;
  readonly color: string;
  /** How thick the outlines are, if they are drawn. */
  readonly outline: number | null;
}

export interface Canvas {
  /** A document of its own, whose parts are read in the order in which they are added. */
  readonly begin: (language: Language) => Element;
  readonly addPage: (size: { readonly width: number; readonly height: number }) => void;
  /** Draws something that is not read. */
  readonly decorate: (type: "Layout" | "Pagination", drawing: () => void) => void;
  readonly widthOf: (text: string, font: Font, size: number) => number;
  /** Writes from a place on the line on which the letters stand. */
  readonly write: (text: string, writing: Writing, x: number, base: number) => void;
  readonly rule: (
    stroke: { readonly color: string; readonly width: number },
    x: number,
    until: number,
    y: number,
  ) => void;
  readonly picture: (picture: string, x: number, y: number, width: number, height: number) => void;
}
