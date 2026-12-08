import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/** Markdown для условий задач (GFM: таблицы, списки, `код`). */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: (p) => <p className="mb-3 last:mb-0" {...p} />,
          h2: (p) => (
            <h2
              className="mt-5 mb-2 text-base font-semibold text-slate-900 first:mt-0 dark:text-slate-100"
              {...p}
            />
          ),
          h3: (p) => (
            <h3
              className="mt-5 mb-2 font-semibold text-slate-900 first:mt-0 dark:text-slate-100"
              {...p}
            />
          ),
          blockquote: (p) => (
            <blockquote
              className="mb-3 border-l-4 border-slate-300 pl-3 text-slate-600 dark:border-slate-600 dark:text-slate-400"
              {...p}
            />
          ),
          ul: (p) => <ul className="mb-3 list-disc space-y-1 pl-5" {...p} />,
          ol: (p) => <ol className="mb-3 list-decimal space-y-1 pl-5" {...p} />,
          strong: (p) => (
            <strong className="font-semibold text-slate-900 dark:text-slate-100" {...p} />
          ),
          a: (p) => (
            <a
              className="text-indigo-600 underline dark:text-indigo-400"
              target="_blank"
              rel="noreferrer"
              {...p}
            />
          ),
          code: ({ className, children, ...p }) => (
            <code
              className={
                className
                  ? `block overflow-x-auto rounded-lg bg-slate-100 p-3 font-mono text-[13px] dark:bg-slate-800 ${className}`
                  : 'rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.88em] text-slate-800 dark:bg-slate-800 dark:text-slate-200'
              }
              {...p}
            >
              {children}
            </code>
          ),
          pre: (p) => <pre className="mb-3" {...p} />,
          table: (p) => (
            <div className="mb-3 overflow-x-auto">
              <table className="w-full border-collapse text-sm" {...p} />
            </div>
          ),
          th: (p) => (
            <th
              className="border-b border-slate-300 px-2 py-1 text-left font-semibold dark:border-slate-700"
              {...p}
            />
          ),
          td: (p) => (
            <td className="border-b border-slate-200 px-2 py-1 dark:border-slate-800" {...p} />
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
