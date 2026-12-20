// Official logos, downloaded by scripts/fetch-logos.mjs into public/logos/.
import data from "../data/logos.json";

type Logo = { f: string; bg: string | null; from: string };
const LOGOS = data as Record<string, Logo>;

export const logoOf = (id?: string | null): Logo | undefined => (id ? LOGOS[id] : undefined);
