import React from 'react';

export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; children: InlineToken[] }
  | { type: 'italic'; children: InlineToken[] }
  | { type: 'boldItalic'; children: InlineToken[] }
  | { type: 'strike'; children: InlineToken[] }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; url: string };

export type MarkdownBlock =
  | { type: 'heading'; level: number; tokens: InlineToken[] }
  | { type: 'paragraph'; tokens: InlineToken[] }
  | { type: 'bulletList'; items: { indent: number; tokens: InlineToken[] }[] }
  | { type: 'orderedList'; items: { num: string; tokens: InlineToken[] }[] }
  | { type: 'blockquote'; tokens: InlineToken[] }
  | { type: 'codeBlock'; content: string }
  | { type: 'hr' };

const INLINE_PATTERN =
  /(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\*[^*\n]+\*|(?<!\w)_[^_\n]+_(?!\w)|`[^`\n]+`|\[[^\]]+\]\((https?:\/\/[^\s)]+)\))/g;

export function parseInlineMarkdown(text: string): InlineToken[] {
  if (!text) return [];
  const tokens: InlineToken[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(INLINE_PATTERN)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, idx) });
    }
    const raw = match[0];
    if (raw.startsWith('***') && raw.endsWith('***')) {
      tokens.push({ type: 'boldItalic', children: parseInlineMarkdown(raw.slice(3, -3)) });
    } else if ((raw.startsWith('**') && raw.endsWith('**')) || (raw.startsWith('__') && raw.endsWith('__'))) {
      tokens.push({ type: 'bold', children: parseInlineMarkdown(raw.slice(2, -2)) });
    } else if (raw.startsWith('~~') && raw.endsWith('~~')) {
      tokens.push({ type: 'strike', children: parseInlineMarkdown(raw.slice(2, -2)) });
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push({ type: 'italic', children: parseInlineMarkdown(raw.slice(1, -1)) });
    } else if (raw.startsWith('_') && raw.endsWith('_')) {
      tokens.push({ type: 'italic', children: parseInlineMarkdown(raw.slice(1, -1)) });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ type: 'code', value: raw.slice(1, -1) });
    } else if (raw.startsWith('[') && match[2]) {
      const closeBracket = raw.indexOf('](');
      const label = closeBracket > 1 ? raw.slice(1, closeBracket) : match[2];
      tokens.push({ type: 'link', label, url: match[2] });
    } else {
      tokens.push({ type: 'text', value: raw });
    }
    lastIndex = idx + raw.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return tokens;
}

export function parseReleaseNotesMarkdown(markdown: string): MarkdownBlock[] {
  const normalized = (markdown || '')
    .replace(/\r\n/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'codeBlock', content: codeLines.join('\n') });
      continue;
    }

    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        tokens: parseInlineMarkdown(headingMatch[2].trim()),
      });
      i += 1;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({
        type: 'blockquote',
        tokens: parseInlineMarkdown(quoteLines.join(' ').trim()),
      });
      continue;
    }

    if (/^\s*[-*+]\s+/.test(rawLine)) {
      const items: { indent: number; tokens: InlineToken[] }[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)[-*+]\s+(.+)$/);
        if (!m) break;
        items.push({
          indent: Math.min(2, Math.floor(m[1].length / 2)),
          tokens: parseInlineMarkdown(m[2].trim()),
        });
        i += 1;
      }
      blocks.push({ type: 'bulletList', items });
      continue;
    }

    if (/^\s*\d+\.\s+/.test(rawLine)) {
      const items: { num: string; tokens: InlineToken[] }[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*(\d+)\.\s+(.+)$/);
        if (!m) break;
        items.push({
          num: m[1],
          tokens: parseInlineMarkdown(m[2].trim()),
        });
        i += 1;
      }
      blocks.push({ type: 'orderedList', items });
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      const curTrim = cur.trim();
      if (
        !curTrim ||
        curTrim.startsWith('```') ||
        curTrim.startsWith('>') ||
        /^([-*_])\1{2,}$/.test(curTrim) ||
        /^#{1,4}\s+/.test(curTrim) ||
        /^\s*[-*+]\s+/.test(cur) ||
        /^\s*\d+\.\s+/.test(cur)
      ) {
        break;
      }
      paraLines.push(curTrim);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({
        type: 'paragraph',
        tokens: parseInlineMarkdown(paraLines.join(' ')),
      });
    }
  }

  return blocks;
}

function renderInlineTokens(
  tokens: InlineToken[],
  onOpenLink?: (url: string) => void,
  keyPrefix = 't',
): React.ReactNode {
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (token.type) {
      case 'bold':
        return (
          <strong key={key} className="font-semibold text-gray-900 dark:text-white">
            {renderInlineTokens(token.children, onOpenLink, key)}
          </strong>
        );
      case 'italic':
        return (
          <em key={key} className="italic">
            {renderInlineTokens(token.children, onOpenLink, key)}
          </em>
        );
      case 'boldItalic':
        return (
          <strong key={key} className="font-semibold italic text-gray-900 dark:text-white">
            {renderInlineTokens(token.children, onOpenLink, key)}
          </strong>
        );
      case 'strike':
        return (
          <del key={key} className="line-through opacity-75">
            {renderInlineTokens(token.children, onOpenLink, key)}
          </del>
        );
      case 'code':
        return (
          <code
            key={key}
            className="px-1.5 py-0.5 rounded-md bg-black/[0.06] dark:bg-white/[0.1] font-mono text-[11.5px] text-gray-800 dark:text-gray-200"
          >
            {token.value}
          </code>
        );
      case 'link':
        return (
          <button
            key={key}
            type="button"
            onClick={() => onOpenLink?.(token.url)}
            className="inline font-medium text-[#007AFF] dark:text-[#4da2ff] underline underline-offset-2 hover:opacity-80 text-left"
          >
            {token.label}
          </button>
        );
      case 'text':
      default:
        return <React.Fragment key={key}>{token.value}</React.Fragment>;
    }
  });
}

interface ReleaseNotesMarkdownProps {
  markdown: string;
  onOpenLink?: (url: string) => void;
}

export default function ReleaseNotesMarkdown({ markdown, onOpenLink }: ReleaseNotesMarkdownProps) {
  const blocks = parseReleaseNotesMarkdown(markdown);
  if (blocks.length === 0) return null;

  return (
    <div className="space-y-2 text-[12.5px] text-gray-700 dark:text-gray-300 leading-relaxed font-sans select-text">
      {blocks.map((block, idx) => {
        const key = `b-${idx}`;
        switch (block.type) {
          case 'heading': {
            const spacing = idx > 0 ? 'pt-1.5' : '';
            const sizeClass =
              block.level <= 2
                ? 'text-[13px] font-bold text-gray-900 dark:text-white tracking-tight'
                : 'text-[12px] font-bold uppercase tracking-wide text-[#6e6e73] dark:text-[#aeaeb2]';
            return (
              <div key={key} className={`${spacing} ${sizeClass}`.trim()}>
                {renderInlineTokens(block.tokens, onOpenLink, key)}
              </div>
            );
          }
          case 'hr':
            return <hr key={key} className="border-t border-black/[0.08] dark:border-white/[0.1] my-2" />;
          case 'blockquote':
            return (
              <blockquote
                key={key}
                className="pl-2.5 border-l-2 border-[#007AFF]/60 text-[12px] text-gray-600 dark:text-gray-400 italic"
              >
                {renderInlineTokens(block.tokens, onOpenLink, key)}
              </blockquote>
            );
          case 'codeBlock':
            return (
              <pre
                key={key}
                className="p-2 rounded-xl bg-black/[0.05] dark:bg-white/[0.07] font-mono text-[11px] overflow-x-auto text-gray-800 dark:text-gray-200"
              >
                <code>{block.content}</code>
              </pre>
            );
          case 'bulletList':
            return (
              <ul key={key} className="space-y-1">
                {block.items.map((item, itemIdx) => (
                  <li
                    key={`${key}-i-${itemIdx}`}
                    className="flex items-start gap-2"
                    style={item.indent > 0 ? { paddingLeft: `${item.indent * 12}px` } : undefined}
                  >
                    <span className="mt-[6px] w-1.5 h-1.5 rounded-full bg-[#007AFF] dark:bg-[#4da2ff] shrink-0" />
                    <span className="min-w-0 flex-1">
                      {renderInlineTokens(item.tokens, onOpenLink, `${key}-i-${itemIdx}`)}
                    </span>
                  </li>
                ))}
              </ul>
            );
          case 'orderedList':
            return (
              <ol key={key} className="space-y-1">
                {block.items.map((item, itemIdx) => (
                  <li key={`${key}-o-${itemIdx}`} className="flex items-start gap-1.5">
                    <span className="font-semibold text-[#6e6e73] dark:text-[#aeaeb2] shrink-0 min-w-[16px]">
                      {item.num}.
                    </span>
                    <span className="min-w-0 flex-1">
                      {renderInlineTokens(item.tokens, onOpenLink, `${key}-o-${itemIdx}`)}
                    </span>
                  </li>
                ))}
              </ol>
            );
          case 'paragraph':
          default:
            return (
              <p key={key}>{renderInlineTokens(block.tokens, onOpenLink, key)}</p>
            );
        }
      })}
    </div>
  );
}
