import React from "react";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";

const SAFE_PROTOCOLS = /^(https?:|mailto:)/i;

/**
 * Only absolute http(s)/mailto links, or relative/anchor ones, survive.
 * `defaultUrlTransform` already drops `javascript:`; this also drops `data:`,
 * `vbscript:`, `file:` and anything else unexpected.
 */
export function safeUrlTransform(url: string): string {
  const cleaned = defaultUrlTransform(url);
  if (!cleaned) return "";
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(cleaned);
  return !hasScheme || SAFE_PROTOCOLS.test(cleaned) ? cleaned : "";
}

/** True inside a fenced/indented code block, so `code` renders plain, not as an inline pill. */
const InPre = React.createContext(false);

const heading = (fontSize: string): React.CSSProperties => ({
  fontSize,
  fontWeight: 650,
  color: "var(--text-primary)",
  margin: "16px 0 8px",
  lineHeight: 1.3,
});
const list: React.CSSProperties = { margin: "0 0 10px", paddingLeft: 22 };

/**
 * Markdown renderer (replaces prototype mdLite). Inline + GFM.
 *
 * Tailwind's preflight resets headings, lists and <pre> to plain text, so every
 * block element markdown can produce is styled here — otherwise `### Severity`
 * reads as a sentence, bullets vanish, and a code block becomes a row of
 * unwrapped inline pills that overflow their container.
 *
 * Renders UNTRUSTED text — LLM rationale (which can be steered by prompt
 * injection in a PR diff), PR comments, repository docs. S4
 * (security hardening): an `<img>` would make the browser fetch an
 * attacker-chosen URL the moment the text is shown, and a URL can carry
 * whatever context the model was tricked into writing into it. Images are
 * therefore rendered as inert text with their URL visible, never loaded.
 */
export function Markdown({ children }: { children?: string | null }) {
  if (!children) return null;
  return (
    <div className="dd-md" style={{ fontSize: "inherit", lineHeight: 1.55, minWidth: 0, overflowWrap: "anywhere" }}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={safeUrlTransform}
        components={{
          img: ({ alt, src }) => (
            <span className="mono" data-testid="md-image-placeholder" style={{ color: "var(--text-secondary)" }}>
              [image{alt ? `: ${alt}` : ""}]{typeof src === "string" && src ? ` (${src})` : ""}
            </span>
          ),
          p: ({ children }) => <p style={{ margin: "0 0 10px" }}>{children}</p>,
          strong: ({ children }) => (
            <strong style={{ fontWeight: 650, color: "var(--text-primary)" }}>{children}</strong>
          ),
          h1: ({ children }) => <h1 style={heading("1.35em")}>{children}</h1>,
          h2: ({ children }) => <h2 style={heading("1.2em")}>{children}</h2>,
          h3: ({ children }) => <h3 style={heading("1.08em")}>{children}</h3>,
          h4: ({ children }) => <h4 style={heading("1em")}>{children}</h4>,
          h5: ({ children }) => <h5 style={heading("1em")}>{children}</h5>,
          h6: ({ children }) => <h6 style={heading("1em")}>{children}</h6>,
          ul: ({ children }) => <ul style={{ ...list, listStyle: "disc" }}>{children}</ul>,
          ol: ({ children, start }) => (
            <ol start={start} style={{ ...list, listStyle: "decimal" }}>
              {children}
            </ol>
          ),
          li: ({ children }) => <li style={{ margin: "2px 0" }}>{children}</li>,
          blockquote: ({ children }) => (
            <blockquote
              style={{
                margin: "0 0 10px",
                padding: "2px 12px",
                borderLeft: "3px solid var(--border-strong)",
                color: "var(--text-secondary)",
              }}
            >
              {children}
            </blockquote>
          ),
          hr: () => <hr style={{ border: 0, borderTop: "1px solid var(--border)", margin: "14px 0" }} />,
          pre: ({ children }) => (
            <InPre.Provider value={true}>
              <pre
                className="mono"
                style={{
                  margin: "0 0 10px",
                  padding: "10px 12px",
                  borderRadius: 6,
                  background: "var(--bg-hover)",
                  fontSize: "0.88em",
                  lineHeight: 1.5,
                  overflowX: "auto",
                  whiteSpace: "pre",
                  overflowWrap: "normal",
                  maxWidth: "100%",
                }}
              >
                {children}
              </pre>
            </InPre.Provider>
          ),
          code: ({ children }) => <Code>{children}</Code>,
          a: ({ children, href }) => (
            <a
              href={href || undefined}
              target="_blank"
              rel="noopener noreferrer nofollow"
              style={{ color: "var(--accent-text)", textDecoration: "underline" }}
            >
              {children}
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

function Code({ children }: { children?: React.ReactNode }) {
  const block = React.useContext(InPre);
  if (block) return <code className="mono">{children}</code>;
  return (
    <code
      className="mono"
      style={{
        fontSize: "0.92em",
        padding: "1px 6px",
        borderRadius: 4,
        background: "var(--bg-hover)",
        color: "var(--accent-text)",
      }}
    >
      {children}
    </code>
  );
}
