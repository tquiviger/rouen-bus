import { type DecodedFeed, decodeTripUpdates } from "./decode-trip-updates.ts";
import {
  createFeedReader,
  type FeedReader,
  type FeedReaderOptions,
  type FeedReadResult,
} from "./feed-reader.ts";

export const OPERATORS = ["TCAR", "TAE", "TNI"] as const;
export type Operator = (typeof OPERATORS)[number];

export type FeedResult = FeedReadResult<Operator, DecodedFeed>;
export type RealtimeReaderOptions = FeedReaderOptions;
export type RealtimeReader = FeedReader<Operator, DecodedFeed>;

export function feedUrl(operator: Operator): string {
  return `https://api.mrn.cityway.fr/dataflow/horaire-tc-tr/download?dataFormat=gtfs-rt&provider=${operator}`;
}

/** Lecteur des flux TripUpdates (prochains passages) des trois exploitants. */
export function createRealtimeReader(options: RealtimeReaderOptions = {}): RealtimeReader {
  const feedUrls = Object.fromEntries(
    OPERATORS.map((operator) => [operator, feedUrl(operator)]),
  ) as Record<Operator, string>;
  return createFeedReader({ feedUrls, decode: decodeTripUpdates }, options);
}
