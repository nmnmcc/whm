/** A picture that a telephone reads a text from. */
import { Array, pipe } from "effect";
import type { Html } from "effect/ui/html";
import { encode } from "uqr";

export const QrCode = <M>(h: Html.H<M>, { label, text }: { readonly label: string; readonly text: string }) => {
  const { data, size } = encode(text, { border: 2, ecc: "M" });
  const path = pipe(
    data,
    Array.flatMap((row, y) => Array.flatMap(row, (isDark, x) => (isDark ? [`M${x} ${y}h1v1h-1z`] : []))),
    Array.join(""),
  );
  return h.svg
    .class("qr")
    .attrs({ viewBox: `0 0 ${size} ${size}`, role: "img", "aria-label": label })
    .children(h.path.attr("d", path));
};
