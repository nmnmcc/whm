/** What a page may load and do. Only what comes from the site itself, and nothing that is written into the page. */
import { Array, pipe, Record } from "effect";

import type { CaptchaKind } from "#domain/Captcha";

/** A service that shows people that wsctl asks whether they are one has its script, frames and requests. */
const servicesOf = {
  hcaptcha: ["https://hcaptcha.com", "https://*.hcaptcha.com"],
  turnstile: ["https://challenges.cloudflare.com"],
  work: [],
  none: [],
} satisfies Record<CaptchaKind, ReadonlyArray<string>>;

export const policy = (vite: URL | null, captcha: CaptchaKind): string => {
  const own = vite === null ? "'self'" : `'self' ${vite.origin}`;
  const service = Array.join(servicesOf[captcha], " ");
  const withService = (sources: string) => (service === "" ? sources : `${sources} ${service}`);
  const directives = {
    "default-src": "'none'",
    "script-src": withService(own),
    // Vite puts styles into the page when one of them is edited.
    "style-src": withService(vite === null ? own : `${own} 'unsafe-inline'`),
    "style-src-attr": "'unsafe-inline'",
    "img-src": own,
    "font-src": own,
    "connect-src": withService(vite === null ? own : `${own} ws://${vite.host}`),
    "frame-src": service === "" ? "'none'" : service,
    "form-action": "'self'",
    "frame-ancestors": "'none'",
    "base-uri": "'none'",
  };
  return pipe(
    Record.toEntries(directives),
    Array.map(([name, sources]) => `${name} ${sources}`),
    Array.join("; "),
  );
};
