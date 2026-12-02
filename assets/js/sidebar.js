// Fixed left menu.
// Enabled items are links; disabled items are plain, non-focusable text
// marked with aria-disabled and no click handler (see PROJECT.md 3.2).

/**
 * Render the sidebar menu.
 * @param {HTMLElement} container - the <ul> to fill
 * @param {Array<{id: string, label: string, enabled: boolean}>} items
 * @param {string} activeId - id of the selected item
 */
export function renderSidebar(container, items, activeId) {
  container.replaceChildren();

  for (const item of items) {
    const li = document.createElement("li");
    li.className = "sidebar-item";

    if (item.enabled) {
      const link = document.createElement("a");
      link.href = `#view=${item.id}`;
      link.textContent = item.label;
      link.className = "sidebar-link";
      if (item.id === activeId) {
        link.classList.add("is-active");
        link.setAttribute("aria-current", "page");
      }
      li.append(link);
    } else {
      const span = document.createElement("span");
      span.textContent = item.label;
      span.className = "sidebar-link is-disabled";
      span.setAttribute("aria-disabled", "true");
      span.title = "Coming soon";
      li.append(span);
    }

    container.append(li);
  }
}
