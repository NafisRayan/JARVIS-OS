import { IBM_Plex_Mono, Mona_Sans } from "next/font/google";
import localFont from "next/font/local";

/** Body text. Self-hosted because Google's build of Inter drops the character
 * variants (cv01, cv05, cv09, cv11, ss03, ss07) the design depends on. */
export const inter = localFont({
  src: "./_fonts/InterVariable.woff2",
  weight: "100 900",
  variable: "--font-inter",
  display: "swap",
});

/** Display text: the open substitute for GT Walsheim Medium. */
export const mona = Mona_Sans({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-mona",
  display: "swap",
});

/** Mono labels, code + baked grid-tile text. Exposed as --font-plex-mono. */
export const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex-mono",
  display: "swap",
});
