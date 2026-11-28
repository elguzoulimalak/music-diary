/*
 * Favoris (❤) sur les pistes publiques ou partagées avec moi.
 * Fonctions pures testées directement, routes testées en HTTP avec des
 * doublures Mongoose (pas besoin de MongoDB).
 */
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import { Favorite } from "../src/models/Favorite.js";
import { Track } from "../src/models/Track.js";
import { isFavoriteAccessible, splitFavorites, toFavoriteItem } from "../src/favorites/logic.js";
import { readableTrackFilter } from "../src/tracks/query.js";
import { fakeQuery } from "./helpers.js";

const SECRET = process.env.JWT_SECRET || "tp1-development-secret";
const oid = () => new mongoose.Types.ObjectId().toString();
const me = oid();
const alice = oid();
const trackId = oid();
const headers = {
  Authorization: `Bearer ${jwt.sign({ sub: me, email: "moi@test.fr" }, SECRET)}`,
  "Content-Type": "application/json",
};

let server, base;
test.before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());
test.afterEach(() => mock.restoreAll());

const call = (method, url) => fetch(base + url, { method, headers });

/** Piste telle que renvoyée par populate().lean(). */
const track = (extra = {}) => ({
  _id: trackId,
  ownerId: { _id: alice, name: "Alice" },
  title: "Refrain guitare",
  originalName: "g.wav",
  mimeType: "audio/wav",
  size: 10,
  visibility: "private",
  sharedWith: [me],
  projectId: { title: "Nuit à Sophia" },
  versionNumber: 2,
  createdAt: "2026-11-27T00:00:00.000Z",
  ...extra,
});
const fav = (trackExtra = {}) => ({ _id: oid(), user: me, track: track(trackExtra), createdAt: "2026-11-28T10:00:00.000Z" });

// ---------- Fonctions pures ----------

test("isFavoriteAccessible : piste publique ou partagée avec moi, jamais la mienne", () => {
  assert.equal(isFavoriteAccessible(track(), me), true);
  assert.equal(isFavoriteAccessible(track({ sharedWith: [], visibility: "public" }), me), true);
  assert.equal(isFavoriteAccessible(track({ sharedWith: [] }), me), false);
  assert.equal(isFavoriteAccessible(track({ ownerId: me, visibility: "public" }), me), false);
  assert.equal(isFavoriteAccessible(null, me), false);
});

test("toFavoriteItem a la forme des listes Découvrir, sans sharedWith", () => {
  const item = toFavoriteItem(fav());
  assert.equal(item.ownerName, "Alice");
  assert.equal(item.projectTitle, "Nuit à Sophia");
  assert.equal(item.versionNumber, 2);
  assert.equal(item.favoritedAt, "2026-11-28T10:00:00.000Z");
  assert.equal("sharedWith" in item, false);
});

test("splitFavorites garde les favoris accessibles et liste les autres", () => {
  const ok = fav();
  const lost = fav({ sharedWith: [] });
  const deleted = { ...fav(), track: null };
  const { items, lostIds } = splitFavorites([ok, lost, deleted], me);
  assert.equal(items.length, 1);
  assert.deepEqual(lostIds, [lost._id, deleted._id]);
});

// ---------- Routes ----------

test("les routes des favoris exigent un JWT", async () => {
  assert.equal((await fetch(base + "/api/favorites")).status, 401);
  assert.equal((await fetch(`${base}/api/tracks/${trackId}/favorite`, { method: "PUT" })).status, 401);
});

test("PUT /favorite vérifie l'accès avec la règle de l'écoute puis ajoute (upsert)", async () => {
  const findOne = mock.method(Track, "findOne", () => fakeQuery({ _id: trackId, ownerId: alice }));
  const upsert = mock.method(Favorite, "updateOne", () => Promise.resolve({}));
  const r = await call("PUT", `/api/tracks/${trackId}/favorite`);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { trackId, favorite: true });
  assert.deepEqual(findOne.mock.calls[0].arguments[0], readableTrackFilter(trackId, me));
  assert.deepEqual(upsert.mock.calls[0].arguments[0], { user: me, track: trackId });
  assert.deepEqual(upsert.mock.calls[0].arguments[2], { upsert: true });
});

test("PUT /favorite : 404 sans accès, 400 pour mon propre morceau", async () => {
  mock.method(Track, "findOne", () => fakeQuery(null));
  const upsert = mock.method(Favorite, "updateOne", () => Promise.resolve({}));
  assert.equal((await call("PUT", `/api/tracks/${trackId}/favorite`)).status, 404);
  assert.equal((await call("PUT", `/api/tracks/abc/favorite`)).status, 404);
  mock.restoreAll();
  mock.method(Track, "findOne", () => fakeQuery({ _id: trackId, ownerId: me }));
  const upsert2 = mock.method(Favorite, "updateOne", () => Promise.resolve({}));
  assert.equal((await call("PUT", `/api/tracks/${trackId}/favorite`)).status, 400);
  assert.equal(upsert.mock.callCount() + upsert2.mock.callCount(), 0);
});

test("DELETE /favorite retire le favori, même si l'accès est perdu", async () => {
  const del = mock.method(Favorite, "deleteOne", () => Promise.resolve({ deletedCount: 1 }));
  const r = await call("DELETE", `/api/tracks/${trackId}/favorite`);
  assert.equal(r.status, 204);
  assert.deepEqual(del.mock.calls[0].arguments[0], { user: me, track: trackId });
});

test("GET /api/favorites renvoie les favoris accessibles et supprime ceux dont l'accès est perdu", async () => {
  const ok = fav();
  const lost = fav({ sharedWith: [] });
  const find = mock.method(Favorite, "find", () => fakeQuery([ok, lost]));
  const many = mock.method(Favorite, "deleteMany", () => Promise.resolve({ deletedCount: 1 }));
  const r = await call("GET", "/api/favorites");
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].id, trackId);
  assert.deepEqual(find.mock.calls[0].arguments[0], { user: me });
  assert.deepEqual(many.mock.calls[0].arguments[0], { _id: { $in: [lost._id] }, user: me });
});

test("GET /api/favorites ne supprime rien quand tout est accessible", async () => {
  mock.method(Favorite, "find", () => fakeQuery([fav()]));
  const many = mock.method(Favorite, "deleteMany", () => Promise.resolve({ deletedCount: 0 }));
  const r = await call("GET", "/api/favorites");
  assert.equal(r.status, 200);
  assert.equal(many.mock.callCount(), 0);
});
