// Parse a large JSON response without holding it whole. A 47 MB board response read as text is a
// 94 MB string (any non-Latin-1 character makes V8 store all of it as UTF-16) beside its 47 MB of
// bytes and then its parsed objects: about 220 MB, near an Edge worker's 256 MB. Here each element of
// the top-level array, or of an array that is a value of the top-level object (`{"jobs": [...]}`), is
// decoded and parsed on its own as its bytes arrive, so only the parsed result and one element's
// bytes are held. The result is what JSON.parse of the whole text returns.

const QUOTE = 0x22, BACKSLASH = 0x5c, OPEN_OBJ = 0x7b, CLOSE_OBJ = 0x7d, OPEN_ARR = 0x5b, CLOSE_ARR = 0x5d,
  COMMA = 0x2c;
const isSpace = (c: number) => c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09;

/**
 * Concatenates byte chunks; `take` returns and clears what was added. A view keeps its whole chunk
 * alive, so a buffer held to the end of the body (the skeleton) copies its pieces instead.
 */
class Bytes {
  private parts: Uint8Array[] = [];
  private size = 0;
  constructor(private copy: boolean) {}
  add(chunk: Uint8Array, from: number, to: number) {
    if (to > from) {
      this.parts.push(this.copy ? chunk.slice(from, to) : chunk.subarray(from, to));
      this.size += to - from;
    }
  }
  take(): Uint8Array {
    const out = this.parts.length === 1 ? this.parts[0] : new Uint8Array(this.size);
    if (this.parts.length > 1) {
      let at = 0;
      for (const p of this.parts) {
        out.set(p, at);
        at += p.length;
      }
    }
    this.parts = [];
    this.size = 0;
    return out;
  }
}

export interface StreamedJson {
  // deno-lint-ignore no-explicit-any
  value: any;
  bytes: number;
}

/**
 * JSON.parse for a body read from `stream`. Elements of the top-level array (depth 1) or of arrays
 * directly under the top-level object (depth 2) are parsed one at a time; the rest of the document, with
 * each such element replaced by its index, is parsed at the end and the elements put back.
 */
export async function parseJsonStream(stream: ReadableStream<Uint8Array>): Promise<StreamedJson> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const skeleton = new Bytes(true);
  const element = new Bytes(false);
  // deno-lint-ignore no-explicit-any
  const elements: any[] = [];
  // Open containers, outermost first: true for an array.
  const stack: boolean[] = [];
  let inString = false;
  let escaped = false;
  // Depth of the array whose elements are split out, while inside one (0 = none).
  let splitDepth = 0;
  // Inside a split array: whether an element has started (its bytes go to `element`).
  let inElement = false;
  let bytes = 0;

  const splits = (depth: number) =>
    stack[depth - 1] === true && (depth === 1 || (depth === 2 && stack[0] === false));
  const endElement = () => {
    const index = encoder.encode(String(elements.length));
    skeleton.add(index, 0, index.length);
    elements.push(JSON.parse(decoder.decode(element.take())));
    inElement = false;
  };

  for await (const chunk of stream) {
    bytes += chunk.length;
    // Bytes from `mark` up to the scan position belong to the current target (skeleton or element).
    let mark = 0;
    let i = 0;
    const n = chunk.length;
    while (i < n) {
      if (inString) {
        if (escaped) {
          escaped = false;
          i += 1;
          continue;
        }
        // Strings hold most of the bytes: find the closing quote natively, then check the backslashes
        // before it. `i` is never an escaped byte, so the run before the quote decides.
        const q = chunk.indexOf(QUOTE, i);
        const end = q === -1 ? n : q;
        let run = 0;
        for (let k = end - 1; k >= i && chunk[k] === BACKSLASH; k--) run += 1;
        if (q === -1) {
          escaped = run % 2 === 1;
          i = n;
        } else if (run % 2 === 1) {
          i = q + 1;
        } else {
          inString = false;
          i = q + 1;
        }
        continue;
      }
      const c = chunk[i];
      if (splitDepth && !inElement) {
        // Between elements of a split array.
        if (isSpace(c) || c === COMMA) {
          i += 1;
          continue;
        }
        if (c === CLOSE_ARR && stack.length === splitDepth) {
          skeleton.add(chunk, mark, i);
          mark = i;
          stack.pop();
          splitDepth = 0;
          i += 1;
          continue;
        }
        // An element starts: the skeleton gets its index and, before it, a comma unless it is the first.
        skeleton.add(chunk, mark, i);
        mark = i;
        inElement = true;
      }
      if (c === QUOTE) inString = true;
      else if (c === OPEN_OBJ || c === OPEN_ARR) {
        stack.push(c === OPEN_ARR);
        if (!splitDepth && splits(stack.length)) {
          skeleton.add(chunk, mark, i + 1);
          mark = i + 1;
          splitDepth = stack.length;
        }
      } else if (c === CLOSE_OBJ || c === CLOSE_ARR) {
        if (inElement && stack.length === splitDepth) {
          element.add(chunk, mark, i);
          mark = i;
          endElement();
          skeleton.add(chunk, mark, i + 1);
          mark = i + 1;
          stack.pop();
          splitDepth = 0;
          i += 1;
          continue;
        }
        stack.pop();
      } else if (c === COMMA && inElement && stack.length === splitDepth) {
        element.add(chunk, mark, i);
        mark = i;
        endElement();
      }
      i += 1;
    }
    (inElement ? element : skeleton).add(chunk, mark, n);
  }

  const rest = JSON.parse(decoder.decode(skeleton.take()));
  // deno-lint-ignore no-explicit-any
  const restore = (arr: any[]) => arr.map((k: number) => elements[k]);
  if (Array.isArray(rest)) return { value: restore(rest), bytes };
  if (rest !== null && typeof rest === "object") {
    for (const [k, v] of Object.entries(rest)) if (Array.isArray(v)) rest[k] = restore(v);
  }
  return { value: rest, bytes };
}
