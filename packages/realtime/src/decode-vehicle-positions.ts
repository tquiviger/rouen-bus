import type { VehicleStopStatus } from "@rouen-bus/core";
import { PbfReader } from "pbf";

/** Position d'un véhicule, telle que publiée par un flux GTFS-RT VehiclePositions. */
export interface VehiclePosition {
  /** id du VehicleDescriptor, à défaut celui de l'entité, unique dans le flux. */
  readonly vehicleId: string;
  readonly tripId: string;
  /** Vide si le flux ne publie pas le route_id. */
  readonly routeId: string;
  readonly directionId: 0 | 1;
  readonly lat: number;
  readonly lon: number;
  /** Cap en degrés, null si le flux ne le publie pas. */
  readonly bearing: number | null;
  /** Heure du relevé, en secondes POSIX. null si le flux ne la publie pas. */
  readonly timestamp: number | null;
  /** Quai courant (stop_id), null si le flux ne le publie pas. */
  readonly stopId: string | null;
  /** Rang du quai courant dans le trajet, null si le flux ne le publie pas. */
  readonly currentStopSequence: number | null;
  /** Statut par rapport au quai courant. */
  readonly currentStatus: VehicleStopStatus;
}

export interface DecodedVehicleFeed {
  /** Horodatage d'en-tête du flux, en secondes POSIX. */
  readonly timestamp: number | null;
  /** Seulement les véhicules qui ont une latitude et une longitude. */
  readonly vehicles: readonly VehiclePosition[];
}

interface MutableFeed {
  timestamp: number | null;
  vehicles: VehiclePosition[];
}

interface RawPosition {
  lat: number | null;
  lon: number | null;
  bearing: number | null;
}

interface RawVehicle {
  vehicleId: string;
  tripId: string;
  routeId: string;
  directionId: 0 | 1;
  position: RawPosition | null;
  timestamp: number | null;
  stopId: string | null;
  currentStopSequence: number | null;
  currentStatus: VehicleStopStatus;
}

// Numéros de champs de gtfs-realtime.proto, limités à ce que l'app utilise.
const FEED_HEADER = 1;
const FEED_ENTITY = 2;
const HEADER_TIMESTAMP = 3;
const ENTITY_ID = 1;
const ENTITY_VEHICLE = 4;
const VEHICLE_TRIP = 1;
const VEHICLE_POSITION = 2;
const VEHICLE_CURRENT_STOP_SEQUENCE = 3;
const VEHICLE_CURRENT_STATUS = 4;
const VEHICLE_TIMESTAMP = 5;
const VEHICLE_STOP_ID = 7;
const VEHICLE_DESCRIPTOR = 8;
const TRIP_TRIP_ID = 1;
const TRIP_ROUTE_ID = 5;
const TRIP_DIRECTION_ID = 6;
const POSITION_LATITUDE = 1;
const POSITION_LONGITUDE = 2;
const POSITION_BEARING = 3;
const DESCRIPTOR_ID = 1;
// Valeurs de VehicleStopStatus, dans l'ordre de l'énumération du proto.
const STOP_STATUSES: readonly VehicleStopStatus[] = ["INCOMING_AT", "STOPPED_AT", "IN_TRANSIT_TO"];

export function decodeVehiclePositions(buffer: Uint8Array): DecodedVehicleFeed {
  const feed: MutableFeed = { timestamp: null, vehicles: [] };
  new PbfReader(buffer).readFields(readFeedMessage, feed);
  return feed;
}

function readFeedMessage(tag: number, feed: MutableFeed, pbf: PbfReader): void {
  if (tag === FEED_HEADER) {
    pbf.readMessage(readHeader, feed);
  } else if (tag === FEED_ENTITY) {
    const entity: RawEntity = { id: "", vehicle: null };
    pbf.readMessage(readEntity, entity);
    const { vehicle } = entity;
    const lat = vehicle?.position?.lat ?? null;
    const lon = vehicle?.position?.lon ?? null;
    if (vehicle && lat !== null && lon !== null) {
      feed.vehicles.push({
        vehicleId: vehicle.vehicleId || entity.id,
        tripId: vehicle.tripId,
        routeId: vehicle.routeId,
        directionId: vehicle.directionId,
        lat,
        lon,
        bearing: vehicle.position?.bearing ?? null,
        timestamp: vehicle.timestamp,
        stopId: vehicle.stopId,
        currentStopSequence: vehicle.currentStopSequence,
        currentStatus: vehicle.currentStatus,
      });
    }
  }
}

function readHeader(tag: number, feed: MutableFeed, pbf: PbfReader): void {
  if (tag === HEADER_TIMESTAMP) feed.timestamp = pbf.readVarint();
}

interface RawEntity {
  id: string;
  vehicle: RawVehicle | null;
}

function readEntity(tag: number, entity: RawEntity, pbf: PbfReader): void {
  if (tag === ENTITY_ID) entity.id = pbf.readString();
  else if (tag === ENTITY_VEHICLE) {
    entity.vehicle = pbf.readMessage(readVehicle, {
      vehicleId: "",
      tripId: "",
      routeId: "",
      // Le flux omet direction_id quand il vaut 0, valeur par défaut du protobuf.
      directionId: 0,
      position: null,
      timestamp: null,
      stopId: null,
      currentStopSequence: null,
      // Valeur par défaut du protobuf, que le flux omet comme direction_id à 0.
      currentStatus: "IN_TRANSIT_TO",
    });
  }
}

function readVehicle(tag: number, vehicle: RawVehicle, pbf: PbfReader): void {
  if (tag === VEHICLE_TRIP) pbf.readMessage(readTrip, vehicle);
  else if (tag === VEHICLE_POSITION) {
    vehicle.position = pbf.readMessage(readPosition, { lat: null, lon: null, bearing: null });
  } else if (tag === VEHICLE_CURRENT_STOP_SEQUENCE) vehicle.currentStopSequence = pbf.readVarint();
  else if (tag === VEHICLE_CURRENT_STATUS) {
    // Une valeur hors de l'énumération (version future du proto) garde le statut par défaut.
    vehicle.currentStatus = STOP_STATUSES[pbf.readVarint()] ?? vehicle.currentStatus;
  } else if (tag === VEHICLE_TIMESTAMP) vehicle.timestamp = pbf.readVarint();
  else if (tag === VEHICLE_STOP_ID) vehicle.stopId = pbf.readString() || null;
  else if (tag === VEHICLE_DESCRIPTOR) pbf.readMessage(readDescriptor, vehicle);
}

function readTrip(tag: number, vehicle: RawVehicle, pbf: PbfReader): void {
  if (tag === TRIP_TRIP_ID) vehicle.tripId = pbf.readString();
  else if (tag === TRIP_ROUTE_ID) vehicle.routeId = pbf.readString();
  else if (tag === TRIP_DIRECTION_ID) vehicle.directionId = pbf.readVarint() === 1 ? 1 : 0;
}

function readPosition(tag: number, position: RawPosition, pbf: PbfReader): void {
  if (tag === POSITION_LATITUDE) position.lat = pbf.readFloat();
  else if (tag === POSITION_LONGITUDE) position.lon = pbf.readFloat();
  else if (tag === POSITION_BEARING) position.bearing = pbf.readFloat();
}

function readDescriptor(tag: number, vehicle: RawVehicle, pbf: PbfReader): void {
  if (tag === DESCRIPTOR_ID) vehicle.vehicleId = pbf.readString();
}
