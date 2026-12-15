const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/** HTML for one comment. */
export function renderComment(comment) {
  return `<div class="comment"><b>${escapeHtml(comment.author)}</b>: ${escapeHtml(comment.text)}</div>`;
}

/** HTML for a list of comments. */
export function renderComments(comments) {
  return `<section>${comments.map(renderComment).join('')}</section>`;
}
