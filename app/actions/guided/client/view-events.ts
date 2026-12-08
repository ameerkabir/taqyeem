// Turns the workspace's form events into view changes or posts.
import type { Editors } from "./editors.ts";
import { createFormSubmit } from "./form-submit.ts";
import type { WorkspaceContext } from "./workspace-state.ts";

export function createViewEvents(context: WorkspaceContext, editors: Editors) {
  let { state } = context;
  let submit = createFormSubmit(context, editors);

  function showChange() {
    editors.persist();
    context.update();
  }

  /** Reads `topicId` privately; "" follows the team again. */
  function viewTopic(topicId: string) {
    state.privateTopic = topicId;
    state.expanded = false;
    showChange();
  }

  /** Applies a native view form (category, topic, filter) without leaving the page. */
  function applyViewForm(form: HTMLFormElement) {
    let values = new FormData(form);
    if (values.has("category")) {
      state.category = String(values.get("category"));
    }
    if (values.has("filter")) {
      state.filter = String(values.get("filter"));
    }
    if (values.has("topic")) {
      state.privateTopic = String(values.get("topic"));
      state.expanded = false;
    }
    showChange();
  }

  /** Enhanced forms: view forms update locally, command and note forms post with fetch. */
  function onSubmit(event: Event, submitter: HTMLElement | null) {
    let form = event.target;
    if (!(form instanceof HTMLFormElement)) {
      return;
    }
    if (form.hasAttribute("data-view-form")) {
      event.preventDefault();
      applyViewForm(form);
    } else if (
      form.classList.contains("command-form") ||
      form.dataset.draft === "note"
    ) {
      event.preventDefault();
      void submit(form, submitter);
    }
  }

  /** Selects marked `data-view` change the view at once; the record picker navigates. */
  function onChange(target: EventTarget | null) {
    if (!(target instanceof HTMLSelectElement)) {
      return;
    }
    if (target.hasAttribute("data-record-picker")) {
      editors.persist();
      target.form?.requestSubmit();
      return;
    }
    let kind = target.dataset.view;
    if (!kind) {
      return;
    }
    if (kind === "category") {
      state.category = target.value;
    }
    if (kind === "topic") {
      state.privateTopic = target.value;
      state.expanded = false;
    }
    if (kind === "filter") {
      state.filter = target.value;
    }
    showChange();
  }

  /** Typing in any editor form updates its draft. */
  function onInput(target: EventTarget | null) {
    if (target instanceof HTMLElement) {
      let form = target.closest("form");
      if (form) {
        editors.save(form);
      }
    }
  }

  return { onSubmit, onChange, onInput, viewTopic };
}

export type ViewEvents = ReturnType<typeof createViewEvents>;
