import { translatorFor, type WorkspaceContext } from "./workspace-state.ts";

export function createClipboard(context: WorkspaceContext) {
  let { state, signal } = context;
  let inviteTimer: ReturnType<typeof setTimeout> | undefined;

  /** Copies text and reports the outcome in the status line. */
  async function copy(value: string) {
    let { t } = translatorFor(context);
    try {
      await navigator.clipboard.writeText(value);
      state.status = t("guided.copied");
    } catch {
      state.error = t("guided.copyFailed");
    }
    context.update();
  }

  /** Copies the invitation link; the button shows the outcome for two seconds. */
  async function copyInvite(url: string) {
    clearTimeout(inviteTimer);
    try {
      await navigator.clipboard.writeText(url);
      state.inviteCopy = "copied";
      inviteTimer = setTimeout(() => {
        if (!signal.aborted) {
          state.inviteCopy = "idle";
          context.update();
        }
      }, 2000);
    } catch {
      state.inviteCopy = "failed";
    }
    context.update();
  }

  return { copy, copyInvite };
}

export type Clipboard = ReturnType<typeof createClipboard>;
