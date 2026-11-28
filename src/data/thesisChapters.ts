export interface ThesisSection {
  id: string;
  label: string;
  title: string;
  summary: string;
  content: Array<{
    heading: string;
    body: string;
    example?: string;
    pseudocode?: string;
  }>;
}

export const THESIS_FRONTMATTER = {
  title: 'Intelligent Railway Reservation and Management System',
  subtitle: 'A Transactional, Concurrency-Safe Web Architecture with Priority Seat Allocation, Dijkstra Routing, and Automated Waiting-List Promotion',
  abstract:
    'Modern railway passenger reservation systems must process concurrent search, seat-hold, payment, cancellation, and waiting-list promotion requests while strictly preventing double-booking race conditions. Manual counters and naive web booking prototypes suffer from poor berth accessibility allocation, opaque waiting-list movement, and lock contention under peak load. This postgraduate IT project designs and implements RailGrid, an Intelligent Railway Reservation and Management System backed by a 14-table normalized relational database with Write-Ahead Logging (WAL), pessimistic transaction serialization (BEGIN IMMEDIATE), and a partial unique seat-lock index. The system integrates suitability-matched algorithms: Dijkstra shortest-path graph routing for multi-hop itineraries, Priority-Based and Greedy contiguous coach allocation for senior citizens and families, First Come First Served (FCFS) FIFO queueing for automatic waiting-list promotion upon cancellation, and Dynamic Programming for capacity-constrained group packing. Simulated datasets are cleanly separated from official railway APIs, and an interactive admin stress-testing suite measures real transaction latency and zero-double-booking invariants.',
  problemStatement:
    'Conventional reservation portals frequently fail in three operational areas: (1) race conditions during concurrent checkout causing duplicate seat assignments or phantom availability, (2) naive sequential seat numbering that splits families across coaches and fails to prioritize Lower Berths for senior citizens, and (3) inability to discover optimal multi-hop connecting paths when direct trains are unavailable or sold out.',
  objectives: [
    'Design a complete 14-table 3NF relational database supporting Users, Passengers, Trains, Stations, Routes, Schedules, Coaches, Seats, Reservations, Payments, Cancellations, Waiting Lists, PNR Records, and Admin Operations.',
    'Enforce zero double-booking under concurrent requests using pessimistic SQLite transactions, 120-second temporary hold locks, and partial unique seat-schedule constraints.',
    'Implement suitability-driven algorithms: Priority+Greedy berth allocation, Dijkstra shortest-path route discovery, FCFS waitlist promotion, and DP coach packing.',
    'Ensure strict security and privacy through scrypt password hashing, HMAC Bearer sessions, role-based access control, parameterized SQL, and zero raw card storage.',
    'Provide a live concurrency benchmark tool measuring actual booking success rates, search latency, and transaction times without fabricating synthetic performance figures.',
  ],
  existingVsProposed:
    'Existing legacy railway counters and basic CRUD demos allocate seats sequentially without accessibility weighting, lack automatic multi-hop graph routing, and either ignore concurrency or lock entire databases coarsely. The proposed RailGrid architecture pairs fine-grained schedule-seat partial unique constraints and 120s checkout holds with intelligent berth scoring, automatic FCFS waitlist promotion on cancellation, and real-time PNR/e-ticket generation.',
  researchGap:
    'Academic railway reservation prototypes rarely validate concurrency invariants under parallel load, often force unrelated scheduling algorithms (such as Round Robin) onto passenger queues, and seldom integrate automated Dijkstra transfer discovery with real-time FCFS waitlist promotion inside a single ACID transaction.',
  projectScope:
    'The system covers end-to-end passenger workflows (registration, search, availability check, seat locking, tokenized payment, PNR tracking, e-ticket export, cancellation, refund, and notifications) and administrative operations (fleet, routes, schedules, fares, and concurrency benchmarking) operating on a clearly labeled simulated railway dataset.',
};

export const THESIS_CHAPTERS: ThesisSection[] = [
  {
    id: 'ch1',
    label: 'Chapter 1',
    title: 'Introduction',
    summary: 'Overview of computerized railway reservation challenges, project motivation, scope, and deliverables.',
    content: [
      {
        heading: '1.1 Background and Motivation',
        body: 'Railway networks carry high-density passenger traffic across multi-stop corridors, multiple travel classes (1A, 2A, 3A, SL, CC), and dynamic date schedules. During peak booking windows, hundreds of passengers compete simultaneously for scarce Lower Berths and confirmed tickets. Designing a responsive yet strictly consistent reservation engine requires combining ACID database transactions with fast algorithmic seat allocation.',
        example:
          'When two passengers simultaneously request the final Lower Berth on Train 12302 for tomorrow, pessimistic transaction serialization plus a partial unique index ensures exactly one passenger receives CNF while the second enters FCFS Waiting List position #1.',
      },
      {
        heading: '1.2 Simulated Data vs. Official Railway Feeds',
        body: 'Because public real-time IRCTC/national railway booking APIs require commercial operator credentials and authorized private links, this academic implementation operates over a realistic simulated 12-station network with multi-stop trains and 14-day rolling schedules. All screens explicitly distinguish simulated test data from official live feeds.',
      },
    ],
  },
  {
    id: 'ch2',
    label: 'Chapter 2',
    title: 'Literature Review',
    summary: 'Review of database concurrency control, shortest-path transit graphs, and intelligent berth allocation strategies.',
    content: [
      {
        heading: '2.1 Concurrency Control in Seat Inventory Systems',
        body: 'Airline and railway reservation systems rely on ACID transactions, optimistic/pessimistic row locking, and short-lived checkout holds (TTL locks) to decouple slow payment interactions from microsecond inventory commits (Gray & Reuter, Transaction Processing).',
      },
      {
        heading: '2.2 Shortest-Path & Time-Expanded Transit Routing',
        body: 'Dijkstra (1959) remains the foundational shortest-path algorithm for non-negative edge weights in transit graphs, while time-expanded networks enable multi-leg transfer validation across distinct train schedules.',
      },
    ],
  },
  {
    id: 'ch3',
    label: 'Chapter 3',
    title: 'Existing System and Proposed System',
    summary: 'Comparison of manual/legacy reservation limitations against RailGrid architectural improvements.',
    content: [
      {
        heading: '3.1 Limitations of Existing Systems',
        body: 'Legacy booking workflows suffer from: (1) sequential seat assignment ignoring senior citizen accessibility, (2) race-condition double-booking when locks are omitted, (3) manual or delayed waiting-list clearance, and (4) absence of multi-hop routing when direct trains are unavailable.',
      },
      {
        heading: '3.2 Proposed Intelligent System',
        body: 'RailGrid introduces a 13-step reservation pipeline with 120-second atomic seat locks, Priority+Greedy berth allocation, Dijkstra connecting path discovery, tokenized payment validation, and instant FCFS waitlist promotion triggered atomically on cancellation.',
      },
    ],
  },
  {
    id: 'ch4',
    label: 'Chapter 4',
    title: 'System Requirements and Feasibility Study',
    summary: 'Functional requirements, non-functional SLA goals, and technical/operational/economic feasibility.',
    content: [
      {
        heading: '4.1 Functional & Non-Functional Requirements',
        body: 'Functional: User/Admin RBAC auth, multi-stop search, live coach berth map, 120s hold locks, tokenized checkout, 10-digit PNR generation, cancellation with refund + WL promotion, and admin fleet/benchmark controls. Non-functional: sub-50ms local search, zero duplicate seat assignments, scrypt password hashing, and WCAG AA contrast.',
      },
      {
        heading: '4.2 Feasibility Assessment',
        body: 'Technical: Node.js + SQLite WAL + React TypeScript (and Python Flask reference) provide zero-cost, cross-platform ACID execution. Operational: Clean single-screen booking and PNR workflows require zero training. Economic: Fully open-source stack.',
      },
    ],
  },
  {
    id: 'ch5',
    label: 'Chapter 5',
    title: 'System Architecture and Design',
    summary: 'Layered architecture, UML diagrams (Use Case, Activity, Sequence, Class, Component, Deployment), and DFD Levels 0–2.',
    content: [
      {
        heading: '5.1 Architectural Decomposition & Diagrams',
        body: 'All nine architectural and UML diagrams—Overall System Architecture, Use Case, DFD (Levels 0, 1, 2), Activity, Sequence, Class, ER Diagram, Component, and Deployment—are rendered interactively in the Algorithms & Diagrams workspace.',
      },
    ],
  },
  {
    id: 'ch6',
    label: 'Chapter 6',
    title: 'Methodology and Algorithm Implementation',
    summary: 'Algorithmic design, suitability justification, time/space complexity, and pseudocode for seat allocation, routing, and WL promotion.',
    content: [
      {
        heading: '6.1 Intelligent Seat Allocation & FCFS Promotion Pseudocode',
        body: 'Priority+Greedy allocation maximizes senior accessibility and family co-location while FCFS waiting-list promotion guarantees fair chronological advancement.',
        pseudocode: `ALGORITHM AllocateAndBook(schedule_id, travel_class, passengers):
  BEGIN IMMEDIATE TRANSACTION
    PURGE expired LOCKED holds WHERE hold_expires_at < NOW()
    open_seats <- SELECT seats NOT IN active_reservations(schedule_id, travel_class)
    SORT passengers BY priority DESC (age >= 60 -> +50, berth_pref != NONE -> +10)
    IF count(passengers) >= 2:
      preferred_coach <- GreedyTightestCoachBlock(open_seats, count(passengers))
    FOR EACH pax IN passengers:
      IF open_seats IS EMPTY:
        ASSIGN status = 'WL', queue_pos = MAX(wl_pos) + 1
      ELSE:
        seat <- ARGMAX_{s IN open_seats} Score(s, pax, preferred_coach)
        REMOVE seat FROM open_seats
        INSERT INTO reservations(schedule_id, seat_id, status='CONFIRMED')
        ASSIGN status = 'CNF', seat_id = seat.id
    GENERATE 10-digit PNR, INSERT payment token ref, INSERT notification
  COMMIT TRANSACTION`,
      },
    ],
  },
  {
    id: 'ch7',
    label: 'Chapter 7',
    title: 'Database Design',
    summary: '14-table 3NF normalized schema, primary/foreign keys, partial unique lock index, and backup strategy.',
    content: [
      {
        heading: '7.1 Normalization (1NF -> 2NF -> 3NF) and Indexing',
        body: 'Separating Stations, Trains, Routes, Schedules, Coaches, and Seats eliminates transitive dependencies (3NF) so train names or station cities are never duplicated inside PNR rows. Partial unique index idx_active_seat_booking ON reservations(schedule_id, seat_id) WHERE status IN ("LOCKED", "CONFIRMED") enforces mutual exclusion at the storage engine level.',
      },
    ],
  },
  {
    id: 'ch8',
    label: 'Chapter 8',
    title: 'System Implementation',
    summary: 'Full-stack TypeScript/SQLite WAL live application paired with modular Python Flask reference implementation.',
    content: [
      {
        heading: '8.1 Transactional Runtime & Python Codebase',
        body: 'The live platform executes real SQLite WAL transactions in Express, while the downloadable Python Flask + SQLite/MySQL reference modules (database.py, algorithms.py, app.py) mirror the exact relational schema and algorithms for standalone Python deployment.',
      },
    ],
  },
  {
    id: 'ch9',
    label: 'Chapter 9',
    title: 'Testing and Performance Evaluation',
    summary: 'Unit, integration, security, and live parallel concurrency testing methodology.',
    content: [
      {
        heading: '9.1 Methodology & Live Measured Metrics',
        body: 'In strict accordance with academic integrity, no synthetic benchmark numbers are fabricated in documentation. Instead, the Admin Console includes a live Concurrency Stress-Test runner that fires N parallel booking transactions against K seats and records actual observed search latency, transaction commit time, confirmation/waitlist split, and duplicate-assignment verification (0 duplicates).',
      },
    ],
  },
  {
    id: 'ch10',
    label: 'Chapter 10',
    title: 'Results and Discussion',
    summary: 'Analysis of pessimistic locking trade-offs, DP vs. greedy packing, and algorithm suitability.',
    content: [
      {
        heading: '10.1 Trade-Off Analysis',
        body: 'Using BEGIN IMMEDIATE with tight transaction scope (moving validation and fare checks outside the write lock) delivers zero double-booking while keeping per-booking lock hold times in single-digit milliseconds. Dynamic Programming outperforms greedy packing in batch group scenarios, while Priority+Greedy wins for instant low-latency individual checkout.',
      },
    ],
  },
  {
    id: 'ch11',
    label: 'Chapter 11',
    title: 'Conclusion and Future Enhancement',
    summary: 'Summary of contributions and roadmap for distributed sharding, dynamic demand forecasting, and live operator integration.',
    content: [
      {
        heading: '11.1 Conclusion & Future Work',
        body: 'RailGrid demonstrates a secure, concurrency-safe, algorithmically intelligent railway reservation platform suitable for postgraduate research and real-world system modeling. Future enhancements include multi-region PostgreSQL partitioning by journey date, ML-based WL confirmation probability forecasting, and official railway API adapter integration.',
      },
    ],
  },
];
