/**
 * How the pages, the mails and the documents look like the company that runs
 * the installation: one colour from which all others follow, and some files.
 */
import { Schema } from "effect";

import { LookFileId } from "./Ids.ts";
import { expects } from "./Problem.ts";
import { OptionalLine } from "./Text.ts";

/** A colour in the notation of the web, such as `#0a6549`. */
export const Color = Schema.TemplateLiteral(["#", Schema.String]).check(
  Schema.isPattern(/^#[0-9a-f]{6}$/i, expects("color")),
);
export type Color = typeof Color.Type;

/** The black in which the pages stand for whoever has not chosen a colour. */
export const usualColor: Color = "#0a0a0a";

/** How strong the colour of the operator is drawn: as it is, softer, stronger, or almost grey. */
export const Palette = Schema.Literals(["close", "calm", "vivid", "neutral"]);
export type Palette = typeof Palette.Type;

export const Corners = Schema.Literals(["round", "soft", "sharp"]);
export type Corners = typeof Corners.Type;

/**
 * The files that make the look: a logo for light pages, one for dark ones, one
 * for mails and documents, the icon of the tab, and the typeface of the pages.
 */
export const LookFileKind = Schema.Literals(["logo", "darkLogo", "paperLogo", "icon", "typeface"]);
export type LookFileKind = typeof LookFileKind.Type;

export const LookFileType = Schema.Literals(["svg", "png", "jpeg", "woff2"]);
export type LookFileType = typeof LookFileType.Type;

/** Mail programs show no drawings, and neither do documents. */
export const acceptedTypes: Readonly<Record<LookFileKind, ReadonlyArray<LookFileType>>> = {
  logo: ["svg", "png", "jpeg"],
  darkLogo: ["svg", "png", "jpeg"],
  paperLogo: ["png", "jpeg"],
  icon: ["svg", "png"],
  typeface: ["woff2"],
};

/** In bytes. Everyone who opens a page waits for them. */
export const largestLookFile = 1024 * 1024;

/** A file of the look, which waits, holds and is published like any other rule. */
export const LookFile = Schema.Struct({
  id: LookFileId,
  /** As it was called when it was sent. */
  name: OptionalLine,
  type: LookFileType,
  /** In pixels, or in the units of a drawing. A typeface has none. */
  width: Schema.Finite,
  height: Schema.Finite,
});
export type LookFile = typeof LookFile.Type;

/** Where a file of the look is, for as long as there is one. Another file has another address, so that browsers can keep it. */
export const addressOf = ({ id }: { readonly id: string }): `/${string}` => `/look/files/${id}`;

/** Which file each kind has, if any. */
export type LookFiles = Readonly<Record<LookFileKind, LookFile | null>>;

export const isPicture = (file: LookFile | null): file is LookFile => file !== null && file.type !== "svg";

/** No mail program and no document shows a drawing. The logo of the pages stands there if it is a picture. */
export const paperLogoOf = ({ logo, paperLogo }: Pick<LookFiles, "logo" | "paperLogo">): LookFile | null =>
  paperLogo ?? (isPicture(logo) ? logo : null);

/** A file of the look together with its address. */
export const Shown = Schema.Struct({
  type: LookFileType,
  url: Schema.String,
  width: Schema.Finite,
  height: Schema.Finite,
});
export type Shown = typeof Shown.Type;
