/** HTML for one comment. */
export function renderComment(comment) {
  return `<div class="comment"><b>${comment.author}</b>: ${comment.text}</div>`;
}

/** HTML for a list of comments. */
export function renderComments(comments) {
  return `<section>${comments.map(renderComment).join('')}</section>`;
}
