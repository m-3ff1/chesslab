import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { MiniBoard } from '@/board/MiniBoard';

/**
 * Notes are untrusted text. react-markdown never renders raw HTML (no
 * rehype-raw plugin is used), and every URL passes through `safeUrl`, which
 * allows only http(s), mailto and in-app hash links.
 * A fenced block with the language `fen` renders as a board diagram.
 */
export function safeUrl(url: string): string {
  const u = url.trim();
  if (u.startsWith('#/') || u.startsWith('#')) return u;
  try {
    const p = new URL(u);
    return p.protocol === 'https:' || p.protocol === 'http:' || p.protocol === 'mailto:' ? p.toString() : '';
  } catch {
    return '';
  }
}

const components: Components = {
  a: ({ href, children }) => {
    const safe = safeUrl(href ?? '');
    if (!safe) return <span>{children}</span>;
    const external = !safe.startsWith('#');
    return (
      <a href={safe} {...(external ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {})}>
        {children}
      </a>
    );
  },
  pre: ({ children, node }) => {
    const first = node?.children?.[0];
    const cls = first && 'properties' in first ? (first.properties as { className?: string[] }).className : undefined;
    if (cls?.includes('language-fen')) return <div className="my-3">{children}</div>;
    return <pre className="overflow-x-auto rounded-sm bg-surface-2 p-2 text-xs">{children}</pre>;
  },
  img: ({ alt }) => <span className="text-ink-3">[image: {alt ?? 'not displayed'}]</span>,
  code: ({ className, children }) => {
    if (className === 'language-fen') {
      const text = String(children).trim();
      const [fen, ...caption] = text.split('\n');
      return <MiniBoard fen={fen!} size={220} caption={caption.join(' ') || undefined} />;
    }
    return <code className={className}>{children}</code>;
  },
};

export function SafeMarkdown({ text }: { text: string }) {
  return (
    <div className="prose-note">
      <Markdown remarkPlugins={[remarkGfm]} components={components} urlTransform={safeUrl} skipHtml>
        {text}
      </Markdown>
    </div>
  );
}
