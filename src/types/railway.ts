export interface Station {
  station_id: string;
  station_code: string;
  station_name: string;
  city: string;
  zone: string;
  platform_count: number;
}

export interface ClassAvailability {
  travelClass: '1A' | '2A' | '3A' | 'SL' | 'CC';
  totalSeats: number;
  availableSeats: number;
  waitlistCount: number;
  perPassengerFare: number;
  fareBreakdown: {
    basePerPassenger: number;
    reservationCharge: number;
    gst: number;
    perPassengerTotal: number;
    totalFare: number;
  };
}

export interface DirectTrainResult {
  train_id: string;
  train_number: string;
  train_name: string;
  train_type: string;
  schedule_id: string;
  schedule_status: string;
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
  classes: ClassAvailability[];
}

export interface GraphSegment {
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
  segments: GraphSegment[];
  executionMs: number;
}

export interface SeatMapItem {
  seat_id: string;
  coach_code: string;
  seat_number: number;
  berth_type: string;
  is_window: number;
  occupancy_status: 'AVAILABLE' | 'LOCKED' | 'CONFIRMED';
}

export interface PassengerInput {
  fullName: string;
  age: number;
  gender: 'M' | 'F' | 'O';
  berthPreference: 'NONE' | 'LB' | 'MB' | 'UB' | 'SL' | 'SU' | 'WS';
}

export interface AuthUser {
  userId: string;
  fullName: string;
  email: string;
  role: 'passenger' | 'admin';
}

export interface NotificationItem {
  notification_id: string;
  pnr_number: string | null;
  event_type: string;
  message: string;
  created_at: string;
}

export interface PnrDetailResponse {
  record: {
    pnr_number: string;
    train_number: string;
    train_name: string;
    train_type: string;
    source_code: string;
    source_name: string;
    dest_code: string;
    dest_name: string;
    departure_time: string;
    arrival_time: string;
    distance_km: number;
    journey_date: string;
    travel_class: string;
    booking_status: 'CONFIRMED' | 'PARTIAL_WL' | 'WAITLISTED' | 'CANCELLED';
    schedule_status: string;
    total_fare: number;
    created_at: string;
  };
  passengers: Array<{
    passenger_id: string;
    full_name: string;
    age: number;
    gender: string;
    berth_preference: string;
    current_status: 'CNF' | 'RAC' | 'WL' | 'CAN';
    waitlist_number: number | null;
    coach_code: string | null;
    seat_number: number | null;
    berth_type: string | null;
  }>;
  payment?: {
    payment_method: string;
    masked_instrument: string;
    transaction_ref: string;
    amount: number;
    payment_status: string;
    paid_at: string;
  };
  cancellation?: {
    cancelled_passenger_count: number;
    cancellation_fee: number;
    refund_amount: number;
    refund_status: string;
    cancelled_at: string;
  };
}
