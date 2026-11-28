import { db } from './db.ts';

export interface CandidateSeat {
  seat_id: string;
  coach_id: string;
  coach_code: string;
  seat_number: number;
  berth_type: string;
  is_window: number;
}

export interface PassengerRequest {
  fullName: string;
  age: number;
  gender: 'M' | 'F' | 'O';
  berthPreference: string;
}

export interface AllocationOutput {
  passengerIndex: number;
  assignedSeat: CandidateSeat | null;
  status: 'CNF' | 'WL';
  priorityScore: number;
  allocationReason: string;
}

/**
 * Priority-Based + Greedy Contiguous Seat Allocation Algorithm
 * 1. Scores passenger urgency (senior citizens age >= 60 get priority for LB).
 * 2. When multiple seats are needed, uses a greedy coach-block heuristic to find
 *    contiguous berths in the same coach before falling back to best-score individual seats.
 */
export function allocateSeatsIntelligent(
  availableSeats: CandidateSeat[],
  passengers: PassengerRequest[]
): { allocations: AllocationOutput[]; algorithmUsed: string; executionMs: number } {
  const t0 = performance.now();
  const remaining = [...availableSeats];
  const allocations: AllocationOutput[] = new Array(passengers.length);

  // Order passengers by priority (senior citizens & explicit lower-berth needs first)
  const prioritized = passengers
    .map((p, index) => {
      let priority = 10;
      if (p.age >= 60) priority += 50;
      if (p.gender === 'F' && p.age >= 45) priority += 15;
      if (p.berthPreference !== 'NONE') priority += 10;
      return { p, index, priority };
    })
    .sort((a, b) => b.priority - a.priority);

  // Greedy contiguous coach check if >= 2 passengers and enough seats exist in a single coach
  let preferredCoachId: string | null = null;
  if (passengers.length >= 2 && remaining.length >= passengers.length) {
    const byCoach = new Map<string, CandidateSeat[]>();
    for (const s of remaining) {
      const arr = byCoach.get(s.coach_id) ?? [];
      arr.push(s);
      byCoach.set(s.coach_id, arr);
    }

    let bestGap = Infinity;
    for (const [coachId, seats] of byCoach.entries()) {
      if (seats.length >= passengers.length) {
        const sortedNums = seats.map((s) => s.seat_number).sort((a, b) => a - b);
        const span = sortedNums[passengers.length - 1] - sortedNums[0];
        if (span < bestGap) {
          bestGap = span;
          preferredCoachId = coachId;
        }
      }
    }
  }

  for (const item of prioritized) {
    if (remaining.length === 0) {
      allocations[item.index] = {
        passengerIndex: item.index,
        assignedSeat: null,
        status: 'WL',
        priorityScore: item.priority,
        allocationReason: 'Coach capacity exhausted; queued in FCFS Waiting List.',
      };
      continue;
    }

    let bestIdx = 0;
    let bestScore = -1;

    for (let i = 0; i < remaining.length; i++) {
      const seat = remaining[i];
      let score = 0;

      // Coach contiguity bonus (Greedy co-location)
      if (preferredCoachId && seat.coach_id === preferredCoachId) score += 25;

      // Senior citizen lower-berth priority
      if (item.p.age >= 60 && (seat.berth_type === 'LB' || seat.berth_type === 'SL' || seat.berth_type === 'WS')) {
        score += 40;
      }

      // Exact preference match
      if (item.p.berthPreference !== 'NONE' && seat.berth_type === item.p.berthPreference) {
        score += 35;
      } else if (item.p.berthPreference === 'NONE') {
        score += 5;
      }

      // Tie-breaker: lower seat number for balanced coach fill
      score -= seat.seat_number * 0.01;

      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    const [chosen] = remaining.splice(bestIdx, 1);
    const reasonParts: string[] = [];
    if (item.p.age >= 60 && chosen.berth_type === 'LB') reasonParts.push('Senior-citizen Lower Berth priority');
    else if (item.p.berthPreference !== 'NONE' && chosen.berth_type === item.p.berthPreference) {
      reasonParts.push(`Matched ${item.p.berthPreference} preference`);
    } else {
      reasonParts.push('Best available berth score');
    }
    if (preferredCoachId && chosen.coach_id === preferredCoachId) {
      reasonParts.push(`Greedy group co-location in ${chosen.coach_code}`);
    }

    allocations[item.index] = {
      passengerIndex: item.index,
      assignedSeat: chosen,
      status: 'CNF',
      priorityScore: item.priority,
      allocationReason: reasonParts.join(' · '),
    };
  }

  return {
    allocations,
    algorithmUsed: 'Priority-Scored + Greedy Contiguous Coach Allocation',
    executionMs: Number((performance.now() - t0).toFixed(3)),
  };
}

export interface GraphEdge {
  fromCode: string;
  toCode: string;
  trainNumber: string;
  trainName: string;
  distanceKm: number;
  departureTime: string;
  arrivalTime: string;
}

export interface DijkstraRouteResult {
  totalDistanceKm: number;
  hops: number;
  pathStations: string[];
  segments: GraphEdge[];
  executionMs: number;
}

/**
 * Dijkstra Shortest-Path Route Finder across the simulated railway station graph.
 * Used when passengers search stations without direct single-train coverage or want
 * shortest-distance multi-hop itineraries.
 */
export function findShortestRailwayPath(
  sourceCode: string,
  destCode: string
): DijkstraRouteResult | null {
  const t0 = performance.now();
  const rows = db
    .prepare(`
      SELECT
        t.train_number,
        t.train_name,
        r.stop_order,
        s.station_code,
        r.arrival_time,
        r.departure_time,
        r.distance_km
      FROM routes r
      JOIN trains t ON t.train_id = r.train_id
      JOIN stations s ON s.station_id = r.station_id
      WHERE t.is_active = 1
      ORDER BY r.train_id, r.stop_order ASC
    `)
    .all() as Array<{
      train_number: string;
      train_name: string;
      stop_order: number;
      station_code: string;
      arrival_time: string;
      departure_time: string;
      distance_km: number;
    }>;

  const adj = new Map<string, GraphEdge[]>();
  for (let i = 0; i < rows.length - 1; i++) {
    const curr = rows[i];
    const next = rows[i + 1];
    if (curr.train_number === next.train_number && next.stop_order === curr.stop_order + 1) {
      const dist = Math.max(1, next.distance_km - curr.distance_km);
      const list = adj.get(curr.station_code) ?? [];
      list.push({
        fromCode: curr.station_code,
        toCode: next.station_code,
        trainNumber: curr.train_number,
        trainName: curr.train_name,
        distanceKm: dist,
        departureTime: curr.departure_time,
        arrivalTime: next.arrival_time,
      });
      adj.set(curr.station_code, list);
    }
  }

  const dist = new Map<string, number>();
  const prevEdge = new Map<string, GraphEdge>();
  const visited = new Set<string>();
  const queue: Array<{ node: string; d: number }> = [{ node: sourceCode, d: 0 }];
  dist.set(sourceCode, 0);

  while (queue.length > 0) {
    queue.sort((a, b) => a.d - b.d);
    const current = queue.shift()!;
    if (visited.has(current.node)) continue;
    visited.add(current.node);

    if (current.node === destCode) break;

    for (const edge of adj.get(current.node) ?? []) {
      const alt = current.d + edge.distanceKm;
      if (alt < (dist.get(edge.toCode) ?? Infinity)) {
        dist.set(edge.toCode, alt);
        prevEdge.set(edge.toCode, edge);
        queue.push({ node: edge.toCode, d: alt });
      }
    }
  }

  const totalDist = dist.get(destCode);
  if (totalDist === undefined) return null;

  const segments: GraphEdge[] = [];
  const pathStations: string[] = [destCode];
  let cursor = destCode;
  while (cursor !== sourceCode) {
    const edge = prevEdge.get(cursor);
    if (!edge) break;
    segments.unshift(edge);
    pathStations.unshift(edge.fromCode);
    cursor = edge.fromCode;
  }

  return {
    totalDistanceKm: totalDist,
    hops: segments.length,
    pathStations,
    segments,
    executionMs: Number((performance.now() - t0).toFixed(3)),
  };
}

/**
 * Dynamic Programming Solver for Optimal Coach Berth-Group Packing
 * Given a list of pending group sizes (weights) and remaining seats (capacity),
 * finds the maximum number of passengers accommodated without splitting groups.
 */
export function solveDpCoachPacking(groupSizes: number[], capacity: number): {
  maxPassengers: number;
  selectedGroupIndices: number[];
  executionMs: number;
} {
  const t0 = performance.now();
  const n = groupSizes.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => Array(capacity + 1).fill(0));

  for (let i = 1; i <= n; i++) {
    const w = groupSizes[i - 1];
    for (let c = 0; c <= capacity; c++) {
      dp[i][c] = dp[i - 1][c];
      if (w <= c) {
        dp[i][c] = Math.max(dp[i][c], dp[i - 1][c - w] + w);
      }
    }
  }

  const selectedGroupIndices: number[] = [];
  let c = capacity;
  for (let i = n; i >= 1; i--) {
    if (dp[i][c] !== dp[i - 1][c]) {
      selectedGroupIndices.unshift(i - 1);
      c -= groupSizes[i - 1];
    }
  }

  return {
    maxPassengers: dp[n][capacity],
    selectedGroupIndices,
    executionMs: Number((performance.now() - t0).toFixed(3)),
  };
}
