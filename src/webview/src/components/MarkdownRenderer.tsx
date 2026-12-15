import React, { useMemo, useState } from 'react';
import { marked, type Token, type Tokens } from 'marked';
import hljs from 'highlight.js/lib/common';
import { Check, Copy, CornerDownLeft } from 'lucide-react';
import { postToExtension } from '../services/vscodeApi';

interface MarkdownRendererProps {
  content: string;
  allowInsert?: boolean;
}

function CodeBlock({
  code,
  lang,
  allowInsert,
}: {
  code: string;
  lang?: string;
  allowInsert?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const highlightedHtml = useMemo(() => {
    try {
      if (lang && hljs.getLanguage(lang)) {
        return hljs.highlight(code, { language: lang }).value;
      }
      return hljs.highlightAuto(code).value;
    } catch {
      return code
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }
  }, [code, lang]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      postToExtension({ type: 'editor/copyToClipboard', text: code });
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="my-2 overflow-hidden rounded-md border border-cs-border bg-[#0b1018] text-[#e2e8f0]">
      <div className="flex items-center justify-between border-b border-slate-800 bg-[#111824] px-2.5 py-1 text-[11px] text-slate-400">
        <span className="font-mono uppercase tracking-wide">
          {lang || 'code'}
        </span>
        <div className="flex items-center gap-1.5">
          {allowInsert && (
            <button
              type="button"
              onClick={() =>
                postToExtension({ type: 'assistant/insertCode', code })
              }
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-sky-300 hover:bg-slate-800"
              title="Insert code at cursor"
            >
              <CornerDownLeft className="h-3 w-3" />
              Insert
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800"
            title="Copy code"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                Copy
              </>
            )}
          </button>
        </div>
      </div>
      <pre className="m-0 overflow-x-auto p-2.5 font-mono text-[12px] leading-relaxed">
        <code
          className="hljs"
          dangerouslySetInnerHTML={{ __html: highlightedHtml }}
        />
      </pre>
    </div>
  );
}

function renderInlineTokens(tokens?: Token[]): React.ReactNode {
  if (!tokens) return null;
  return tokens.map((tok, i) => {
    switch (tok.type) {
      case 'text':
        return <React.Fragment key={i}>{tok.text}</React.Fragment>;
      case 'strong':
        return (
          <strong key={i} className="font-semibold">
            {renderInlineTokens((tok as Tokens.Strong).tokens)}
          </strong>
        );
      case 'em':
        return (
          <em key={i} className="italic">
            {renderInlineTokens((tok as Tokens.Em).tokens)}
          </em>
        );
      case 'codespan':
        return (
          <code
            key={i}
            className="rounded border border-cs-border bg-cs-surfaceAlt px-1 py-0.5 font-mono text-[11.5px]"
          >
            {(tok as Tokens.Codespan).text}
          </code>
        );
      case 'link': {
        const link = tok as Tokens.Link;
        const safeHref = /^https?:\/\//i.test(link.href) ? link.href : '#';
        return (
          <a
            key={i}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-sky-400/60 underline-offset-2 hover:text-sky-400"
          >
            {renderInlineTokens(link.tokens)}
          </a>
        );
      }
      case 'br':
        return <br key={i} />;
      case 'del':
        return (
          <del key={i}>
            {renderInlineTokens((tok as Tokens.Del).tokens)}
          </del>
        );
      default:
        return <React.Fragment key={i}>{tok.raw}</React.Fragment>;
    }
  });
}

function renderBlockToken(
  tok: Token,
  idx: number,
  allowInsert: boolean
): React.ReactNode {
  switch (tok.type) {
    case 'code': {
      const codeTok = tok as Tokens.Code;
      return (
        <CodeBlock
          key={idx}
          code={codeTok.text}
          lang={codeTok.lang}
          allowInsert={allowInsert}
        />
      );
    }
    case 'heading': {
      const h = tok as Tokens.Heading;
      const cls =
        h.depth === 1
          ? 'mt-3 mb-1.5 text-base font-bold'
          : h.depth === 2
            ? 'mt-2.5 mb-1 text-sm font-semibold'
            : 'mt-2 mb-1 text-[13px] font-semibold';
      return (
        <div key={idx} className={cls}>
          {renderInlineTokens(h.tokens)}
        </div>
      );
    }
    case 'paragraph': {
      const p = tok as Tokens.Paragraph;
      return (
        <p key={idx} className="my-1.5 whitespace-pre-wrap break-words">
          {renderInlineTokens(p.tokens)}
        </p>
      );
    }
    case 'list': {
      const list = tok as Tokens.List;
      const Tag = list.ordered ? 'ol' : 'ul';
      return (
        <Tag
          key={idx}
          className={`my-1.5 space-y-1 pl-4 ${
            list.ordered ? 'list-decimal' : 'list-disc'
          }`}
        >
          {list.items.map((item, j) => (
            <li key={j} className="break-words">
              {item.tokens.map((sub, k) =>
                sub.type === 'text' && 'tokens' in sub && sub.tokens
                  ? renderInlineTokens(sub.tokens)
                  : renderBlockToken(sub, k, allowInsert)
              )}
            </li>
          ))}
        </Tag>
      );
    }
    case 'blockquote': {
      const bq = tok as Tokens.Blockquote;
      return (
        <blockquote
          key={idx}
          className="my-2 border-l-2 border-sky-500/60 pl-3 text-cs-muted"
        >
          {bq.tokens.map((sub, k) => renderBlockToken(sub, k, allowInsert))}
        </blockquote>
      );
    }
    case 'hr':
      return <hr key={idx} className="my-2 border-cs-border" />;
    case 'space':
      return null;
    default:
      return (
        <p key={idx} className="my-1 whitespace-pre-wrap break-words">
          {tok.raw}
        </p>
      );
  }
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  allowInsert = true,
}) => {
  const tokens = useMemo(() => {
    try {
      return marked.lexer(content || '');
    } catch {
      return [];
    }
  }, [content]);

  return (
    <div className="codesphere-markdown text-[13px] leading-relaxed">
      {tokens.map((tok, idx) => renderBlockToken(tok, idx, allowInsert))}
    </div>
  );
};
