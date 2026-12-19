export const content = {
  news: {
    empty: "There is no news yet.",
    all: "All news",
  },
  help: {
    search: "What are you looking for?",
    empty: "There are no articles yet.",
    found: (search: string): string => `Results for “${search}”`,
    nothing: "Nothing was found. Perhaps other words lead further.",
    all: "All topics",
    path: "Where you are",
    changed: "Last changed",
    useful: "Was this helpful?",
    thanks: "Thank you for telling us.",
    sorry: "We are sorry. Please ask us, and we will help you.",
    ask: "You did not find what you need?",
  },
  status: {
    kind: "Kind",
    calm: "There are no known problems.",
    current: "Now and soon",
    past: "Earlier",
    begin: "Begin",
    end: "End",
  },
};
