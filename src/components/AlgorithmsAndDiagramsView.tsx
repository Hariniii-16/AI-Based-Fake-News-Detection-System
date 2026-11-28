import { useState } from 'react';
import { MERMAID_DIAGRAMS, RAILWAY_SQL_SCHEMA } from '../data/mermaidDiagrams';
import {
  PROJECT_MODULES,
  RAILWAY_ALGORITHMS,
  RAILWAY_OPTIMIZATIONS,
  RAILWAY_TECH_STACK,
} from '../data/railwayResearchContent';
import MermaidRenderer from './MermaidRenderer';

export default function AlgorithmsAndDiagramsView() {
  const [selectedAlgoId, setSelectedAlgoId] = useState(RAILWAY_ALGORITHMS[0].id);
  const [selectedDiagramId, setSelectedDiagramId] = useState(MERMAID_DIAGRAMS[0].id);
  const [selectedModuleNum, setSelectedModuleNum] = useState(1);
  const [copiedSql, setCopiedSql] = useState(false);

  const activeAlgo =
    RAILWAY_ALGORITHMS.find((a) => a.id === selectedAlgoId) ?? RAILWAY_ALGORITHMS[0];
  const activeDiagram =
    MERMAID_DIAGRAMS.find((d) => d.id === selectedDiagramId) ?? MERMAID_DIAGRAMS[0];
  const activeModule =
    PROJECT_MODULES.find((m) => m.number === selectedModuleNum) ?? PROJECT_MODULES[0];

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(RAILWAY_SQL_SCHEMA);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-10">
      {/* Header */}
      <section className="pb-6 border-b border-slate-200 max-w-4xl">
        <p className="text-xs font-medium tracking-wide text-slate-500 uppercase mb-2">
          Algorithms, 9 System Diagrams, 13 Module Specifications &amp; 14-Table Database
        </p>
        <h1 className="text-3xl font-semibold text-slate-900 tracking-tight">
          Algorithmic Suitability, UML/DFD/ER Diagrams &amp; Schema
        </h1>
        <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
          Evaluates every scheduling and graph algorithm strictly by real-world railway suitability,
          renders all nine Mermaid architectural diagrams, and documents all thirteen modules with
          Input → Process → Output contracts.
        </p>
      </section>

      {/* 1. Algorithm Suitability & Complexity Comparison */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">
          1. Algorithmic Analysis &amp; Suitability Selection
        </h2>
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
                  <th className="py-3 px-5 font-medium">Algorithm</th>
                  <th className="py-3 px-4 font-medium">Assigned Subsystem</th>
                  <th className="py-3 px-4 font-medium">Time Complexity</th>
                  <th className="py-3 px-4 font-medium">Space Complexity</th>
                  <th className="py-3 px-5 font-medium">Suitability</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {RAILWAY_ALGORITHMS.map((algo) => (
                  <tr
                    key={algo.id}
                    onClick={() => setSelectedAlgoId(algo.id)}
                    className={`cursor-pointer transition-colors ${
                      algo.id === activeAlgo.id ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3 px-5 font-semibold text-slate-900 whitespace-nowrap">
                      {algo.name}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{algo.suitableDomain}</td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {algo.timeComplexity}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {algo.spaceComplexity}
                    </td>
                    <td className="py-3 px-5 whitespace-nowrap font-medium">
                      <span
                        className={
                          algo.suitabilityVerdict === 'Primary Production Choice'
                            ? 'text-emerald-700'
                            : algo.suitabilityVerdict === 'Specialized Use Case'
                            ? 'text-blue-700'
                            : 'text-amber-700'
                        }
                      >
                        {algo.suitabilityVerdict}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-6 border-t border-slate-200 bg-slate-50/40 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                {activeAlgo.suitabilityVerdict}
              </div>
              <h3 className="text-lg font-semibold text-slate-900">{activeAlgo.name}</h3>
              <p className="text-xs text-slate-700 leading-relaxed">{activeAlgo.workingPrinciple}</p>
              <p className="text-xs text-slate-600 pt-1">
                <span className="font-semibold text-slate-800">Optimization: </span>
                {activeAlgo.optimizationNote}
              </p>
            </div>
            <div className="lg:col-span-4 space-y-2">
              <div className="text-xs font-semibold text-emerald-800">Advantages</div>
              <ul className="space-y-1 text-xs text-slate-700 list-disc list-inside">
                {activeAlgo.advantages.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
            <div className="lg:col-span-3 space-y-2">
              <div className="text-xs font-semibold text-rose-800">Limitations</div>
              <ul className="space-y-1 text-xs text-slate-700 list-disc list-inside">
                {activeAlgo.disadvantages.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 2. All 9 Interactive Mermaid Diagrams */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">
          2. System Architecture, UML, DFD (0/1/2) &amp; ER Diagrams
        </h2>
        <div className="flex flex-wrap gap-2">
          {MERMAID_DIAGRAMS.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setSelectedDiagramId(d.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                d.id === activeDiagram.id
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {d.title}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-8">
            <MermaidRenderer code={activeDiagram.mermaidCode} title={activeDiagram.title} />
          </div>
          <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-blue-700">
              {activeDiagram.category}
            </div>
            <h3 className="text-base font-semibold text-slate-900">{activeDiagram.title}</h3>
            <p className="text-xs text-slate-600 leading-relaxed">{activeDiagram.description}</p>
            <div className="pt-3 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-800 mb-1.5">
                Actors, Modules &amp; Data Flow
              </div>
              <ul className="space-y-1.5 text-xs text-slate-600 list-disc list-inside leading-relaxed">
                {activeDiagram.actorsAndComponents.map((c, idx) => (
                  <li key={idx}>{c}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 3. All 13 Project Modules (Input -> Process -> Output) */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">
          3. All 13 Project Modules (Input → Process → Output &amp; Security)
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
              {PROJECT_MODULES.map((m) => (
                <button
                  key={m.number}
                  type="button"
                  onClick={() => setSelectedModuleNum(m.number)}
                  className={`w-full text-left px-4 py-3 text-xs transition-colors ${
                    m.number === activeModule.number
                      ? 'bg-blue-50/80 text-blue-800 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="font-mono text-slate-400 mr-2">
                    {String(m.number).padStart(2, '0')}
                  </span>
                  {m.name}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <div className="text-xs font-mono text-blue-700">
                Module {activeModule.number} of 13
              </div>
              <h3 className="text-xl font-semibold text-slate-900 mt-0.5">{activeModule.name}</h3>
              <p className="text-sm text-slate-600 mt-1">{activeModule.description}</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-slate-100 text-xs">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <div className="font-semibold text-slate-900">Input</div>
                <p className="text-slate-600 leading-relaxed">{activeModule.input}</p>
              </div>
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <div className="font-semibold text-slate-900">Processing</div>
                <p className="text-slate-600 leading-relaxed">{activeModule.process}</p>
              </div>
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <div className="font-semibold text-slate-900">Output</div>
                <p className="text-slate-600 leading-relaxed">{activeModule.output}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2">
              <div>
                <span className="font-semibold text-slate-800">Algorithm: </span>
                <span className="text-slate-600">{activeModule.algorithm}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-800">Tables: </span>
                <span className="font-mono text-slate-600">{activeModule.tables.join(', ')}</span>
              </div>
              <div className="sm:col-span-2">
                <span className="font-semibold text-slate-800">Security Control: </span>
                <span className="text-slate-600">{activeModule.security}</span>
              </div>
              <div className="sm:col-span-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="font-semibold text-slate-900">Practical Example: </span>
                <span className="text-slate-700">{activeModule.example}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. 14-Table SQL DDL + Optimization & Tech Stack */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-slate-50/60">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                14-Table Normalized SQL Schema (3NF + Indexes)
              </h2>
              <p className="text-xs text-slate-500">
                MySQL / PostgreSQL / SQLite compatible DDL with partial unique seat-lock index
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopySql}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              {copiedSql ? 'Copied SQL' : 'Copy SQL'}
            </button>
          </div>
          <pre className="p-6 text-xs font-mono text-slate-800 bg-slate-50 max-h-[460px] overflow-auto leading-relaxed">
            {RAILWAY_SQL_SCHEMA}
          </pre>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/60">
              <h2 className="text-base font-semibold text-slate-900">
                Optimization Techniques
              </h2>
            </div>
            <div className="divide-y divide-slate-100">
              {RAILWAY_OPTIMIZATIONS.map((o) => (
                <div key={o.area} className="p-4 space-y-1 text-xs">
                  <div className="font-semibold text-slate-900">{o.area}</div>
                  <div className="text-slate-600">{o.technique}</div>
                  <div className="text-blue-700 font-medium">{o.benefit}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/60">
              <h2 className="text-base font-semibold text-slate-900">Technology Stack</h2>
            </div>
            <div className="divide-y divide-slate-100">
              {RAILWAY_TECH_STACK.map((t) => (
                <div key={t.layer} className="p-4 space-y-1 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">{t.layer}</span>
                    <span className="font-mono font-semibold text-slate-900">{t.tech}</span>
                  </div>
                  <p className="text-slate-600">{t.reason}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
