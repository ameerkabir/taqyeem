// Posts command and note forms with fetch.
import type { ViewerPayload } from "../payload.ts";
import {
  commandOutcome,
  isNotMemberResponse,
  isPasscodeRequiredResponse,
} from "./command-outcome.ts";
import { routes } from "../../../routes.ts";
import type { Editors } from "./editors.ts";
import { formSignature } from "./form-signature.ts";
import { refreshSession } from "./session-sync.ts";
import {
  translatorFor,
  viewing,
  type WorkspaceContext,
} from "./workspace-state.ts";

export function createFormSubmit(context: WorkspaceContext, editors: Editors) {
  let { state, signal } = context;

  /** Records a failed post: the join prompt for non-members, otherwise the server's message. */
  async function failed(response: Response) {
    if (isPasscodeRequiredResponse(response)) {
      location.assign(routes.passcode.index.href({ boardId: state.data.board.id }));
    }
    if (isNotMemberResponse(response)) {
      state.needsJoin = true;
    }
    let result = (await response.json()) as { error?: string };
    state.error = result.error ?? translatorFor(context).t("guided.failed");
  }

  /**
   * Adopts the committed session from a command response and applies its local
   * follow-up (lane, private topic, draft reset). `submitted` is the form's
   * signature at send time, so edits made while saving are kept.
   */
  async function afterCommand(
    form: HTMLFormElement,
    body: FormData,
    submitted: string,
    response: Response,
  ) {
    let next: ViewerPayload = await response.json();
    if (next.revision >= state.data.revision) {
      state.data = next;
    }
    let kind = (form.elements.namedItem("kind") as HTMLInputElement).value;
    let outcome = commandOutcome(kind, body.has("theme"));
    if (outcome.followCategory) {
      state.category = String(body.get("categoryId"));
      editors.persist();
    }
    if (outcome.clearPrivateTopic) {
      state.privateTopic = "";
      state.expanded = false;
      editors.persist();
    }
    if (outcome.clearsDraft && formSignature(form) === submitted) {
      editors.clearDraft(form, outcome.keepsTitle);
    }
    (form.elements.namedItem("id") as HTMLInputElement).value =
      crypto.randomUUID();
  }

  /**
   * Command responses carry the committed session; anything else (notes,
   * failures) is followed by a refresh.
   */
  return async function submit(
    form: HTMLFormElement,
    submitter: HTMLElement | null = null,
  ) {
    if (state.pending) {
      return;
    }
    let { t } = translatorFor(context);
    if (viewing(context).readOnly) {
      state.error = t("review.readOnly");
      context.update();
      return;
    }
    editors.save(form);
    let submitted = formSignature(form);
    // Capture the clicked theme button before pending UI disables it.
    let body = new FormData(form, submitter);
    state.pending = true;
    state.error = "";
    state.status = t("guided.saving");
    context.update();
    let applied = false;
    try {
      let response = await fetch(form.action, {
        method: "post",
        body,
        headers: { Accept: "application/json" },
        signal,
      });
      if (!response.ok) {
        await failed(response);
        return;
      }
      if (form.classList.contains("command-form")) {
        await afterCommand(form, body, submitted, response);
        applied = true;
      } else {
        editors.finishNote(form, submitted);
      }
      state.status = t("guided.saved");
    } catch {
      if (!signal.aborted) {
        state.error = t("guided.failed");
      }
    } finally {
      state.pending = false;
      if (state.error) {
        state.status = "";
      }
      if (!signal.aborted) {
        context.update();
        if (!applied) {
          await refreshSession(context);
        }
      }
    }
  };
}
