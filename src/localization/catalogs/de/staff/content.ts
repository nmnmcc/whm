import type { StaffTexts } from "../../en/staff/index.ts";

export const content: StaffTexts["content"] = {
  announcements: {
    add: "Neue Meldung",
    edit: "Meldung bearbeiten",
    title: "Titel",
    body: "Text",
    published: "Veröffentlicht",
    publishedHint: "Andernfalls sieht sie nur das Team.",
    publishedAt: "Datum",
    publishedAtHint: "Bei einem künftigen Datum bleibt sie bis dahin verborgen.",
    state: "Status",
    draft: "Entwurf",
    planned: "Geplant",
    public: "Öffentlich",
    question: (name: string) => `„${name}“ entfernen?`,
    consequence: "Sie verschwindet für alle und lässt sich nicht wiederherstellen.",
  },
};
