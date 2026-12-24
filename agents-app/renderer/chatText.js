/* What Claude writes, as page elements: a small part of Markdown, built node by node and never read as HTML. Loaded by the windows and by the tests. */
/* global module */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatText = api;
})(typeof self !== 'undefined' ? self : this, () => {
  const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^`]*)$/;
  const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/;
  const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
  const QUOTE = /^ {0,3}> ?(.*)$/;
  const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
  const TABLE_RULE = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
  const PUNCT = /[!-/:-@[-`{-~]/;
  const WEB_LINK = /^https?:\/\/[^\s<>"'`\p{Cc}]+$/iu;
  const BARE_LINK = /https?:\/\/[^\s<>"'`\p{Cc}]+/iuy;
  const LINK_TAIL = /\(\s*(<[^<>\n]*>|[^\s()]*(?:\([^\s()]*\)[^\s()]*)*)(?:\s+"[^"\n]*")?\s*\)/y;
  const WORD_CHAR = /[\p{L}\p{N}]/u;
  const DEPTH_MAX = 3;
  const LABEL_MAX = 1000;

  const isWebLink = (href) => WEB_LINK.test(String(href || ''));

  const indentOf = (spaces) => spaces.replace(/\t/g, '  ').length;

  const isOrdered = (marker) => /\d/.test(marker);

  const cellsOf = (line) => {
    let s = line.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
    const cells = [];
    let cell = '';
    for (let i = 0; i < s.length; i += 1) {
      if (s[i] === '\\' && s[i + 1] === '|') {
        cell += '|';
        i += 1;
      } else if (s[i] === '|') {
        cells.push(cell.trim());
        cell = '';
      } else cell += s[i];
    }
    cells.push(cell.trim());
    return cells;
  };

  const alignOf = (cell) => {
    const s = cell.trim();
    if (s.startsWith(':') && s.endsWith(':')) return 'center';
    if (s.endsWith(':')) return 'right';
    return null;
  };

  const isTableStart = (line, next) => typeof next === 'string' && line.includes('|') && next.includes('|') && next.includes('-')
    && TABLE_RULE.test(next) && cellsOf(line).length === cellsOf(next).length;

  const isHeading = (line) => {
    const heading = HEADING.exec(line);
    return Boolean(heading && heading[2] && heading[2].trim());
  };

  const startsBlock = (line, next) => FENCE.test(line) || isHeading(line) || RULE.test(line) || QUOTE.test(line) || ITEM.test(line) || isTableStart(line, next);

  const collectFence = (lines, start) => {
    const open = FENCE.exec(lines[start]);
    const mark = open[1];
    const body = [];
    let i = start + 1;
    while (i < lines.length) {
      const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(lines[i]);
      if (close && close[1][0] === mark[0] && close[1].length >= mark.length) return { block: { type: 'code', text: body.join('\n') }, next: i + 1 };
      body.push(lines[i]);
      i += 1;
    }
    return { block: { type: 'code', text: body.join('\n') }, next: i };
  };

  const collectTable = (lines, start) => {
    const head = cellsOf(lines[start]);
    const aligns = cellsOf(lines[start + 1]).map(alignOf);
    const rows = [];
    let i = start + 2;
    while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
      const cells = cellsOf(lines[i]);
      rows.push(head.map((_, n) => cells[n] || ''));
      i += 1;
    }
    return { block: { type: 'table', head, aligns, rows }, next: i };
  };

  const collectList = (lines, start) => {
    const first = ITEM.exec(lines[start]);
    const ordered = isOrdered(first[2]);
    const items = [];
    let current = null;
    let i = start;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        let j = i + 1;
        while (j < lines.length && !lines[j].trim()) j += 1;
        const next = j < lines.length ? ITEM.exec(lines[j]) : null;
        if (next && !RULE.test(lines[j]) && (isOrdered(next[2]) === ordered || indentOf(next[1]) >= 2)) {
          i = j;
          continue;
        }
        if (current && j < lines.length && !next && /^[ \t]{2,}\S/.test(lines[j])) {
          current.lines.push('');
          i = j;
          continue;
        }
        break;
      }
      if (RULE.test(line)) break;
      const item = ITEM.exec(line);
      if (item) {
        const sub = indentOf(item[1]) >= 2;
        if (!sub && isOrdered(item[2]) !== ordered) break;
        current = { sub, lines: [item[3]], number: ordered && !sub ? parseInt(item[2], 10) : null };
        items.push(current);
        i += 1;
        continue;
      }
      if (current && (/^[ \t]+\S/.test(line) || !startsBlock(line, lines[i + 1]))) {
        current.lines.push(line.trim());
        i += 1;
        continue;
      }
      break;
    }
    const startAt = items.length && items[0].number !== null ? items[0].number : 1;
    return {
      block: { type: 'list', ordered, start: startAt, items: items.map((it) => ({ sub: it.sub, text: it.lines.join('\n').replace(/\n{2,}/g, '\n') })) },
      next: i,
    };
  };

  /* Lines in, blocks out: paragraphs, headings, lists one level deep, quotes, code, tables and rules. */
  const parse = (text, depth = 0) => {
    const lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        i += 1;
        continue;
      }
      let taken = null;
      const heading = HEADING.exec(line);
      const title = heading && heading[2] ? heading[2].replace(/[ \t]+#+[ \t]*$/, '').trim() : '';
      if (FENCE.test(line)) taken = collectFence(lines, i);
      else if (title) taken = { block: { type: 'heading', level: Math.min(heading[1].length, 3), text: title }, next: i + 1 };
      else if (RULE.test(line)) taken = { block: { type: 'rule' }, next: i + 1 };
      else if (isTableStart(line, lines[i + 1])) taken = collectTable(lines, i);
      else if (QUOTE.test(line) && depth < DEPTH_MAX) {
        const inner = [];
        let j = i;
        while (j < lines.length && QUOTE.test(lines[j])) {
          inner.push(QUOTE.exec(lines[j])[1]);
          j += 1;
        }
        taken = { block: { type: 'quote', blocks: parse(inner.join('\n'), depth + 1) }, next: j };
      } else if (ITEM.test(line)) taken = collectList(lines, i);
      if (!taken) {
        const para = [line.trim()];
        let j = i + 1;
        while (j < lines.length && lines[j].trim() && !startsBlock(lines[j], lines[j + 1])) {
          para.push(lines[j].trim());
          j += 1;
        }
        taken = { block: { type: 'paragraph', text: para.join('\n') }, next: j };
      }
      blocks.push(taken.block);
      i = taken.next;
    }
    return blocks;
  };

  const runAt = (text, at) => {
    let n = at;
    while (n < text.length && text[n] === text[at]) n += 1;
    return n - at;
  };

  const codeSpan = (text, at) => {
    const open = runAt(text, at);
    let j = at + open;
    while (j < text.length) {
      const next = text.indexOf('`', j);
      if (next < 0) return null;
      const close = runAt(text, next);
      if (close === open) {
        let inner = text.slice(at + open, next).replace(/\n/g, ' ');
        if (inner.length > 2 && inner.startsWith(' ') && inner.endsWith(' ')) inner = inner.slice(1, -1);
        return { text: inner, end: next + close };
      }
      j = next + close;
    }
    return null;
  };

  const linkAt = (text, at) => {
    let depth = 0;
    let j = at;
    const last = Math.min(text.length, at + LABEL_MAX);
    for (; j < last; j += 1) {
      if (text[j] === '\\') j += 1;
      else if (text[j] === '[') depth += 1;
      else if (text[j] === ']') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    if (depth !== 0 || j >= last) return null;
    LINK_TAIL.lastIndex = j + 1;
    const tail = LINK_TAIL.exec(text);
    if (!tail) return null;
    const raw = tail[1].startsWith('<') ? tail[1].slice(1, -1) : tail[1];
    return { label: text.slice(at + 1, j), href: raw.trim(), end: j + 1 + tail[0].length };
  };

  const bareLinkAt = (text, at) => {
    if (at > 0 && /[\w/@.:-]/.test(text[at - 1])) return null;
    BARE_LINK.lastIndex = at;
    const hit = BARE_LINK.exec(text);
    if (!hit) return null;
    let href = hit[0].replace(/[.,;:!?*_~'"]+$/, '');
    while (href.endsWith(')') && (href.match(/\(/g) || []).length < (href.match(/\)/g) || []).length) href = href.slice(0, -1).replace(/[.,;:!?*_~'"]+$/, '');
    return href.length > 'https://'.length ? { href, end: at + href.length } : null;
  };

  const findClose = (text, from, mark) => {
    const char = mark[0];
    let j = from;
    while (j < text.length) {
      const c = text[j];
      if (c === '\\') {
        j += 2;
        continue;
      }
      if (c === '`') {
        const span = codeSpan(text, j);
        j = span ? span.end : j + runAt(text, j);
        continue;
      }
      if (c !== char) {
        j += 1;
        continue;
      }
      const run = runAt(text, j);
      const before = text[j - 1];
      if (mark.length === 2 && run >= 2) {
        const at = j + run - 2;
        if (!/\s/.test(text[at - 1] === undefined ? ' ' : text[at - 1]) && at > from) {
          const after = text[at + 2];
          if (char !== '_' || !after || !WORD_CHAR.test(after)) return at;
        }
      } else if (mark.length === 1 && run === 1) {
        const after = text[j + 1];
        if (before !== undefined && !/\s/.test(before) && j > from && (char !== '_' || !after || !WORD_CHAR.test(after))) return j;
      } else if (mark.length === 1 && run >= 2 && char !== '~') {
        const inner = findClose(text, j + 2, char + char);
        if (inner >= 0) {
          j = inner + 2;
          continue;
        }
      }
      j += run;
    }
    return -1;
  };

  /* One paragraph's words: bold, italics, struck words, code, links and pictures; marks that don't pair stay as text. */
  const inline = (text, depth = 0, noLinks = false) => {
    const s = String(text == null ? '' : text);
    const out = [];
    const unclosed = {};
    let words = '';
    const flush = () => {
      if (words) out.push({ type: 'text', text: words });
      words = '';
    };
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '\n') {
        flush();
        out.push({ type: 'break' });
        i += 1;
        continue;
      }
      if (c === '\\' && i + 1 < s.length && PUNCT.test(s[i + 1])) {
        words += s[i + 1];
        i += 2;
        continue;
      }
      if (c === '`') {
        const span = codeSpan(s, i);
        if (span) {
          flush();
          out.push({ type: 'code', text: span.text });
          i = span.end;
        } else {
          const run = runAt(s, i);
          words += s.slice(i, i + run);
          i += run;
        }
        continue;
      }
      if (c === '!' && s[i + 1] === '[' && !noLinks) {
        const pic = linkAt(s, i + 1);
        if (pic) {
          flush();
          if (isWebLink(pic.href)) out.push({ type: 'picture', href: pic.href, alt: pic.label.trim() });
          else if (pic.label.trim()) out.push({ type: 'text', text: pic.label.trim() });
          i = pic.end;
          continue;
        }
      }
      if (c === '[' && !noLinks) {
        const link = linkAt(s, i);
        if (link && depth < DEPTH_MAX) {
          flush();
          const label = inline(link.label, depth + 1, true);
          if (isWebLink(link.href)) out.push({ type: 'link', href: link.href, children: label.length ? label : [{ type: 'text', text: link.href }] });
          else out.push(...label);
          i = link.end;
          continue;
        }
      }
      if ((c === 'h' || c === 'H') && !noLinks) {
        const bare = bareLinkAt(s, i);
        if (bare) {
          flush();
          out.push({ type: 'link', href: bare.href, children: [{ type: 'text', text: bare.href }] });
          i = bare.end;
          continue;
        }
      }
      if ((c === '*' || c === '_' || c === '~') && depth < DEPTH_MAX) {
        const run = runAt(s, i);
        let mark = null;
        if (c === '~') mark = run >= 2 ? '~~' : null;
        else mark = run >= 2 ? c + c : c;
        const open = mark ? i + mark.length : -1;
        const opens = mark && open < s.length && !/\s/.test(s[open]) && !(c === '_' && i > 0 && WORD_CHAR.test(s[i - 1]));
        let close = -1;
        if (opens && !(unclosed[mark] <= open)) {
          close = findClose(s, open, mark);
          if (close < 0) unclosed[mark] = Math.min(unclosed[mark] === undefined ? open : unclosed[mark], open);
        }
        if (close > open && s.slice(open, close).trim()) {
          flush();
          const type = { '~~': 'del', '**': 'strong', __: 'strong' }[mark] || 'em';
          out.push({ type, children: inline(s.slice(open, close), depth + 1, noLinks) });
          i = close + mark.length;
          continue;
        }
        words += s.slice(i, i + run);
        i += run;
        continue;
      }
      words += c;
      i += 1;
    }
    flush();
    return out;
  };

  const plainOf = (nodes) => nodes.map((node) => {
    if (node.type === 'text' || node.type === 'code') return node.text;
    if (node.type === 'break') return ' ';
    if (node.type === 'picture') return node.alt || node.href;
    return plainOf(node.children || []);
  }).join('');

  const blockWords = (block) => {
    if (block.type === 'paragraph' || block.type === 'heading') return plainOf(inline(block.text));
    if (block.type === 'code') return block.text;
    if (block.type === 'list') return block.items.map((item) => plainOf(inline(item.text))).join(' ');
    if (block.type === 'quote') return block.blocks.map(blockWords).join(' ');
    if (block.type === 'table') return [block.head, ...block.rows].map((row) => row.map((cell) => plainOf(inline(cell))).join(' ')).join(' ');
    return '';
  };

  /* The same words without any marks, on one line: for the short line under a face. */
  const plain = (text) => parse(text).map(blockWords).join(' ').replace(/\s+/g, ' ').trim();

  const make = (doc, tag, className, children = []) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    children.forEach((child) => { if (child) node.appendChild(child); });
    return node;
  };

  const inlineNodes = (doc, nodes, options) => nodes.map((node) => {
    if (node.type === 'text') return doc.createTextNode(node.text);
    if (node.type === 'break') return doc.createElement('br');
    if (node.type === 'code') return make(doc, 'code', 'md__code', [doc.createTextNode(node.text)]);
    if (node.type === 'strong') return make(doc, 'strong', '', inlineNodes(doc, node.children, options));
    if (node.type === 'em') return make(doc, 'em', '', inlineNodes(doc, node.children, options));
    if (node.type === 'del') return make(doc, 'del', '', inlineNodes(doc, node.children, options));
    const words = node.type === 'picture' ? [doc.createTextNode(options.picture(node.alt || node.href))] : inlineNodes(doc, node.children, options);
    if (!options.onLink) return make(doc, 'span', node.type === 'picture' ? 'md__pic' : '', words);
    const link = make(doc, 'a', node.type === 'picture' ? 'md__link md__pic' : 'md__link', words);
    link.setAttribute('href', node.href);
    link.setAttribute('title', node.href);
    link.addEventListener('click', (event) => {
      event.preventDefault();
      options.onLink(node.href);
    });
    return link;
  });

  const blockNode = (doc, block, options) => {
    if (block.type === 'paragraph') return make(doc, 'p', 'md__p', inlineNodes(doc, inline(block.text), options));
    if (block.type === 'heading') return make(doc, 'p', `md__h md__h--${block.level}`, inlineNodes(doc, inline(block.text), options));
    if (block.type === 'rule') return make(doc, 'hr', 'md__rule');
    if (block.type === 'code') return make(doc, 'pre', 'md__pre', [make(doc, 'code', '', [doc.createTextNode(block.text)])]);
    if (block.type === 'quote') return make(doc, 'blockquote', 'md__quote', block.blocks.map((inner) => blockNode(doc, inner, options)));
    if (block.type === 'list') {
      const list = make(doc, block.ordered ? 'ol' : 'ul', 'md__list', block.items.map((item) => make(doc, 'li', item.sub ? 'md__item md__item--sub' : 'md__item', inlineNodes(doc, inline(item.text), options))));
      if (block.ordered && block.start !== 1) list.setAttribute('start', String(block.start));
      return list;
    }
    const cellClass = (n) => (block.aligns[n] ? `md__cell md__cell--${block.aligns[n]}` : 'md__cell');
    const head = make(doc, 'thead', '', [make(doc, 'tr', '', block.head.map((cell, n) => make(doc, 'th', cellClass(n), inlineNodes(doc, inline(cell), options))))]);
    const body = make(doc, 'tbody', '', block.rows.map((row) => make(doc, 'tr', '', row.map((cell, n) => make(doc, 'td', cellClass(n), inlineNodes(doc, inline(cell), options))))));
    return make(doc, 'div', 'md__table-wrap', [make(doc, 'table', 'md__table', [head, body])]);
  };

  /*
   * `onLink(href)` opens a web link; without it links are plain words. `picture(alt)` names a picture, which is
   * only ever shown as words or a link, so nothing is fetched.
   */
  const render = (doc, text, { onLink = null, picture = (alt) => alt } = {}) => {
    const box = make(doc, 'div', 'md');
    parse(text).forEach((block) => box.appendChild(blockNode(doc, block, { onLink, picture })));
    return box;
  };

  return { parse, inline, plain, render, isWebLink };
});
