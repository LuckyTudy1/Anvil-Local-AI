/**
 * Decoders for the two streaming wire formats local servers use:
 * newline-delimited JSON (Ollama) and server-sent events (OpenAI-compatible).
 * Both handle chunk boundaries that split lines and multi-byte characters.
 */

async function* lines(body: AsyncIterable<Buffer>): AsyncGenerator<string> {
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline: number;
    while ((newline = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newline).replace(/\r$/, '');
      buffer = buffer.slice(newline + 1);
      yield line;
    }
  }
  buffer += decoder.decode();
  if (buffer.length > 0) yield buffer.replace(/\r$/, '');
}

export async function* ndjson(body: AsyncIterable<Buffer>): AsyncGenerator<unknown> {
  for await (const line of lines(body)) {
    if (line.trim() === '') continue;
    yield JSON.parse(line) as unknown;
  }
}

/**
 * Yields the `data:` payload of each SSE event. Comment lines and other fields
 * (event:, id:, retry:) are ignored; multi-line data fields are joined with \n
 * per the SSE spec.
 */
export async function* sseData(body: AsyncIterable<Buffer>): AsyncGenerator<string> {
  let data: string[] = [];
  for await (const line of lines(body)) {
    if (line === '') {
      if (data.length > 0) yield data.join('\n');
      data = [];
      continue;
    }
    if (line.startsWith(':')) continue;
    if (line.startsWith('data:')) data.push(line.slice(line.startsWith('data: ') ? 6 : 5));
  }
  if (data.length > 0) yield data.join('\n');
}
