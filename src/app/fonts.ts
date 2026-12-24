import { IBM_Plex_Mono, Plus_Jakarta_Sans } from "next/font/google";

/** UI text. Exposed as --font-jakarta (see globals.css @theme). */
export const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

/** Mono labels, code + baked grid-tile text. Exposed as --font-plex-mono. */
export const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex-mono",
  display: "swap",
});
