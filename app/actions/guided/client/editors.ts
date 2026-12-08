// The editor forms: drafts, the viewer's saved view, and the note dialog.
import { createSessionStore } from "../../../ui/session-store.ts";
import { updateNoteCounter } from "../public/stages/note-dialog.tsx";
import { createDraftStore } from "./draft-store.ts";
import { formSignature } from "./form-signature.ts";
import {
  translatorFor,
  viewing,
  type WorkspaceContext,
} from "./workspace-state.ts";

export function createEditors(context: WorkspaceContext) {
  let { state, root } = context;
  let { board, memberId } = state.data;
  let storage = createSessionStore(`taqyeem:${board.id}:${memberId}:`);
  let drafts = createDraftStore(storage);
  let noteDialog = () => root().querySelector<HTMLDialogElement>("dialog")!;
  let noteForm = () => noteDialog().querySelector<HTMLFormElement>("form")!;
  let draftForms = () =>
    root().querySelectorAll<HTMLFormElement>("form[data-draft]");

  /** Stores a form's draft fields in session storage, keyed by its `data-draft`. */
  function save(form: HTMLFormElement) {
    let key = form.dataset.draft;
    if (!key) {
      return;
    }
    // The note editor only keeps a draft once it has been opened.
    if (key === "note" && !state.noteOpened && !storage.get("note")) {
      return;
    }
    drafts.save(form, key);
  }

  /** Refills a form from its stored draft; a restored note draft also re-opens the note editor state. */
  function restore(form: HTMLFormElement) {
    let key = form.dataset.draft!;
    let saved = drafts.restore(form, key, root());
    if (!saved || key !== "note") {
      return;
    }
    state.noteOpened = true;
    let categoryField = form.elements.namedItem("categoryId");
    if (
      categoryField instanceof HTMLSelectElement &&
      !state.data.categories.some((c) => c.id === categoryField.value)
    ) {
      categoryField.value = state.category;
    }
    let field = form.elements.namedItem("text") as HTMLTextAreaElement;
    updateNoteCounter(translatorFor(context), root(), field.value.length);
  }

  /** Saves every draft plus the viewer's private view state so a reload resumes where they were. */
  function persist() {
    for (let form of draftForms()) {
      save(form);
    }
    storage.set(
      "viewer",
      JSON.stringify({
        privateTopic: state.privateTopic,
        category: state.category,
        filter: state.filter,
        expanded: state.expanded,
        open: noteDialog().open,
        details: [
          ...root().querySelectorAll<HTMLDetailsElement>(
            "details[data-editor]",
          ),
        ]
          .filter((d) => d.open)
          .map((d) => d.dataset.editor),
      }),
    );
  }

  /** After a reload: puts back the saved view, open editors and every draft. */
  function resume() {
    try {
      let saved = JSON.parse(storage.get("viewer") ?? "null");
      if (saved) {
        state.privateTopic = saved.privateTopic ?? "";
        state.category =
          context.props.initialView?.category ||
          saved.category ||
          state.category;
        state.filter = saved.filter ?? "all";
        state.expanded = !!saved.expanded;
        if (
          saved.open &&
          !viewing(context).readOnly &&
          state.data.state.categorySetup?.confirmed !== false
        ) {
          noteDialog().showModal();
        }
        for (let detail of root().querySelectorAll<HTMLDetailsElement>(
          "details[data-editor]",
        )) {
          detail.open = saved.details?.includes(detail.dataset.editor);
        }
      }
    } catch {}
    for (let form of draftForms()) {
      restore(form);
    }
  }

  /**
   * Opens the note dialog. A lane's Add note passes its category, which wins
   * over a draft's; otherwise it defaults to the lane being viewed.
   */
  function openNote(categoryId?: string) {
    if (
      viewing(context).readOnly ||
      state.data.state.categorySetup?.confirmed === false
    ) {
      return;
    }
    let form = noteForm();
    let select = form.elements.namedItem("categoryId");
    if (
      !state.noteOpened &&
      !storage.get("note") &&
      select instanceof HTMLSelectElement
    ) {
      select.value = state.category;
    }
    state.noteOpened = true;
    noteDialog().showModal();
    restore(form);
    // After restore, so the lane chosen now replaces a draft's category.
    if (categoryId && select instanceof HTMLSelectElement) {
      state.category = categoryId;
      select.value = categoryId;
    }
    persist();
  }

  /** Closes the note dialog, keeping its draft. */
  function closeNote() {
    save(noteForm());
    noteDialog().close();
    persist();
  }

  /** Gives the note form a new submission id and stores what it now holds. */
  function renewSubmission(form: HTMLFormElement) {
    state.submission = crypto.randomUUID();
    (form.elements.namedItem("submissionId") as HTMLInputElement).value =
      state.submission;
    save(form);
  }

  function discardNote() {
    let form = noteForm();
    form.reset();
    renewSubmission(form);
    closeNote();
  }

  /** After a note is saved: new submission id, and close the editor unless it was edited meanwhile. */
  function finishNote(form: HTMLFormElement, submitted: string) {
    let unchanged = formSignature(form) === submitted;
    if (unchanged) {
      form.reset();
    }
    renewSubmission(form);
    if (unchanged) {
      closeNote();
      state.noteOpened = false;
      storage.remove("note");
    }
  }

  /** Resets a drafted form and closes its editor, optionally keeping the drafted title. */
  function clearDraft(form: HTMLFormElement, keepTitle: boolean) {
    let title = form.querySelector<HTMLInputElement>('input[name="title"]');
    let retainedTitle = keepTitle ? title?.value : undefined;
    form.reset();
    if (title && retainedTitle !== undefined) {
      title.value = retainedTitle;
    }
    save(form);
    let disclosure = form.closest<HTMLDetailsElement>("details[data-editor]");
    if (disclosure) {
      disclosure.open = false;
    }
  }

  return {
    save,
    persist,
    resume,
    openNote,
    closeNote,
    discardNote,
    finishNote,
    clearDraft,
  };
}

export type Editors = ReturnType<typeof createEditors>;
