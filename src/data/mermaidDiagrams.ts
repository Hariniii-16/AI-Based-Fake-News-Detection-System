export interface DiagramDefinition {
  id: string;
  title: string;
  category: string;
  description: string;
  actorsAndComponents: string[];
  mermaidCode: string;
}

export const MERMAID_DIAGRAMS: DiagramDefinition[] = [
  {
    id: 'architecture',
    title: '1. Overall System Architecture',
    category: 'System Design',
    description:
      'Four-tier railway reservation architecture isolating the React passenger/admin UI, Express REST & RBAC security gateway, algorithmic optimization engines, and ACID relational storage.',
    actorsAndComponents: [
      'Passenger & Admin Web UI: Interactive search, berth grids, PNR tracking, and fleet management.',
      'API Security Gateway: Input validation, scrypt auth, RBAC checks, and tokenized payment guard.',
      'Algorithmic Engines: Dijkstra shortest-path routing, Priority+Greedy berth allocation, FCFS WL promotion, DP packing.',
      'Transactional Database: 14 normalized tables with partial unique seat-lock indexes.',
    ],
    mermaidCode: `flowchart TD
  PAX["Passenger Browser UI"] -->|HTTPS REST + Bearer| GW["API & Security Gateway"]
  ADM["Railway Admin Console"] -->|HTTPS Admin RBAC| GW
  GW --> AUTH["scrypt Auth & RBAC Guard"]
  GW --> SEARCH["Train Search & Dijkstra Router"]
  GW --> BOOK["Booking & Seat Lock Manager"]
  GW --> CANC["Cancellation & FCFS Promoter"]
  BOOK --> ALLOC["Priority + Greedy Berth Allocator"]
  BOOK --> PAY["Tokenized Payment Simulator"]
  SEARCH --> DB[("14-Table Relational DB (WAL + Locks)")]
  ALLOC --> DB
  PAY --> DB
  CANC --> DB
  CANC --> NOTIF["Notification Logger"]
  NOTIF --> DB`,
  },
  {
    id: 'usecase',
    title: '2. Use Case Diagram',
    category: 'Behavioral',
    description:
      'Defines functional use cases for Passengers, Railway Administrators, and the Automated Waiting-List Promoter.',
    actorsAndComponents: [
      'Passenger: Register/Login, Search Trains, Check Availability, Lock & Book Tickets, Tokenized Payment, Download E-Ticket, Check PNR, Cancel Ticket.',
      'Railway Administrator: Manage Trains/Stations/Routes, Update Schedules & Fares, Run Concurrency Benchmarks.',
      'Automated Scheduler / Trigger: Expire Stale Seat Locks, Promote FCFS Waiting List.',
    ],
    mermaidCode: `flowchart LR
  subgraph Actors
    P["Passenger"]
    A["Railway Admin"]
    S["Booking Engine"]
  end
  subgraph RailGrid_System ["RailGrid Reservation System"]
    UC1(("Register / Sign In"))
    UC2(("Search Trains & Dijkstra Routes"))
    UC3(("Inspect Coach Seat Grid"))
    UC4(("Book Ticket & Seat Lock"))
    UC5(("Simulated Token Payment"))
    UC6(("Check PNR & Download E-Ticket"))
    UC7(("Cancel Ticket & Compute Refund"))
    UC8(("Promote FCFS Waiting List"))
    UC9(("Manage Trains, Routes & Schedules"))
    UC10(("Run Concurrency Stress Test"))
  end
  P --> UC1 & UC2 & UC3 & UC4 & UC5 & UC6 & UC7
  S --> UC8
  A --> UC9 & UC10`,
  },
  {
    id: 'dfd',
    title: '3. Data Flow Diagram (Level 0, Level 1 & Level 2)',
    category: 'Data Flow',
    description:
      'Illustrates Context Level 0 overview, Level 1 core reservation processes, and Level 2 atomic seat-locking and FCFS promotion sub-flows.',
    actorsAndComponents: [
      'Level 0 Entities: Passenger, Railway Administrator, Simulated Payment Gateway.',
      'Level 1 Processes: 1.0 Auth, 2.0 Search & Routing, 3.0 Booking & Payment, 4.0 Cancellation & WL Promotion, 5.0 Admin Fleet Control.',
      'Level 2 Sub-Process: 3.1 Hold Lock (120s) -> 3.2 Priority Berth Scoring -> 3.3 Atomic PNR Commit.',
    ],
    mermaidCode: `flowchart LR
  P["Passenger"] -->|Search Query / Booking Input| P2["2.0 Train Search & Dijkstra"]
  P2 -->|Trains & Availability| P
  P -->|Passenger List + Berth Pref| P31["3.1 Seat Lock & Priority Allocator"]
  D_SEAT[("D1: Seats & Reservations")] <-->|BEGIN IMMEDIATE Lock| P31
  P31 -->|Locked Berth Preview| P32["3.2 Tokenized Payment"]
  P32 -->|Txn Ref| P33["3.3 PNR & E-Ticket Generator"]
  P33 --> D_PNR[("D2: PNR, Passengers & Payments")]
  P33 -->|10-Digit PNR + E-Ticket| P
  P -->|Cancel PNR Request| P4["4.0 Cancellation & Refund"]
  P4 -->|Freed Seat ID| P41["4.1 FCFS Waitlist Promoter"]
  D_WL[("D3: Waiting List Queue")] <-->|Pop Lowest Queue Pos| P41
  P41 -->|Promoted CNF Status| D_PNR
  A["Admin"] -->|New Train / Schedule Status| P5["5.0 Fleet & Schedule Mgmt"]
  P5 --> D_FLEET[("D4: Trains, Routes & Schedules")]`,
  },
  {
    id: 'activity',
    title: '4. Activity Diagram',
    category: 'Workflow',
    description:
      'End-to-end operational flow from search and route discovery through atomic locking, payment validation, PNR commit, or waitlist queueing.',
    actorsAndComponents: [
      'Branches: Direct Train Found vs. Dijkstra Connecting Route; Available Seats > 0 vs. Waitlist Overflow; Lock Valid vs. Expired.',
    ],
    mermaidCode: `flowchart TD
  START(["Start Search"]) --> QUERY["Enter Source, Dest, Date, Class"]
  QUERY --> DIRECT{"Direct Train Available?"}
  DIRECT -->|No| DIJK["Compute Dijkstra Shortest Path"]
  DIRECT -->|Yes| SEATS["View Live Coach Seat Grid"]
  DIJK --> SEATS
  SEATS --> PAX["Enter Passenger Profiles & Preferences"]
  PAX --> LOCK["Acquire 120s Atomic Seat Lock"]
  LOCK --> PAY["Submit Tokenized Payment"]
  PAY --> VALID{"Token & Fare Valid?"}
  VALID -->|No| ROLLBACK["Release Lock & Show Error"]
  VALID -->|Yes| OPEN{"Open Seats Available?"}
  OPEN -->|Yes| ALLOC["Priority + Greedy Assign Berths (CNF)"]
  OPEN -->|No| WL["Enqueue in FCFS Waiting List (WL)"]
  ALLOC & WL --> PNR["Commit PNR & Notification"]
  PNR --> END(["Display E-Ticket"])`,
  },
  {
    id: 'sequence',
    title: '5. Sequence Diagram',
    category: 'Interaction',
    description:
      'Time-ordered interaction across Passenger UI, Express API, Dijkstra/Allocator Engine, and Transactional SQLite Engine for booking and cancellation promotion.',
    actorsAndComponents: [
      'Lifelines: PassengerUI, ExpressAPI, Allocator, SQLite_WAL.',
    ],
    mermaidCode: `sequenceDiagram
  autonumber
  actor Passenger
  participant UI as React Client
  participant API as Express API
  participant ALG as Priority+Greedy Allocator
  participant DB as SQLite WAL Engine

  Passenger->>UI: Search NDLS -> HWH
  UI->>API: GET /api/trains/search
  API->>DB: Indexed Route + Schedule Query
  DB-->>API: Direct trains + occupancy
  API-->>UI: Available trains & fares
  Passenger->>UI: Lock seats & enter passengers
  UI->>API: POST /api/bookings/lock
  API->>DB: BEGIN IMMEDIATE
  API->>ALG: allocateSeatsIntelligent(openSeats, passengers)
  ALG-->>API: Optimal seats / WL forecast
  API->>DB: INSERT LOCKED (120s TTL) + COMMIT
  API-->>UI: lockToken + seat preview
  Passenger->>UI: Confirm Tokenized Payment
  UI->>API: POST /api/bookings/confirm
  API->>DB: BEGIN IMMEDIATE -> CONFIRM -> INSERT PNR -> COMMIT
  API-->>UI: 10-Digit PNR & E-Ticket
  Passenger->>UI: Cancel PNR
  UI->>API: POST /api/pnr/:pnr/cancel
  API->>DB: Free seats -> Promote FCFS WL #1 -> COMMIT
  API-->>UI: Refund + Promoted PNR count`,
  },
  {
    id: 'class',
    title: '6. Class Diagram',
    category: 'Object-Oriented',
    description:
      'Domain model classes representing stations, trains, schedules, seat locking, intelligent allocators, PNR tickets, and cancellation processors.',
    actorsAndComponents: [
      'Train, RouteStop, Coach, Seat, ReservationEngine, SeatAllocator, DijkstraRouter, PnrTicket, CancellationService.',
    ],
    mermaidCode: `classDiagram
  class Train {
    +string trainNumber
    +string trainName
    +List~RouteStop~ stops
    +List~Coach~ coaches
  }
  class Coach {
    +string coachCode
    +string travelClass
    +int totalSeats
    +float fareMultiplier
  }
  class Seat {
    +string seatId
    +int seatNumber
    +string berthType
    +bool isWindow
  }
  class SeatAllocator {
    +allocateSeatsIntelligent(seats, passengers)
    +solveDpCoachPacking(groups, capacity)
  }
  class DijkstraRouter {
    +findShortestRailwayPath(source, dest)
  }
  class ReservationService {
    +lockSeats(scheduleId, passengers)
    +confirmBooking(lockToken, paymentToken)
    +cancelPnrAndPromoteWl(pnrNumber)
  }
  class PnrRecord {
    +string pnrNumber
    +string bookingStatus
    +float totalFare
    +toEticket()
  }
  Train "1" *-- "*" Coach
  Coach "1" *-- "*" Seat
  ReservationService --> SeatAllocator : uses
  ReservationService --> PnrRecord : issues
  DijkstraRouter --> Train : traverses`,
  },
  {
    id: 'er',
    title: '7. Entity Relationship (ER) Diagram (14 Tables)',
    category: 'Database',
    description:
      'Complete 3NF relational schema covering Users, Admin Details, Stations, Trains, Routes, Schedules, Coaches, Seats, PNR Records, Reservations, Passengers, Payments, Cancellations, and Waiting List.',
    actorsAndComponents: [
      '14 Core Tables linked via UUID/PNR primary and foreign keys with cascading referential integrity.',
    ],
    mermaidCode: `erDiagram
  USERS ||--o{ PNR_RECORDS : books
  USERS ||--o| ADMIN_DETAILS : operates_as
  TRAINS ||--o{ ROUTES : follows
  STATIONS ||--o{ ROUTES : hosts
  TRAINS ||--o{ TRAIN_SCHEDULES : runs_on
  TRAINS ||--o{ COACHES : contains
  COACHES ||--o{ SEATS : comprises
  TRAIN_SCHEDULES ||--o{ PNR_RECORDS : schedules
  TRAIN_SCHEDULES ||--o{ RESERVATIONS : locks
  SEATS ||--o{ RESERVATIONS : reserved_by
  PNR_RECORDS ||--o{ RESERVATIONS : holds
  PNR_RECORDS ||--o{ PASSENGERS : lists
  PNR_RECORDS ||--|| PAYMENTS : settled_by
  PNR_RECORDS ||--o| CANCELLATIONS : voided_by
  PNR_RECORDS ||--o{ WAITING_LIST : queues`,
  },
  {
    id: 'component',
    title: '8. Component Diagram',
    category: 'Structural',
    description:
      'Software module packaging separating client React views, API controllers, security middleware, algorithmic engines, and SQLite persistence.',
    actorsAndComponents: [
      'Client Components: SearchBookingView, PnrManagerView, AdminConsoleView, ResearchDocsView.',
      'Server Components: AuthController, BookingController, AdminController, AlgorithmsEngine, SqliteRepository.',
    ],
    mermaidCode: `flowchart LR
  subgraph Client_Bundle ["Frontend SPA Components"]
    C1["Train Search & Seat Map UI"]
    C2["PNR Lookup & E-Ticket UI"]
    C3["Admin Fleet & Stress Lab UI"]
    C4["Diagrams & PG Thesis UI"]
  end
  subgraph Server_Modules ["Backend Express Services"]
    S1["Auth & RBAC Middleware"]
    S2["Booking & PNR Controller"]
    S3["Algorithms Module (Dijkstra / Priority / DP)"]
    S4["SQLite WAL Repository (14 Tables)"]
  end
  C1 & C2 --> S2
  C3 --> S1 --> S2
  S2 --> S3
  S2 --> S4`,
  },
  {
    id: 'deployment',
    title: '9. Deployment Diagram',
    category: 'Infrastructure',
    description:
      'Production deployment topology using TLS reverse proxy, stateless Node/Flask worker pool with Round-Robin HTTP balancing, and ACID PostgreSQL/MySQL/SQLite storage.',
    actorsAndComponents: [
      'Browser Client -> TLS Reverse Proxy (HTTPS) -> Round-Robin Load Balancer -> Application Nodes -> Primary Relational Database + Encrypted Backups.',
    ],
    mermaidCode: `flowchart TD
  BR["Passenger & Admin Browsers"] -->|HTTPS / TLS 1.3| LB["Reverse Proxy & Round-Robin Load Balancer"]
  LB --> APP1["App Server Worker #1 (Port 3000)"]
  LB --> APP2["App Server Worker #2 (Port 3000)"]
  APP1 & APP2 -->|Parameterized Queries + Locks| DB[("Primary ACID Relational DB (PostgreSQL / MySQL / SQLite WAL)")]
  DB -->|Scheduled Encrypted Snapshots| BKP[("Backup Archive Storage")]`,
  },
];

export const RAILWAY_SQL_SCHEMA = `-- RailGrid: Normalized 14-Table Relational Schema (SQLite / PostgreSQL / MySQL Compatible)

CREATE TABLE users (
  user_id       VARCHAR(36) PRIMARY KEY,
  full_name     VARCHAR(120) NOT NULL,
  email         VARCHAR(180) NOT NULL UNIQUE,
  phone         VARCHAR(24) NOT NULL,
  password_hash VARCHAR(255) NOT NULL, -- Salted scrypt/bcrypt hash
  role          VARCHAR(16) NOT NULL DEFAULT 'passenger',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE admin_details (
  admin_id        VARCHAR(36) PRIMARY KEY,
  user_id         VARCHAR(36) REFERENCES users(user_id) ON DELETE SET NULL,
  employee_code   VARCHAR(32) NOT NULL UNIQUE,
  department      VARCHAR(80) NOT NULL,
  clearance_level VARCHAR(24) NOT NULL,
  passcode_hash   VARCHAR(255) NOT NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE stations (
  station_id     VARCHAR(36) PRIMARY KEY,
  station_code   VARCHAR(10) NOT NULL UNIQUE,
  station_name   VARCHAR(120) NOT NULL,
  city           VARCHAR(80) NOT NULL,
  zone           VARCHAR(16) NOT NULL,
  platform_count INTEGER NOT NULL DEFAULT 6
);

CREATE TABLE trains (
  train_id       VARCHAR(36) PRIMARY KEY,
  train_number   VARCHAR(10) NOT NULL UNIQUE,
  train_name     VARCHAR(120) NOT NULL,
  train_type     VARCHAR(64) NOT NULL,
  operating_days VARCHAR(40) NOT NULL DEFAULT 'Daily',
  is_active      BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE routes (
  route_id       VARCHAR(36) PRIMARY KEY,
  train_id       VARCHAR(36) NOT NULL REFERENCES trains(train_id) ON DELETE CASCADE,
  station_id     VARCHAR(36) NOT NULL REFERENCES stations(station_id) ON DELETE CASCADE,
  stop_order     INTEGER NOT NULL,
  arrival_time   VARCHAR(10) NOT NULL,
  departure_time VARCHAR(10) NOT NULL,
  distance_km    INTEGER NOT NULL,
  day_offset     INTEGER NOT NULL DEFAULT 0,
  UNIQUE (train_id, stop_order),
  UNIQUE (train_id, station_id)
);

CREATE TABLE train_schedules (
  schedule_id        VARCHAR(36) PRIMARY KEY,
  train_id           VARCHAR(36) NOT NULL REFERENCES trains(train_id) ON DELETE CASCADE,
  journey_date       DATE NOT NULL,
  status             VARCHAR(16) NOT NULL DEFAULT 'ON_TIME',
  base_fare_per_km   DECIMAL(6,2) NOT NULL DEFAULT 0.90,
  dynamic_multiplier DECIMAL(4,2) NOT NULL DEFAULT 1.00,
  UNIQUE (train_id, journey_date)
);

CREATE TABLE coaches (
  coach_id        VARCHAR(36) PRIMARY KEY,
  train_id        VARCHAR(36) NOT NULL REFERENCES trains(train_id) ON DELETE CASCADE,
  coach_code      VARCHAR(10) NOT NULL,
  travel_class    VARCHAR(8) NOT NULL,
  total_seats     INTEGER NOT NULL,
  fare_multiplier DECIMAL(5,2) NOT NULL,
  UNIQUE (train_id, coach_code)
);

CREATE TABLE seats (
  seat_id     VARCHAR(36) PRIMARY KEY,
  coach_id    VARCHAR(36) NOT NULL REFERENCES coaches(coach_id) ON DELETE CASCADE,
  seat_number INTEGER NOT NULL,
  berth_type  VARCHAR(8) NOT NULL,
  is_window   BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (coach_id, seat_number)
);

CREATE TABLE pnr_records (
  pnr_number             CHAR(10) PRIMARY KEY,
  user_id                VARCHAR(36) REFERENCES users(user_id) ON DELETE SET NULL,
  train_id               VARCHAR(36) NOT NULL REFERENCES trains(train_id),
  schedule_id            VARCHAR(36) NOT NULL REFERENCES train_schedules(schedule_id),
  source_station_id      VARCHAR(36) NOT NULL REFERENCES stations(station_id),
  destination_station_id VARCHAR(36) NOT NULL REFERENCES stations(station_id),
  journey_date           DATE NOT NULL,
  travel_class           VARCHAR(8) NOT NULL,
  booking_status         VARCHAR(20) NOT NULL,
  total_fare             DECIMAL(10,2) NOT NULL,
  created_at             TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE reservations (
  reservation_id  VARCHAR(36) PRIMARY KEY,
  pnr_number      CHAR(10) REFERENCES pnr_records(pnr_number) ON DELETE CASCADE,
  schedule_id     VARCHAR(36) NOT NULL REFERENCES train_schedules(schedule_id) ON DELETE CASCADE,
  seat_id         VARCHAR(36) NOT NULL REFERENCES seats(seat_id) ON DELETE CASCADE,
  lock_token      VARCHAR(36) NULL,
  status          VARCHAR(16) NOT NULL, -- LOCKED, CONFIRMED, CANCELLED, EXPIRED
  hold_expires_at TIMESTAMP NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE passengers (
  passenger_id     VARCHAR(36) PRIMARY KEY,
  pnr_number       CHAR(10) NOT NULL REFERENCES pnr_records(pnr_number) ON DELETE CASCADE,
  full_name        VARCHAR(120) NOT NULL,
  age              INTEGER NOT NULL,
  gender           CHAR(1) NOT NULL,
  berth_preference VARCHAR(10) NOT NULL DEFAULT 'NONE',
  assigned_seat_id VARCHAR(36) REFERENCES seats(seat_id),
  current_status   VARCHAR(8) NOT NULL, -- CNF, RAC, WL, CAN
  waitlist_number  INTEGER NULL
);

CREATE TABLE payments (
  payment_id        VARCHAR(36) PRIMARY KEY,
  pnr_number        CHAR(10) NOT NULL REFERENCES pnr_records(pnr_number) ON DELETE CASCADE,
  payment_method    VARCHAR(24) NOT NULL,
  masked_instrument VARCHAR(64) NOT NULL, -- Never stores raw PAN/CVV
  transaction_ref   VARCHAR(64) NOT NULL UNIQUE,
  amount            DECIMAL(10,2) NOT NULL,
  payment_status    VARCHAR(16) NOT NULL,
  paid_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE cancellations (
  cancellation_id           VARCHAR(36) PRIMARY KEY,
  pnr_number                CHAR(10) NOT NULL REFERENCES pnr_records(pnr_number) ON DELETE CASCADE,
  cancelled_passenger_count INTEGER NOT NULL,
  cancellation_fee          DECIMAL(10,2) NOT NULL,
  refund_amount             DECIMAL(10,2) NOT NULL,
  refund_status             VARCHAR(24) NOT NULL,
  cancelled_at              TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE waiting_list (
  wl_id          VARCHAR(36) PRIMARY KEY,
  pnr_number     CHAR(10) NOT NULL REFERENCES pnr_records(pnr_number) ON DELETE CASCADE,
  passenger_id   VARCHAR(36) NOT NULL REFERENCES passengers(passenger_id) ON DELETE CASCADE,
  schedule_id    VARCHAR(36) NOT NULL REFERENCES train_schedules(schedule_id) ON DELETE CASCADE,
  travel_class   VARCHAR(8) NOT NULL,
  queue_position INTEGER NOT NULL,
  status         VARCHAR(16) NOT NULL, -- WAITING, PROMOTED, CANCELLED
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  promoted_at    TIMESTAMP NULL
);

-- Critical Concurrency & Performance Indexes
CREATE UNIQUE INDEX idx_active_seat_booking
  ON reservations(schedule_id, seat_id) WHERE status IN ('LOCKED', 'CONFIRMED');
CREATE INDEX idx_routes_train_station ON routes(train_id, station_id, stop_order);
CREATE INDEX idx_schedules_date ON train_schedules(journey_date, train_id);
CREATE INDEX idx_wl_fifo ON waiting_list(schedule_id, travel_class, status, queue_position);`;
