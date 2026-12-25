// Safe HTML templates. Every interpolated value is escaped unless marked raw.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

class Raw {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}

/** Marks a string as already-safe HTML. */
export const raw = (s) => new Raw(String(s ?? ''));

function part(v) {
  if (v == null || v === false || v === true) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(part).join('');
  return esc(v);
}

/** html`<p>${text}</p>`: every interpolated value is escaped unless it is raw() or another html``. */
export function html(strings, ...vals) {
  let out = '';
  for (let i = 0; i < strings.length; i++) {
    out += strings[i];
    if (i < vals.length) out += part(vals[i]);
  }
  return new Raw(out);
}

/**
 * Content strings may use **bold**, *emphasis* and blank lines between
 * paragraphs. Everything else is escaped.
 */
export function inline(text) {
  return raw(
    esc(text)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s(])\*(?!\s)(.+?)(?<!\s)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>')
  );
}

export function prose(text) {
  return raw(
    String(text ?? '')
      .split(/\n{2,}/)
      .filter((p) => p.trim())
      .map((p) => `<p>${inline(p.trim())}</p>`)
      .join('')
  );
}
