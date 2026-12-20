/** The same as `server/Countries.ts` where no files can be read: the script has all the countries in it. */
import { Array, Record } from "effect";
import * as library from "lib-address";

const countries = import.meta.glob<Parameters<typeof library.registerCountry>[0]>(
  "../../node_modules/lib-address/countries/[A-Z][A-Z].json",
  {
    eager: true,
    import: "default",
  },
);
Array.forEach(Record.values(countries), library.registerCountry);

export { library };
