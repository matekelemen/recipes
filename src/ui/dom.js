export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

export function tagPillHtml(tag, { interactive = false, title = '' } = {}) {
  const category = escapeHtml(tag.category);
  const label = escapeHtml(tag.label);
  if (interactive) {
    return `<button type="button" class="tag-pill tag-pill--button" data-category="${category}" data-tag-key="${escapeHtml(tag.key)}" title="${escapeHtml(title)}">${label}</button>`;
  }
  return `<span class="tag-pill" data-category="${category}" title="${escapeHtml(title)}">${label}</span>`;
}

export function pluralize(count, singular, plural = `${singular}s`) {
  return count === 1 ? singular : plural;
}
