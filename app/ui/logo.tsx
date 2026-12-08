import { css, type Handle } from "remix/component";

export const BRAND_NAME = "Qul Rayak";

export interface LogoProps {
  /** Mark height: a number is px, a string is any CSS length such as "1.75rem". */
  size?: number | string;
  variant?: "full" | "mark";
}

/**
 * The brand mark and wordmark, coloured by --color-logo. Latin, so it stays left to right in
 * Arabic pages. A link around the full logo should be named BRAND_NAME.
 */
export function Logo(handle: Handle<LogoProps>) {
  return () => {
    let { size = "1.75rem", variant = "full" } = handle.props;
    let length = typeof size === "number" ? `${size}px` : size;
    let markOnly = variant === "mark";

    return (
      <span
        dir="ltr"
        lang="en"
        role={markOnly ? "img" : undefined}
        aria-label={markOnly ? BRAND_NAME : undefined}
        // Sized through css(), not a style attribute: the security policy blocks those.
        mix={[logoStyle, css({ gap: `calc(${length} * 0.3)`, fontSize: `calc(${length} * 0.75)` })]}
      >
        <svg
          viewBox="0 0 64 64"
          width={length}
          height={length}
          aria-hidden="true"
          focusable="false"
        >
          <path
            fill="currentColor"
            fill-rule="evenodd"
            d="M18 6h28a12 12 0 0 1 12 12v18a12 12 0 0 1-12 12H24l-12 10v-10.4A12 12 0 0 1 6 36V18A12 12 0 0 1 18 6zM14 41V30h15V18h21v23z"
          />
        </svg>
        {!markOnly && <span translate="no">qul rayak</span>}
      </span>
    );
  };
}

const logoStyle = css({
  display: "inline-flex",
  alignItems: "center",
  color: "var(--color-logo)",
  fontFamily: '"Rubik", system-ui, sans-serif',
  fontWeight: 600,
  letterSpacing: "-0.02em",
  lineHeight: 1,
  whiteSpace: "nowrap",
  "& svg": { flexShrink: 0 },
});
