import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderComment, renderComments } from '../src/render.js';

test('escapes markup in the text and author', () => {
  assert.equal(
    renderComment({ author: '<i>eve</i>', text: '<script>alert(1)</script>' }),
    '<div class="comment"><b>&lt;i&gt;eve&lt;/i&gt;</b>: &lt;script&gt;alert(1)&lt;/script&gt;</div>',
  );
});

test('escapes ampersands and quotes', () => {
  assert.equal(
    renderComment({ author: 'Tom & Jerry', text: `"hi" it's me` }),
    '<div class="comment"><b>Tom &amp; Jerry</b>: &quot;hi&quot; it&#39;s me</div>',
  );
});

test('plain text is unchanged', () => {
  assert.equal(
    renderComments([{ author: 'Ada', text: 'Nice post' }]),
    '<section><div class="comment"><b>Ada</b>: Nice post</div></section>',
  );
});
