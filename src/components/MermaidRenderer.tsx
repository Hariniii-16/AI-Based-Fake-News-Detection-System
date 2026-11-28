import { useEffect, useId, useState } from 'react';
import mermaid from 'mermaid';

mermaid.initialize({
  startOnLoad: false,
  theme: 'neutral',
  securityLevel: 'strict',
  fontFamily: 'Plus Jakarta Sans, sans-serif',
  flowchart: {
    htmlLabels: false,
    curve: 'basis',
  },
});

interface MermaidRendererProps {
  code: string;
  title: string;
}

export default function MermaidRenderer({ code, title }: MermaidRendererProps) {
  const uniqueId = useId().replace(/:/g, '_');
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const [showSource, setShowSource] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setRenderError(null);

    mermaid
      .render(`mermaid_${uniqueId}`, code)
      .then(({ svg }) => {
        if (active) setSvgMarkup(svg);
      })
      .catch((err) => {
        if (active) {
          setRenderError(err instanceof Error ? err.message : 'Unable to render diagram.');
        }
      });

    return () => {
      active = false;
    };
  }, [code, uniqueId]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-slate-50/60">
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowSource((prev) => !prev)}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            {showSource ? 'View Diagram' : 'View Mermaid Source'}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? 'Copied' : 'Copy Syntax'}
          </button>
        </div>
      </div>

      {showSource ? (
        <pre className="p-6 text-xs font-mono text-slate-800 bg-slate-50 overflow-x-auto leading-relaxed">
          {code}
        </pre>
      ) : renderError ? (
        <div className="p-6 text-sm text-rose-700 bg-rose-50">
          Diagram rendering error: {renderError}
        </div>
      ) : !svgMarkup ? (
        <div className="p-12 text-center text-sm text-slate-500">Rendering diagram...</div>
      ) : (
        <div
          className="p-6 overflow-x-auto flex justify-center bg-white"
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
      )}
    </div>
  );
}
