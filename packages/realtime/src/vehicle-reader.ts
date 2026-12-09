import { type DecodedVehicleFeed, decodeVehiclePositions } from "./decode-vehicle-positions.ts";
import {
  createFeedReader,
  type FeedReader,
  type FeedReaderOptions,
  type FeedReadResult,
} from "./feed-reader.ts";

/** TAE ne publie pas de flux VehiclePositions (l'API répond 204). */
export const VEHICLE_OPERATORS = ["TCAR", "TNI"] as const;
export type VehicleOperator = (typeof VEHICLE_OPERATORS)[number];

export type VehicleFeedResult = FeedReadResult<VehicleOperator, DecodedVehicleFeed>;
export type VehicleReader = FeedReader<VehicleOperator, DecodedVehicleFeed>;

// Le chemin s'écrit différemment selon l'exploitant : ce n'est pas une faute de frappe.
const VEHICLE_FEED_URLS: Readonly<Record<VehicleOperator, string>> = {
  TCAR: "https://api.mrn.cityway.fr/dataflow/vehicle-tc-tr/download?provider=TCAR&dataFormat=gtfs-rt",
  TNI: "https://api.mrn.cityway.fr/dataflow/vehicule-tc-tr/download?provider=TNI&dataFormat=gtfs-rt",
};

/** Lecteur des flux VehiclePositions (positions des véhicules) de TCAR et TNI. */
export function createVehicleReader(options: FeedReaderOptions = {}): VehicleReader {
  return createFeedReader({ feedUrls: VEHICLE_FEED_URLS, decode: decodeVehiclePositions }, options);
}
