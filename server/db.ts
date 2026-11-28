import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.resolve(DATA_DIR, 'railgrid.db');

export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

export function initSchemaAndSeed(): void {
  db.exec(`
    -- 1. Users Table
    CREATE TABLE IF NOT EXISTS users (
      user_id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'passenger' CHECK (role IN ('passenger', 'admin')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- 2. Admin Details Table
    CREATE TABLE IF NOT EXISTS admin_details (
      admin_id TEXT PRIMARY KEY,
      user_id TEXT NULL REFERENCES users(user_id) ON DELETE SET NULL,
      employee_code TEXT NOT NULL UNIQUE,
      department TEXT NOT NULL,
      clearance_level TEXT NOT NULL,
      passcode_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- 3. Stations Table
    CREATE TABLE IF NOT EXISTS stations (
      station_id TEXT PRIMARY KEY,
      station_code TEXT NOT NULL UNIQUE,
      station_name TEXT NOT NULL,
      city TEXT NOT NULL,
      zone TEXT NOT NULL,
      platform_count INTEGER NOT NULL DEFAULT 6
    );

    -- 4. Trains Table
    CREATE TABLE IF NOT EXISTS trains (
      train_id TEXT PRIMARY KEY,
      train_number TEXT NOT NULL UNIQUE,
      train_name TEXT NOT NULL,
      train_type TEXT NOT NULL,
      operating_days TEXT NOT NULL DEFAULT 'Daily',
      is_active INTEGER NOT NULL DEFAULT 1
    );

    -- 5. Routes Table
    CREATE TABLE IF NOT EXISTS routes (
      route_id TEXT PRIMARY KEY,
      train_id TEXT NOT NULL REFERENCES trains(train_id) ON DELETE CASCADE,
      station_id TEXT NOT NULL REFERENCES stations(station_id) ON DELETE CASCADE,
      stop_order INTEGER NOT NULL,
      arrival_time TEXT NOT NULL,
      departure_time TEXT NOT NULL,
      distance_km INTEGER NOT NULL,
      day_offset INTEGER NOT NULL DEFAULT 0,
      UNIQUE (train_id, stop_order),
      UNIQUE (train_id, station_id)
    );

    -- 6. Train Schedules Table
    CREATE TABLE IF NOT EXISTS train_schedules (
      schedule_id TEXT PRIMARY KEY,
      train_id TEXT NOT NULL REFERENCES trains(train_id) ON DELETE CASCADE,
      journey_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ON_TIME' CHECK (status IN ('ON_TIME', 'DELAYED', 'CANCELLED')),
      base_fare_per_km REAL NOT NULL DEFAULT 0.90,
      dynamic_multiplier REAL NOT NULL DEFAULT 1.0,
      UNIQUE (train_id, journey_date)
    );

    -- 7. Coaches Table
    CREATE TABLE IF NOT EXISTS coaches (
      coach_id TEXT PRIMARY KEY,
      train_id TEXT NOT NULL REFERENCES trains(train_id) ON DELETE CASCADE,
      coach_code TEXT NOT NULL,
      travel_class TEXT NOT NULL CHECK (travel_class IN ('1A', '2A', '3A', 'SL', 'CC')),
      total_seats INTEGER NOT NULL,
      fare_multiplier REAL NOT NULL,
      UNIQUE (train_id, coach_code)
    );

    -- 8. Seats Table
    CREATE TABLE IF NOT EXISTS seats (
      seat_id TEXT PRIMARY KEY,
      coach_id TEXT NOT NULL REFERENCES coaches(coach_id) ON DELETE CASCADE,
      seat_number INTEGER NOT NULL,
      berth_type TEXT NOT NULL CHECK (berth_type IN ('LB', 'MB', 'UB', 'SL', 'SU', 'WS', 'MS', 'AS')),
      is_window INTEGER NOT NULL DEFAULT 0,
      UNIQUE (coach_id, seat_number)
    );

    -- 9. PNR Records Table
    CREATE TABLE IF NOT EXISTS pnr_records (
      pnr_number TEXT PRIMARY KEY,
      user_id TEXT NULL REFERENCES users(user_id) ON DELETE SET NULL,
      train_id TEXT NOT NULL REFERENCES trains(train_id),
      schedule_id TEXT NOT NULL REFERENCES train_schedules(schedule_id),
      source_station_id TEXT NOT NULL REFERENCES stations(station_id),
      destination_station_id TEXT NOT NULL REFERENCES stations(station_id),
      journey_date TEXT NOT NULL,
      travel_class TEXT NOT NULL,
      booking_status TEXT NOT NULL CHECK (booking_status IN ('CONFIRMED', 'PARTIAL_WL', 'WAITLISTED', 'CANCELLED')),
      total_fare REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- 10. Reservations Table (Concurrency-guarded Seat Locks & Confirmed Berths)
    CREATE TABLE IF NOT EXISTS reservations (
      reservation_id TEXT PRIMARY KEY,
      pnr_number TEXT NULL REFERENCES pnr_records(pnr_number) ON DELETE CASCADE,
      schedule_id TEXT NOT NULL REFERENCES train_schedules(schedule_id) ON DELETE CASCADE,
      seat_id TEXT NOT NULL REFERENCES seats(seat_id) ON DELETE CASCADE,
      lock_token TEXT NULL,
      status TEXT NOT NULL CHECK (status IN ('LOCKED', 'CONFIRMED', 'CANCELLED', 'EXPIRED')),
      hold_expires_at TEXT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- 11. Passengers Table
    CREATE TABLE IF NOT EXISTS passengers (
      passenger_id TEXT PRIMARY KEY,
      pnr_number TEXT NOT NULL REFERENCES pnr_records(pnr_number) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      age INTEGER NOT NULL,
      gender TEXT NOT NULL CHECK (gender IN ('M', 'F', 'O')),
      berth_preference TEXT NOT NULL DEFAULT 'NONE',
      assigned_seat_id TEXT NULL REFERENCES seats(seat_id),
      current_status TEXT NOT NULL CHECK (current_status IN ('CNF', 'RAC', 'WL', 'CAN')),
      waitlist_number INTEGER NULL
    );

    -- 12. Payments Table (Tokenized Only - Zero Raw PAN/CVV Storage)
    CREATE TABLE IF NOT EXISTS payments (
      payment_id TEXT PRIMARY KEY,
      pnr_number TEXT NOT NULL REFERENCES pnr_records(pnr_number) ON DELETE CASCADE,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('UPI_SIM', 'CARD_TOKEN_SIM', 'NETBANKING_SIM')),
      masked_instrument TEXT NOT NULL,
      transaction_ref TEXT NOT NULL UNIQUE,
      amount REAL NOT NULL,
      payment_status TEXT NOT NULL CHECK (payment_status IN ('SUCCESS', 'FAILED', 'REFUNDED')),
      paid_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- 13. Cancellations Table
    CREATE TABLE IF NOT EXISTS cancellations (
      cancellation_id TEXT PRIMARY KEY,
      pnr_number TEXT NOT NULL REFERENCES pnr_records(pnr_number) ON DELETE CASCADE,
      cancelled_passenger_count INTEGER NOT NULL,
      cancellation_fee REAL NOT NULL,
      refund_amount REAL NOT NULL,
      refund_status TEXT NOT NULL CHECK (refund_status IN ('PROCESSED_SIM', 'PENDING')),
      cancelled_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- 14. Waiting List Table (FCFS Queue)
    CREATE TABLE IF NOT EXISTS waiting_list (
      wl_id TEXT PRIMARY KEY,
      pnr_number TEXT NOT NULL REFERENCES pnr_records(pnr_number) ON DELETE CASCADE,
      passenger_id TEXT NOT NULL REFERENCES passengers(passenger_id) ON DELETE CASCADE,
      schedule_id TEXT NOT NULL REFERENCES train_schedules(schedule_id) ON DELETE CASCADE,
      travel_class TEXT NOT NULL,
      queue_position INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('WAITING', 'PROMOTED', 'CANCELLED')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      promoted_at TEXT NULL
    );

    -- Supporting Notifications Table
    CREATE TABLE IF NOT EXISTS notifications (
      notification_id TEXT PRIMARY KEY,
      user_id TEXT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      pnr_number TEXT NULL,
      event_type TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- Performance & Concurrency Indexes
    CREATE UNIQUE INDEX IF NOT EXISTS idx_active_seat_booking
      ON reservations(schedule_id, seat_id)
      WHERE status IN ('LOCKED', 'CONFIRMED');

    CREATE INDEX IF NOT EXISTS idx_routes_train_station ON routes(train_id, station_id, stop_order);
    CREATE INDEX IF NOT EXISTS idx_schedules_date ON train_schedules(journey_date, train_id);
    CREATE INDEX IF NOT EXISTS idx_pnr_user ON pnr_records(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_wl_fifo ON waiting_list(schedule_id, travel_class, status, queue_position);
  `);

  const stationCount = (db.prepare('SELECT COUNT(*) AS cnt FROM stations').get() as { cnt: number }).cnt;
  if (stationCount > 0) {
    ensureRollingSchedules();
    return;
  }

  seedSimulatedRailwayNetwork();
}

function getDateOffsetIso(daysFromNow: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromNow);
  return d.toISOString().slice(0, 10);
}

function ensureRollingSchedules(): void {
  const trains = db.prepare('SELECT train_id FROM trains WHERE is_active = 1').all() as Array<{ train_id: string }>;
  const insertSched = db.prepare(`
    INSERT OR IGNORE INTO train_schedules (schedule_id, train_id, journey_date, status, base_fare_per_km, dynamic_multiplier)
    VALUES (?, ?, ?, 'ON_TIME', 0.90, 1.0)
  `);

  for (const t of trains) {
    for (let day = 0; day < 14; day++) {
      const dateStr = getDateOffsetIso(day);
      insertSched.run(crypto.randomUUID(), t.train_id, dateStr);
    }
  }
}

function seedSimulatedRailwayNetwork(): void {
  const stations = [
    { id: 'st-ndls', code: 'NDLS', name: 'New Delhi Terminal', city: 'New Delhi', zone: 'NR', platforms: 16 },
    { id: 'st-agc', code: 'AGC', name: 'Agra Cantt Junction', city: 'Agra', zone: 'NCR', platforms: 6 },
    { id: 'st-cnb', code: 'CNB', name: 'Kanpur Central', city: 'Kanpur', zone: 'NCR', platforms: 10 },
    { id: 'st-pryj', code: 'PRYJ', name: 'Prayagraj Junction', city: 'Prayagraj', zone: 'NCR', platforms: 10 },
    { id: 'st-ddu', code: 'DDU', name: 'Pt. Deen Dayal Upadhyaya Jn', city: 'Mughalsarai', zone: 'ECR', platforms: 8 },
    { id: 'st-hwh', code: 'HWH', name: 'Howrah Terminal', city: 'Kolkata', zone: 'ER', platforms: 23 },
    { id: 'st-jhs', code: 'JHS', name: 'Virangana Lakshmibai Jhansi', city: 'Jhansi', zone: 'NCR', platforms: 8 },
    { id: 'st-bpl', code: 'BPL', name: 'Bhopal Junction', city: 'Bhopal', zone: 'WCR', platforms: 6 },
    { id: 'st-ngp', code: 'NGP', name: 'Nagpur Junction', city: 'Nagpur', zone: 'CR', platforms: 8 },
    { id: 'st-brc', code: 'BRC', name: 'Vadodara Junction', city: 'Vadodara', zone: 'WR', platforms: 7 },
    { id: 'st-mmct', code: 'MMCT', name: 'Mumbai Central', city: 'Mumbai', zone: 'WR', platforms: 9 },
    { id: 'st-sc', code: 'SC', name: 'Secunderabad Junction', city: 'Hyderabad', zone: 'SCR', platforms: 10 },
  ];

  const insertStation = db.prepare(`
    INSERT INTO stations (station_id, station_code, station_name, city, zone, platform_count)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const s of stations) {
    insertStation.run(s.id, s.code, s.name, s.city, s.zone, s.platforms);
  }

  const trains = [
    {
      id: 'tr-12302',
      number: '12302',
      name: 'Eastern Corridor Rajdhani Sim',
      type: 'Rajdhani Express (Simulated)',
      stops: [
        { sid: 'st-ndls', arr: '16:50', dep: '16:50', km: 0, day: 0 },
        { sid: 'st-cnb', arr: '21:30', dep: '21:35', km: 440, day: 0 },
        { sid: 'st-pryj', arr: '23:42', dep: '23:45', km: 635, day: 0 },
        { sid: 'st-ddu', arr: '01:35', dep: '01:45', km: 787, day: 1 },
        { sid: 'st-hwh', arr: '09:55', dep: '09:55', km: 1450, day: 1 },
      ],
      coaches: [
        { code: 'H1', cls: '1A', seats: 8, mult: 5.1 },
        { code: 'A1', cls: '2A', seats: 12, mult: 3.2 },
        { code: 'B1', cls: '3A', seats: 16, mult: 2.2 },
        { code: 'B2', cls: '3A', seats: 16, mult: 2.2 },
      ],
    },
    {
      id: 'tr-12952',
      number: '12952',
      name: 'Western Trunk Express Sim',
      type: 'Superfast Express (Simulated)',
      stops: [
        { sid: 'st-ndls', arr: '16:55', dep: '16:55', km: 0, day: 0 },
        { sid: 'st-agc', arr: '19:10', dep: '19:15', km: 195, day: 0 },
        { sid: 'st-brc', arr: '04:05', dep: '04:12', km: 992, day: 1 },
        { sid: 'st-mmct', arr: '08:35', dep: '08:35', km: 1384, day: 1 },
      ],
      coaches: [
        { code: 'A1', cls: '2A', seats: 12, mult: 3.1 },
        { code: 'B1', cls: '3A', seats: 16, mult: 2.15 },
        { code: 'S1', cls: 'SL', seats: 24, mult: 0.9 },
      ],
    },
    {
      id: 'tr-12002',
      number: '12002',
      name: 'Central Shatabdi Link Sim',
      type: 'Shatabdi Chair Car (Simulated)',
      stops: [
        { sid: 'st-ndls', arr: '06:00', dep: '06:00', km: 0, day: 0 },
        { sid: 'st-agc', arr: '07:50', dep: '07:55', km: 195, day: 0 },
        { sid: 'st-jhs', arr: '10:35', dep: '10:40', km: 410, day: 0 },
        { sid: 'st-bpl', arr: '14:05', dep: '14:05', km: 702, day: 0 },
      ],
      coaches: [
        { code: 'C1', cls: 'CC', seats: 20, mult: 1.85 },
        { code: 'C2', cls: 'CC', seats: 20, mult: 1.85 },
      ],
    },
    {
      id: 'tr-12724',
      number: '12724',
      name: 'Deccan Trunk Mail Sim',
      type: 'Superfast Mail (Simulated)',
      stops: [
        { sid: 'st-bpl', arr: '15:10', dep: '15:20', km: 0, day: 0 },
        { sid: 'st-ngp', arr: '21:15', dep: '21:25', km: 390, day: 0 },
        { sid: 'st-sc', arr: '06:10', dep: '06:10', km: 968, day: 1 },
      ],
      coaches: [
        { code: 'A1', cls: '2A', seats: 12, mult: 3.1 },
        { code: 'B1', cls: '3A', seats: 16, mult: 2.1 },
        { code: 'S1', cls: 'SL', seats: 24, mult: 0.85 },
        { code: 'S2', cls: 'SL', seats: 24, mult: 0.85 },
      ],
    },
    {
      id: 'tr-12160',
      number: '12160',
      name: 'Ganga-Vindhya Connector Sim',
      type: 'Intercity Express (Simulated)',
      stops: [
        { sid: 'st-pryj', arr: '08:15', dep: '08:15', km: 0, day: 0 },
        { sid: 'st-cnb', arr: '10:45', dep: '10:50', km: 195, day: 0 },
        { sid: 'st-jhs', arr: '14:15', dep: '14:22', km: 415, day: 0 },
        { sid: 'st-bpl', arr: '18:30', dep: '18:30', km: 707, day: 0 },
      ],
      coaches: [
        { code: 'B1', cls: '3A', seats: 16, mult: 2.1 },
        { code: 'S1', cls: 'SL', seats: 24, mult: 0.85 },
      ],
    },
  ];

  const insertTrain = db.prepare(`
    INSERT INTO trains (train_id, train_number, train_name, train_type, operating_days, is_active)
    VALUES (?, ?, ?, ?, 'Daily', 1)
  `);
  const insertRoute = db.prepare(`
    INSERT INTO routes (route_id, train_id, station_id, stop_order, arrival_time, departure_time, distance_km, day_offset)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertCoach = db.prepare(`
    INSERT INTO coaches (coach_id, train_id, coach_code, travel_class, total_seats, fare_multiplier)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertSeat = db.prepare(`
    INSERT INTO seats (seat_id, coach_id, seat_number, berth_type, is_window)
    VALUES (?, ?, ?, ?, ?)
  `);

  const sleeperCycle: Array<'LB' | 'MB' | 'UB' | 'LB' | 'MB' | 'UB' | 'SL' | 'SU'> = [
    'LB', 'MB', 'UB', 'LB', 'MB', 'UB', 'SL', 'SU',
  ];
  const ac2Cycle: Array<'LB' | 'UB' | 'LB' | 'UB' | 'SL' | 'SU'> = ['LB', 'UB', 'LB', 'UB', 'SL', 'SU'];
  const ccCycle: Array<'WS' | 'MS' | 'AS' | 'AS' | 'WS'> = ['WS', 'MS', 'AS', 'AS', 'WS'];

  for (const t of trains) {
    insertTrain.run(t.id, t.number, t.name, t.type);

    t.stops.forEach((stop, idx) => {
      insertRoute.run(
        crypto.randomUUID(),
        t.id,
        stop.sid,
        idx + 1,
        stop.arr,
        stop.dep,
        stop.km,
        stop.day
      );
    });

    for (const c of t.coaches) {
      const coachId = `${t.id}-${c.code}`;
      insertCoach.run(coachId, t.id, c.code, c.cls, c.seats, c.mult);

      for (let num = 1; num <= c.seats; num++) {
        let berth: string;
        if (c.cls === 'CC') {
          berth = ccCycle[(num - 1) % ccCycle.length];
        } else if (c.cls === '2A' || c.cls === '1A') {
          berth = ac2Cycle[(num - 1) % ac2Cycle.length];
        } else {
          berth = sleeperCycle[(num - 1) % sleeperCycle.length];
        }
        const isWindow = berth === 'LB' || berth === 'SL' || berth === 'SU' || berth === 'WS' ? 1 : 0;
        insertSeat.run(`${coachId}-${num}`, coachId, num, berth, isWindow);
      }
    }
  }

  ensureRollingSchedules();

  // Seed 2 realistic sample PNR records (one CONFIRMED, one nearly-full demo on tomorrow's 12302)
  const tomorrow = getDateOffsetIso(1);
  const schedRow = db
    .prepare('SELECT schedule_id FROM train_schedules WHERE train_id = ? AND journey_date = ?')
    .get('tr-12302', tomorrow) as { schedule_id: string } | undefined;

  if (schedRow) {
    const samplePnr = '4829104752';
    db.prepare(`
      INSERT INTO pnr_records (
        pnr_number, user_id, train_id, schedule_id, source_station_id, destination_station_id,
        journey_date, travel_class, booking_status, total_fare
      ) VALUES (?, NULL, 'tr-12302', ?, 'st-ndls', 'st-hwh', ?, '3A', 'CONFIRMED', 5742.0)
    `).run(samplePnr, schedRow.schedule_id, tomorrow);

    const seats = db
      .prepare("SELECT seat_id FROM seats WHERE coach_id = 'tr-12302-B1' ORDER BY seat_number LIMIT 2")
      .all() as Array<{ seat_id: string }>;

    if (seats.length === 2) {
      const resId1 = crypto.randomUUID();
      const resId2 = crypto.randomUUID();
      db.prepare(`
        INSERT INTO reservations (reservation_id, pnr_number, schedule_id, seat_id, status)
        VALUES (?, ?, ?, ?, 'CONFIRMED')
      `).run(resId1, samplePnr, schedRow.schedule_id, seats[0].seat_id);
      db.prepare(`
        INSERT INTO reservations (reservation_id, pnr_number, schedule_id, seat_id, status)
        VALUES (?, ?, ?, ?, 'CONFIRMED')
      `).run(resId2, samplePnr, schedRow.schedule_id, seats[1].seat_id);

      db.prepare(`
        INSERT INTO passengers (passenger_id, pnr_number, full_name, age, gender, berth_preference, assigned_seat_id, current_status)
        VALUES (?, ?, 'Aarav Sharma', 64, 'M', 'LB', ?, 'CNF'),
               (?, ?, 'Meera Sharma', 58, 'F', 'MB', ?, 'CNF')
      `).run(crypto.randomUUID(), samplePnr, seats[0].seat_id, crypto.randomUUID(), samplePnr, seats[1].seat_id);

      db.prepare(`
        INSERT INTO payments (payment_id, pnr_number, payment_method, masked_instrument, transaction_ref, amount, payment_status)
        VALUES (?, ?, 'UPI_SIM', 'demo-upi@rail', 'TXN-SEED-9021', 5742.0, 'SUCCESS')
      `).run(crypto.randomUUID(), samplePnr);
    }
  }
}
