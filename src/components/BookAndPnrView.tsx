import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  AuthUser,
  ClassAvailability,
  DijkstraRouteResult,
  DirectTrainResult,
  NotificationItem,
  PassengerInput,
  PnrDetailResponse,
  SeatMapItem,
  Station,
} from '../types/railway';

interface BookAndPnrViewProps {
  authToken: string | null;
  authUser: AuthUser | null;
}

function getDefaultTomorrow(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export default function BookAndPnrView({ authToken, authUser }: BookAndPnrViewProps) {
  const [subTab, setSubTab] = useState<'search' | 'pnr' | 'history'>('search');

  const [stations, setStations] = useState<Station[]>([]);
  const [sourceCode, setSourceCode] = useState('NDLS');
  const [destCode, setDestCode] = useState('HWH');
  const [journeyDate, setJourneyDate] = useState(getDefaultTomorrow());

  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [directTrains, setDirectTrains] = useState<DirectTrainResult[]>([]);
  const [shortestPath, setShortestPath] = useState<DijkstraRouteResult | null>(null);
  const [searchMs, setSearchMs] = useState<number | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  // Schedule & Seat Map inspection
  const [scheduleTrain, setScheduleTrain] = useState<string | null>(null);
  const [scheduleStops, setScheduleStops] = useState<
    Array<{
      stop_order: number;
      station_code: string;
      station_name: string;
      arrival_time: string;
      departure_time: string;
      distance_km: number;
      day_offset: number;
    }>
  >([]);

  const [seatGridMeta, setSeatGridMeta] = useState<{ trainNumber: string; travelClass: string } | null>(null);
  const [seatGrid, setSeatGrid] = useState<SeatMapItem[]>([]);

  // Checkout / Booking State
  const [selectedBooking, setSelectedBooking] = useState<{
    train: DirectTrainResult;
    cls: ClassAvailability;
  } | null>(null);
  const [passengers, setPassengers] = useState<PassengerInput[]>([
    { fullName: '', age: 62, gender: 'M', berthPreference: 'LB' },
  ]);
  const [lockData, setLockData] = useState<{
    lockToken: string;
    expiresAt: string;
    algorithmUsed: string;
    allocationMs: number;
    previewAllocations: Array<{
      passengerName: string;
      status: string;
      seatLabel: string;
      reason: string;
    }>;
  } | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'UPI_SIM' | 'CARD_TOKEN_SIM' | 'NETBANKING_SIM'>('UPI_SIM');
  const [maskedInstrument, setMaskedInstrument] = useState('passenger-sim@rail');
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [confirmedTicket, setConfirmedTicket] = useState<PnrDetailResponse | null>(null);

  // PNR Lookup & Cancellation
  const [pnrQuery, setPnrQuery] = useState('4829104752');
  const [pnrResult, setPnrResult] = useState<PnrDetailResponse | null>(null);
  const [pnrLoading, setPnrLoading] = useState(false);
  const [pnrError, setPnrError] = useState<string | null>(null);
  const [cancelBanner, setCancelBanner] = useState<string | null>(null);

  // History & Notifications
  const [historyRecords, setHistoryRecords] = useState<Array<Record<string, unknown>>>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  useEffect(() => {
    fetch('/api/stations')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.stations)) setStations(d.stations);
      })
      .catch(() => {});
  }, []);

  const loadHistoryAndAlerts = async () => {
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    try {
      const histRes = await fetch('/api/bookings/history', { headers });
      if (histRes.ok) {
        const d = await histRes.json();
        setHistoryRecords(Array.isArray(d.records) ? d.records : []);
      }
      if (authToken) {
        const meRes = await fetch('/api/auth/me', { headers });
        if (meRes.ok) {
          const me = await meRes.json();
          setNotifications(Array.isArray(me.notifications) ? me.notifications : []);
        }
      }
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    loadHistoryAndAlerts();
  }, [authToken]);

  const runSearch = async (src = sourceCode, dst = destCode, dt = journeyDate) => {
    setSearchError(null);
    setIsSearching(true);
    setSelectedBooking(null);
    setLockData(null);
    setConfirmedTicket(null);
    setScheduleTrain(null);
    setSeatGridMeta(null);

    try {
      const res = await fetch(
        `/api/trains/search?source=${encodeURIComponent(src)}&destination=${encodeURIComponent(
          dst
        )}&date=${encodeURIComponent(dt)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Search failed.');
      setDirectTrains(data.directTrains ?? []);
      setShortestPath(data.shortestGraphRoute ?? null);
      setSearchMs(data.searchMs ?? null);
      setHasSearched(true);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to search trains.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch();
  };

  const handleInspectSchedule = async (trainNumber: string) => {
    if (scheduleTrain === trainNumber) {
      setScheduleTrain(null);
      return;
    }
    try {
      const res = await fetch(`/api/trains/${trainNumber}/schedule`);
      const data = await res.json();
      if (res.ok) {
        setScheduleTrain(trainNumber);
        setScheduleStops(data.stops ?? []);
      }
    } catch {
      // Ignore
    }
  };

  const handleInspectSeats = async (trainNumber: string, travelClass: string) => {
    if (seatGridMeta?.trainNumber === trainNumber && seatGridMeta?.travelClass === travelClass) {
      setSeatGridMeta(null);
      return;
    }
    try {
      const res = await fetch(
        `/api/trains/${trainNumber}/seats?date=${encodeURIComponent(
          journeyDate
        )}&travelClass=${encodeURIComponent(travelClass)}`
      );
      const data = await res.json();
      if (res.ok) {
        setSeatGridMeta({ trainNumber, travelClass });
        setSeatGrid(data.seats ?? []);
      }
    } catch {
      // Ignore
    }
  };

  const handleStartBooking = (train: DirectTrainResult, cls: ClassAvailability) => {
    setSelectedBooking({ train, cls });
    setLockData(null);
    setBookingError(null);
    setConfirmedTicket(null);
  };

  const handleLockSeats = async () => {
    if (!selectedBooking) return;
    setBookingError(null);

    for (const p of passengers) {
      if (p.fullName.trim().length < 2) {
        setBookingError('Enter full name (at least 2 characters) for every passenger.');
        return;
      }
    }

    setBookingBusy(true);
    try {
      const res = await fetch('/api/bookings/lock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trainId: selectedBooking.train.train_id,
          scheduleId: selectedBooking.train.schedule_id,
          travelClass: selectedBooking.cls.travelClass,
          passengers,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to lock seats.');
      setLockData(data);
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Seat lock failed.');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleConfirmBooking = async () => {
    if (!selectedBooking) return;
    setBookingError(null);
    setBookingBusy(true);

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;

      const res = await fetch('/api/bookings/confirm', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          trainId: selectedBooking.train.train_id,
          scheduleId: selectedBooking.train.schedule_id,
          sourceStationId: selectedBooking.train.source_station_id,
          destinationStationId: selectedBooking.train.destination_station_id,
          journeyDate,
          travelClass: selectedBooking.cls.travelClass,
          passengers,
          paymentMethod,
          maskedInstrument,
          lockToken: lockData?.lockToken,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Booking confirmation failed.');

      // Fetch full PNR detail for e-ticket rendering
      const pnrRes = await fetch(`/api/pnr/${data.pnrNumber}`);
      if (pnrRes.ok) {
        const detail = (await pnrRes.json()) as PnrDetailResponse;
        setConfirmedTicket(detail);
        setPnrQuery(data.pnrNumber);
      }
      await loadHistoryAndAlerts();
      await runSearch();
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleLookupPnr = async (targetPnr = pnrQuery) => {
    setPnrError(null);
    setCancelBanner(null);
    setPnrLoading(true);
    try {
      const res = await fetch(`/api/pnr/${encodeURIComponent(targetPnr.trim())}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'PNR lookup failed.');
      setPnrResult(data);
    } catch (err) {
      setPnrResult(null);
      setPnrError(err instanceof Error ? err.message : 'PNR lookup failed.');
    } finally {
      setPnrLoading(false);
    }
  };

  const handleCancelPnr = async (targetPnr: string) => {
    setPnrError(null);
    setCancelBanner(null);
    setPnrLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch(`/api/pnr/${encodeURIComponent(targetPnr)}/cancel`, {
        method: 'POST',
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cancellation failed.');

      setCancelBanner(
        `PNR ${data.pnrNumber} cancelled. Fee: Rs. ${data.cancellationFee}, Refund: Rs. ${data.refundAmount} (${data.refundStatus}). Waiting-list promotions triggered: ${data.promotedWaitlistCount}.`
      );
      await handleLookupPnr(targetPnr);
      await loadHistoryAndAlerts();
    } catch (err) {
      setPnrError(err instanceof Error ? err.message : 'Cancellation failed.');
    } finally {
      setPnrLoading(false);
    }
  };

  const handleDownloadEticket = (ticket: PnrDetailResponse) => {
    const r = ticket.record;
    const lines = [
      `RAILGRID SIMULATED E-TICKET (ACADEMIC PROTOTYPE)`,
      `==================================================`,
      `PNR Number     : ${r.pnr_number}`,
      `Booking Status : ${r.booking_status}`,
      `Train          : ${r.train_number} - ${r.train_name}`,
      `Route          : ${r.source_code} (${r.departure_time}) -> ${r.dest_code} (${r.arrival_time})`,
      `Journey Date   : ${r.journey_date} | Class: ${r.travel_class} | Distance: ${r.distance_km} km`,
      `Total Fare     : Rs. ${r.total_fare}`,
      ticket.payment ? `Payment Ref    : ${ticket.payment.transaction_ref} (${ticket.payment.payment_method})` : '',
      ``,
      `PASSENGER MANIFEST`,
      `--------------------------------------------------`,
      ...ticket.passengers.map(
        (p, idx) =>
          `${idx + 1}. ${p.full_name} (${p.age}/${p.gender}) | Status: ${p.current_status}${
            p.coach_code ? ` | Seat: ${p.coach_code}-${p.seat_number} (${p.berth_type})` : ''
          }${p.waitlist_number ? ` | WL #${p.waitlist_number}` : ''}`
      ),
      ``,
      `Note: Generated by RailGrid simulated railway environment for PG research.`,
    ].filter(Boolean);

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `RailGrid_ETicket_${r.pnr_number}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      {/* Header + Sub-View Tabs */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-slate-200">
        <div className="max-w-3xl">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase mb-2">
            Simulated Transactional Railway Environment · Real SQLite Locking
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold text-slate-900 tracking-tight">
            Intelligent Train Reservation, Routing &amp; PNR Operations
          </h1>
          <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
            Search the simulated 12-station network, inspect live berth maps, lock seats atomically
            with Priority+Greedy allocation, verify Dijkstra multi-hop routes, or cancel a PNR to
            observe automatic FCFS waiting-list promotion.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0 self-start lg:self-auto">
          {[
            { id: 'search', label: 'Search & Book' },
            { id: 'pnr', label: 'PNR Status & Cancel' },
            { id: 'history', label: 'Booking History & Alerts' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSubTab(t.id as typeof subTab);
                if (t.id === 'pnr' && !pnrResult) handleLookupPnr(pnrQuery);
              }}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>

      {subTab === 'search' && (
        <div className="space-y-8">
          {/* Search Form */}
          <form
            onSubmit={handleSearchSubmit}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-4">
                <label htmlFor="src-station" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Source Station
                </label>
                <select
                  id="src-station"
                  value={sourceCode}
                  onChange={(e) => setSourceCode(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {stations.map((s) => (
                    <option key={s.station_code} value={s.station_code}>
                      {s.station_code} — {s.station_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-1 flex justify-center">
                <button
                  type="button"
                  aria-label="Swap source and destination"
                  onClick={() => {
                    const prev = sourceCode;
                    setSourceCode(destCode);
                    setDestCode(prev);
                  }}
                  className="p-2.5 border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                </button>
              </div>

              <div className="lg:col-span-4">
                <label htmlFor="dst-station" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Destination Station
                </label>
                <select
                  id="dst-station"
                  value={destCode}
                  onChange={(e) => setDestCode(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {stations.map((s) => (
                    <option key={s.station_code} value={s.station_code}>
                      {s.station_code} — {s.station_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3 flex gap-2">
                <div className="flex-1 min-w-0">
                  <label htmlFor="journey-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Journey Date
                  </label>
                  <input
                    id="journey-date"
                    type="date"
                    value={journeyDate}
                    onChange={(e) => setJourneyDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSearching}
                  className="self-end px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
                >
                  {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  Search
                </button>
              </div>
            </div>

            {/* Quick Corridor Loaders */}
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 text-xs">
              <span className="text-slate-500">Quick corridors:</span>
              {[
                { label: 'NDLS → HWH (Direct Rajdhani)', s: 'NDLS', d: 'HWH' },
                { label: 'NDLS → MMCT (Western Trunk)', s: 'NDLS', d: 'MMCT' },
                { label: 'NDLS → SC (Dijkstra 2-Hop Demo)', s: 'NDLS', d: 'SC' },
                { label: 'PRYJ → BPL (Intercity)', s: 'PRYJ', d: 'BPL' },
              ].map((c) => (
                <button
                  key={c.label}
                  type="button"
                  onClick={() => {
                    setSourceCode(c.s);
                    setDestCode(c.d);
                    runSearch(c.s, c.d, journeyDate);
                  }}
                  className="text-blue-700 hover:underline font-medium whitespace-nowrap"
                >
                  {c.label}
                </button>
              ))}
              {searchMs !== null && (
                <span className="ml-auto font-mono tabular-nums text-slate-500">
                  Query latency: {searchMs} ms
                </span>
              )}
            </div>

            {searchError && (
              <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
                {searchError}
              </div>
            )}
          </form>

          {/* Search Results */}
          {hasSearched && (
            <div className="space-y-6">
              {directTrains.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      No Single Direct Train Between {sourceCode} and {destCode}
                    </h2>
                    <p className="text-xs text-slate-600 mt-1">
                      Evaluated simulated network routes. Check Dijkstra shortest-path connecting
                      itinerary below.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {directTrains.map((train) => (
                    <div
                      key={train.train_id}
                      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                    >
                      <div className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono font-semibold text-slate-900">
                              #{train.train_number}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{train.train_type}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                train.schedule_status === 'ON_TIME'
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-amber-700 font-medium'
                              }
                            >
                              {train.schedule_status}
                            </span>
                          </div>
                          <h3 className="text-lg font-semibold text-slate-900">
                            {train.train_name}
                          </h3>
                        </div>

                        <div className="flex flex-wrap items-center gap-6 font-mono tabular-nums text-sm">
                          <div>
                            <div className="text-xs font-sans text-slate-500">{train.source_code}</div>
                            <div className="font-semibold text-slate-900">{train.departure_time}</div>
                          </div>
                          <div className="text-xs font-sans text-slate-400">
                            {train.distance_km} km{train.day_span > 0 ? ` · +${train.day_span}d` : ''}
                          </div>
                          <div>
                            <div className="text-xs font-sans text-slate-500">{train.dest_code}</div>
                            <div className="font-semibold text-slate-900">{train.arrival_time}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleInspectSchedule(train.train_number)}
                            className="px-3 py-1.5 text-xs font-sans font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap"
                          >
                            {scheduleTrain === train.train_number ? 'Hide Route' : 'Route Schedule'}
                          </button>
                        </div>
                      </div>

                      {/* Route Timetable Expansion */}
                      {scheduleTrain === train.train_number && (
                        <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 overflow-x-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="text-slate-500 border-b border-slate-200">
                                <th className="py-1.5 pr-4 font-medium">Stop</th>
                                <th className="py-1.5 pr-4 font-medium">Station</th>
                                <th className="py-1.5 pr-4 font-medium">Arrival</th>
                                <th className="py-1.5 pr-4 font-medium">Departure</th>
                                <th className="py-1.5 font-medium text-right">Distance</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/70">
                              {scheduleStops.map((st) => (
                                <tr key={st.stop_order}>
                                  <td className="py-1.5 pr-4 font-mono">{st.stop_order}</td>
                                  <td className="py-1.5 pr-4 font-medium text-slate-900">
                                    {st.station_code} · {st.station_name}
                                  </td>
                                  <td className="py-1.5 pr-4 font-mono tabular-nums">{st.arrival_time}</td>
                                  <td className="py-1.5 pr-4 font-mono tabular-nums">{st.departure_time}</td>
                                  <td className="py-1.5 text-right font-mono tabular-nums">
                                    {st.distance_km} km
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Class Cards */}
                      <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        {train.classes.map((cls) => (
                          <div
                            key={cls.travelClass}
                            className="p-4 border border-slate-200 rounded-lg flex flex-col justify-between gap-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-sm font-semibold text-slate-900">
                                  Class {cls.travelClass}
                                </div>
                                <div
                                  className={`text-xs font-medium mt-0.5 ${
                                    cls.availableSeats > 0 ? 'text-emerald-700' : 'text-amber-700'
                                  }`}
                                >
                                  {cls.availableSeats > 0
                                    ? `AVL ${cls.availableSeats} / ${cls.totalSeats}`
                                    : `WL ${cls.waitlistCount + 1} (Queue)`}
                                </div>
                              </div>
                              <div className="text-sm font-mono font-semibold tabular-nums text-slate-900">
                                Rs. {cls.perPassengerFare}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                              <button
                                type="button"
                                onClick={() => handleInspectSeats(train.train_number, cls.travelClass)}
                                className="flex-1 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 transition-colors"
                              >
                                Seat Map
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartBooking(train, cls)}
                                className="flex-1 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded hover:bg-blue-800 transition-colors"
                              >
                                Book
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Live Seat Map Drawer */}
                      {seatGridMeta?.trainNumber === train.train_number && (
                        <div className="px-6 pb-6 pt-2 border-t border-slate-100 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-800">
                              Live Berth Occupancy · Class {seatGridMeta.travelClass}
                            </span>
                            <span className="text-slate-500">
                              Green = Available · Amber = Locked Hold · Slate = Confirmed
                            </span>
                          </div>
                          <div className="grid grid-cols-4 sm:grid-cols-8 md:grid-cols-12 gap-2">
                            {seatGrid.map((s) => (
                              <div
                                key={s.seat_id}
                                className={`px-2 py-1.5 text-[11px] font-mono text-center rounded border ${
                                  s.occupancy_status === 'AVAILABLE'
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : s.occupancy_status === 'LOCKED'
                                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                                    : 'bg-slate-100 border-slate-200 text-slate-500'
                                }`}
                              >
                                <div className="font-semibold">
                                  {s.coach_code}-{s.seat_number}
                                </div>
                                <div className="text-[10px]">{s.berth_type}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Dijkstra Shortest-Path Connecting Route Insight */}
              {shortestPath && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Dijkstra Shortest-Path Graph Route ({shortestPath.pathStations.join(' → ')})
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      Total {shortestPath.totalDistanceKm} km · {shortestPath.hops} leg(s) ·{' '}
                      {shortestPath.executionMs} ms
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {shortestPath.segments.map((seg, i) => (
                      <div key={i} className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                        <div className="font-mono font-semibold text-slate-900">
                          {seg.fromCode} → {seg.toCode}
                        </div>
                        <div className="text-slate-600 mt-0.5">
                          Train #{seg.trainNumber} · {seg.distanceKm} km
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                          {seg.departureTime} → {seg.arrivalTime}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Reservation & Checkout Panel */}
          {selectedBooking && (
            <section className="bg-white border border-blue-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-blue-700">
                    Transactional Reservation &amp; Priority Seat Allocation
                  </div>
                  <h2 className="text-xl font-semibold text-slate-900 mt-0.5">
                    #{selectedBooking.train.train_number} {selectedBooking.train.train_name} · Class{' '}
                    {selectedBooking.cls.travelClass}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedBooking.train.source_code} → {selectedBooking.train.dest_code} ·{' '}
                    {journeyDate} · Rs. {selectedBooking.cls.perPassengerFare} per passenger
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedBooking(null)}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Close Checkout
                </button>
              </div>

              {!confirmedTicket ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  {/* Passenger Form */}
                  <div className="lg:col-span-7 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Passenger Details (1–6 Travelers)
                      </h3>
                      {passengers.length < 6 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPassengers((prev) => [
                              ...prev,
                              { fullName: '', age: 30, gender: 'F', berthPreference: 'NONE' },
                            ])
                          }
                          className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 inline-flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Passenger
                        </button>
                      )}
                    </div>

                    <div className="space-y-3">
                      {passengers.map((p, idx) => (
                        <div
                          key={idx}
                          className="p-4 bg-slate-50/60 border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                        >
                          <div className="sm:col-span-5">
                            <label className="block text-xs text-slate-600 mb-1">Full Name</label>
                            <input
                              type="text"
                              value={p.fullName}
                              onChange={(e) => {
                                const next = [...passengers];
                                next[idx] = { ...p, fullName: e.target.value };
                                setPassengers(next);
                              }}
                              placeholder="Passenger full name"
                              className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-xs text-slate-600 mb-1">Age</label>
                            <input
                              type="number"
                              min={1}
                              max={120}
                              value={p.age}
                              onChange={(e) => {
                                const next = [...passengers];
                                next[idx] = { ...p, age: Number(e.target.value) || 25 };
                                setPassengers(next);
                              }}
                              className="w-full px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-200 rounded-md"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-xs text-slate-600 mb-1">Gender</label>
                            <select
                              value={p.gender}
                              onChange={(e) => {
                                const next = [...passengers];
                                next[idx] = { ...p, gender: e.target.value as 'M' | 'F' | 'O' };
                                setPassengers(next);
                              }}
                              className="w-full px-2 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                            >
                              <option value="M">M</option>
                              <option value="F">F</option>
                              <option value="O">Other</option>
                            </select>
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-xs text-slate-600 mb-1">Preference</label>
                            <select
                              value={p.berthPreference}
                              onChange={(e) => {
                                const next = [...passengers];
                                next[idx] = {
                                  ...p,
                                  berthPreference: e.target.value as PassengerInput['berthPreference'],
                                };
                                setPassengers(next);
                              }}
                              className="w-full px-2 py-1.5 text-sm bg-white border border-slate-200 rounded-md"
                            >
                              <option value="NONE">Any</option>
                              <option value="LB">Lower (LB)</option>
                              <option value="MB">Middle (MB)</option>
                              <option value="UB">Upper (UB)</option>
                              <option value="SL">Side Low</option>
                              <option value="SU">Side Up</option>
                              <option value="WS">Window</option>
                            </select>
                          </div>
                          <div className="sm:col-span-1 flex justify-end">
                            {passengers.length > 1 && (
                              <button
                                type="button"
                                aria-label="Remove passenger"
                                onClick={() =>
                                  setPassengers((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="p-1.5 text-slate-400 hover:text-rose-700"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={bookingBusy}
                      onClick={handleLockSeats}
                      className="px-4 py-2 text-xs font-semibold text-slate-900 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 transition-colors inline-flex items-center gap-2"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      Lock Seats (120s Hold) &amp; Preview Allocation
                    </button>

                    {lockData && (
                      <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-lg space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-emerald-900">
                          <span>Seats Held Atomically · {lockData.algorithmUsed}</span>
                          <span className="font-mono">{lockData.allocationMs} ms</span>
                        </div>
                        <ul className="space-y-1 text-emerald-800">
                          {lockData.previewAllocations.map((a, i) => (
                            <li key={i}>
                              {a.passengerName}: <span className="font-mono font-semibold">{a.seatLabel}</span> —{' '}
                              {a.reason}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Simulated Tokenized Payment */}
                  <div className="lg:col-span-5 p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Simulated Payment Gateway (Tokenized Only)
                    </h3>

                    <div className="space-y-1.5 text-xs border-b border-slate-200 pb-3">
                      <div className="flex justify-between">
                        <span className="text-slate-600">
                          Base Fare ({passengers.length} × Rs. {selectedBooking.cls.fareBreakdown.basePerPassenger})
                        </span>
                        <span className="font-mono tabular-nums">
                          Rs. {selectedBooking.cls.fareBreakdown.basePerPassenger * passengers.length}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600">Reservation + GST (5%)</span>
                        <span className="font-mono tabular-nums">
                          Rs.{' '}
                          {(selectedBooking.cls.fareBreakdown.reservationCharge +
                            selectedBooking.cls.fareBreakdown.gst) *
                            passengers.length}
                        </span>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-semibold text-slate-900">
                        <span>Total Payable</span>
                        <span className="font-mono tabular-nums">
                          Rs. {selectedBooking.cls.perPassengerFare * passengers.length}
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Payment Method (Simulated)
                      </label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      >
                        <option value="UPI_SIM">Simulated UPI Handle</option>
                        <option value="CARD_TOKEN_SIM">Tokenized Card Reference (Masked Last-4)</option>
                        <option value="NETBANKING_SIM">Simulated NetBanking Reference</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Simulated Token / UPI Handle (Do not enter real card numbers)
                      </label>
                      <input
                        type="text"
                        value={maskedInstrument}
                        onChange={(e) => setMaskedInstrument(e.target.value)}
                        placeholder="rail-sim@upi or tok_4242"
                        className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                      />
                    </div>

                    {bookingError && (
                      <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
                        {bookingError}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={bookingBusy}
                      onClick={handleConfirmBooking}
                      className="w-full py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2"
                    >
                      {bookingBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                      Confirm Payment &amp; Generate PNR
                    </button>
                  </div>
                </div>
              ) : (
                /* Confirmed E-Ticket View */
                <div className="p-6 bg-emerald-50/60 border border-emerald-200 rounded-xl space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-2 text-emerald-800">
                      <CheckCircle2 className="w-5 h-5" />
                      <span className="text-lg font-bold">
                        PNR {confirmedTicket.record.pnr_number} · {confirmedTicket.record.booking_status}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownloadEticket(confirmedTicket)}
                      className="px-4 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download E-Ticket
                    </button>
                  </div>
                  <div className="overflow-x-auto bg-white border border-emerald-200 rounded-lg">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 px-4 font-medium">Passenger</th>
                          <th className="py-2 px-4 font-medium">Age / Gender</th>
                          <th className="py-2 px-4 font-medium">Status</th>
                          <th className="py-2 px-4 font-medium">Coach &amp; Berth</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {confirmedTicket.passengers.map((px) => (
                          <tr key={px.passenger_id}>
                            <td className="py-2.5 px-4 font-medium text-slate-900">{px.full_name}</td>
                            <td className="py-2.5 px-4 font-mono">
                              {px.age} / {px.gender}
                            </td>
                            <td className="py-2.5 px-4 font-semibold">
                              {px.current_status === 'CNF' ? (
                                <span className="text-emerald-700">CNF</span>
                              ) : (
                                <span className="text-amber-700">WL #{px.waitlist_number}</span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 font-mono">
                              {px.coach_code
                                ? `${px.coach_code}-${px.seat_number} (${px.berth_type})`
                                : 'Waitlisted'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {subTab === 'pnr' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px] max-w-sm">
              <label htmlFor="pnr-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                10-Digit PNR Number
              </label>
              <input
                id="pnr-input"
                type="text"
                maxLength={10}
                value={pnrQuery}
                onChange={(e) => setPnrQuery(e.target.value)}
                placeholder="e.g. 4829104752"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <button
              type="button"
              disabled={pnrLoading}
              onClick={() => handleLookupPnr(pnrQuery)}
              className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 inline-flex items-center gap-2"
            >
              {pnrLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              Check PNR Status
            </button>
          </div>

          {pnrError && (
            <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
              {pnrError}
            </div>
          )}

          {cancelBanner && (
            <div className="p-3 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg font-medium">
              {cancelBanner}
            </div>
          )}

          {pnrResult && (
            <div className="space-y-5 pt-4 border-t border-slate-200">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500 font-mono">
                    PNR {pnrResult.record.pnr_number} · {pnrResult.record.journey_date} · Class{' '}
                    {pnrResult.record.travel_class}
                  </div>
                  <h2 className="text-xl font-semibold text-slate-900 mt-1">
                    #{pnrResult.record.train_number} {pnrResult.record.train_name}
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {pnrResult.record.source_code} ({pnrResult.record.departure_time}) →{' '}
                    {pnrResult.record.dest_code} ({pnrResult.record.arrival_time}) · Status:{' '}
                    <span className="font-semibold text-slate-900">
                      {pnrResult.record.booking_status}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadEticket(pnrResult)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    E-Ticket
                  </button>
                  {pnrResult.record.booking_status !== 'CANCELLED' && (
                    <button
                      type="button"
                      disabled={pnrLoading}
                      onClick={() => handleCancelPnr(pnrResult.record.pnr_number)}
                      className="px-3.5 py-2 text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100"
                    >
                      Cancel Ticket &amp; Promote WL
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-4 font-medium">Passenger</th>
                      <th className="py-2.5 px-4 font-medium">Age / Gender</th>
                      <th className="py-2.5 px-4 font-medium">Preference</th>
                      <th className="py-2.5 px-4 font-medium">Current Status</th>
                      <th className="py-2.5 px-4 font-medium">Assigned Berth</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pnrResult.passengers.map((px) => (
                      <tr key={px.passenger_id}>
                        <td className="py-2.5 px-4 font-medium text-slate-900">{px.full_name}</td>
                        <td className="py-2.5 px-4 font-mono">
                          {px.age} / {px.gender}
                        </td>
                        <td className="py-2.5 px-4 font-mono">{px.berth_preference}</td>
                        <td className="py-2.5 px-4 font-semibold">
                          {px.current_status === 'CNF'
                            ? 'CNF (Confirmed)'
                            : px.current_status === 'WL'
                            ? `WL #${px.waitlist_number}`
                            : 'CAN (Cancelled)'}
                        </td>
                        <td className="py-2.5 px-4 font-mono">
                          {px.coach_code
                            ? `${px.coach_code}-${px.seat_number} (${px.berth_type})`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {pnrResult.cancellation && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">Cancellation &amp; Refund: </span>
                  Fee Rs. {pnrResult.cancellation.cancellation_fee} · Refund Rs.{' '}
                  {pnrResult.cancellation.refund_amount} ({pnrResult.cancellation.refund_status})
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {subTab === 'history' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/60 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {authUser ? `Bookings for ${authUser.fullName}` : 'Recent Simulated Bookings'}
              </h2>
              <button
                type="button"
                onClick={loadHistoryAndAlerts}
                className="text-xs font-medium text-blue-700 hover:underline"
              >
                Refresh
              </button>
            </div>
            {historyRecords.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No reservations found yet. Search and book a ticket to view it here.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 bg-slate-50/40">
                      <th className="py-2.5 px-5 font-medium">PNR</th>
                      <th className="py-2.5 px-4 font-medium">Train</th>
                      <th className="py-2.5 px-4 font-medium">Route</th>
                      <th className="py-2.5 px-4 font-medium">Date</th>
                      <th className="py-2.5 px-4 font-medium">Status</th>
                      <th className="py-2.5 px-5 font-medium text-right">Fare</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {historyRecords.map((r) => (
                      <tr
                        key={String(r.pnr_number)}
                        onClick={() => {
                          setPnrQuery(String(r.pnr_number));
                          setSubTab('pnr');
                          handleLookupPnr(String(r.pnr_number));
                        }}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="py-3 px-5 font-mono font-semibold text-blue-700">
                          {String(r.pnr_number)}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          #{String(r.train_number)} {String(r.train_name)}
                        </td>
                        <td className="py-3 px-4 font-mono">
                          {String(r.source_code)} → {String(r.dest_code)}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums">{String(r.journey_date)}</td>
                        <td className="py-3 px-4 font-semibold">{String(r.booking_status)}</td>
                        <td className="py-3 px-5 text-right font-mono tabular-nums">
                          Rs. {String(r.total_fare)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/60">
              <h2 className="text-base font-semibold text-slate-900">Booking Notifications</h2>
            </div>
            {!authUser ? (
              <div className="p-6 text-xs text-slate-500 leading-relaxed">
                Sign in via the top bar to track personal booking confirmations, cancellations, and
                automatic waiting-list promotion alerts.
              </div>
            ) : notifications.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No notifications logged yet.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {notifications.map((n) => (
                  <div key={n.notification_id} className="p-4 space-y-1 text-xs">
                    <div className="font-semibold text-slate-800">{n.event_type}</div>
                    <p className="text-slate-600 leading-relaxed">{n.message}</p>
                    <div className="text-[11px] font-mono text-slate-400">{n.created_at}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
