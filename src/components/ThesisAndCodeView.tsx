import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { THESIS_CHAPTERS, THESIS_FRONTMATTER } from '../data/thesisChapters';
import { PYTHON_MODULES, PYTHON_PROJECT_STRUCTURE } from '../data/pythonImplementation';

export function buildThesisMarkdown(): string {
  const parts: string[] = [
    `# ${THESIS_FRONTMATTER.title}`,
    `## ${THESIS_FRONTMATTER.subtitle}`,
    ``,
    `### Abstract`,
    THESIS_FRONTMATTER.abstract,
    ``,
    `### Problem Statement`,
    THESIS_FRONTMATTER.problemStatement,
    ``,
    `### Project Objectives`,
    ...THESIS_FRONTMATTER.objectives.map((o, i) => `${i + 1}. ${o}`),
    ``,
    `### Existing System vs. Proposed System`,
    THESIS_FRONTMATTER.existingVsProposed,
    ``,
    `### Research Gap`,
    THESIS_FRONTMATTER.researchGap,
    ``,
    `### Project Scope`,
    THESIS_FRONTMATTER.projectScope,
    ``,
  ];

  for (const ch of THESIS_CHAPTERS) {
    parts.push(`---`);
    parts.push(`## ${ch.label} – ${ch.title}`);
    parts.push(`*${ch.summary}*`);
    parts.push(``);
    for (const sec of ch.content) {
      parts.push(`### ${sec.heading}`);
      parts.push(sec.body);
      if (sec.example) {
        parts.push(``);
        parts.push(`**Practical Example:** ${sec.example}`);
      }
      if (sec.pseudocode) {
        parts.push(``);
        parts.push('```text');
        parts.push(sec.pseudocode);
        parts.push('```');
      }
      parts.push(``);
    }
  }

  return parts.join('\n');
}

export default function ThesisAndCodeView() {
  const [subMode, setSubMode] = useState<'thesis' | 'python'>('thesis');
  const [activeChapterId, setActiveChapterId] = useState<string>('frontmatter');
  const [activePyFile, setActivePyFile] = useState<string>(PYTHON_MODULES[1].filename);
  const [copiedFile, setCopiedFile] = useState<string | null>(null);

  const selectedPy =
    PYTHON_MODULES.find((m) => m.filename === activePyFile) ?? PYTHON_MODULES[0];

  const handleDownloadThesis = () => {
    const md = buildThesisMarkdown();
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'RailGrid_PG_Project_Documentation.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyCode = async (filename: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedFile(filename);
      setTimeout(() => setCopiedFile(null), 1800);
    } catch {
      // Ignore
    }
  };

  const handleDownloadPy = (filename: string, code: string) => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedChapter = THESIS_CHAPTERS.find((c) => c.id === activeChapterId);

  return (
    <div className="space-y-8">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-slate-200">
        <div className="max-w-3xl">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase mb-2">
            Postgraduate Documentation &amp; Python Flask Reference Codebase
          </p>
          <h1 className="text-3xl font-semibold text-slate-900 tracking-tight">
            11-Chapter Project Thesis &amp; Reference Implementation
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Read the complete postgraduate chapters—including Abstract, Problem Statement, Existing
            vs. Proposed System, Research Gap, Pseudocode, and Python Flask/SQLite modules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setSubMode('thesis')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subMode === 'thesis'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              11-Chapter PG Thesis
            </button>
            <button
              type="button"
              onClick={() => setSubMode('python')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subMode === 'python'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Python Reference Code
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadThesis}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Download Thesis (.md)
          </button>
        </div>
      </section>

      {subMode === 'thesis' ? (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-700">
              Table of Contents
            </div>
            <nav className="divide-y divide-slate-100">
              <button
                type="button"
                onClick={() => setActiveChapterId('frontmatter')}
                className={`w-full text-left px-5 py-3 text-xs transition-colors ${
                  activeChapterId === 'frontmatter'
                    ? 'bg-blue-50/80 text-blue-800 font-semibold'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                Abstract, Problem, Proposed System &amp; Scope
              </button>
              {THESIS_CHAPTERS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setActiveChapterId(ch.id)}
                  className={`w-full text-left px-5 py-3 text-xs transition-colors ${
                    activeChapterId === ch.id
                      ? 'bg-blue-50/80 text-blue-800 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="font-mono text-[11px] text-slate-400 mr-2">{ch.label}</span>
                  <span>{ch.title}</span>
                </button>
              ))}
            </nav>
          </aside>

          <article className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 sm:p-10 space-y-8">
            {activeChapterId === 'frontmatter' || !selectedChapter ? (
              <>
                <header className="pb-6 border-b border-slate-200 space-y-2">
                  <div className="text-xs font-medium uppercase tracking-widest text-slate-500">
                    Postgraduate Research Synopsis
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-display font-semibold text-slate-900">
                    {THESIS_FRONTMATTER.title}
                  </h2>
                  <p className="text-sm text-slate-600">{THESIS_FRONTMATTER.subtitle}</p>
                </header>

                <div className="space-y-6 max-w-prose">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 mb-2">Abstract</h3>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {THESIS_FRONTMATTER.abstract}
                    </p>
                  </div>
                  <div className="pt-5 border-t border-slate-100">
                    <h3 className="text-base font-semibold text-slate-900 mb-2">
                      Problem Statement
                    </h3>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {THESIS_FRONTMATTER.problemStatement}
                    </p>
                  </div>
                  <div className="pt-5 border-t border-slate-100">
                    <h3 className="text-base font-semibold text-slate-900 mb-2">Objectives</h3>
                    <ol className="space-y-2 text-sm text-slate-700 list-decimal list-inside leading-relaxed">
                      {THESIS_FRONTMATTER.objectives.map((obj, idx) => (
                        <li key={idx}>{obj}</li>
                      ))}
                    </ol>
                  </div>
                  <div className="pt-5 border-t border-slate-100">
                    <h3 className="text-base font-semibold text-slate-900 mb-2">
                      Existing System vs. Proposed System
                    </h3>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {THESIS_FRONTMATTER.existingVsProposed}
                    </p>
                  </div>
                  <div className="pt-5 border-t border-slate-100">
                    <h3 className="text-base font-semibold text-slate-900 mb-2">
                      Research Gap &amp; Project Scope
                    </h3>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {THESIS_FRONTMATTER.researchGap} {THESIS_FRONTMATTER.projectScope}
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <>
                <header className="pb-6 border-b border-slate-200 space-y-2">
                  <div className="text-xs font-medium uppercase tracking-widest text-blue-700">
                    {selectedChapter.label}
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-display font-semibold text-slate-900">
                    {selectedChapter.title}
                  </h2>
                  <p className="text-sm text-slate-600">{selectedChapter.summary}</p>
                </header>

                <div className="space-y-8 max-w-prose">
                  {selectedChapter.content.map((section) => (
                    <section key={section.heading} className="space-y-3">
                      <h3 className="text-lg font-semibold text-slate-900">{section.heading}</h3>
                      <p className="text-sm text-slate-700 leading-relaxed">{section.body}</p>
                      {section.example && (
                        <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 leading-relaxed">
                          <span className="font-semibold text-slate-900">Practical Example: </span>
                          {section.example}
                        </div>
                      )}
                      {section.pseudocode && (
                        <div className="border border-slate-200 rounded-lg overflow-hidden">
                          <div className="px-4 py-2 bg-slate-100 border-b border-slate-200 text-xs font-medium text-slate-700">
                            Algorithm Pseudocode
                          </div>
                          <pre className="p-4 text-xs font-mono text-slate-800 bg-slate-50 overflow-x-auto leading-relaxed">
                            {section.pseudocode}
                          </pre>
                        </div>
                      )}
                    </section>
                  ))}
                </div>
              </>
            )}
          </article>
        </section>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <aside className="lg:col-span-4 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-700">
                Python Project Directory
              </div>
              <pre className="p-4 text-xs font-mono text-slate-700 overflow-x-auto leading-relaxed bg-slate-50/40">
                {PYTHON_PROJECT_STRUCTURE}
              </pre>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-700">
                Source Modules
              </div>
              <div className="divide-y divide-slate-100">
                {PYTHON_MODULES.map((mod) => (
                  <button
                    key={mod.filename}
                    type="button"
                    onClick={() => setActivePyFile(mod.filename)}
                    className={`w-full text-left px-5 py-3 transition-colors ${
                      mod.filename === selectedPy.filename
                        ? 'bg-blue-50/80 text-blue-800'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="text-xs font-mono font-semibold">{mod.filename}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{mod.title}</div>
                  </button>
                ))}
              </div>
            </div>
          </aside>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-slate-50/70">
              <div>
                <h2 className="text-sm font-mono font-semibold text-slate-900">
                  {selectedPy.filename}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">{selectedPy.purpose}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyCode(selectedPy.filename, selectedPy.code)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5"
                >
                  {copiedFile === selectedPy.filename ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedFile === selectedPy.filename ? 'Copied' : 'Copy Code'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadPy(selectedPy.filename, selectedPy.code)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
              </div>
            </div>
            <pre className="p-6 text-xs font-mono text-slate-800 bg-slate-50 overflow-x-auto leading-relaxed">
              {selectedPy.code}
            </pre>
          </div>
        </section>
      )}
    </div>
  );
}
