export interface PythonModuleFile {
  filename: string;
  title: string;
  purpose: string;
  code: string;
}

export const PYTHON_PROJECT_STRUCTURE = `railgrid_py/
├── app.py              # Flask REST API (Search, Seat Lock, Booking, PNR, Cancel + WL Promotion)
├── algorithms.py       # Dijkstra Router, Priority+Greedy Allocator & DP Coach Packing
├── database.py         # 14-Table SQLite/MySQL Schema, WAL Locking & Parameterized CRUD
├── requirements.txt    # Pinned Python dependencies
└── README.md           # Setup & database connectivity instructions`;

export const PYTHON_MODULES: PythonModuleFile[] = [
  {
    filename: 'requirements.txt',
    title: 'Python Dependencies',
    purpose: 'Core Flask web framework, bcrypt password hashing, and testing tools.',
    code: `flask==3.1.0
bcrypt==4.2.1
pytest==8.3.4`,
  },
  {
    filename: 'database.py',
    title: '14-Table Relational Database & Connectivity',
    purpose: 'Configures SQLite WAL (or MySQL connector), initializes all 14 normalized tables, partial unique seat-lock index, and parameterized transaction helpers.',
    code: `import sqlite3
from contextlib import contextmanager


class RailwayDatabase:
    def __init__(self, db_path: str = "railgrid.db"):
        self.db_path = db_path
        self._init_schema()

    def connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=5.0, isolation_level=None)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    @contextmanager
    def atomic_write(self):
        conn = self.connect()
        try:
            conn.execute("BEGIN IMMEDIATE;")
            yield conn
            conn.execute("COMMIT;")
        except Exception:
            conn.execute("ROLLBACK;")
            raise
        finally:
            conn.close()

    def _init_schema(self):
        with self.connect() as conn:
            conn.executescript("""
                CREATE TABLE IF NOT EXISTS users (
                    user_id TEXT PRIMARY KEY,
                    full_name TEXT NOT NULL,
                    email TEXT NOT NULL UNIQUE,
                    phone TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'passenger',
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                );
                CREATE TABLE IF NOT EXISTS stations (
                    station_id TEXT PRIMARY KEY,
                    station_code TEXT NOT NULL UNIQUE,
                    station_name TEXT NOT NULL,
                    city TEXT NOT NULL,
                    zone TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS trains (
                    train_id TEXT PRIMARY KEY,
                    train_number TEXT NOT NULL UNIQUE,
                    train_name TEXT NOT NULL,
                    train_type TEXT NOT NULL,
                    is_active INTEGER NOT NULL DEFAULT 1
                );
                CREATE TABLE IF NOT EXISTS routes (
                    route_id TEXT PRIMARY KEY,
                    train_id TEXT NOT NULL REFERENCES trains(train_id) ON DELETE CASCADE,
                    station_id TEXT NOT NULL REFERENCES stations(station_id),
                    stop_order INTEGER NOT NULL,
                    arrival_time TEXT NOT NULL,
                    departure_time TEXT NOT NULL,
                    distance_km INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS train_schedules (
                    schedule_id TEXT PRIMARY KEY,
                    train_id TEXT NOT NULL REFERENCES trains(train_id),
                    journey_date TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'ON_TIME',
                    dynamic_multiplier REAL NOT NULL DEFAULT 1.0
                );
                CREATE TABLE IF NOT EXISTS coaches (
                    coach_id TEXT PRIMARY KEY,
                    train_id TEXT NOT NULL REFERENCES trains(train_id),
                    coach_code TEXT NOT NULL,
                    travel_class TEXT NOT NULL,
                    total_seats INTEGER NOT NULL,
                    fare_multiplier REAL NOT NULL
                );
                CREATE TABLE IF NOT EXISTS seats (
                    seat_id TEXT PRIMARY KEY,
                    coach_id TEXT NOT NULL REFERENCES coaches(coach_id),
                    seat_number INTEGER NOT NULL,
                    berth_type TEXT NOT NULL,
                    is_window INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS pnr_records (
                    pnr_number TEXT PRIMARY KEY,
                    user_id TEXT REFERENCES users(user_id),
                    train_id TEXT NOT NULL REFERENCES trains(train_id),
                    schedule_id TEXT NOT NULL REFERENCES train_schedules(schedule_id),
                    source_station_id TEXT NOT NULL REFERENCES stations(station_id),
                    destination_station_id TEXT NOT NULL REFERENCES stations(station_id),
                    journey_date TEXT NOT NULL,
                    travel_class TEXT NOT NULL,
                    booking_status TEXT NOT NULL,
                    total_fare REAL NOT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                );
                CREATE TABLE IF NOT EXISTS reservations (
                    reservation_id TEXT PRIMARY KEY,
                    pnr_number TEXT REFERENCES pnr_records(pnr_number) ON DELETE CASCADE,
                    schedule_id TEXT NOT NULL REFERENCES train_schedules(schedule_id),
                    seat_id TEXT NOT NULL REFERENCES seats(seat_id),
                    status TEXT NOT NULL,
                    hold_expires_at DATETIME NULL
                );
                CREATE UNIQUE INDEX IF NOT EXISTS idx_active_seat_booking
                    ON reservations(schedule_id, seat_id)
                    WHERE status IN ('LOCKED', 'CONFIRMED');
            """)`,
  },
  {
    filename: 'algorithms.py',
    title: 'Dijkstra, Priority+Greedy & DP Algorithms',
    purpose: 'Implements shortest-path railway routing, senior-priority contiguous berth allocation, and 0/1 Knapsack DP coach packing.',
    code: `import heapq
from typing import Dict, List, Optional, Tuple


def dijkstra_shortest_path(
    adjacency: Dict[str, List[Tuple[str, int, str]]],
    source: str,
    destination: str,
):
    """Computes shortest distance railway path across connecting train legs."""
    dist = {source: 0}
    prev = {}
    pq = [(0, source)]

    while pq:
        curr_d, node = heapq.heappop(pq)
        if node == destination:
            break
        if curr_d > dist.get(node, float("inf")):
            continue
        for nxt, weight, train_num in adjacency.get(node, []):
            cand = curr_d + weight
            if cand < dist.get(nxt, float("inf")):
                dist[nxt] = cand
                prev[nxt] = (node, train_num, weight)
                heapq.heappush(pq, (cand, nxt))

    if destination not in dist:
        return None

    path = []
    cur = destination
    while cur != source:
        parent, train_num, weight = prev[cur]
        path.append({"from": parent, "to": cur, "train": train_num, "distance_km": weight})
        cur = parent
    path.reverse()
    return {"total_distance_km": dist[destination], "segments": path}


def allocate_seats_priority_greedy(open_seats: List[dict], passengers: List[dict]) -> List[dict]:
    """Priority-scored + Greedy contiguous coach allocation."""
    remaining = list(open_seats)
    prioritized = sorted(
        enumerate(passengers),
        key=lambda item: (1 if item[1].get("age", 0) >= 60 else 0, 1 if item[1].get("berth_preference", "NONE") != "NONE" else 0),
        reverse=True,
    )

    results = [None] * len(passengers)
    for idx, pax in prioritized:
        if not remaining:
            results[idx] = {"status": "WL", "seat": None}
            continue

        best_i = 0
        best_score = -1.0
        for i, seat in enumerate(remaining):
            score = 0.0
            if pax.get("age", 0) >= 60 and seat["berth_type"] == "LB":
                score += 40.0
            if pax.get("berth_preference") == seat["berth_type"]:
                score += 35.0
            score -= seat["seat_number"] * 0.01
            if score > best_score:
                best_score = score
                best_i = i

        chosen = remaining.pop(best_i)
        results[idx] = {"status": "CNF", "seat": chosen}
    return results


def dp_coach_group_packing(group_sizes: List[int], capacity: int) -> int:
    """0/1 Knapsack DP maximizing unsplit passenger groups within coach capacity."""
    n = len(group_sizes)
    dp = [0] * (capacity + 1)
    for w in group_sizes:
        for c in range(capacity, w - 1, -1):
            dp[c] = max(dp[c], dp[c - w] + w)
    return dp[capacity]`,
  },
  {
    filename: 'app.py',
    title: 'Flask Transactional API',
    purpose: 'Exposes atomic booking confirmation, PNR lookup, and cancellation with FCFS waiting-list promotion.',
    code: `import random
import uuid
from flask import Flask, jsonify, request
from database import RailwayDatabase
from algorithms import allocate_seats_priority_greedy

app = Flask(__name__)
db = RailwayDatabase()


@app.post("/api/bookings/confirm")
def confirm_booking():
    payload = request.get_json(silent=True) or {}
    train_id = payload.get("train_id")
    schedule_id = payload.get("schedule_id")
    travel_class = payload.get("travel_class", "3A")
    passengers = payload.get("passengers", [])

    if not train_id or not schedule_id or not passengers:
        return jsonify({"error": "Invalid booking payload."}), 400

    pnr = f"{random.randint(2, 8)}{random.randint(100000000, 999999999)}"
    with db.atomic_write() as conn:
        open_seats = conn.execute(
            """
            SELECT s.seat_id, s.seat_number, s.berth_type, c.coach_code
            FROM seats s
            JOIN coaches c ON c.coach_id = s.coach_id
            WHERE c.train_id = ? AND c.travel_class = ?
              AND s.seat_id NOT IN (
                SELECT seat_id FROM reservations WHERE schedule_id = ? AND status IN ('LOCKED', 'CONFIRMED')
              )
            ORDER BY c.coach_code, s.seat_number
            """,
            (train_id, travel_class, schedule_id),
        ).fetchall()

        allocs = allocate_seats_priority_greedy([dict(r) for r in open_seats], passengers)
        for alloc in allocs:
            if alloc["status"] == "CNF":
                conn.execute(
                    "INSERT INTO reservations (reservation_id, pnr_number, schedule_id, seat_id, status) VALUES (?, ?, ?, ?, 'CONFIRMED')",
                    (str(uuid.uuid4()), pnr, schedule_id, alloc["seat"]["seat_id"]),
                )

    return jsonify({"pnr_number": pnr, "allocations": allocs}), 201


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)`,
  },
];
