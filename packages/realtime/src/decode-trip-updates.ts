import { PbfReader } from "pbf";

/** Passage temps réel d'un trajet à un quai, tel que publié par un flux GTFS-RT. */
export interface StopTimeUpdate {
  readonly tripId: string;
  readonly stopId: string;
  readonly stopSequence: number | null;
  /** Heure prévue, en secondes POSIX : le départ, à défaut l'arrivée. */
  readonly time: number | null;
  /** Retard en secondes. `null` quand le flux ne le publie pas : ce n'est pas un retard nul. */
  readonly delay: number | null;
  readonly skipped: boolean;
}

/** Trajet supprimé en entier (TripDescriptor.schedule_relationship CANCELED). */
export interface CancelledTrip {
  readonly tripId: string;
  /** Journée de service (AAAAMMJJ), null si le flux ne la publie pas. */
  readonly startDate: string | null;
}

export interface DecodedFeed {
  /** Horodatage d'en-tête du flux, en secondes POSIX. */
  readonly timestamp: number | null;
  /** Sans les passages des trajets supprimés. */
  readonly stopTimeUpdates: readonly StopTimeUpdate[];
  readonly cancelledTrips: readonly CancelledTrip[];
}

interface MutableFeed {
  timestamp: number | null;
  stopTimeUpdates: StopTimeUpdate[];
  cancelledTrips: CancelledTrip[];
}

// Numéros de champs de gtfs-realtime.proto, limités à ce que l'app utilise.
const FEED_HEADER = 1;
const FEED_ENTITY = 2;
const HEADER_TIMESTAMP = 3;
const ENTITY_TRIP_UPDATE = 3;
const TRIP_UPDATE_TRIP = 1;
const TRIP_UPDATE_STOP_TIME_UPDATE = 2;
const TRIP_TRIP_ID = 1;
const TRIP_START_DATE = 3;
const TRIP_SCHEDULE_RELATIONSHIP = 4;
const TRIP_CANCELED = 3;
const STU_STOP_SEQUENCE = 1;
const STU_ARRIVAL = 2;
const STU_DEPARTURE = 3;
const STU_STOP_ID = 4;
const STU_SCHEDULE_RELATIONSHIP = 5;
const EVENT_DELAY = 1;
const EVENT_TIME = 2;
const SCHEDULE_RELATIONSHIP_SKIPPED = 1;
const SCHEDULE_RELATIONSHIP_NO_DATA = 2;

interface StopTimeEvent {
  delay: number | null;
  time: number | null;
}

interface RawStopTimeUpdate {
  stopSequence: number | null;
  stopId: string;
  arrival: StopTimeEvent | null;
  departure: StopTimeEvent | null;
  skipped: boolean;
  noData: boolean;
}

interface RawTripUpdate {
  tripId: string;
  startDate: string | null;
  cancelled: boolean;
  stopTimeUpdates: RawStopTimeUpdate[];
}

export function decodeTripUpdates(buffer: Uint8Array): DecodedFeed {
  const feed: MutableFeed = { timestamp: null, stopTimeUpdates: [], cancelledTrips: [] };
  new PbfReader(buffer).readFields(readFeedMessage, feed);
  return feed;
}

function readFeedMessage(tag: number, feed: MutableFeed, pbf: PbfReader): void {
  if (tag === FEED_HEADER) {
    pbf.readMessage(readHeader, feed);
  } else if (tag === FEED_ENTITY) {
    const holder: { tripUpdate: RawTripUpdate | null } = { tripUpdate: null };
    pbf.readMessage(readEntity, holder);
    const tripUpdate = holder.tripUpdate;
    if (tripUpdate?.cancelled) {
      feed.cancelledTrips.push({ tripId: tripUpdate.tripId, startDate: tripUpdate.startDate });
    } else if (tripUpdate) {
      feed.stopTimeUpdates.push(...flatten(tripUpdate));
    }
  }
}

function readHeader(tag: number, feed: MutableFeed, pbf: PbfReader): void {
  if (tag === HEADER_TIMESTAMP) feed.timestamp = pbf.readVarint();
}

function readEntity(
  tag: number,
  holder: { tripUpdate: RawTripUpdate | null },
  pbf: PbfReader,
): void {
  if (tag === ENTITY_TRIP_UPDATE) {
    holder.tripUpdate = pbf.readMessage(readTripUpdate, {
      tripId: "",
      startDate: null,
      cancelled: false,
      stopTimeUpdates: [],
    });
  }
}

function readTripUpdate(tag: number, tripUpdate: RawTripUpdate, pbf: PbfReader): void {
  if (tag === TRIP_UPDATE_TRIP) {
    pbf.readMessage(readTrip, tripUpdate);
  } else if (tag === TRIP_UPDATE_STOP_TIME_UPDATE) {
    tripUpdate.stopTimeUpdates.push(
      pbf.readMessage(readStopTimeUpdate, {
        stopSequence: null,
        stopId: "",
        arrival: null,
        departure: null,
        skipped: false,
        noData: false,
      }),
    );
  }
}

function readTrip(tag: number, tripUpdate: RawTripUpdate, pbf: PbfReader): void {
  if (tag === TRIP_TRIP_ID) tripUpdate.tripId = pbf.readString();
  else if (tag === TRIP_START_DATE) tripUpdate.startDate = pbf.readString();
  else if (tag === TRIP_SCHEDULE_RELATIONSHIP) {
    tripUpdate.cancelled = pbf.readVarint() === TRIP_CANCELED;
  }
}

function readStopTimeUpdate(tag: number, update: RawStopTimeUpdate, pbf: PbfReader): void {
  if (tag === STU_STOP_SEQUENCE) update.stopSequence = pbf.readVarint();
  else if (tag === STU_STOP_ID) update.stopId = pbf.readString();
  else if (tag === STU_ARRIVAL) update.arrival = readEvent(pbf);
  else if (tag === STU_DEPARTURE) update.departure = readEvent(pbf);
  else if (tag === STU_SCHEDULE_RELATIONSHIP) {
    const relationship = pbf.readVarint();
    update.skipped = relationship === SCHEDULE_RELATIONSHIP_SKIPPED;
    update.noData = relationship === SCHEDULE_RELATIONSHIP_NO_DATA;
  }
}

function readEvent(pbf: PbfReader): StopTimeEvent {
  return pbf.readMessage(
    (tag: number, event: StopTimeEvent) => {
      // delay est un int32 : un retard négatif est encodé en varint signé sur 64 bits.
      if (tag === EVENT_DELAY) event.delay = pbf.readVarint(true);
      else if (tag === EVENT_TIME) event.time = pbf.readVarint(true);
    },
    { delay: null, time: null },
  );
}

function flatten(tripUpdate: RawTripUpdate): StopTimeUpdate[] {
  return tripUpdate.stopTimeUpdates.map((update) => {
    // Heure et retard viennent du même événement : mélanger départ et arrivée fausserait le retard.
    // NO_DATA : pas d'estimation pour ce quai, même si le flux recopie l'horaire.
    const event = update.noData ? null : (update.departure ?? update.arrival);
    return {
      tripId: tripUpdate.tripId,
      stopId: update.stopId,
      stopSequence: update.stopSequence,
      time: event?.time ?? null,
      delay: event?.delay ?? null,
      skipped: update.skipped,
    };
  });
}
