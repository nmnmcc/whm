/** What a page may load and do. */
import { Array, pipe, Record } from "effect";

/** What the operator lets in besides the site itself: hosts of other makers, and styles that their scripts write. */
export interface Admitted {
  readonly hosts: ReadonlyArray<string>;
  readonly isStyled: boolean;
}

export const nobody: Admitted = { hosts: [], isStyled: false };

/** What both admit. */
export const alongside = (one: Admitted, other: Admitted): Admitted => ({
  hosts: [...one.hosts, ...other.hosts],
  isStyled: one.isStyled || other.isStyled,
});

/**
 * Only what comes from the site itself and from the hosts that are admitted, and nothing that is written into the page.
 */
export const policy = (vite: URL | null, { hosts, isStyled }: Admitted): string => {
  const own = vite === null ? "'self'" : `'self' ${vite.origin}`;
  const and = (sources: string) => Array.join([sources, ...hosts], " ");
  const directives = {
    "default-src": "'none'",
    "script-src": and(own),
    // Vite puts styles into the page when one of them is edited.
    "style-src": and(vite === null && !isStyled ? own : `${own} 'unsafe-inline'`),
    "style-src-attr": "'unsafe-inline'",
    "img-src": and(own),
    "font-src": and(own),
    "manifest-src": "'self'",
    "connect-src": and(vite === null ? own : `${own} ws://${vite.host}`),
    "form-action": "'self'",
    // A page may only show a document that is written into it, and what the hosts show.
    "frame-src": and("'self'"),
    "media-src": Array.isReadonlyArrayNonEmpty(hosts) ? Array.join(hosts, " ") : "'none'",
    "frame-ancestors": "'none'",
    "base-uri": "'none'",
  };
  return pipe(
    Record.toEntries(directives),
    Array.map(([name, sources]) => `${name} ${sources}`),
    Array.join("; "),
  );
};
