import { Array } from "effect";

import { type Count, pluralOf } from "../../../Plural.ts";

const plural = pluralOf("en");

export const content = {
  news: {
    empty: "No news",
    all: "All",
    archive: "By month",
    share: "Share",
    feed: "News feed",
  },
  help: {
    search: "Search",
    topics: "Categories",
    all: (count: string): string => `All ${count}`,
    sum: (articles: Count, files: Count): string =>
      Array.join(
        [
          plural(articles, { one: `${articles.text} article`, other: `${articles.text} articles` }),
          plural(files, { one: `${files.text} file`, other: `${files.text} files` }),
        ],
        ", ",
      ),
    empty: "No articles",
    mostRead: "Most read",
    name: "Name",
    sort: "Type",
    category: "Category",
    changed: "Updated",
    views: "Reads",
    size: "Size",
    kind: {
      article: "Article",
      articles: "Articles",
      file: "File",
      files: "Files",
      ticket: "Ticket",
      tickets: "Tickets",
    },
    fileOf: (size: string): string => `File, ${size}`,
    elsewhere: "on another site",
    contents: "Contents",
    related: "Related articles",
    tags: "Tags",
    hours: {
      title: "Support hours",
      closed: "Closed",
      always: "Around the clock",
      timeZone: "Time zone",
    },
    mail: {
      mailbox: "Mailbox",
      username: "Username",
      wholeAddress: "The whole mail address",
      incomingServer: "Incoming server",
      incomingPort: "Incoming port",
      outgoingServer: "Outgoing server",
      outgoingPort: "Outgoing port",
      anyServer: "The server of the website",
      port: (number: string): string => `${number}, SSL/TLS`,
    },
  },
  status: {
    kind: "Kind",
    calm: "No problems",
    trouble: "Problems and maintenance",
    current: "Now",
    planned: "Planned",
    past: "Earlier",
    begin: "Begin",
    end: "End",
    servers: "Servers",
    server: "Server",
    answers: "Available",
    silent: "Not available",
    since: (moment: string) => `since ${moment}`,
    load: "Load",
    running: "Running since",
    feed: "Feed of the network status",
    own: "Own services affected",
  },
};
