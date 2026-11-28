import { useEffect, useState } from 'react';
import { Loader2, Play, Plus, ShieldCheck } from 'lucide-react';
import type { Station } from '../types/railway';

interface AdminConsoleViewProps {
  adminToken: string | null;
  onAdminLogin: (token: string) => void;
  onAdminLogout: () => void;
}

export default function AdminConsoleView({
  adminToken,
  onAdminLogin,
  onAdminLogout,
}: AdminConsoleViewProps) {
  const [adminStatus, setAdminStatus] = useState<{
    envConfigured: boolean;
    claimed: boolean;
    needsBootstrap: boolean;
  } | null>(null);

  const [passcode, setPasscode] = useState('');
  const [employeeCode, setEmployeeCode] = useState('ADM-001');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [overview, setOverview] = useState<{
    counts: Record<string, number>;
    trains: Array<Record<string, unknown>>;
    schedules: Array<Record<string, unknown>>;
    recentPnrs: Array<Record<string, unknown>>;
    waitingQueue: Array<Record<string, unknown>>;
  } | null>(null);
  const [stations, setStations] = useState<Station[]>([]);

  // New train form
  const [trainNumber, setTrainNumber] = useState('');
  const [trainName, setTrainName] = useState('');
  const [sourceCode, setSourceCode] = useState('NDLS');
  const [destCode, setDestCode] = useState('BPL');
  const [travelClass, setTravelClass] = useState<'3A' | '2A' | '1A' | 'SL' | 'CC'>('3A');
  const [seatCount, setSeatCount] = useState(16);
  const [distanceKm, setDistanceKm] = useState(702);
  const [trainMsg, setTrainMsg] = useState<string | null>(null);

  // Concurrency Stress Test
  const [concurrentRequests, setConcurrentRequests] = useState(12);
  const [availableCapacity, setAvailableCapacity] = useState(6);
  const [stressRunning, setStressRunning] = useState(false);
  const [stressResult, setStressResult] = useState<{
    concurrentRequests: number;
    availableCapacity: number;
    confirmedCount: number;
    waitlistedCount: number;
    duplicateSeatAssignments: number;
    totalElapsedMs: number;
    avgTransactionMs: number;
    dpPackingBenchmark: {
      maxPassengers: number;
      selectedGroupIndices: number[];
      executionMs: number;
    };
  } | null>(null);

  const checkAdminStatus = async () => {
    try {
      const res = await fetch('/api/admin/status');
      if (res.ok) setAdminStatus(await res.json());
    } catch {
      // Ignore
    }
  };

  const fetchOverview = async (token = adminToken) => {
    if (!token) return;
    try {
      const [ovRes, stRes] = await Promise.all([
        fetch('/api/admin/overview', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/stations'),
      ]);
      if (ovRes.ok) setOverview(await ovRes.json());
      if (stRes.ok) {
        const sd = await stRes.json();
        setStations(sd.stations ?? []);
      }
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    checkAdminStatus();
  }, []);

  useEffect(() => {
    if (adminToken) fetchOverview(adminToken);
  }, [adminToken]);

  const handleBootstrapOrLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const endpoint = adminStatus?.needsBootstrap ? '/api/admin/bootstrap' : '/api/admin/login';
      const body = adminStatus?.needsBootstrap ? { passcode, employeeCode } : { passcode };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Admin authentication failed.');
      onAdminLogin(data.token);
      setPasscode('');
      await checkAdminStatus();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAddTrain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setTrainMsg(null);
    try {
      const res = await fetch('/api/admin/trains', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          trainNumber,
          trainName,
          sourceCode,
          destCode,
          travelClass,
          seatCount,
          distanceKm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add train.');
      setTrainMsg(`Added Train #${data.trainNumber} (${data.trainName}) with 14-day schedules.`);
      setTrainNumber('');
      setTrainName('');
      await fetchOverview();
    } catch (err) {
      setTrainMsg(err instanceof Error ? err.message : 'Failed to create train.');
    }
  };

  const handleUpdateScheduleStatus = async (scheduleId: string, status: string) => {
    if (!adminToken) return;
    await fetch(`/api/admin/schedules/${scheduleId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status, dynamicMultiplier: status === 'DELAYED' ? 1.0 : 1.0 }),
    });
    await fetchOverview();
  };

  const handleRunStressTest = async () => {
    if (!adminToken) return;
    setStressRunning(true);
    try {
      const res = await fetch('/api/admin/concurrency-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ concurrentRequests, availableCapacity }),
      });
      const data = await res.json();
      if (res.ok) setStressResult(data);
    } finally {
      setStressRunning(false);
    }
  };

  if (!adminToken) {
    return (
      <div className="max-w-lg mx-auto py-8">
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="flex items-center gap-2 text-blue-700">
            <ShieldCheck className="w-5 h-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              Role-Based Operations Access
            </span>
          </div>

          <div>
            <h1 className="text-2xl font-semibold text-slate-900">
              {adminStatus?.needsBootstrap
                ? 'First-Run Administrator Setup'
                : 'Railway Admin Console Sign In'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              {adminStatus?.needsBootstrap
                ? 'Set an initial administrator passcode (hashed with scrypt on the server) to claim operational access and run live fleet & concurrency benchmarks.'
                : 'Enter your administrator passcode to manage simulated trains, schedules, waiting lists, and concurrency stress tests.'}
            </p>
          </div>

          <form onSubmit={handleBootstrapOrLogin} className="space-y-4">
            {adminStatus?.needsBootstrap && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Employee Code
                </label>
                <input
                  type="text"
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {adminStatus?.needsBootstrap ? 'Choose Admin Passcode' : 'Administrator Passcode'}
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            {authError && (
              <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2"
            >
              {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              {adminStatus?.needsBootstrap ? 'Claim Admin Access' : 'Sign In to Admin Console'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase mb-1">
            Railway Operations &amp; Performance Telemetry
          </p>
          <h1 className="text-3xl font-semibold text-slate-900 tracking-tight">
            Admin Fleet Control &amp; Concurrency Lab
          </h1>
        </div>
        <button
          type="button"
          onClick={onAdminLogout}
          className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
        >
          Lock Admin Session
        </button>
      </section>

      {/* Live Database Row Counts */}
      {overview && (
        <section className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-4">
          {[
            { label: 'Stations', val: overview.counts.stations },
            { label: 'Trains', val: overview.counts.trains },
            { label: 'Schedules', val: overview.counts.schedules },
            { label: 'Total Seats', val: overview.counts.seats },
            { label: 'PNR Records', val: overview.counts.pnrRecords },
            { label: 'CNF Seats', val: overview.counts.confirmedSeats },
            { label: 'Waiting List', val: overview.counts.waitingList },
            { label: 'Cancellations', val: overview.counts.cancellations },
          ].map((stat) => (
            <div key={stat.label} className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">{stat.label}</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {stat.val}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Live Concurrency & DP Packing Stress Test */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Live Concurrency &amp; Double-Booking Audit Runner
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Fires N simultaneous transactional booking requests against K open seats inside SQLite
              WAL and verifies zero duplicate seat assignments (measured live, never fabricated).
            </p>
          </div>
          <button
            type="button"
            disabled={stressRunning}
            onClick={handleRunStressTest}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 inline-flex items-center gap-1.5"
          >
            {stressRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            Run Parallel Benchmark
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Simultaneous Requests (N)
            </label>
            <input
              type="number"
              min={2}
              max={30}
              value={concurrentRequests}
              onChange={(e) => setConcurrentRequests(Number(e.target.value) || 12)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Open Test Seats (K)
            </label>
            <input
              type="number"
              min={1}
              max={20}
              value={availableCapacity}
              onChange={(e) => setAvailableCapacity(Number(e.target.value) || 6)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        {stressResult && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-4 border-t border-slate-100">
            <div>
              <div className="text-xs text-slate-500">Confirmed</div>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-700">
                {stressResult.confirmedCount}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Waitlisted</div>
              <div className="text-xl font-bold font-mono tabular-nums text-amber-700">
                {stressResult.waitlistedCount}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Double Bookings</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                {stressResult.duplicateSeatAssignments}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Total Elapsed</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                {stressResult.totalElapsedMs} ms
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Avg Transaction</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                {stressResult.avgTransactionMs} ms
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">DP Group Pack</div>
              <div className="text-xl font-bold font-mono tabular-nums text-blue-700">
                {stressResult.dpPackingBenchmark.maxPassengers}/{stressResult.availableCapacity}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Add Train + Schedule Controls */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleAddTrain}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900">Add Simulated Train &amp; Route</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Train Number (5 digits)</label>
              <input
                type="text"
                required
                value={trainNumber}
                onChange={(e) => setTrainNumber(e.target.value)}
                placeholder="12904"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Train Name</label>
              <input
                type="text"
                required
                value={trainName}
                onChange={(e) => setTrainName(e.target.value)}
                placeholder="Frontier Express Sim"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Source</label>
              <select
                value={sourceCode}
                onChange={(e) => setSourceCode(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              >
                {stations.map((s) => (
                  <option key={s.station_code} value={s.station_code}>
                    {s.station_code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Destination</label>
              <select
                value={destCode}
                onChange={(e) => setDestCode(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              >
                {stations.map((s) => (
                  <option key={s.station_code} value={s.station_code}>
                    {s.station_code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Coach Class</label>
              <select
                value={travelClass}
                onChange={(e) => setTravelClass(e.target.value as typeof travelClass)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              >
                <option value="3A">3A</option>
                <option value="2A">2A</option>
                <option value="1A">1A</option>
                <option value="SL">SL</option>
                <option value="CC">CC</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Seats / Distance (km)</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={4}
                  max={48}
                  value={seatCount}
                  onChange={(e) => setSeatCount(Number(e.target.value) || 16)}
                  className="w-1/2 px-2 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
                <input
                  type="number"
                  min={50}
                  max={4000}
                  value={distanceKm}
                  onChange={(e) => setDistanceKm(Number(e.target.value) || 500)}
                  className="w-1/2 px-2 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          </div>

          {trainMsg && <p className="text-xs text-blue-700 font-medium">{trainMsg}</p>}

          <button
            type="submit"
            className="w-full py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Create Train &amp; 14-Day Schedules
          </button>
        </form>

        {/* Active Fleet & Schedules */}
        {overview && (
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/60">
              <h2 className="text-base font-semibold text-slate-900">
                Upcoming Train Schedules &amp; Operational Status
              </h2>
            </div>
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 px-4 font-medium">Train</th>
                    <th className="py-2 px-4 font-medium">Date</th>
                    <th className="py-2 px-4 font-medium">Status</th>
                    <th className="py-2 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overview.schedules.map((sc) => (
                    <tr key={String(sc.schedule_id)}>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        #{String(sc.train_number)} {String(sc.train_name)}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">{String(sc.journey_date)}</td>
                      <td className="py-2.5 px-4 font-semibold">{String(sc.status)}</td>
                      <td className="py-2.5 px-4 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleUpdateScheduleStatus(String(sc.schedule_id), 'ON_TIME')}
                          className="text-emerald-700 hover:underline"
                        >
                          On Time
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateScheduleStatus(String(sc.schedule_id), 'DELAYED')}
                          className="text-amber-700 hover:underline"
                        >
                          Delay
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
