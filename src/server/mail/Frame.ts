/**
 * What is around the text of every mail, and the one place that decides how
 * mails look: the logo and the colours of the operator. Many mail programs
 * ignore style sheets, so every part says how it looks itself, for a light
 * page. The style sheet only says what is different on a dark one.
 */
import type { ColorScheme } from "@nmnmcc/material/Color";
import { scheme } from "@nmnmcc/material/Theme";
import { Array, pipe, String } from "effect";

import type { Language } from "#domain/Language";
import type { LookFile, LookFileKind, Shown } from "#domain/Look";
import type { Settings } from "#domain/Settings";
import { sourceOf } from "#style/Colors";

import { shown } from "../look/Address.ts";
import { escaped } from "../Markup.ts";

/** How the mails of an operator look. */
interface Look {
  readonly company: string;
  readonly home: string;
  readonly logo: Shown | null;
  readonly darkLogo: Shown | null;
  readonly light: ColorScheme;
  readonly dark: ColorScheme;
}

/** Mail programs show no drawings. */
const isShownInMails = (file: LookFile | null): file is LookFile => file !== null && file.type !== "svg";

/** The logo for where no drawing can be shown: the one that is meant for it, or else that of the pages. */
export const paperLogo = ({ lookFiles }: Settings): { readonly kind: LookFileKind; readonly file: LookFile } | null =>
  lookFiles.paperLogo !== null
    ? { kind: "paperLogo", file: lookFiles.paperLogo }
    : isShownInMails(lookFiles.logo)
      ? { kind: "logo", file: lookFiles.logo }
      : null;

export const lookOf = (settings: Settings, url: URL): Look => {
  const { brandColor, brandPalette, companyName, lookFiles } = settings;
  const source = sourceOf(brandColor, brandPalette);
  const logo = paperLogo(settings);
  return {
    company: companyName,
    home: url.href,
    logo: logo === null ? null : shown(url, logo.kind, logo.file),
    darkLogo: logo !== null && isShownInMails(lookFiles.darkLogo) ? shown(url, "darkLogo", lookFiles.darkLogo) : null,
    light: scheme(source, false),
    dark: scheme(source, true),
  };
};

/** The parts of a mail from top to bottom. All but the subject are HTML, and any of them may be empty. */
export interface Parts {
  readonly subject: string;
  /** Where people write their answer. */
  readonly border: string;
  readonly header: string;
  readonly content: string;
  readonly footer: string;
}

const part = (name: string, style: string) => (content: string) =>
  content === "" ? "" : `<div class="${name}" style="${style}">\n${content}\n</div>`;

/** In pixels. A logo is as high as the bar of the pages, and no wider than a telephone. */
const highest = 40;
const widest = 240;

const imageOf = ({ height, url, width }: Shown, company: string, name: string, display: string): string => {
  const scale = Math.min(highest / height, widest / width);
  return (
    `<img class="${name}" src="${escaped(url)}" alt="${escaped(company)}" width="${Math.round(width * scale)}" ` +
    `height="${Math.round(height * scale)}" style="display: ${display}; border: 0">`
  );
};

/** The logo, which leads to the pages. */
const headOf = ({ company, darkLogo, home, logo }: Look): string =>
  logo === null
    ? ""
    : `<p style="margin: 0 0 24px"><a href="${escaped(home)}">${imageOf(logo, company, darkLogo === null ? "" : "day", "block")}${
        darkLogo === null ? "" : imageOf(darkLogo, company, "night", "none")
      }</a></p>`;

/** On a dark page. What a part says of itself comes first unless this is more important. */
const atNight = (dark: ColorScheme): string =>
  `:root { color-scheme: light dark; supported-color-schemes: light dark }
@media (prefers-color-scheme: dark) {
  .page { background: ${dark.surfaceContainerLowest} !important; color: ${dark.onSurface} !important }
  .sheet { background: ${dark.surfaceContainerLow} !important; border-color: ${dark.primary} !important }
  .faint { color: ${dark.onSurfaceVariant} !important; border-color: ${dark.outlineVariant} !important }
  a { color: ${dark.primary} !important }
  .day { display: none !important }
  .night { display: block !important }
}`;

export const framed = ({ border, content, footer, header, subject }: Parts, language: Language, look: Look): string => {
  const { dark, light } = look;
  const faint = `color: ${light.onSurfaceVariant}; font-size: 0.85em`;
  const line = `1px solid ${light.outlineVariant}`;
  const body = pipe(
    [
      part("faint", faint)(border),
      headOf(look),
      part("faint", `border-bottom: ${line}; margin-bottom: 1.5em`)(header),
      content,
      part("faint", `${faint}; border-top: ${line}; margin-top: 2em`)(footer),
    ],
    Array.filter(String.isNonEmpty),
    Array.join("\n"),
    // Every text in here is escaped, so that this can only be a link.
    String.replaceAll(/<a href="[^"]*"/g, `$& style="color: ${light.primary}"`),
  );
  return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escaped(subject)}</title>
<style>
${atNight(dark)}
</style>
</head>
<body class="page" style="margin: 0; padding: 24px 12px; background: ${light.surfaceContainerLow}; color: ${light.onSurface}; font-family: sans-serif; font-size: 16px; line-height: 1.5">
<div class="sheet" style="max-width: 600px; margin: 0 auto; padding: 24px; background: #ffffff; border-top: 4px solid ${light.primary}; overflow-wrap: anywhere">
${body}
</div>
</body>
</html>
`;
};
