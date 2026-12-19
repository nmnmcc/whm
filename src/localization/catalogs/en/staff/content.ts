export const content = {
  announcements: {
    add: "New announcement",
    edit: "Edit announcement",
    title: "Title",
    body: "Text",
    published: "Published",
    publishedHint: "Nobody but the staff sees it otherwise.",
    publishedAt: "Date",
    publishedAtHint: "One in the future keeps it hidden until then.",
    state: "State",
    draft: "Draft",
    planned: "Planned",
    public: "Public",
    question: (name: string) => `Remove “${name}”?`,
    consequence: "It disappears for everyone and cannot be restored.",
  },
};
