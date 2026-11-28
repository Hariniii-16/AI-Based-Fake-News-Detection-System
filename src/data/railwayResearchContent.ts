export interface RailwayAlgorithmSpec {
  id: string;
  name: string;
  suitableDomain: string;
  suitabilityVerdict: 'Primary Production Choice' | 'Specialized Use Case' | 'Not Suited for Passenger Queues';
  workingPrinciple: string;
  advantages: string[];
  disadvantages: string[];
  timeComplexity: string;
  spaceComplexity: string;
  optimizationNote: string;
}

export const RAILWAY_ALGORITHMS: RailwayAlgorithmSpec[] = [
  {
    id: 'fcfs',
    name: 'First Come First Served (FCFS)',
    suitableDomain: 'Waiting-List (WL) Promotion & Transaction Serialization',
    suitabilityVerdict: 'Primary Production Choice',
    workingPrinciple:
      'Maintains a strict FIFO queue indexed by (schedule_id, travel_class, queue_position). Whenever a confirmed berth is cancelled, the earliest waitlisted passenger (lowest queue_position) is promoted atomically.',
    advantages: [
      'Deterministic fairness and full auditability for passengers tracking WL position',
      'O(1) dequeue / promotion using composite B-Tree index',
    ],
    disadvantages: [
      'Does not optimize group contiguity across multi-passenger reservations on its own',
      'Must be paired with database row/table locking to preserve exact arrival order under concurrency',
    ],
    timeComplexity: 'O(1) per enqueue / O(log N) indexed promotion',
    spaceComplexity: 'O(W) where W is waitlisted passenger count',
    optimizationNote: 'Indexed composite key (schedule_id, travel_class, status, queue_position) prevents full-table scans.',
  },
  {
    id: 'priority',
    name: 'Priority-Based Seat Allocation',
    suitableDomain: 'Passenger Berth Preference & Senior-Citizen Lower-Berth Quota',
    suitabilityVerdict: 'Primary Production Choice',
    workingPrinciple:
      'Assigns each passenger a deterministic priority weight (senior citizens age >= 60 receive highest priority for Lower Berths, followed by explicit berth preferences) and scores candidate seats accordingly.',
    advantages: [
      'Improves accessibility compliance and passenger satisfaction without manual intervention',
      'Composable with greedy coach-block heuristics',
    ],
    disadvantages: [
      'Requires tie-breaking rules when multiple high-priority passengers request scarce lower berths',
    ],
    timeComplexity: 'O(P log P + P · S) for P passengers in a booking and S open seats',
    spaceComplexity: 'O(S)',
    optimizationNote: 'Pre-filter seats to the requested travel class before scoring.',
  },
  {
    id: 'greedy',
    name: 'Greedy Algorithm (Contiguous Coach Co-Location)',
    suitableDomain: 'Multi-Passenger Family Seat Clustering & Fast Berth Matching',
    suitabilityVerdict: 'Primary Production Choice',
    workingPrinciple:
      'Scans coaches to locate the tightest contiguous block of open seats matching the group size, greedily allocating adjacent berths inside a single coach before scattering across coaches.',
    advantages: [
      'Fast single-pass decision making suitable for real-time sub-10ms checkout locking',
      'Keeps families and group bookings seated together in the same coach',
    ],
    disadvantages: [
      'Locally optimal choice for the current group may fragment single berths for future large groups',
    ],
    timeComplexity: 'O(S log S) across open seats in the selected class',
    spaceComplexity: 'O(S)',
    optimizationNote: 'Combined with Priority Scoring in server/algorithms.ts for hybrid group + preference allocation.',
  },
  {
    id: 'dijkstra',
    name: 'Shortest Path Algorithm (Dijkstra)',
    suitableDomain: 'Multi-Hop Connecting Route Discovery & Minimum Distance Pathfinding',
    suitabilityVerdict: 'Primary Production Choice',
    workingPrinciple:
      'Models railway stations as graph vertices and scheduled train legs as weighted directed edges (weighted by distance km or travel duration). Computes shortest paths when no single direct train serves a pair.',
    advantages: [
      'Guarantees globally optimal shortest distance/duration path for non-negative edge weights',
      'Discovers valid 1-stop or 2-stop connecting itineraries automatically',
    ],
    disadvantages: [
      'Pure static distance weighting ignores layover transfer time unless modeled via time-expanded edges',
    ],
    timeComplexity: 'O((V + E) log V) using binary min-heap',
    spaceComplexity: 'O(V + E)',
    optimizationNote: 'Graph edges cached in memory and refreshed only when routes are modified by Admin.',
  },
  {
    id: 'graph-route',
    name: 'Graph-Based Route Optimization (Time-Expanded / Yen K-Shortest)',
    suitableDomain: 'Alternative Transfer Itineraries & Corridor Load Distribution',
    suitabilityVerdict: 'Specialized Use Case',
    workingPrinciple:
      'Extends single shortest-path routing to time-expanded station-time nodes enforcing minimum transfer buffers (e.g., >= 45 min layover) and enumerating K alternative connecting corridors.',
    advantages: [
      'Prevents physically impossible connections where train B departs before train A arrives',
      'Offers passengers fallback routes during peak holiday congestion',
    ],
    disadvantages: [
      'Larger state space than static station graphs',
    ],
    timeComplexity: 'O(K · V · (E + V log V))',
    spaceComplexity: 'O(V · T + E)',
    optimizationNote: 'Prune transfer edges exceeding 6 hours layover to keep search real-time.',
  },
  {
    id: 'dp',
    name: 'Dynamic Programming (0/1 Knapsack Segment & Group Packing)',
    suitableDomain: 'Offline/Batch Group Packing & Multi-Segment Seat Utilization',
    suitabilityVerdict: 'Specialized Use Case',
    workingPrinciple:
      'Solves dp[i][c] = max(dp[i-1][c], dp[i-1][c - w_i] + v_i) to maximize seat occupancy or revenue across non-overlapping route segments or unsplit passenger groups within fixed coach capacity C.',
    advantages: [
      'Finds exact global optimum for capacity-constrained batch packing and revenue management',
      'Avoids greedy fragmentation waste on fixed-capacity coaches',
    ],
    disadvantages: [
      'Requires knowing the competing batch of requests upfront; unsuitable for instant single-user arrival without batching',
    ],
    timeComplexity: 'O(N · C) pseudo-polynomial where C is coach capacity (~72 berths)',
    spaceComplexity: 'O(N · C) or O(C) with 1D rolling array',
    optimizationNote: 'Because coach capacity C <= 72 is tiny, O(N · C) executes in < 0.2ms in the Admin Benchmark Lab.',
  },
  {
    id: 'round-robin',
    name: 'Round Robin Scheduling',
    suitableDomain: 'API Load Balancing Across Stateless Backend Workers (NOT Ticket Queues)',
    suitabilityVerdict: 'Not Suited for Passenger Queues',
    workingPrinciple:
      'Cycles requests sequentially across N worker instances or coach partitions in fixed time quanta/turns.',
    advantages: [
      'Distributes incoming HTTP search/PNR traffic evenly across stateless application replicas',
    ],
    disadvantages: [
      'Unsuitable for passenger seat allocation or waiting-list promotion because it ignores arrival priority (FCFS) and berth accessibility needs (Priority)',
    ],
    timeComplexity: 'O(1) per dispatch',
    spaceComplexity: 'O(1)',
    optimizationNote: 'Retained strictly at the Nginx/load-balancer layer, never inside reservation allocation logic.',
  },
];

export interface ModuleSpecification {
  number: number;
  name: string;
  description: string;
  input: string;
  process: string;
  output: string;
  algorithm: string;
  tables: string[];
  security: string;
  example: string;
}

export const PROJECT_MODULES: ModuleSpecification[] = [
  {
    number: 1,
    name: 'User Registration and Login Module',
    description: 'Authenticates passengers and railway administrators using salted password hashing and role-based session tokens.',
    input: 'Full name, email, phone number, password (or admin passcode).',
    process: 'Validates format, hashes password via scrypt + 16-byte random salt, verifies credentials with timingSafeEqual, issues HMAC-SHA256 Bearer token.',
    output: 'Authenticated user profile, role claim, and in-memory session token.',
    algorithm: 'Constant-time HMAC verification & scrypt KDF',
    tables: ['users', 'admin_details'],
    security: 'Never stores plaintext passwords; tokens stored in JS memory rather than localStorage.',
    example: 'Passenger registers with email -> scrypt hash saved -> subsequent login returns Bearer token.',
  },
  {
    number: 2,
    name: 'Train Search Module',
    description: 'Finds direct trains and shortest-path connecting routes between source and destination stations on a chosen date.',
    input: 'Source station code, destination station code, journey date.',
    process: 'Queries indexed route pairs where stop_order(src) < stop_order(dst), computes per-class occupancy and fares, and executes Dijkstra shortest-path fallback.',
    output: 'Matching direct trains, fares, class availability counts, and Dijkstra connecting path.',
    algorithm: 'Indexed B-Tree Join + Dijkstra Shortest Path',
    tables: ['stations', 'trains', 'routes', 'train_schedules', 'coaches'],
    security: 'Parameterized SQL bindings prevent injection via station codes.',
    example: 'Searching NDLS -> SC finds no direct train in seed network and returns Dijkstra 2-leg path NDLS -> BPL -> SC.',
  },
  {
    number: 3,
    name: 'Train Schedule Management Module',
    description: 'Maintains multi-stop timetables, arrival/departure timestamps, distances, and live delay/cancellation flags.',
    input: 'Train number, stop sequence, arrival/departure times, journey date, operational status.',
    process: 'Validates monotonic stop_order and distance_km; updates train_schedules status and dynamic fare multipliers.',
    output: 'Chronological station timetable and real-time schedule status.',
    algorithm: 'Ordered stop-sequence traversal',
    tables: ['trains', 'routes', 'train_schedules'],
    security: 'Schedule mutations restricted strictly to requireAdmin RBAC middleware.',
    example: 'Admin marks Train 12302 DELAYED with 1.1x multiplier for tomorrow.',
  },
  {
    number: 4,
    name: 'Seat Availability Module',
    description: 'Computes real-time open, locked, and confirmed seats per coach and travel class.',
    input: 'Train number, journey date, travel class.',
    process: 'Purges expired 120s holds, subtracts LOCKED and CONFIRMED reservations from coach seat inventory.',
    output: 'Coach-by-coach berth grid (AVAILABLE / LOCKED / CONFIRMED) + WL queue length.',
    algorithm: 'Set difference against indexed active reservations',
    tables: ['coaches', 'seats', 'reservations', 'waiting_list'],
    security: 'Exposes occupancy state without leaking occupant PII.',
    example: 'Coach B1 displays 16 berths with #1 and #2 marked CONFIRMED and #3–#16 AVAILABLE.',
  },
  {
    number: 5,
    name: 'Ticket Reservation Module',
    description: 'Orchestrates atomic multi-passenger checkout from temporary seat hold to confirmed PNR generation.',
    input: 'Train ID, schedule ID, source/destination IDs, travel class, 1–6 passengers, payment token.',
    process: 'Acquires temporary 120s seat lock, recomputes authoritative fare on server, promotes locks to CONFIRMED inside BEGIN IMMEDIATE transaction.',
    output: '10-digit PNR, booking status (CONFIRMED / PARTIAL_WL / WAITLISTED), and downloadable e-ticket.',
    algorithm: 'Pessimistic SQLite Transaction (BEGIN IMMEDIATE) + Partial Unique Index',
    tables: ['pnr_records', 'reservations', 'passengers', 'payments'],
    security: 'Server recomputes fare from DB distances (ignores client-tampered prices).',
    example: 'Passenger submits 2 travelers -> server holds 2 seats -> checkout commits PNR 4829104752.',
  },
  {
    number: 6,
    name: 'Seat Allocation Module',
    description: 'Assigns optimal berths prioritizing senior citizens and family group contiguity.',
    input: 'Open candidate seats + passenger ages, genders, and berth preferences.',
    process: 'Scores senior citizens (age >= 60) highest for LB, locates tightest contiguous coach block via Greedy heuristic, assigns best matching berths.',
    output: 'Per-passenger coach/seat assignment + transparent allocation reason.',
    algorithm: 'Priority-Based Scoring + Greedy Contiguous Block Heuristic',
    tables: ['seats', 'coaches', 'reservations', 'passengers'],
    security: 'Enforced inside atomic write lock to prevent two users receiving the same seat.',
    example: 'Passenger age 64 requesting LB is prioritized over younger passengers for Lower Berth B1-1.',
  },
  {
    number: 7,
    name: 'Payment Management Module',
    description: 'Simulates PCI-compliant tokenized payment capture and refund recording without storing sensitive card data.',
    input: 'Payment channel (UPI_SIM / CARD_TOKEN_SIM / NETBANKING_SIM), masked identifier, server-computed fare.',
    process: 'Explicitly rejects raw 12–19 digit card numbers or CVVs; generates unique transaction_ref and logs SUCCESS/REFUNDED status.',
    output: 'Verified payment receipt and transaction reference ID.',
    algorithm: 'Atomic commit coupled with reservation confirmation',
    tables: ['payments', 'pnr_records'],
    security: 'Zero raw PAN/CVV persistence; regex guard blocks accidental card entry.',
    example: 'Tokenized UPI handle rail-sim@upi records TXN-M4K9-8821 for Rs. 5,742.',
  },
  {
    number: 8,
    name: 'PNR Status Module',
    description: 'Provides real-time lookup of ticket status, assigned coach/berths, waiting-list position, and refund state.',
    input: '10-digit PNR number.',
    process: 'Validates 10-digit regex and joins pnr_records, passengers, seats, coaches, payments, and cancellations.',
    output: 'Live PNR status report and printable e-ticket.',
    algorithm: 'Primary-key O(1) B-Tree index lookup',
    tables: ['pnr_records', 'passengers', 'seats', 'coaches', 'payments', 'cancellations'],
    security: 'Strict 10-digit format validation and escaped rendering.',
    example: 'Entering 4829104752 returns Train 12302, CNF seats B1-1 (LB) and B1-2 (MB).',
  },
  {
    number: 9,
    name: 'Ticket Cancellation Module',
    description: 'Cancels active bookings, releases confirmed berths, calculates cancellation fees/refunds, and triggers WL promotion.',
    input: '10-digit PNR number.',
    process: 'Inside BEGIN IMMEDIATE, marks passengers CAN, frees CONFIRMED seats, computes 15% confirmed / Rs.60 WL fee, inserts cancellation record, and calls WL promoter.',
    output: 'Cancellation confirmation, refund breakdown, and list of promoted WL passengers.',
    algorithm: 'Atomic Release + Triggered FCFS Promotion',
    tables: ['pnr_records', 'passengers', 'reservations', 'cancellations', 'payments', 'waiting_list'],
    security: 'Idempotency check blocks double-cancellation refunds on already-cancelled PNRs.',
    example: 'Cancelling a 2-seat CNF booking refunds 85% and automatically promotes WL #1 and WL #2 to CNF.',
  },
  {
    number: 10,
    name: 'Waiting List Management Module',
    description: 'Queues overflow passengers in strict FCFS order and promotes them automatically when berths open.',
    input: 'Schedule ID, travel class, passenger IDs exceeding coach capacity.',
    process: 'Assigns sequential queue_position; upon cancellation, pops lowest queue_position with status=WAITING and assigns vacated seat_id.',
    output: 'Updated WL position or promotion to CNF.',
    algorithm: 'FCFS Queue (Indexed FIFO)',
    tables: ['waiting_list', 'passengers', 'reservations', 'pnr_records'],
    security: 'Transactional execution prevents two waiting passengers claiming one freed seat.',
    example: 'WL #1 passenger automatically transitions to CNF when an earlier passenger cancels.',
  },
  {
    number: 11,
    name: 'Notification Module',
    description: 'Generates auditable passenger event alerts for booking confirmation, cancellation, refund, and WL promotion.',
    input: 'User ID, PNR number, event type, status message.',
    process: 'Inserts event records atomically alongside reservation or promotion commits.',
    output: 'Timestamped notification feed visible in user account drawer/panel.',
    algorithm: 'Event-driven post-commit log',
    tables: ['notifications', 'users'],
    security: 'Authenticated user sees only notifications matching their user_id.',
    example: 'WL promotion automatically logs WL_PROMOTED alert for the promoted passenger.',
  },
  {
    number: 12,
    name: 'Admin Management Module',
    description: 'Central railway operations console to add trains, routes, coaches, schedules, and inspect operational ledgers.',
    input: 'Train details, source/destination stations, class capacity, schedule status/multiplier.',
    process: 'Validates admin Bearer token, atomically inserts trains/routes/coaches/seats/14-day schedules.',
    output: 'Updated railway fleet catalog and live table counts.',
    algorithm: 'Transactional batch seeding',
    tables: ['admin_details', 'trains', 'routes', 'coaches', 'seats', 'train_schedules'],
    security: 'Protected by requireAdmin middleware and scrypt/env passcode verification.',
    example: 'Admin adds Train 12904 Golden Temple Sim (NDLS -> MMCT) and immediately makes it searchable.',
  },
  {
    number: 13,
    name: 'Reports and Analytics Module',
    description: 'Measures actual system performance via live concurrency stress testing, DP capacity packing, and occupancy metrics.',
    input: 'Concurrent request count N, test capacity K.',
    process: 'Spawns N simultaneous booking transactions against K seats, checks duplicate seat invariants, measures latency and DP utilization.',
    output: 'Observed booking success rate, waitlist spillover count, average transaction ms, and 0-duplicate audit.',
    algorithm: 'Dynamic Programming Packing + Parallel Contention Audit',
    tables: ['reservations', 'pnr_records', 'waiting_list', 'cancellations'],
    security: 'Admin-only execution; cleans up ephemeral stress-test rows immediately.',
    example: '12 parallel requests competing for 6 seats yield exactly 6 CONFIRMED, 6 WAITLISTED, and 0 double-bookings.',
  },
];

export const RAILWAY_OPTIMIZATIONS = [
  {
    area: 'Query Optimization & Composite Indexing',
    technique: 'Composite B-Tree indexes on routes(train_id, station_id, stop_order), train_schedules(journey_date, train_id), and waiting_list(schedule_id, travel_class, status, queue_position).',
    benefit: 'Eliminates full-table scans on route-pair search and O(1)/O(log N) WL promotion.',
  },
  {
    area: 'Concurrency & Double-Booking Prevention',
    technique: 'SQLite WAL mode + BEGIN IMMEDIATE pessimistic write serialization + partial unique index ON reservations(schedule_id, seat_id) WHERE status IN ("LOCKED","CONFIRMED").',
    benefit: 'Guarantees zero double-booking even under simultaneous checkout bursts.',
  },
  {
    area: 'Temporary Hold TTL Expiry',
    technique: '120-second hold_expires_at window on LOCKED seats purged lazily before search and booking transactions.',
    benefit: 'Reclaims abandoned checkout seats automatically without needing a heavy cron lock.',
  },
  {
    area: 'Route & Graph Optimization',
    technique: 'In-memory adjacency list built from active route legs for Dijkstra shortest-path evaluation.',
    benefit: 'Resolves multi-hop connecting journeys in under 1 millisecond.',
  },
  {
    area: 'Efficient Seat Allocation & DP Packing',
    technique: 'Pre-filtered class queries + Priority-Greedy single-pass scoring + O(N·C) DP coach packing.',
    benefit: 'Sub-millisecond berth allocation while preserving senior accessibility and group adjacency.',
  },
  {
    area: 'Transaction & Memory Optimization',
    technique: 'Prepared statements reused across requests, tight transaction scope (only writes inside BEGIN IMMEDIATE), and zero unindexed blob reads.',
    benefit: 'Minimizes lock-hold duration and keeps memory footprint flat.',
  },
];

export const RAILWAY_TECH_STACK = [
  { layer: 'Frontend UI', tech: 'React 19 + TypeScript + Tailwind CSS', reason: 'Component state isolation for berth grids, real-time checkout timers, and responsive tables.' },
  { layer: 'Backend & API', tech: 'Node.js Express (Live App) / Python Flask (Reference)', reason: 'Fast REST endpoints with transactional SQLite/SQLAlchemy integration and strict RBAC.' },
  { layer: 'Database', tech: 'SQLite WAL (Live) / MySQL 8 or PostgreSQL (Production)', reason: 'ACID transactions, foreign keys, and partial unique indexes enforce zero double-booking.' },
  { layer: 'Algorithms', tech: 'TypeScript / Python (Dijkstra, Greedy, Priority, FCFS, DP)', reason: 'Deterministic, auditable seat allocation, routing, and waitlist scheduling.' },
  { layer: 'Diagrams & Tooling', tech: 'Mermaid.js, VS Code / IntelliJ / Eclipse, Git', reason: 'Version-controlled UML/ER documentation and reproducible builds.' },
];
