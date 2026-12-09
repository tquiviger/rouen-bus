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
}

// Numéros de champs de gtfs-realtime.proto, limités à ce que l'app utilise.
const FEED_HEADER = 1;
const FEED_ENTITY = 2;
const HEADER_TIMESTAMP = 3;
const ENTITY_ID = 1;
const ENTITY_VEHICLE = 4;
const VEHICLE_TRIP = 1;
const VEHICLE_POSITION = 2;
const VEHICLE_TIMESTAMP = 5;
const VEHICLE_DESCRIPTOR = 8;
const TRIP_TRIP_ID = 1;
const TRIP_ROUTE_ID = 5;
const TRIP_DIRECTION_ID = 6;
const POSITION_LATITUDE = 1;
const POSITION_LONGITUDE = 2;
const POSITION_BEARING = 3;
const DESCRIPTOR_ID = 1;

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
    });
  }
}

function readVehicle(tag: number, vehicle: RawVehicle, pbf: PbfReader): void {
  if (tag === VEHICLE_TRIP) pbf.readMessage(readTrip, vehicle);
  else if (tag === VEHICLE_POSITION) {
    vehicle.position = pbf.readMessage(readPosition, { lat: null, lon: null, bearing: null });
  } else if (tag === VEHICLE_TIMESTAMP) vehicle.timestamp = pbf.readVarint();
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
