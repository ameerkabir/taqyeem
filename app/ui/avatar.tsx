import { css, type Handle } from "remix/component";
import {
  avatarTone,
  findAvatar,
  nameInitial,
} from "../data/avatars.ts";
import { visuallyHiddenStyle } from "./visually-hidden.ts";

// Shared by server pages and the hydrated workspace, so it only uses css() (style attributes
// are blocked by the Content-Security-Policy) and plain props.

const avatarStyle = css({
  display: "inline-grid",
  placeItems: "center",
  flex: "none",
  inlineSize: "var(--avatar-size, 1.75rem)",
  blockSize: "var(--avatar-size, 1.75rem)",
  borderRadius: "50%",
  // A colour per tone, mixed with the surface so it works in light and dark themes.
  "--avatar-hue": "#ff5a1f",
  backgroundColor: "color-mix(in srgb, var(--avatar-hue) 28%, var(--color-surface))",
  boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--avatar-hue) 45%, transparent)",
  color: "var(--color-text)",
  fontSize: "calc(var(--avatar-size, 1.75rem) * 0.55)",
  fontWeight: 700,
  lineHeight: 1,
  userSelect: "none",
  '&[data-tone="1"]': { "--avatar-hue": "#1f9d6b" },
  '&[data-tone="2"]': { "--avatar-hue": "#2f6fdb" },
  '&[data-tone="3"]': { "--avatar-hue": "#d63d8f" },
  '&[data-tone="4"]': { "--avatar-hue": "#e0a800" },
  '&[data-tone="5"]': { "--avatar-hue": "#7b5cd6" },
  '&[data-size="small"]': { "--avatar-size": "1.375rem" },
  '&[data-size="large"]': { "--avatar-size": "2.75rem" },
});

export interface AvatarProps {
  /** A key from data/avatars.ts; without a known one the name's initial is shown. */
  avatar?: string | null;
  displayName: string;
  size?: "small" | "medium" | "large";
}

/**
 * A member's avatar. Decorative: the member's name is always next to it or in the
 * surrounding label, so it is hidden from assistive technology.
 */
export function Avatar(handle: Handle<AvatarProps>) {
  return () => {
    let { avatar, displayName, size } = handle.props;
    let found = findAvatar(avatar);
    return (
      <span
        aria-hidden="true"
        data-avatar={found?.key ?? "initial"}
        data-tone={avatarTone(found?.key ?? displayName)}
        data-size={size && size !== "medium" ? size : undefined}
        mix={avatarStyle}
      >
        {found ? found.glyph : nameInitial(displayName)}
      </span>
    );
  };
}

const authorStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.375rem",
  maxInlineSize: "100%",
});

/** A note author: their avatar, then their name. Never use it for an anonymous note. */
export function AuthorName(
  handle: Handle<{ member: { displayName: string; avatar?: string | null } }>,
) {
  return () => {
    let { member } = handle.props;
    return (
      <span mix={authorStyle}>
        <Avatar avatar={member.avatar} displayName={member.displayName} size="small" />
        <bdi>{member.displayName}</bdi>
      </span>
    );
  };
}

const memberListStyle = css({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "0.25rem",
  margin: 0,
  padding: 0,
  listStyle: "none",
  "& li": { display: "inline-flex" },
});

const moreStyle = css({
  color: "var(--color-text-muted)",
  fontSize: "0.875rem",
  paddingInlineStart: "0.25rem",
});

/** How many member avatars a board header shows before "+N". */
export const MEMBER_LIST_LIMIT = 12;

/**
 * The avatars of who has joined, each with the member's name as a tooltip and for screen
 * readers. `label` names the list; `more` renders the "+N" for members past the limit.
 */
export function MemberAvatars(
  handle: Handle<{
    members: readonly { id: string; displayName: string; avatar?: string | null }[];
    label: string;
    more: (count: number) => string;
  }>,
) {
  return () => {
    let { members, label, more } = handle.props;
    let shown = members.slice(0, MEMBER_LIST_LIMIT);
    let hidden = members.length - shown.length;
    return (
      <ul aria-label={label} mix={memberListStyle}>
        {shown.map((member) => (
          <li key={member.id} title={member.displayName}>
            <Avatar avatar={member.avatar} displayName={member.displayName} />
            <span mix={visuallyHiddenStyle}>{member.displayName}</span>
          </li>
        ))}
        {hidden > 0 && (
          <li mix={moreStyle}>{more(hidden)}</li>
        )}
      </ul>
    );
  };
}
