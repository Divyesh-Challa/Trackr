// A small HTML tree builder that reproduces what BeautifulSoup(html, "html.parser") builds, the tree
// the original Python ingest converted descriptions to Markdown from. It follows Python's
// html.parser tokenizer (convert_charrefs off) and BeautifulSoup's nesting rules: no implied
// end tags, an end tag pops to the nearest open tag of that name, stray end tags are ignored.

import { decodeHTML, decodeHTMLStrict } from "npm:entities@4.5.0";
import { pyre } from "./pyre.ts";

export interface El {
  kind: "el";
  name: string;
  attrs: Map<string, string>;
  children: Node[];
  parent: El | null;
  idx: number;
}
export interface Txt {
  /** text, or a node bs4 keeps as a NavigableString subclass that markdownify converts like text. */
  kind: "text" | "comment" | "doctype";
  text: string;
  parent: El | null;
  idx: number;
}
export type Node = El | Txt;

const EMPTY_ELEMENTS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "keygen", "link", "menuitem", "meta",
  "param", "source", "track", "wbr", "basefont", "bgsound", "command", "frame", "image", "isindex",
  "nextid", "spacer",
]);
const PRESERVE_WHITESPACE = new Set(["pre", "textarea"]);
const CDATA_ELEMENTS = new Set(["script", "style"]);
const ASCII_SPACES = " \n\t\f\r";

const START_TAG_END = pyre(
  String.raw`<[a-zA-Z][^\t\n\r\f />\x00]*(?:[\s/]*(?:(?<=['"\s/])[^\s/>][^\s/=>]*(?:\s*=+\s*(?:'[^']*'|"[^"]*"|(?!['"])[^>\s]*)\s*)?(?:\s|/(?!>))*)*)?\s*`,
  "y",
);
const TAG_FIND = pyre(String.raw`([a-zA-Z][^\t\n\r\f />\x00]*)(?:\s|/(?!>))*`, "y");
const ATTR_FIND = pyre(
  String.raw`((?<=['"\s/])[^\s/>][^\s/=>]*)(\s*=+\s*('[^']*'|"[^"]*"|(?!['"])[^>\s]*))?(?:\s|/(?!>))*`,
  "y",
);
const END_TAG_FIND = pyre(String.raw`</\s*([a-zA-Z][-.a-zA-Z0-9:_]*)\s*>`, "y");
const CHARREF = /&#(?:[0-9]+|[xX][0-9a-fA-F]+)[^0-9a-fA-F]/y;
const ENTITYREF = /&([a-zA-Z][-.a-zA-Z0-9]*)[^a-zA-Z0-9]/y;
const INCOMPLETE = /&[a-zA-Z#]/y;

function sticky(re: RegExp, s: string, at: number): RegExpExecArray | null {
  re.lastIndex = at;
  return re.exec(s);
}

const CP1252: Record<number, string> = {};
{
  const dec = new TextDecoder("windows-1252");
  for (let b = 0x80; b < 0xa0; b++) {
    const ch = dec.decode(new Uint8Array([b]));
    // windows-1252 leaves five bytes undefined; the decoder maps those to the C1 control itself,
    // which Python's strict decode rejects (so bs4 falls back to chr()). Both give the same char.
    CP1252[b] = ch;
  }
}

function charref(name: string): string {
  const n = name.startsWith("x") || name.startsWith("X") ? parseInt(name.slice(1), 16) : parseInt(name, 10);
  if (n < 256) {
    // bs4 reads numeric references below 256 as windows-1252 bytes.
    const ch = n >= 0x80 && n < 0xa0 ? CP1252[n] : String.fromCharCode(n);
    if (ch) return ch;
  }
  try {
    return String.fromCodePoint(n);
  } catch {
    return "�";
  }
}

function entityref(name: string): string {
  const full = `&${name};`;
  const out = decodeHTMLStrict(full);
  return out === full ? `&${name}` : out;
}

class Builder {
  root: El = { kind: "el", name: "[document]", attrs: new Map(), children: [], parent: null, idx: 0 };
  stack: El[] = [this.root];
  open = new Map<string, number>();
  currentData: string[] = [];
  alreadyClosed: string[] = [];
  preserveStack: El[] = [];

  get current(): El {
    return this.stack[this.stack.length - 1];
  }

  data(s: string) {
    this.currentData.push(s);
  }

  endData(kind: Txt["kind"] = "text") {
    if (!this.currentData.length) return;
    let s = this.currentData.join("");
    this.currentData = [];
    if (!this.preserveStack.length && [...s].every((c) => ASCII_SPACES.includes(c))) {
      s = s.includes("\n") ? "\n" : " ";
    }
    const parent = this.current;
    parent.children.push({ kind, text: s, parent, idx: parent.children.length });
  }

  startTag(name: string, attrs: [string, string | null][], handleEmpty = true) {
    this.endData();
    const map = new Map<string, string>();
    for (const [k, v] of attrs) map.set(k, v ?? "");
    const parent = this.current;
    const el: El = { kind: "el", name, attrs: map, children: [], parent, idx: parent.children.length };
    parent.children.push(el);
    this.stack.push(el);
    this.open.set(name, (this.open.get(name) ?? 0) + 1);
    if (PRESERVE_WHITESPACE.has(name)) this.preserveStack.push(el);
    if (EMPTY_ELEMENTS.has(name) && handleEmpty) {
      this.endTag(name, false);
      this.alreadyClosed.push(name);
    }
  }

  endTag(name: string, checkAlreadyClosed = true) {
    if (checkAlreadyClosed) {
      const i = this.alreadyClosed.indexOf(name);
      if (i >= 0) {
        this.alreadyClosed.splice(i, 1);
        return;
      }
    }
    this.endData();
    this.popToTag(name);
  }

  private pop(): El {
    const el = this.stack.pop()!;
    this.open.set(el.name, (this.open.get(el.name) ?? 1) - 1);
    if (this.preserveStack.length && this.preserveStack[this.preserveStack.length - 1] === el) {
      this.preserveStack.pop();
    }
    return el;
  }

  private popToTag(name: string) {
    for (let i = this.stack.length - 1; i > 0; i--) {
      if (!this.open.get(name)) break;
      const t = this.stack[i];
      if (t.name === name) {
        this.pop();
        break;
      }
      this.pop();
    }
  }

  finish(): El {
    this.endData();
    while (this.stack.length > 1) this.pop();
    return this.root;
  }
}

function parseAttrs(tagText: string, from: number, to: number): [[string, string | null][], number] {
  const attrs: [string, string | null][] = [];
  let k = from;
  while (k < to) {
    const m = sticky(ATTR_FIND, tagText, k);
    if (!m) break;
    k += m[0].length;
    const name = m[1].toLowerCase();
    let value: string | null = m[3] ?? null;
    if (value !== null) {
      if (value[0] === "'" && value.endsWith("'") || value[0] === '"' && value.endsWith('"')) {
        value = value.slice(1, -1);
      }
      value = decodeHTML(value);
    }
    attrs.push([name, value]);
  }
  return [attrs, k];
}

/** Parse HTML the way BeautifulSoup's html.parser builder does. */
export function parseHtml(html: string): El {
  const b = new Builder();
  const n = html.length;
  let i = 0;
  let cdata: string | null = null;

  const flushIncomplete = () => {
    // End of input inside an unfinished construct: html.parser emits the text up to the next '>'.
    let k = html.indexOf(">", i + 1);
    if (k < 0) {
      k = html.indexOf("<", i + 1);
      if (k < 0) k = i + 1;
    } else k += 1;
    b.data(html.slice(i, k));
    i = k;
  };

  while (i < n) {
    if (cdata) {
      const re = new RegExp(`</${cdata}(?=[\\t\\n\\r\\f />])`, "iy");
      let j = i;
      let found = -1;
      while (j < n) {
        const lt = html.indexOf("</", j);
        if (lt < 0) break;
        re.lastIndex = lt;
        if (re.test(html)) {
          found = lt;
          break;
        }
        j = lt + 2;
      }
      if (found < 0) {
        b.data(html.slice(i));
        i = n;
        break;
      }
      if (found > i) b.data(html.slice(i, found));
      i = found;
      const gt = html.indexOf(">", i + 1);
      if (gt < 0) {
        b.data(html.slice(i));
        i = n;
        break;
      }
      b.endTag(cdata);
      cdata = null;
      i = gt + 1;
      continue;
    }

    const nextSpecial = html.slice(i).search(/[&<]/);
    const j = nextSpecial < 0 ? n : i + nextSpecial;
    if (j > i) b.data(html.slice(i, j));
    i = j;
    if (i >= n) break;

    if (html[i] === "<") {
      if (/[a-zA-Z]/.test(html[i + 1] ?? "")) {
        // start tag
        const m = sticky(START_TAG_END, html, i);
        let end = -1;
        if (m) {
          const jj = i + m[0].length;
          const next = html[jj] ?? "";
          if (next === ">") end = jj + 1;
          else if (next === "/") end = html.startsWith("/>", jj) ? jj + 2 : -1;
          else if (next === "" || /[a-zA-Z=/]/.test(next)) end = -1;
          else end = jj > i ? jj : i + 1;
        }
        if (end < 0) {
          flushIncomplete();
          continue;
        }
        const tagm = sticky(TAG_FIND, html, i + 1)!;
        const name = tagm[1].toLowerCase();
        const [attrs, attrsEnd] = parseAttrs(html, i + 1 + tagm[0].length, end);
        const rest = html.slice(attrsEnd, end).trim();
        // Anything after the attributes other than ">" or "/>" is junk html.parser emits as text.
        if (rest !== ">" && rest !== "/>") {
          b.data(html.slice(i, end));
        } else if (rest === "/>") {
          b.startTag(name, attrs, false);
          b.endTag(name);
        } else {
          b.startTag(name, attrs);
          if (CDATA_ELEMENTS.has(name)) cdata = name;
        }
        i = end;
      } else if (html.startsWith("</", i)) {
        const gt = html.indexOf(">", i + 1);
        if (gt < 0) {
          flushIncomplete();
          continue;
        }
        const gtpos = gt + 1;
        const m = sticky(END_TAG_FIND, html, i);
        if (m) {
          b.endTag(m[1].toLowerCase());
          i = gtpos;
        } else {
          const nm = sticky(TAG_FIND, html, i + 2);
          if (!nm) {
            if (html.startsWith("</>", i)) i += 3;
            else {
              // bogus comment
              const pos = html.indexOf(">", i + 2);
              b.endData();
              b.data(html.slice(i + 2, pos));
              b.endData("comment");
              i = pos + 1;
            }
          } else {
            const gt2 = html.indexOf(">", i + 2 + nm[0].length);
            b.endTag(nm[1].toLowerCase());
            i = gt2 + 1;
          }
        }
      } else if (html.startsWith("<!--", i)) {
        const close = html.indexOf("-->", i + 4);
        if (close < 0) {
          flushIncomplete();
          continue;
        }
        b.endData();
        b.data(html.slice(i + 4, close));
        b.endData("comment");
        i = close + 3;
      } else if (html.startsWith("<?", i)) {
        const gt = html.indexOf(">", i + 2);
        if (gt < 0) {
          flushIncomplete();
          continue;
        }
        b.endData();
        b.data(html.slice(i + 2, gt));
        b.endData("text");
        i = gt + 1;
      } else if (html.startsWith("<![", i)) {
        const close = html.indexOf("]>", i + 3);
        if (close < 0) {
          flushIncomplete();
          continue;
        }
        const body = html.slice(i + 3, close);
        b.endData();
        b.data(body.toUpperCase().startsWith("CDATA[") ? body.slice(6).replace(/\]$/, "") : body);
        b.endData("text");
        i = close + 2;
      } else if (html.slice(i, i + 9).toLowerCase() === "<!doctype") {
        const gt = html.indexOf(">", i + 9);
        if (gt < 0) {
          flushIncomplete();
          continue;
        }
        b.endData();
        b.data(html.slice(i + 2 + "DOCTYPE ".length, gt));
        b.endData("doctype");
        i = gt + 1;
      } else if (html.startsWith("<!", i)) {
        const gt = html.indexOf(">", i + 2);
        if (gt < 0) {
          flushIncomplete();
          continue;
        }
        b.endData();
        b.data(html.slice(i + 2, gt));
        b.endData("comment");
        i = gt + 1;
      } else {
        b.data("<");
        i += 1;
      }
    } else {
      // "&"
      let m = sticky(CHARREF, html, i);
      if (m) {
        b.data(charref(m[0].slice(2, -1)));
        i += m[0].endsWith(";") ? m[0].length : m[0].length - 1;
        continue;
      }
      if (html.startsWith("&#", i)) {
        // No valid numeric reference. With a ";" later on, html.parser consumes "&#" as text and
        // bs4's close() pass carries on after it; without one, the rest of the input is text.
        if (html.indexOf(";", i) >= 0) {
          b.data("&#");
          i += 2;
          continue;
        }
        break;
      }
      m = sticky(ENTITYREF, html, i);
      if (m) {
        b.data(entityref(m[1]));
        i += m[0].endsWith(";") ? m[0].length : m[0].length - 1;
        continue;
      }
      if (sticky(INCOMPLETE, html, i)) break;
      if (i + 1 < n) {
        b.data("&");
        i += 1;
      } else break;
    }
  }
  if (i < n) b.data(html.slice(i));
  return b.finish();
}
