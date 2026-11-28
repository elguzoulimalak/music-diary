/*
 * Notifications (badge de la navigation) : invitations reçues, pistes
 * partagées avec moi et commentaires sur mes pistes.
 */
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import { Activity } from "../src/models/Activity.js";
import { Friendship } from "../src/models/Friendship.js";
import { User } from "../src/models/User.js";
import { buildNotifications, isUnread } from "../src/notifications/logic.js";
import { fakeQuery } from "./helpers.js";

const SECRET = process.env.JWT_SECRET || "tp1-development-secret";
const oid = () => new mongoose.Types.ObjectId().toString();
const me = oid();
const alice = oid();
const bob = oid();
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

const request = (at) => ({ _id: oid(), requester: { _id: bob, name: "Bob" }, recipient: me, status: "pending", createdAt: at });
const shared = (at, trackExtra = {}) => ({
  _id: oid(),
  type: "track_shared",
  createdAt: at,
  actor: { _id: alice, name: "Alice" },
  target: me,
  track: { _id: oid(), title: "Refrain guitare", ownerId: alice, visibility: "private", sharedWith: [me], projectId: null, ...trackExtra },
});
const commented = (at, extra = {}) => ({
  _id: oid(),
  type: "track_commented",
  createdAt: at,
  actor: { _id: alice, name: "Alice" },
  target: me,
  comment: { _id: oid() },
  track: { _id: oid(), title: "V2", ownerId: me, visibility: "private", sharedWith: [alice], projectId: "p1" },
  ...extra,
});

// ---------- Fonctions pures ----------

test("isUnread : tout est non lu tant que la page n'a jamais été ouverte", () => {
  assert.equal(isUnread("2026-11-28T10:00:00Z", null), true);
  assert.equal(isUnread("2026-11-28T10:00:00Z", "2026-11-28T09:00:00Z"), true);
  assert.equal(isUnread("2026-11-28T08:00:00Z", "2026-11-28T09:00:00Z"), false);
});

test("buildNotifications trie les trois types, compte les non lues et ignore les événements périmés", () => {
  const seenAt = "2026-11-28T09:00:00Z";
  const { unread, items } = buildNotifications(
    [request("2026-11-28T11:00:00Z")],
    [
      shared("2026-11-28T10:00:00Z"),
      commented("2026-11-28T08:00:00Z"),
      shared("2026-11-28T12:00:00Z", { sharedWith: [] }), // partage retiré
      commented("2026-11-28T12:30:00Z", { comment: null }), // commentaire supprimé
    ],
    me,
    seenAt,
  );
  assert.deepEqual(items.map((n) => n.type), ["friend_request", "track_shared", "track_commented"]);
  assert.deepEqual(items.map((n) => n.unread), [true, true, false]);
  assert.equal(unread, 2);
  assert.deepEqual(items[0].user, { id: bob, name: "Bob" });
  assert.equal(items[0].track, null);
  assert.equal(items[2].track.projectId, "p1");
});

test("buildNotifications respecte la limite", () => {
  const many = Array.from({ length: 30 }, (_, i) => shared(`2026-11-${String(1 + (i % 28)).padStart(2, "0")}T10:00:00Z`));
  assert.equal(buildNotifications([], many, me, null, 20).items.length, 20);
});

// ---------- Routes ----------

test("les routes des notifications exigent un JWT", async () => {
  assert.equal((await fetch(base + "/api/notifications")).status, 401);
  assert.equal((await fetch(base + "/api/notifications/read", { method: "POST" })).status, 401);
});

test("GET /api/notifications lit mes invitations et les événements qui me visent", async () => {
  mock.method(User, "findById", () => fakeQuery({ _id: me, notificationsSeenAt: "2026-11-28T09:00:00Z" }));
  const friends = mock.method(Friendship, "find", () => fakeQuery([request("2026-11-28T11:00:00Z")]));
  const acts = mock.method(Activity, "find", () => fakeQuery([commented("2026-11-28T08:00:00Z")]));
  const r = await fetch(base + "/api/notifications", { headers });
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.unread, 1);
  assert.equal(body.items.length, 2);
  assert.deepEqual(friends.mock.calls[0].arguments[0], { recipient: me, status: "pending" });
  assert.deepEqual(acts.mock.calls[0].arguments[0], { target: me, type: { $in: ["track_shared", "track_commented"] } });
});

test("POST /api/notifications/read enregistre la date de lecture", async () => {
  const update = mock.method(User, "findByIdAndUpdate", () => Promise.resolve({ _id: me }));
  const r = await fetch(base + "/api/notifications/read", { method: "POST", headers });
  assert.equal(r.status, 204);
  assert.equal(update.mock.calls[0].arguments[0], me);
  assert.ok(update.mock.calls[0].arguments[1].$set.notificationsSeenAt instanceof Date);
});

test("POST /api/notifications/read renvoie 404 pour un utilisateur supprimé", async () => {
  mock.method(User, "findByIdAndUpdate", () => Promise.resolve(null));
  const r = await fetch(base + "/api/notifications/read", { method: "POST", headers });
  assert.equal(r.status, 404);
});
