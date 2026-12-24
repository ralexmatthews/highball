// Runtime validation of client messages. Server-only: the client imports protocol.ts types.
import * as v from "valibot";
import { REGION_IDS, type RegionId } from "../data/regions.ts";
import {
  DECLARE_OPTIONS,
  PLAYER_COLORS,
  type Action,
  type PlayerColor,
} from "../engine/index.ts";
import { MAX_NAME_LENGTH, type ClientMsg } from "./protocol.ts";

const player = v.string();
const color = v.picklist(PLAYER_COLORS as [PlayerColor, ...PlayerColor[]]);
const region = v.picklist(REGION_IDS as [RegionId, ...RegionId[]]);
const int = v.pipe(v.number(), v.integer());
const nonNegInt = v.pipe(int, v.minValue(0));
const shortText = v.pipe(v.string(), v.maxLength(64));
const name = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(MAX_NAME_LENGTH),
);
const speed = v.picklist(["normal", "fast"]);
const mapStyle = v.picklist(["classic", "realistic"]);
const autoRoute = v.union([v.literal(false), v.picklist(["suggested", "own"])]);
const declareAmount = v.picklist(DECLARE_OPTIONS);

const bare = <T extends Action["type"]>(type: T) =>
  v.strictObject({ type: v.literal(type), player });

export const ActionSchema = v.variant("type", [
  bare("rollHomeRegion"),
  bare("rollHomeCity"),
  bare("declare"),
  bare("rollRegion"),
  v.strictObject({ type: v.literal("pickRegion"), player, region }),
  bare("rollCity"),
  bare("rollMove"),
  v.strictObject({ type: v.literal("step"), player, edge: nonNegInt }),
  bare("rollBonus"),
  v.strictObject({
    type: v.literal("buyRailroad"),
    player,
    railroad: shortText,
  }),
  v.strictObject({
    type: v.literal("buyTrain"),
    player,
    train: v.picklist(["express", "superchief"]),
  }),
  bare("skipPurchase"),
  v.strictObject({
    type: v.literal("sellRailroad"),
    player,
    railroad: shortText,
  }),
  v.strictObject({
    type: v.literal("sellToBank"),
    player,
    railroad: shortText,
  }),
  v.strictObject({ type: v.literal("bid"), player, amount: nonNegInt }),
  bare("passBid"),
]);

const auth = v.variant("kind", [
  v.strictObject({ kind: v.literal("host"), token: shortText }),
  v.strictObject({ kind: v.literal("seat"), token: shortText }),
  v.strictObject({ kind: v.literal("view") }),
]);

export const ClientMsgSchema = v.variant("t", [
  v.strictObject({
    t: v.literal("hello"),
    proto: int,
    buildId: shortText,
    code: shortText,
    auth,
  }),
  v.strictObject({ t: v.literal("join"), name, color }),
  v.strictObject({ t: v.literal("reclaimSeat"), rejoinCode: shortText }),
  v.strictObject({ t: v.literal("reclaimHost"), rejoinCode: shortText }),
  v.strictObject({
    t: v.literal("editSeat"),
    name: v.optional(name),
    color: v.optional(color),
  }),
  v.strictObject({ t: v.literal("leaveSeat") }),
  v.strictObject({
    t: v.literal("configure"),
    declareAmount: v.optional(declareAmount),
    speed: v.optional(speed),
    mapStyle: v.optional(mapStyle),
  }),
  v.strictObject({ t: v.literal("addBot") }),
  v.strictObject({ t: v.literal("removeSeat"), seatIndex: nonNegInt }),
  v.strictObject({ t: v.literal("start") }),
  v.strictObject({
    t: v.literal("action"),
    id: shortText,
    action: ActionSchema,
  }),
  v.strictObject({
    t: v.literal("prefs"),
    autoRoute: v.optional(autoRoute),
    dropOutOfAuction: v.optional(v.boolean()),
  }),
  v.strictObject({
    t: v.literal("standIn"),
    seatIndex: nonNegInt,
    on: v.boolean(),
  }),
  v.strictObject({ t: v.literal("revealCodes") }),
  v.strictObject({ t: v.literal("ping"), n: int }),
]);

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
// Compile-time guards: the schemas must accept exactly the protocol types.
true satisfies Equal<v.InferOutput<typeof ActionSchema>, Action>;
true satisfies Equal<v.InferOutput<typeof ClientMsgSchema>, ClientMsg>;

export type ParseResult =
  { ok: true; msg: ClientMsg } | { ok: false; error: string };

export function parseClientMsg(raw: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Not JSON" };
  }
  const r = v.safeParse(ClientMsgSchema, data);
  if (r.success) return { ok: true, msg: r.output };
  return { ok: false, error: r.issues[0]?.message ?? "Invalid message" };
}
