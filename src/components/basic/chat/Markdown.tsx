"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Assistant reply as markdown.
 *
 * Code blocks scroll horizontally and tables wrap — the ancestors clip
 * (overflow-hidden), so without this long lines are unreachable on phones
 * (os skin has the same treatment). */
export function Markdown({ text }: { text: string }) {
  return (
    <div className="leading-7 break-words [&_a]:font-medium [&_a]:underline [&_a]:underline-offset-4 [&_h1]:mt-6 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:font-semibold [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-4 [&_pre]:text-sm [&_strong]:font-semibold [&_table]:my-3 [&_table]:w-full [&_table]:table-fixed [&_table]:border-collapse [&_table]:text-sm [&_td]:border [&_td]:px-3 [&_td]:py-2 [&_td]:break-words [&_th]:border [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-medium [&_th]:break-words [&_ul]:list-disc [&_ul]:pl-6 [&>:first-child]:mt-0">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // Generated video clips render inline instead of as plain links.
          a: ({ href, children }) => {
            if (href && /^\/api\/videos\/\d+\/?(?:[?#].*)?$/.test(href)) {
              const label =
                typeof children === "string"
                  ? children
                  : Array.isArray(children)
                    ? children.filter((c): c is string => typeof c === "string").join(" ")
                    : "";
              return (
                <video
                  src={href}
                  controls
                  preload="metadata"
                  aria-label={label || "Generated video clip"}
                  className="my-2 max-h-72 w-auto rounded-md"
                />
              );
            }
            return <a href={href}>{children}</a>;
          },
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
