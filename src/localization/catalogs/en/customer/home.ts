/** Where everyone begins. */
export const home = {
  title: "Overview",
  about: (company: string): string => `Products and support of ${company}`,
  websites: "Websites",
  websitesAndServices: "Websites and services",
  website: "Website",
  product: "Product",
  plan: "Plan",
  space: "Space",
  certificate: "Certificate",
  renewal: "Renewal",
  noWebsites: "No websites",
  noTickets: "No open tickets",
  endsOn: (day: string) => `Ends on ${day}`,
  offers: "Products",
  allOffers: "All",
};
