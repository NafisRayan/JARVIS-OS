import type { Metadata } from "next";

export const metadata: Metadata = { title: "Basic" };

/** Classic UI. Material Symbols is an icon font with variable axes that
 * next/font can't subset, so it stays a stylesheet — React hoists it to <head>. */
export default function BasicLayout({ children }: LayoutProps<"/basic">) {
  return (
    <>
      {/* Icon font: display=block avoids flashing ligature names ("menu") as text.
          The pages-router font rules don't apply to an app-router layout. */}
      {/* eslint-disable-next-line @next/next/google-font-display, @next/next/no-page-custom-font */}
      <link
        rel="stylesheet"
        precedence="default"
        href="https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=block"
      />
      {children}
    </>
  );
}
