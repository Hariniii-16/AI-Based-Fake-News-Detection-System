import { useState } from 'react';
import AdminConsoleView from './components/AdminConsoleView';
import AlgorithmsAndDiagramsView from './components/AlgorithmsAndDiagramsView';
import AuthModal from './components/AuthModal';
import BookAndPnrView from './components/BookAndPnrView';
import ThesisAndCodeView from './components/ThesisAndCodeView';
import type { AuthUser } from './types/railway';

type ActiveSection = 'book' | 'admin' | 'algorithms' | 'thesis';

const NAV_ITEMS: Array<{ id: ActiveSection; label: string }> = [
  { id: 'book', label: 'Book & PNR' },
  { id: 'admin', label: 'Admin Console' },
  { id: 'algorithms', label: 'Algorithms & Diagrams' },
  { id: 'thesis', label: 'Thesis & Code' },
];

export default function App() {
  const [activeSection, setActiveSection] = useState<ActiveSection>('book');
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveSection('book')}
            className="text-lg font-display font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            RailGrid
          </button>

          {/* Zone 2: 4 concise single-line navigation links */}
          <nav
            aria-label="Primary sections"
            className="flex items-center gap-6 overflow-x-auto"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`py-1.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-blue-700 text-slate-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            {authUser ? (
              <button
                type="button"
                onClick={() => {
                  setAuthToken(null);
                  setAuthUser(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                Sign Out ({authUser.fullName.split(' ')[0]})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-8 py-8">
        {activeSection === 'book' && (
          <BookAndPnrView authToken={authToken} authUser={authUser} />
        )}
        {activeSection === 'admin' && (
          <AdminConsoleView
            adminToken={adminToken}
            onAdminLogin={(tok) => setAdminToken(tok)}
            onAdminLogout={() => setAdminToken(null)}
          />
        )}
        {activeSection === 'algorithms' && <AlgorithmsAndDiagramsView />}
        {activeSection === 'thesis' && <ThesisAndCodeView />}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>RailGrid · Intelligent Railway Reservation and Management System</span>
          <span>Simulated railway dataset with ACID SQLite seat-lock transactions</span>
        </div>
      </footer>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(tok, usr) => {
          setAuthToken(tok);
          setAuthUser(usr);
        }}
      />
    </div>
  );
}
