import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  allocateSeatsIntelligent,
  findShortestRailwayPath,
  solveDpCoachPacking,
  type CandidateSeat,
  type PassengerRequest,
} from './server/algorithms.ts';
import {
  hashPassword,
  optionalAuth,
  requireAdmin,
  requireAuth,
  signToken,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { db, initSchemaAndSeed } from './server/db.ts';

const PORT = 3000;
const CLASS_RATES: Record<string, number> = {
  SL: 0.85,
  CC: 1.85,
  '3A': 2.15,
  '2A': 3.15,
  '1A': 5.10,
};

initSchemaAndSeed();

function purgeExpiredLocks(): void {
  db.prepare(`
    UPDATE reservations
    SET status = 'EXPIRED'
    WHERE status = 'LOCKED' AND hold_expires_at IS NOT NULL AND hold_expires_at < datetime('now')
  `).run();
}

function generatePnrNumber(): string {
  const firstDigit = crypto.randomInt(2, 9);
  const rest = crypto.randomInt(100_000_000, 999_999_999);
  return `${firstDigit}${rest}`;
}

function calculateFare(distanceKm: number, fareMultiplier: number, dynamicMultiplier: number, passengerCount: number) {
  const basePerPassenger = Math.max(120, Math.round(distanceKm * fareMultiplier * dynamicMultiplier));
  const reservationCharge = 40;
  const gst = Math.round((basePerPassenger + reservationCharge) * 0.05);
  const perPassengerTotal = basePerPassenger + reservationCharge + gst;
  return {
    basePerPassenger,
    reservationCharge,
    gst,
    perPassengerTotal,
    totalFare: perPassengerTotal * passengerCount,
  };
}

function getAvailableSeats(scheduleId: string, trainId: string, travelClass: string): CandidateSeat[] {
  purgeExpiredLocks();
  return db
    .prepare(`
      SELECT
        s.seat_id,
        s.coach_id,
        c.coach_code,
        s.seat_number,
        s.berth_type,
        s.is_window
      FROM seats s
      JOIN coaches c ON c.coach_id = s.coach_id
      WHERE c.train_id = ?
        AND c.travel_class = ?
        AND s.seat_id NOT IN (
          SELECT r.seat_id
          FROM reservations r
          WHERE r.schedule_id = ?
            AND r.status IN ('LOCKED', 'CONFIRMED')
        )
      ORDER BY c.coach_code ASC, s.seat_number ASC
    `)
    .all(trainId, travelClass, scheduleId) as unknown as CandidateSeat[];
}

function getNextWaitlistPosition(scheduleId: string, travelClass: string): number {
  const row = db
    .prepare(`
      SELECT COALESCE(MAX(queue_position), 0) AS max_pos
      FROM waiting_list
      WHERE schedule_id = ? AND travel_class = ?
    `)
    .get(scheduleId, travelClass) as { max_pos: number };
  return (row?.max_pos ?? 0) + 1;
}

function runBookingTransaction(params: {
  userId: string | null;
  trainId: string;
  scheduleId: string;
  sourceStationId: string;
  destinationStationId: string;
  journeyDate: string;
  travelClass: string;
  passengers: PassengerRequest[];
  paymentMethod: 'UPI_SIM' | 'CARD_TOKEN_SIM' | 'NETBANKING_SIM';
  maskedInstrument: string;
  lockToken?: string;
  totalFare: number;
}) {
  const tStart = performance.now();
  purgeExpiredLocks();

  db.exec('BEGIN IMMEDIATE;');
  try {
    const pnrNumber = generatePnrNumber();

    // Release caller's own hold locks so they can be atomically promoted
    const heldSeats: CandidateSeat[] = params.lockToken
      ? (db
          .prepare(`
            SELECT s.seat_id, s.coach_id, c.coach_code, s.seat_number, s.berth_type, s.is_window
            FROM reservations r
            JOIN seats s ON s.seat_id = r.seat_id
            JOIN coaches c ON c.coach_id = s.coach_id
            WHERE r.lock_token = ? AND r.schedule_id = ? AND r.status = 'LOCKED'
          `)
          .all(params.lockToken, params.scheduleId) as unknown as CandidateSeat[])
      : [];

    if (params.lockToken && heldSeats.length > 0) {
      db.prepare(`DELETE FROM reservations WHERE lock_token = ? AND status = 'LOCKED'`).run(
        params.lockToken
      );
    }

    const openSeats = db
      .prepare(`
        SELECT s.seat_id, s.coach_id, c.coach_code, s.seat_number, s.berth_type, s.is_window
        FROM seats s
        JOIN coaches c ON c.coach_id = s.coach_id
        WHERE c.train_id = ?
          AND c.travel_class = ?
          AND s.seat_id NOT IN (
            SELECT r.seat_id FROM reservations r
            WHERE r.schedule_id = ? AND r.status IN ('LOCKED', 'CONFIRMED')
          )
        ORDER BY c.coach_code ASC, s.seat_number ASC
      `)
      .all(params.trainId, params.travelClass, params.scheduleId) as unknown as CandidateSeat[];

    const { allocations, algorithmUsed, executionMs } = allocateSeatsIntelligent(
      openSeats,
      params.passengers
    );

    const confirmedCount = allocations.filter((a) => a.status === 'CNF').length;
    const wlCount = allocations.filter((a) => a.status === 'WL').length;
    const bookingStatus =
      wlCount === 0 ? 'CONFIRMED' : confirmedCount === 0 ? 'WAITLISTED' : 'PARTIAL_WL';

    db.prepare(`
      INSERT INTO pnr_records (
        pnr_number, user_id, train_id, schedule_id, source_station_id, destination_station_id,
        journey_date, travel_class, booking_status, total_fare
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      pnrNumber,
      params.userId,
      params.trainId,
      params.scheduleId,
      params.sourceStationId,
      params.destinationStationId,
      params.journeyDate,
      params.travelClass,
      bookingStatus,
      params.totalFare
    );

    const insertRes = db.prepare(`
      INSERT INTO reservations (reservation_id, pnr_number, schedule_id, seat_id, status)
      VALUES (?, ?, ?, ?, 'CONFIRMED')
    `);
    const insertPax = db.prepare(`
      INSERT INTO passengers (
        passenger_id, pnr_number, full_name, age, gender, berth_preference,
        assigned_seat_id, current_status, waitlist_number
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertWl = db.prepare(`
      INSERT INTO waiting_list (
        wl_id, pnr_number, passenger_id, schedule_id, travel_class, queue_position, status
      ) VALUES (?, ?, ?, ?, ?, ?, 'WAITING')
    `);

    let nextWl = getNextWaitlistPosition(params.scheduleId, params.travelClass);

    for (let idx = 0; idx < params.passengers.length; idx++) {
      const pax = params.passengers[idx];
      const alloc = allocations[idx];
      const paxId = crypto.randomUUID();

      if (alloc.status === 'CNF' && alloc.assignedSeat) {
        insertRes.run(crypto.randomUUID(), pnrNumber, params.scheduleId, alloc.assignedSeat.seat_id);
        insertPax.run(
          paxId,
          pnrNumber,
          pax.fullName,
          pax.age,
          pax.gender,
          pax.berthPreference,
          alloc.assignedSeat.seat_id,
          'CNF',
          null
        );
      } else {
        const wlPos = nextWl++;
        insertPax.run(
          paxId,
          pnrNumber,
          pax.fullName,
          pax.age,
          pax.gender,
          pax.berthPreference,
          null,
          'WL',
          wlPos
        );
        insertWl.run(
          crypto.randomUUID(),
          pnrNumber,
          paxId,
          params.scheduleId,
          params.travelClass,
          wlPos
        );
      }
    }

    const txnRef = `TXN-${Date.now().toString(36).toUpperCase()}-${crypto.randomInt(1000, 9999)}`;
    db.prepare(`
      INSERT INTO payments (
        payment_id, pnr_number, payment_method, masked_instrument, transaction_ref, amount, payment_status
      ) VALUES (?, ?, ?, ?, ?, ?, 'SUCCESS')
    `).run(
      crypto.randomUUID(),
      pnrNumber,
      params.paymentMethod,
      params.maskedInstrument,
      txnRef,
      params.totalFare
    );

    db.prepare(`
      INSERT INTO notifications (notification_id, user_id, pnr_number, event_type, message)
      VALUES (?, ?, ?, 'BOOKING_CREATED', ?)
    `).run(
      crypto.randomUUID(),
      params.userId,
      pnrNumber,
      `PNR ${pnrNumber} booked (${bookingStatus}) for ${params.passengers.length} passenger(s) on ${params.journeyDate}.`
    );

    db.exec('COMMIT;');

    return {
      pnrNumber,
      bookingStatus,
      transactionRef: txnRef,
      algorithmUsed,
      allocationMs: executionMs,
      transactionMs: Number((performance.now() - tStart).toFixed(3)),
      allocations,
    };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', database: 'sqlite_wal', timestamp: new Date().toISOString() });
  });

  app.get('/api/stations', (_req, res) => {
    const stations = db
      .prepare('SELECT station_id, station_code, station_name, city, zone, platform_count FROM stations ORDER BY station_code ASC')
      .all();
    res.json({ stations });
  });

  // Passenger Registration & Login
  app.post('/api/auth/register', (req, res) => {
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim().slice(0, 100) : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 160) : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 20) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (fullName.length < 2 || !email.includes('@') || password.length < 6) {
      res.status(400).json({ error: 'Provide a valid name, email address, and password (minimum 6 characters).' });
      return;
    }

    const existing = db.prepare('SELECT user_id FROM users WHERE email = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = crypto.randomUUID();
    const passwordHash = hashPassword(password);
    db.prepare(`
      INSERT INTO users (user_id, full_name, email, phone, password_hash, role)
      VALUES (?, ?, ?, ?, ?, 'passenger')
    `).run(userId, fullName, email, phone || 'N/A', passwordHash);

    const token = signToken({ userId, email, fullName, role: 'passenger' });
    res.status(201).json({
      token,
      user: { userId, fullName, email, role: 'passenger' },
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const user = db
      .prepare('SELECT user_id, full_name, email, password_hash, role FROM users WHERE email = ?')
      .get(email) as
      | { user_id: string; full_name: string; email: string; password_hash: string; role: 'passenger' | 'admin' }
      | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signToken({
      userId: user.user_id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
    });

    res.json({
      token,
      user: { userId: user.user_id, fullName: user.full_name, email: user.email, role: user.role },
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const notifications = db
      .prepare(`
        SELECT notification_id, pnr_number, event_type, message, created_at
        FROM notifications
        WHERE user_id = ?
        ORDER BY created_at DESC
        LIMIT 15
      `)
      .all(req.auth!.userId);
    res.json({ user: req.auth, notifications });
  });

  // Admin Bootstrap & Sign-In (Secure env var or one-time claim)
  app.get('/api/admin/status', (_req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE ?? '').trim();
    const adminRow = db.prepare('SELECT admin_id, employee_code FROM admin_details LIMIT 1').get() as
      | { admin_id: string; employee_code: string }
      | undefined;

    res.json({
      envConfigured: envPasscode.length > 0,
      claimed: Boolean(adminRow) || envPasscode.length > 0,
      needsBootstrap: envPasscode.length === 0 && !adminRow,
    });
  });

  app.post('/api/admin/bootstrap', (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE ?? '').trim();
    if (envPasscode.length > 0) {
      res.status(403).json({ error: 'Admin passcode is managed via environment configuration.' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    const employeeCode =
      typeof req.body?.employeeCode === 'string' && req.body.employeeCode.trim()
        ? req.body.employeeCode.trim().slice(0, 32)
        : 'ADM-001';

    if (passcode.length < 6) {
      res.status(400).json({ error: 'Choose an admin passcode of at least 6 characters.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE;');
    try {
      const existing = db.prepare('SELECT admin_id FROM admin_details LIMIT 1').get();
      if (existing) {
        db.exec('ROLLBACK;');
        res.status(409).json({ error: 'Administrator access has already been claimed.' });
        return;
      }

      const adminUserId = crypto.randomUUID();
      const passcodeHash = hashPassword(passcode);
      db.prepare(`
        INSERT INTO users (user_id, full_name, email, phone, password_hash, role)
        VALUES (?, 'Railway Operations Admin', 'admin@railgrid.local', 'N/A', ?, 'admin')
      `).run(adminUserId, passcodeHash);

      db.prepare(`
        INSERT INTO admin_details (admin_id, user_id, employee_code, department, clearance_level, passcode_hash)
        VALUES (?, ?, ?, 'Central Operations Control', 'LEVEL_1', ?)
      `).run(crypto.randomUUID(), adminUserId, employeeCode, passcodeHash);

      db.exec('COMMIT;');

      const token = signToken({
        userId: adminUserId,
        email: 'admin@railgrid.local',
        fullName: 'Railway Operations Admin',
        role: 'admin',
      });
      res.status(201).json({ token, role: 'admin', employeeCode });
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Bootstrap failed.' });
    }
  });

  app.post('/api/admin/login', (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    const envPasscode = (process.env.ADMIN_PASSCODE ?? '').trim();

    if (envPasscode.length > 0) {
      if (passcode !== envPasscode) {
        res.status(401).json({ error: 'Invalid administrator passcode.' });
        return;
      }
      const token = signToken({
        userId: 'env-admin',
        email: 'admin@railgrid.local',
        fullName: 'Railway Operations Admin',
        role: 'admin',
      });
      res.json({ token, role: 'admin' });
      return;
    }

    const adminRow = db
      .prepare('SELECT user_id, employee_code, passcode_hash FROM admin_details LIMIT 1')
      .get() as { user_id: string | null; employee_code: string; passcode_hash: string } | undefined;

    if (!adminRow || !verifyPassword(passcode, adminRow.passcode_hash)) {
      res.status(401).json({ error: 'Invalid administrator passcode.' });
      return;
    }

    const token = signToken({
      userId: adminRow.user_id ?? 'admin-1',
      email: 'admin@railgrid.local',
      fullName: `Operations Admin (${adminRow.employee_code})`,
      role: 'admin',
    });
    res.json({ token, role: 'admin' });
  });

  // Train Search + Dijkstra Shortest-Path Fallback
  app.get('/api/trains/search', (req, res) => {
    const t0 = performance.now();
    purgeExpiredLocks();

    const source = typeof req.query.source === 'string' ? req.query.source.trim().toUpperCase() : '';
    const destination =
      typeof req.query.destination === 'string' ? req.query.destination.trim().toUpperCase() : '';
    const journeyDate =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : new Date().toISOString().slice(0, 10);

    if (!source || !destination || source === destination) {
      res.status(400).json({ error: 'Select distinct source and destination stations.' });
      return;
    }

    const directRows = db
      .prepare(`
        SELECT
          t.train_id,
          t.train_number,
          t.train_name,
          t.train_type,
          ts.schedule_id,
          ts.status AS schedule_status,
          ts.dynamic_multiplier,
          s1.station_id AS source_station_id,
          s1.station_code AS source_code,
          s1.station_name AS source_name,
          s2.station_id AS destination_station_id,
          s2.station_code AS dest_code,
          s2.station_name AS dest_name,
          r1.departure_time,
          r2.arrival_time,
          (r2.distance_km - r1.distance_km) AS distance_km,
          (r2.day_offset - r1.day_offset) AS day_span
        FROM trains t
        JOIN routes r1 ON r1.train_id = t.train_id
        JOIN stations s1 ON s1.station_id = r1.station_id AND s1.station_code = ?
        JOIN routes r2 ON r2.train_id = t.train_id
        JOIN stations s2 ON s2.station_id = r2.station_id AND s2.station_code = ?
        JOIN train_schedules ts ON ts.train_id = t.train_id AND ts.journey_date = ?
        WHERE t.is_active = 1 AND r1.stop_order < r2.stop_order
        ORDER BY r1.departure_time ASC
      `)
      .all(source, destination, journeyDate) as Array<{
        train_id: string;
        train_number: string;
        train_name: string;
        train_type: string;
        schedule_id: string;
        schedule_status: string;
        dynamic_multiplier: number;
        source_station_id: string;
        source_code: string;
        source_name: string;
        destination_station_id: string;
        dest_code: string;
        dest_name: string;
        departure_time: string;
        arrival_time: string;
        distance_km: number;
        day_span: number;
      }>;

    const trains = directRows.map((tr) => {
      const classSummary = db
        .prepare(`
          SELECT
            c.travel_class,
            SUM(c.total_seats) AS total_seats,
            MAX(c.fare_multiplier) AS fare_multiplier
          FROM coaches c
          WHERE c.train_id = ?
          GROUP BY c.travel_class
        `)
        .all(tr.train_id) as Array<{
          travel_class: string;
          total_seats: number;
          fare_multiplier: number;
        }>;

      const classes = classSummary.map((cls) => {
        const occupied = (
          db
            .prepare(`
              SELECT COUNT(*) AS cnt
              FROM reservations r
              JOIN seats s ON s.seat_id = r.seat_id
              JOIN coaches c ON c.coach_id = s.coach_id
              WHERE r.schedule_id = ?
                AND c.travel_class = ?
                AND r.status IN ('LOCKED', 'CONFIRMED')
            `)
            .get(tr.schedule_id, cls.travel_class) as { cnt: number }
        ).cnt;

        const waitlistCount = (
          db
            .prepare(`
              SELECT COUNT(*) AS cnt
              FROM waiting_list
              WHERE schedule_id = ? AND travel_class = ? AND status = 'WAITING'
            `)
            .get(tr.schedule_id, cls.travel_class) as { cnt: number }
        ).cnt;

        const available = Math.max(0, cls.total_seats - occupied);
        const occupancyRatio = occupied / Math.max(cls.total_seats, 1);
        const dynamicMult = occupancyRatio > 0.7 ? 1.15 : tr.dynamic_multiplier;
        const fare = calculateFare(tr.distance_km, cls.fare_multiplier, dynamicMult, 1);

        return {
          travelClass: cls.travel_class,
          totalSeats: cls.total_seats,
          availableSeats: available,
          waitlistCount,
          perPassengerFare: fare.perPassengerTotal,
          fareBreakdown: fare,
        };
      });

      return { ...tr, classes };
    });

    const dijkstraPath = findShortestRailwayPath(source, destination);
    const searchMs = Number((performance.now() - t0).toFixed(3));

    res.json({
      simulatedNotice:
        'Simulated railway schedule dataset for academic demonstration (not connected to live IRCTC/official railway APIs).',
      journeyDate,
      directTrains: trains,
      shortestGraphRoute: dijkstraPath,
      searchMs,
    });
  });

  app.get('/api/trains/:trainNumber/schedule', (req, res) => {
    const train = db
      .prepare('SELECT * FROM trains WHERE train_number = ?')
      .get(req.params.trainNumber) as Record<string, unknown> | undefined;
    if (!train) {
      res.status(404).json({ error: 'Train not found.' });
      return;
    }

    const stops = db
      .prepare(`
        SELECT r.stop_order, s.station_code, s.station_name, s.city, r.arrival_time, r.departure_time, r.distance_km, r.day_offset
        FROM routes r
        JOIN stations s ON s.station_id = r.station_id
        WHERE r.train_id = ?
        ORDER BY r.stop_order ASC
      `)
      .all(train.train_id as string);

    res.json({ train, stops });
  });

  app.get('/api/trains/:trainNumber/seats', (req, res) => {
    purgeExpiredLocks();
    const journeyDate =
      typeof req.query.date === 'string' ? req.query.date : new Date().toISOString().slice(0, 10);
    const travelClass = typeof req.query.travelClass === 'string' ? req.query.travelClass : '3A';

    const train = db
      .prepare('SELECT train_id, train_number, train_name FROM trains WHERE train_number = ?')
      .get(req.params.trainNumber) as
      | { train_id: string; train_number: string; train_name: string }
      | undefined;

    if (!train) {
      res.status(404).json({ error: 'Train not found.' });
      return;
    }

    const schedule = db
      .prepare('SELECT schedule_id FROM train_schedules WHERE train_id = ? AND journey_date = ?')
      .get(train.train_id, journeyDate) as { schedule_id: string } | undefined;

    if (!schedule) {
      res.status(404).json({ error: 'No schedule available for the selected date.' });
      return;
    }

    const seats = db
      .prepare(`
        SELECT
          s.seat_id,
          c.coach_code,
          s.seat_number,
          s.berth_type,
          s.is_window,
          COALESCE(
            (SELECT r.status FROM reservations r
             WHERE r.schedule_id = ? AND r.seat_id = s.seat_id AND r.status IN ('LOCKED', 'CONFIRMED')
             LIMIT 1),
            'AVAILABLE'
          ) AS occupancy_status
        FROM seats s
        JOIN coaches c ON c.coach_id = s.coach_id
        WHERE c.train_id = ? AND c.travel_class = ?
        ORDER BY c.coach_code ASC, s.seat_number ASC
      `)
      .all(schedule.schedule_id, train.train_id, travelClass);

    res.json({ train, scheduleId: schedule.schedule_id, journeyDate, travelClass, seats });
  });

  // Temporary Seat Lock (120s TTL) + Priority/Greedy Preview
  app.post('/api/bookings/lock', (req, res) => {
    const trainId = typeof req.body?.trainId === 'string' ? req.body.trainId : '';
    const scheduleId = typeof req.body?.scheduleId === 'string' ? req.body.scheduleId : '';
    const travelClass = typeof req.body?.travelClass === 'string' ? req.body.travelClass : '';
    const passengersRaw = Array.isArray(req.body?.passengers) ? req.body.passengers : [];

    if (!trainId || !scheduleId || !travelClass || passengersRaw.length === 0 || passengersRaw.length > 6) {
      res.status(400).json({ error: 'Select a valid train, class, and 1 to 6 passengers.' });
      return;
    }

    const passengers: PassengerRequest[] = passengersRaw.map((p: Record<string, unknown>) => ({
      fullName: String(p.fullName ?? 'Passenger').trim().slice(0, 80) || 'Passenger',
      age: Math.max(1, Math.min(120, Number(p.age) || 28)),
      gender: p.gender === 'F' || p.gender === 'O' ? p.gender : 'M',
      berthPreference: typeof p.berthPreference === 'string' ? p.berthPreference : 'NONE',
    }));

    purgeExpiredLocks();
    const lockToken = crypto.randomUUID();
    const expiresIso = new Date(Date.now() + 120_000).toISOString().replace('T', ' ').slice(0, 19);

    db.exec('BEGIN IMMEDIATE;');
    try {
      const openSeats = getAvailableSeats(scheduleId, trainId, travelClass);
      const { allocations, algorithmUsed, executionMs } = allocateSeatsIntelligent(
        openSeats,
        passengers
      );

      const insertHold = db.prepare(`
        INSERT INTO reservations (reservation_id, schedule_id, seat_id, lock_token, status, hold_expires_at)
        VALUES (?, ?, ?, ?, 'LOCKED', ?)
      `);

      for (const a of allocations) {
        if (a.status === 'CNF' && a.assignedSeat) {
          insertHold.run(crypto.randomUUID(), scheduleId, a.assignedSeat.seat_id, lockToken, expiresIso);
        }
      }

      db.exec('COMMIT;');

      res.json({
        lockToken,
        expiresAt: expiresIso,
        algorithmUsed,
        allocationMs: executionMs,
        previewAllocations: allocations.map((a, i) => ({
          passengerName: passengers[i].fullName,
          status: a.status,
          seatLabel: a.assignedSeat
            ? `${a.assignedSeat.coach_code}-${a.assignedSeat.seat_number} (${a.assignedSeat.berth_type})`
            : 'WL (Waiting List)',
          reason: a.allocationReason,
        })),
      });
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(409).json({
        error: err instanceof Error ? err.message : 'Unable to lock seats due to concurrent contention.',
      });
    }
  });

  // Confirm Reservation & Tokenized Payment
  app.post('/api/bookings/confirm', optionalAuth, (req: AuthenticatedRequest, res) => {
    const trainId = typeof req.body?.trainId === 'string' ? req.body.trainId : '';
    const scheduleId = typeof req.body?.scheduleId === 'string' ? req.body.scheduleId : '';
    const sourceStationId = typeof req.body?.sourceStationId === 'string' ? req.body.sourceStationId : '';
    const destinationStationId =
      typeof req.body?.destinationStationId === 'string' ? req.body.destinationStationId : '';
    const journeyDate = typeof req.body?.journeyDate === 'string' ? req.body.journeyDate : '';
    const travelClass = typeof req.body?.travelClass === 'string' ? req.body.travelClass : '';
    const lockToken = typeof req.body?.lockToken === 'string' ? req.body.lockToken : undefined;
    const paymentMethodRaw = req.body?.paymentMethod;
    const maskedInstrumentRaw =
      typeof req.body?.maskedInstrument === 'string' ? req.body.maskedInstrument.trim() : '';

    // Never accept or persist raw 13-19 digit PANs or CVVs
    if (/\b\d{12,19}\b/.test(maskedInstrumentRaw) || req.body?.rawCardNumber || req.body?.cvv) {
      res.status(400).json({
        error: 'Raw payment card numbers or CVV values are rejected. Use masked/tokenized simulator identifiers only.',
      });
      return;
    }

    const paymentMethod =
      paymentMethodRaw === 'CARD_TOKEN_SIM' || paymentMethodRaw === 'NETBANKING_SIM'
        ? paymentMethodRaw
        : 'UPI_SIM';

    const maskedInstrument = maskedInstrumentRaw.slice(0, 48) || 'rail-sim@upi';

    const passengersRaw = Array.isArray(req.body?.passengers) ? req.body.passengers : [];
    if (
      !trainId ||
      !scheduleId ||
      !sourceStationId ||
      !destinationStationId ||
      !journeyDate ||
      !travelClass ||
      passengersRaw.length === 0 ||
      passengersRaw.length > 6
    ) {
      res.status(400).json({ error: 'Incomplete booking request details.' });
      return;
    }

    const passengers: PassengerRequest[] = passengersRaw.map((p: Record<string, unknown>) => ({
      fullName: String(p.fullName ?? '').trim().slice(0, 80),
      age: Number(p.age),
      gender: p.gender === 'F' || p.gender === 'O' ? p.gender : 'M',
      berthPreference: typeof p.berthPreference === 'string' ? p.berthPreference : 'NONE',
    }));

    for (const p of passengers) {
      if (p.fullName.length < 2 || !Number.isFinite(p.age) || p.age < 1 || p.age > 120) {
        res.status(400).json({ error: 'Every passenger requires a valid name and age (1–120).' });
        return;
      }
    }

    // Recompute authoritative fare on server from route distance + coach multiplier
    const routeRow = db
      .prepare(`
        SELECT (r2.distance_km - r1.distance_km) AS distance_km, ts.dynamic_multiplier
        FROM routes r1
        JOIN routes r2 ON r2.train_id = r1.train_id
        JOIN train_schedules ts ON ts.train_id = r1.train_id AND ts.schedule_id = ?
        WHERE r1.train_id = ? AND r1.station_id = ? AND r2.station_id = ? AND r1.stop_order < r2.stop_order
      `)
      .get(scheduleId, trainId, sourceStationId, destinationStationId) as
      | { distance_km: number; dynamic_multiplier: number }
      | undefined;

    const coachMeta = db
      .prepare('SELECT MAX(fare_multiplier) AS mult FROM coaches WHERE train_id = ? AND travel_class = ?')
      .get(trainId, travelClass) as { mult: number | null };

    if (!routeRow || !coachMeta?.mult) {
      res.status(404).json({ error: 'Invalid route segment or travel class for selected train.' });
      return;
    }

    const fare = calculateFare(
      routeRow.distance_km,
      coachMeta.mult,
      routeRow.dynamic_multiplier,
      passengers.length
    );

    try {
      const outcome = runBookingTransaction({
        userId: req.auth?.userId ?? null,
        trainId,
        scheduleId,
        sourceStationId,
        destinationStationId,
        journeyDate,
        travelClass,
        passengers,
        paymentMethod,
        maskedInstrument,
        lockToken,
        totalFare: fare.totalFare,
      });

      res.status(201).json({
        ...outcome,
        fare,
      });
    } catch (err) {
      res.status(409).json({
        error: err instanceof Error ? err.message : 'Booking failed due to concurrent seat contention.',
      });
    }
  });

  // PNR Lookup
  app.get('/api/pnr/:pnr', (req, res) => {
    const pnr = req.params.pnr.trim();
    if (!/^\d{10}$/.test(pnr)) {
      res.status(400).json({ error: 'Enter a valid 10-digit PNR number.' });
      return;
    }

    const record = db
      .prepare(`
        SELECT
          p.*,
          t.train_number,
          t.train_name,
          t.train_type,
          s1.station_code AS source_code,
          s1.station_name AS source_name,
          s2.station_code AS dest_code,
          s2.station_name AS dest_name,
          r1.departure_time,
          r2.arrival_time,
          (r2.distance_km - r1.distance_km) AS distance_km,
          ts.status AS schedule_status
        FROM pnr_records p
        JOIN trains t ON t.train_id = p.train_id
        JOIN stations s1 ON s1.station_id = p.source_station_id
        JOIN stations s2 ON s2.station_id = p.destination_station_id
        JOIN routes r1 ON r1.train_id = p.train_id AND r1.station_id = p.source_station_id
        JOIN routes r2 ON r2.train_id = p.train_id AND r2.station_id = p.destination_station_id
        JOIN train_schedules ts ON ts.schedule_id = p.schedule_id
        WHERE p.pnr_number = ?
      `)
      .get(pnr);

    if (!record) {
      res.status(404).json({ error: `PNR ${pnr} was not found.` });
      return;
    }

    const passengers = db
      .prepare(`
        SELECT
          px.*,
          c.coach_code,
          st.seat_number,
          st.berth_type
        FROM passengers px
        LEFT JOIN seats st ON st.seat_id = px.assigned_seat_id
        LEFT JOIN coaches c ON c.coach_id = st.coach_id
        WHERE px.pnr_number = ?
      `)
      .all(pnr);

    const payment = db.prepare('SELECT * FROM payments WHERE pnr_number = ?').get(pnr);
    const cancellation = db.prepare('SELECT * FROM cancellations WHERE pnr_number = ?').get(pnr);

    res.json({ record, passengers, payment, cancellation });
  });

  // Ticket Cancellation & FCFS Waiting-List Promotion
  app.post('/api/pnr/:pnr/cancel', optionalAuth, (req: AuthenticatedRequest, res) => {
    const pnr = req.params.pnr.trim();
    if (!/^\d{10}$/.test(pnr)) {
      res.status(400).json({ error: 'Invalid 10-digit PNR number.' });
      return;
    }

    db.exec('BEGIN IMMEDIATE;');
    try {
      const pnrRow = db.prepare('SELECT * FROM pnr_records WHERE pnr_number = ?').get(pnr) as
        | {
            pnr_number: string;
            user_id: string | null;
            schedule_id: string;
            travel_class: string;
            booking_status: string;
            total_fare: number;
          }
        | undefined;

      if (!pnrRow) {
        db.exec('ROLLBACK;');
        res.status(404).json({ error: 'PNR record not found.' });
        return;
      }

      if (pnrRow.booking_status === 'CANCELLED') {
        db.exec('ROLLBACK;');
        res.status(400).json({ error: 'This PNR has already been cancelled.' });
        return;
      }

      const activePassengers = db
        .prepare(`SELECT * FROM passengers WHERE pnr_number = ? AND current_status != 'CAN'`)
        .all(pnr) as Array<{
          passenger_id: string;
          assigned_seat_id: string | null;
          current_status: string;
        }>;

      const freedSeatIds = activePassengers
        .map((p) => p.assigned_seat_id)
        .filter((sid): sid is string => Boolean(sid));

      db.prepare(`UPDATE passengers SET current_status = 'CAN', waitlist_number = NULL WHERE pnr_number = ?`).run(
        pnr
      );
      db.prepare(`UPDATE reservations SET status = 'CANCELLED' WHERE pnr_number = ? AND status = 'CONFIRMED'`).run(
        pnr
      );
      db.prepare(`UPDATE waiting_list SET status = 'CANCELLED' WHERE pnr_number = ? AND status = 'WAITING'`).run(
        pnr
      );
      db.prepare(`UPDATE pnr_records SET booking_status = 'CANCELLED' WHERE pnr_number = ?`).run(pnr);

      // Compute cancellation fee (15% for confirmed, flat Rs 60 for WL) & refund
      const confirmedCancelled = freedSeatIds.length;
      const cancellationFee =
        confirmedCancelled > 0
          ? Math.round(pnrRow.total_fare * 0.15)
          : Math.min(pnrRow.total_fare, 60 * activePassengers.length);
      const refundAmount = Math.max(0, pnrRow.total_fare - cancellationFee);

      db.prepare(`
        INSERT INTO cancellations (
          cancellation_id, pnr_number, cancelled_passenger_count, cancellation_fee, refund_amount, refund_status
        ) VALUES (?, ?, ?, ?, ?, 'PROCESSED_SIM')
      `).run(crypto.randomUUID(), pnr, activePassengers.length, cancellationFee, refundAmount);

      db.prepare(`UPDATE payments SET payment_status = 'REFUNDED' WHERE pnr_number = ?`).run(pnr);

      // FCFS Waiting-List Auto-Promotion for each vacated berth
      const promotedPnrs: Array<{ pnrNumber: string; passengerName: string; seatId: string }> = [];
      for (const freedSeatId of freedSeatIds) {
        const nextWl = db
          .prepare(`
            SELECT wl.wl_id, wl.pnr_number, wl.passenger_id, px.full_name
            FROM waiting_list wl
            JOIN passengers px ON px.passenger_id = wl.passenger_id
            WHERE wl.schedule_id = ? AND wl.travel_class = ? AND wl.status = 'WAITING'
            ORDER BY wl.queue_position ASC, wl.created_at ASC
            LIMIT 1
          `)
          .get(pnrRow.schedule_id, pnrRow.travel_class) as
          | { wl_id: string; pnr_number: string; passenger_id: string; full_name: string }
          | undefined;

        if (nextWl) {
          db.prepare(`
            INSERT INTO reservations (reservation_id, pnr_number, schedule_id, seat_id, status)
            VALUES (?, ?, ?, ?, 'CONFIRMED')
          `).run(crypto.randomUUID(), nextWl.pnr_number, pnrRow.schedule_id, freedSeatId);

          db.prepare(`
            UPDATE passengers
            SET assigned_seat_id = ?, current_status = 'CNF', waitlist_number = NULL
            WHERE passenger_id = ?
          `).run(freedSeatId, nextWl.passenger_id);

          db.prepare(`
            UPDATE waiting_list
            SET status = 'PROMOTED', promoted_at = CURRENT_TIMESTAMP
            WHERE wl_id = ?
          `).run(nextWl.wl_id);

          // Recompute target PNR overall status
          const remainingWl = (
            db
              .prepare(`SELECT COUNT(*) AS cnt FROM passengers WHERE pnr_number = ? AND current_status = 'WL'`)
              .get(nextWl.pnr_number) as { cnt: number }
          ).cnt;

          db.prepare(`UPDATE pnr_records SET booking_status = ? WHERE pnr_number = ?`).run(
            remainingWl === 0 ? 'CONFIRMED' : 'PARTIAL_WL',
            nextWl.pnr_number
          );

          const targetUser = db
            .prepare('SELECT user_id FROM pnr_records WHERE pnr_number = ?')
            .get(nextWl.pnr_number) as { user_id: string | null } | undefined;

          db.prepare(`
            INSERT INTO notifications (notification_id, user_id, pnr_number, event_type, message)
            VALUES (?, ?, ?, 'WL_PROMOTED', ?)
          `).run(
            crypto.randomUUID(),
            targetUser?.user_id ?? null,
            nextWl.pnr_number,
            `Waitlisted passenger ${nextWl.full_name} on PNR ${nextWl.pnr_number} promoted to CONFIRMED via FCFS queue.`
          );

          promotedPnrs.push({
            pnrNumber: nextWl.pnr_number,
            passengerName: nextWl.full_name,
            seatId: freedSeatId,
          });
        }
      }

      db.prepare(`
        INSERT INTO notifications (notification_id, user_id, pnr_number, event_type, message)
        VALUES (?, ?, ?, 'PNR_CANCELLED', ?)
      `).run(
        crypto.randomUUID(),
        pnrRow.user_id,
        pnr,
        `PNR ${pnr} cancelled. Refund of Rs. ${refundAmount} processed (simulated).`
      );

      db.exec('COMMIT;');

      res.json({
        pnrNumber: pnr,
        cancellationFee,
        refundAmount,
        refundStatus: 'PROCESSED_SIM',
        promotedWaitlistCount: promotedPnrs.length,
        promotedPnrs,
      });
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Cancellation failed.' });
    }
  });

  // Booking History (User-specific if signed in, or recent public demo PNRs)
  app.get('/api/bookings/history', optionalAuth, (req: AuthenticatedRequest, res) => {
    const records = req.auth
      ? db
          .prepare(`
            SELECT p.*, t.train_number, t.train_name, s1.station_code AS source_code, s2.station_code AS dest_code
            FROM pnr_records p
            JOIN trains t ON t.train_id = p.train_id
            JOIN stations s1 ON s1.station_id = p.source_station_id
            JOIN stations s2 ON s2.station_id = p.destination_station_id
            WHERE p.user_id = ?
            ORDER BY p.created_at DESC
            LIMIT 25
          `)
          .all(req.auth.userId)
      : db
          .prepare(`
            SELECT p.*, t.train_number, t.train_name, s1.station_code AS source_code, s2.station_code AS dest_code
            FROM pnr_records p
            JOIN trains t ON t.train_id = p.train_id
            JOIN stations s1 ON s1.station_id = p.source_station_id
            JOIN stations s2 ON s2.station_id = p.destination_station_id
            ORDER BY p.created_at DESC
            LIMIT 12
          `)
          .all();

    res.json({ records });
  });

  // Admin Console Endpoints (Protected by requireAdmin)
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    purgeExpiredLocks();
    const counts = {
      users: (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c,
      stations: (db.prepare('SELECT COUNT(*) AS c FROM stations').get() as { c: number }).c,
      trains: (db.prepare('SELECT COUNT(*) AS c FROM trains').get() as { c: number }).c,
      schedules: (db.prepare('SELECT COUNT(*) AS c FROM train_schedules').get() as { c: number }).c,
      seats: (db.prepare('SELECT COUNT(*) AS c FROM seats').get() as { c: number }).c,
      pnrRecords: (db.prepare('SELECT COUNT(*) AS c FROM pnr_records').get() as { c: number }).c,
      confirmedSeats: (
        db.prepare(`SELECT COUNT(*) AS c FROM reservations WHERE status = 'CONFIRMED'`).get() as { c: number }
      ).c,
      waitingList: (
        db.prepare(`SELECT COUNT(*) AS c FROM waiting_list WHERE status = 'WAITING'`).get() as { c: number }
      ).c,
      cancellations: (db.prepare('SELECT COUNT(*) AS c FROM cancellations').get() as { c: number }).c,
    };

    const trains = db
      .prepare(`
        SELECT t.*,
          (SELECT COUNT(*) FROM routes r WHERE r.train_id = t.train_id) AS stop_count,
          (SELECT COALESCE(SUM(c.total_seats), 0) FROM coaches c WHERE c.train_id = t.train_id) AS total_capacity
        FROM trains t
        ORDER BY t.train_number ASC
      `)
      .all();

    const schedules = db
      .prepare(`
        SELECT ts.*, t.train_number, t.train_name
        FROM train_schedules ts
        JOIN trains t ON t.train_id = ts.train_id
        ORDER BY ts.journey_date ASC, t.train_number ASC
        LIMIT 25
      `)
      .all();

    const recentPnrs = db
      .prepare(`
        SELECT p.*, t.train_number, t.train_name, s1.station_code AS source_code, s2.station_code AS dest_code
        FROM pnr_records p
        JOIN trains t ON t.train_id = p.train_id
        JOIN stations s1 ON s1.station_id = p.source_station_id
        JOIN stations s2 ON s2.station_id = p.destination_station_id
        ORDER BY p.created_at DESC
        LIMIT 20
      `)
      .all();

    const waitingQueue = db
      .prepare(`
        SELECT wl.*, px.full_name, t.train_number, ts.journey_date
        FROM waiting_list wl
        JOIN passengers px ON px.passenger_id = wl.passenger_id
        JOIN train_schedules ts ON ts.schedule_id = wl.schedule_id
        JOIN trains t ON t.train_id = ts.train_id
        WHERE wl.status = 'WAITING'
        ORDER BY wl.queue_position ASC
        LIMIT 20
      `)
      .all();

    res.json({ counts, trains, schedules, recentPnrs, waitingQueue });
  });

  app.post('/api/admin/trains', requireAdmin, (req, res) => {
    const trainNumber = typeof req.body?.trainNumber === 'string' ? req.body.trainNumber.trim() : '';
    const trainName = typeof req.body?.trainName === 'string' ? req.body.trainName.trim() : '';
    const trainType = typeof req.body?.trainType === 'string' ? req.body.trainType.trim() : 'Express (Simulated)';
    const sourceCode = typeof req.body?.sourceCode === 'string' ? req.body.sourceCode.trim().toUpperCase() : '';
    const destCode = typeof req.body?.destCode === 'string' ? req.body.destCode.trim().toUpperCase() : '';
    const departureTime = typeof req.body?.departureTime === 'string' ? req.body.departureTime.trim() : '07:30';
    const arrivalTime = typeof req.body?.arrivalTime === 'string' ? req.body.arrivalTime.trim() : '15:45';
    const distanceKm = Math.max(50, Math.min(4000, Number(req.body?.distanceKm) || 520));
    const travelClass =
      req.body?.travelClass === '1A' ||
      req.body?.travelClass === '2A' ||
      req.body?.travelClass === 'SL' ||
      req.body?.travelClass === 'CC'
        ? req.body.travelClass
        : '3A';
    const seatCount = Math.max(4, Math.min(48, Number(req.body?.seatCount) || 16));

    if (!/^\d{4,5}$/.test(trainNumber) || trainName.length < 3 || !sourceCode || !destCode || sourceCode === destCode) {
      res.status(400).json({ error: 'Provide a 4–5 digit train number, valid name, and distinct stations.' });
      return;
    }

    const src = db.prepare('SELECT station_id FROM stations WHERE station_code = ?').get(sourceCode) as
      | { station_id: string }
      | undefined;
    const dst = db.prepare('SELECT station_id FROM stations WHERE station_code = ?').get(destCode) as
      | { station_id: string }
      | undefined;

    if (!src || !dst) {
      res.status(404).json({ error: 'Source or destination station code not found.' });
      return;
    }

    const exists = db.prepare('SELECT train_id FROM trains WHERE train_number = ?').get(trainNumber);
    if (exists) {
      res.status(409).json({ error: `Train number ${trainNumber} already exists.` });
      return;
    }

    db.exec('BEGIN IMMEDIATE;');
    try {
      const trainId = `tr-${trainNumber}`;
      db.prepare(`
        INSERT INTO trains (train_id, train_number, train_name, train_type, operating_days, is_active)
        VALUES (?, ?, ?, ?, 'Daily', 1)
      `).run(trainId, trainNumber, trainName, trainType);

      db.prepare(`
        INSERT INTO routes (route_id, train_id, station_id, stop_order, arrival_time, departure_time, distance_km, day_offset)
        VALUES (?, ?, ?, 1, ?, ?, 0, 0), (?, ?, ?, 2, ?, ?, ?, 0)
      `).run(
        crypto.randomUUID(), trainId, src.station_id, departureTime, departureTime,
        crypto.randomUUID(), trainId, dst.station_id, arrivalTime, arrivalTime, distanceKm
      );

      const coachId = `${trainId}-${travelClass}1`;
      const mult = CLASS_RATES[travelClass] ?? 2.1;
      db.prepare(`
        INSERT INTO coaches (coach_id, train_id, coach_code, travel_class, total_seats, fare_multiplier)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(coachId, trainId, `${travelClass}1`, travelClass, seatCount, mult);

      const berths = travelClass === 'CC' ? ['WS', 'MS', 'AS'] : ['LB', 'MB', 'UB', 'SL', 'SU'];
      const insertSeat = db.prepare(`
        INSERT INTO seats (seat_id, coach_id, seat_number, berth_type, is_window)
        VALUES (?, ?, ?, ?, ?)
      `);
      for (let i = 1; i <= seatCount; i++) {
        const b = berths[(i - 1) % berths.length];
        insertSeat.run(`${coachId}-${i}`, coachId, i, b, b === 'LB' || b === 'WS' || b === 'SL' ? 1 : 0);
      }

      const insertSched = db.prepare(`
        INSERT INTO train_schedules (schedule_id, train_id, journey_date, status, base_fare_per_km, dynamic_multiplier)
        VALUES (?, ?, ?, 'ON_TIME', 0.90, 1.0)
      `);
      for (let d = 0; d < 14; d++) {
        const dt = new Date();
        dt.setUTCDate(dt.getUTCDate() + d);
        insertSched.run(crypto.randomUUID(), trainId, dt.toISOString().slice(0, 10));
      }

      db.exec('COMMIT;');
      res.status(201).json({ trainId, trainNumber, trainName });
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create train.' });
    }
  });

  app.patch('/api/admin/schedules/:scheduleId', requireAdmin, (req, res) => {
    const status = req.body?.status;
    const dynamicMultiplier = Number(req.body?.dynamicMultiplier);
    if (!['ON_TIME', 'DELAYED', 'CANCELLED'].includes(status) || !Number.isFinite(dynamicMultiplier)) {
      res.status(400).json({ error: 'Invalid schedule status or multiplier.' });
      return;
    }

    db.prepare(`UPDATE train_schedules SET status = ?, dynamic_multiplier = ? WHERE schedule_id = ?`).run(
      status,
      Math.max(0.8, Math.min(2.5, dynamicMultiplier)),
      req.params.scheduleId
    );
    res.json({ updated: true });
  });

  // Live Concurrency & DP Packing Benchmark Endpoint (Actual Measured Timings)
  app.post('/api/admin/concurrency-test', requireAdmin, async (req, res) => {
    const concurrentRequests = Math.max(2, Math.min(30, Number(req.body?.concurrentRequests) || 12));
    const availableCapacity = Math.max(1, Math.min(20, Number(req.body?.availableCapacity) || 6));

    // Create an isolated ephemeral test train & schedule, run parallel competing bookings, verify zero double-booking, then clean up
    const testId = crypto.randomUUID().slice(0, 6);
    const trainId = `tr-sim-${testId}`;
    const coachId = `${trainId}-B1`;
    const scheduleId = crypto.randomUUID();
    const journeyDate = new Date().toISOString().slice(0, 10);

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(`
        INSERT INTO trains (train_id, train_number, train_name, train_type, is_active)
        VALUES (?, ?, 'Concurrency Stress Test Train', 'Benchmark Sim', 0)
      `).run(trainId, `9${crypto.randomInt(1000, 9999)}`);

      db.prepare(`
        INSERT INTO routes (route_id, train_id, station_id, stop_order, arrival_time, departure_time, distance_km)
        VALUES (?, ?, 'st-ndls', 1, '09:00', '09:00', 0), (?, ?, 'st-cnb', 2, '13:30', '13:30', 440)
      `).run(crypto.randomUUID(), trainId, crypto.randomUUID(), trainId);

      db.prepare(`
        INSERT INTO train_schedules (schedule_id, train_id, journey_date, status)
        VALUES (?, ?, ?, 'ON_TIME')
      `).run(scheduleId, trainId, journeyDate);

      db.prepare(`
        INSERT INTO coaches (coach_id, train_id, coach_code, travel_class, total_seats, fare_multiplier)
        VALUES (?, ?, 'B1', '3A', ?, 2.15)
      `).run(coachId, trainId, availableCapacity);

      const insSeat = db.prepare(`
        INSERT INTO seats (seat_id, coach_id, seat_number, berth_type, is_window)
        VALUES (?, ?, ?, 'LB', 1)
      `);
      for (let i = 1; i <= availableCapacity; i++) {
        insSeat.run(`${coachId}-${i}`, coachId, i);
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Stress test setup failed.' });
      return;
    }

    const totalStart = performance.now();
    const tasks = Array.from({ length: concurrentRequests }, (_, idx) =>
      Promise.resolve().then(() => {
        return runBookingTransaction({
          userId: null,
          trainId,
          scheduleId,
          sourceStationId: 'st-ndls',
          destinationStationId: 'st-cnb',
          journeyDate,
          travelClass: '3A',
          passengers: [
            {
              fullName: `Concurrent Tester ${idx + 1}`,
              age: idx % 3 === 0 ? 64 : 29,
              gender: 'M',
              berthPreference: 'LB',
            },
          ],
          paymentMethod: 'UPI_SIM',
          maskedInstrument: 'stress-test@rail',
          totalFare: 1035,
        });
      })
    );

    const outcomes = await Promise.all(tasks);
    const totalElapsedMs = Number((performance.now() - totalStart).toFixed(2));

    const duplicateCheck = db
      .prepare(`
        SELECT seat_id, COUNT(*) AS cnt
        FROM reservations
        WHERE schedule_id = ? AND status = 'CONFIRMED'
        GROUP BY seat_id
        HAVING cnt > 1
      `)
      .all(scheduleId);

    const confirmedCount = outcomes.filter((o) => o.bookingStatus === 'CONFIRMED').length;
    const waitlistedCount = outcomes.filter((o) => o.bookingStatus === 'WAITLISTED').length;
    const avgTxnMs = Number(
      (outcomes.reduce((acc, o) => acc + o.transactionMs, 0) / outcomes.length).toFixed(3)
    );

    // Also evaluate Dynamic Programming group-packing benchmark on realistic pending group sizes
    const dpDemo = solveDpCoachPacking([2, 4, 3, 1, 5, 2], availableCapacity);

    // Clean up temporary benchmark rows
    db.prepare('DELETE FROM pnr_records WHERE schedule_id = ?').run(scheduleId);
    db.prepare('DELETE FROM trains WHERE train_id = ?').run(trainId);

    res.json({
      concurrentRequests,
      availableCapacity,
      confirmedCount,
      waitlistedCount,
      duplicateSeatAssignments: duplicateCheck.length,
      totalElapsedMs,
      avgTransactionMs: avgTxnMs,
      dpPackingBenchmark: dpDemo,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RailGrid server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
