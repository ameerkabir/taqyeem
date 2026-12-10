(() => {
  document.documentElement.dataset.js = "true";
  function apply(value) {
    document.documentElement.dataset.theme = value;
  }
  let current = document.documentElement.dataset.theme;
  try {
    current ||= localStorage.getItem("taqyeem-appearance");
  } catch {}
  apply(
    current === "dark" || current === "light"
      ? current
      : matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light",
  );
  document.addEventListener("click", (event) => {
    let button = event.target.closest?.("[data-appearance]");
    if (!button) {
      return;
    }
    event.preventDefault();
    let value = button.dataset.appearance;
    apply(value);
    document.cookie = `taqyeem_appearance=${value}; Path=/; SameSite=Lax; Max-Age=31536000${location.protocol === "https:" ? "; Secure" : ""}`;
    try {
      localStorage.setItem("taqyeem-appearance", value);
    } catch {}
    for (let el of document.querySelectorAll("[data-appearance]")) {
      el.setAttribute("aria-pressed", String(el.dataset.appearance === value));
    }
  });
  // The phone menu (#site-menu, popover="auto"). The browser opens it and closes it on
  // Esc and on a tap outside, but not after a choice: the theme buttons stay on the page,
  // and client navigation (links, the language form) diffs the new page into this one,
  // so the open popover would stay open. Close it on any choice and on every navigation.
  // Listeners are on document, so they keep working after client navigation.
  function closeMenu() {
    let menu = document.getElementById("site-menu");
    try {
      if (menu?.matches(":popover-open")) {
        menu.hidePopover();
      }
    } catch {}
  }
  document.addEventListener("click", (event) => {
    if (event.target.closest?.("#site-menu a[href], #site-menu button")) {
      closeMenu();
    }
  });
  // A tap outside, as a fallback for browsers whose light dismiss misses it (iOS Safari
  // can). A tap on the ::backdrop targets the menu itself, so check where it landed.
  document.addEventListener("pointerdown", (event) => {
    let menu = document.getElementById("site-menu");
    if (!menu?.matches?.(":popover-open")) {
      return;
    }
    let box = menu.getBoundingClientRect();
    let inside =
      menu.contains(event.target) &&
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom;
    if (!inside && !event.target.closest?.(".menu-toggle")) {
      closeMenu();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeMenu();
    }
  });
  window.navigation?.addEventListener("navigate", closeMenu);
  document.addEventListener("DOMContentLoaded", () => {
    for (let el of document.querySelectorAll("[data-appearance]")) {
      el.setAttribute(
        "aria-pressed",
        String(
          el.dataset.appearance === document.documentElement.dataset.theme,
        ),
      );
    }
  });
})();
