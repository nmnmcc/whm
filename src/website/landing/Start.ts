/** Whose it is, and how to begin. */
import { LinkButton } from "@nmnmcc/material/Button";

import { repository } from "../Project.ts";
import type { Section } from "./Reader.ts";

const commands = `git clone ${repository}
cd wsctl
pnpm install --frozen-lockfile
pnpm build
pnpm wsctl install
pnpm wsctl serve`;

export const Start: Section = (h, to, { words: { freedom, start } }) =>
  h.section
    .class("calm start")
    .children(
      h.div
        .class("start-title")
        .children(h.h2.class("poster").children(freedom.title), h.p.class("lead").children(freedom.about)),
      h.div
        .class("start-steps")
        .children(
          h.h3(start.title),
          h.p(start.about),
          h.div.class("terminal").children(h.pre.attrs({ translate: "no", lang: "en" }).children(h.code(commands))),
          h.p(start.young),
          h.div
            .class("ways")
            .children(
              LinkButton(h, { label: start.install, color: "tonal", href: to("docs/installation/") }),
              LinkButton(h, { label: start.source, color: "text", href: repository }),
            ),
        ),
    );
