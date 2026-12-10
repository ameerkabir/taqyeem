// Browser-safe: header names and reasons shared by the code that sets them and reads them.

/** Sent on a rejection so clients can react without parsing the (translated) message. */
export const ACCESS_REASON_HEADER = "X-Access-Reason";
/** The caller is not a member of the board; the fix is the join form. */
export const NOT_MEMBER_REASON = "not_member";
/** The board has a passcode and this browser has not entered the current one. */
export const PASSCODE_REQUIRED_REASON = "passcode_required";
/** Between the Worker and a board's room: which board, and the passcode version checked. */
export const LIVE_BOARD_HEADER = "X-Live-Board";
export const LIVE_VERSION_HEADER = "X-Live-Passcode-Version";
/**
 * The live socket's heartbeat. The board's room answers it without waking up, so a socket
 * that looks open but gets no answer is dead and can be replaced.
 */
export const HEARTBEAT_PING = "ping";
export const HEARTBEAT_PONG = "pong";
