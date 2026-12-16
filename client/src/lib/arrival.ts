// Imported first in main.tsx, before the router module: the router reads
// the address when it's made, so a "?via=" is taken off before it can see
// it (and before any page writes the query back with it)
import { noteMessageArrival } from "./stats";

noteMessageArrival();
