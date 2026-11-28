/*
 * Commentaires sur les pistes partagées ou publiques.
 * Fonctions pures testées directement, routes testées en HTTP avec des
 * doublures Mongoose (pas besoin de MongoDB).
 */
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import fsPromises from "node:fs/promises";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import { Activity } from "../src/models/Activity.js";
import { Comment } from "../src/models/Comment.js";
import { Favorite } from "../src/models/Favorite.js";
import { Track } from "../src/models/Track.js";
import { User } from "../src/models/User.js";
import { canDeleteComment, parseCommentText, toPublicComment } from "../src/comments/logic.js";
import { buildFeed, isStillVisible } from "../src/activity/logic.js";
import { readableTrackFilter } from "../src/tracks/query.js";
import { fakeQuery } from "./helpers.js";

const SECRET = process.env.JWT_SECRET || "tp1-development-secret";
const oid = () => new mongoose.Types.ObjectId().toString();
const owner = oid(); // Y, propriétaire de la piste
const friend = oid(); // X, l'ami avec qui elle est partagée
const stranger = oid();
const trackId = oid();
const commentId = oid();
const headersFor = (sub) => ({
  Authorization: `Bearer ${jwt.sign({ sub, email: "x@test.fr" }, SECRET)}`,
  "Content-Type": "application/json",
});

let server, base, create;
test.before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());
test.beforeEach(() => {
  create = mock.method(Activity, "create", () => Promise.resolve({}));
});
test.afterEach(() => mock.restoreAll());

const call = (method, url, sub, body) =>
  fetch(base + url, { method, headers: headersFor(sub), body: body === undefined ? undefined : JSON.stringify(body) });

const track = { _id: trackId, ownerId: owner, title: "Nuit à Sophia V2" };
const comment = (author, extra = {}) => ({
  _id: commentId,
  track: trackId,
  author: { _id: author, name: author === friend ? "Alice" : "Malak" },
  text: "Le refrain est super",
  createdAt: "2026-11-28T10:00:00.000Z",
  ...extra,
});

// ---------- Fonctions pures ----------

test("parseCommentText refuse un texte vide ou trop long et enlève les espaces", () => {
  assert.deepEqual(parseCommentText("  Bravo  "), { text: "Bravo" });
  assert.ok(parseCommentText("   ").error);
  assert.ok(parseCommentText(undefined).error);
  assert.ok(parseCommentText(42).error);
  assert.ok(parseCommentText("a".repeat(501)).error);
  assert.deepEqual(parseCommentText("a".repeat(500)), { text: "a".repeat(500) });
});

test("canDeleteComment : l'auteur et le propriétaire de la piste, personne d'autre", () => {
  assert.equal(canDeleteComment(comment(friend), track, friend), true);
  assert.equal(canDeleteComment(comment(friend), track, owner), true);
  assert.equal(canDeleteComment(comment(friend), track, stranger), false);
});

test("toPublicComment renvoie l'auteur et canDelete pour l'utilisateur connecté", () => {
  assert.deepEqual(toPublicComment(comment(friend), track, stranger), {
    id: commentId,
    text: "Le refrain est super",
    createdAt: "2026-11-28T10:00:00.000Z",
    author: { id: friend, name: "Alice" },
    canDelete: false,
  });
});

// ---------- Contrôle d'accès ----------

test("GET /comments exige un JWT", async () => {
  const r = await fetch(`${base}/api/tracks/${trackId}/comments`);
  assert.equal(r.status, 401);
});

test("GET /comments utilise la même règle d'accès que l'écoute (propriétaire, publique ou partagée)", async () => {
  const findOne = mock.method(Track, "findOne", () => fakeQuery(track));
  const find = mock.method(Comment, "find", () => fakeQuery([comment(friend)]));
  const r = await call("GET", `/api/tracks/${trackId}/comments`, friend);
  assert.equal(r.status, 200);
  assert.deepEqual(findOne.mock.calls[0].arguments[0], readableTrackFilter(trackId, friend));
  assert.deepEqual(find.mock.calls[0].arguments[0], { track: trackId });
  const body = await r.json();
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].canDelete, true);
});

test("GET /comments renvoie 404 si le partage a été retiré (piste plus lisible)", async () => {
  mock.method(Track, "findOne", () => fakeQuery(null));
  const find = mock.method(Comment, "find", () => fakeQuery([]));
  const r = await call("GET", `/api/tracks/${trackId}/comments`, friend);
  assert.equal(r.status, 404);
  assert.equal(find.mock.callCount(), 0);
});

test("GET /comments renvoie 404 pour un identifiant mal formé", async () => {
  const r = await call("GET", `/api/tracks/abc/comments`, friend);
  assert.equal(r.status, 404);
});

// ---------- Ajout ----------

test("POST /comments : l'ami ajoute un commentaire, le propriétaire le voit dans son fil", async () => {
  mock.method(Track, "findOne", () => fakeQuery(track));
  const created = mock.method(Comment, "create", (doc) =>
    Promise.resolve(new Comment({ _id: commentId, ...doc, createdAt: new Date("2026-11-28T10:00:00Z") })),
  );
  mock.method(User, "findById", () => fakeQuery({ _id: friend, name: "Alice" }));
  const r = await call("POST", `/api/tracks/${trackId}/comments`, friend, { text: "  Le refrain est super " });
  assert.equal(r.status, 201);
  const body = await r.json();
  assert.equal(body.text, "Le refrain est super");
  assert.deepEqual(body.author, { id: friend, name: "Alice" });
  assert.equal(body.canDelete, true);
  assert.equal(String(created.mock.calls[0].arguments[0].author), friend);
  const event = create.mock.calls[0].arguments[0];
  assert.equal(event.type, "track_commented");
  assert.equal(String(event.target), owner);
  assert.equal(String(event.comment), commentId);
});

test("POST /comments : le propriétaire qui répond ne crée pas d'événement", async () => {
  mock.method(Track, "findOne", () => fakeQuery(track));
  mock.method(Comment, "create", (doc) => Promise.resolve(new Comment({ _id: commentId, ...doc })));
  mock.method(User, "findById", () => fakeQuery({ _id: owner, name: "Malak" }));
  const r = await call("POST", `/api/tracks/${trackId}/comments`, owner, { text: "Merci !" });
  assert.equal(r.status, 201);
  assert.equal(create.mock.callCount(), 0);
});

test("POST /comments refuse un texte vide (400) avant de chercher la piste", async () => {
  const findOne = mock.method(Track, "findOne", () => fakeQuery(track));
  const r = await call("POST", `/api/tracks/${trackId}/comments`, friend, { text: "  " });
  assert.equal(r.status, 400);
  assert.equal(findOne.mock.callCount(), 0);
});

test("POST /comments renvoie 404 sans accès à la piste, sans rien écrire", async () => {
  mock.method(Track, "findOne", () => fakeQuery(null));
  const created = mock.method(Comment, "create", () => Promise.resolve({}));
  const r = await call("POST", `/api/tracks/${trackId}/comments`, stranger, { text: "Coucou" });
  assert.equal(r.status, 404);
  assert.equal(created.mock.callCount(), 0);
});

// ---------- Suppression ----------

test("DELETE /comments/:id : l'auteur supprime son commentaire", async () => {
  mock.method(Comment, "findOne", () => fakeQuery(comment(friend, { author: friend })));
  mock.method(Track, "findById", () => fakeQuery(track));
  const del = mock.method(Comment, "deleteOne", () => Promise.resolve({ deletedCount: 1 }));
  const r = await call("DELETE", `/api/tracks/${trackId}/comments/${commentId}`, friend);
  assert.equal(r.status, 204);
  assert.deepEqual(del.mock.calls[0].arguments[0], { _id: commentId });
});

test("DELETE /comments/:id : le propriétaire supprime un commentaire reçu", async () => {
  mock.method(Comment, "findOne", () => fakeQuery(comment(friend, { author: friend })));
  mock.method(Track, "findById", () => fakeQuery(track));
  mock.method(Comment, "deleteOne", () => Promise.resolve({ deletedCount: 1 }));
  const r = await call("DELETE", `/api/tracks/${trackId}/comments/${commentId}`, owner);
  assert.equal(r.status, 204);
});

test("DELETE /comments/:id : refusé (403) pour un autre utilisateur, 404 si inconnu", async () => {
  mock.method(Comment, "findOne", () => fakeQuery(comment(friend, { author: friend })));
  mock.method(Track, "findById", () => fakeQuery(track));
  const del = mock.method(Comment, "deleteOne", () => Promise.resolve({ deletedCount: 1 }));
  const r = await call("DELETE", `/api/tracks/${trackId}/comments/${commentId}`, stranger);
  assert.equal(r.status, 403);
  assert.equal(del.mock.callCount(), 0);

  mock.restoreAll();
  mock.method(Comment, "findOne", () => fakeQuery(null));
  mock.method(Track, "findById", () => fakeQuery(track));
  const r2 = await call("DELETE", `/api/tracks/${trackId}/comments/${commentId}`, owner);
  assert.equal(r2.status, 404);
});

test("DELETE /api/tracks/:id supprime aussi les commentaires de la piste", async () => {
  const deleted = new Track({ _id: trackId, ownerId: owner, title: "x", originalName: "x.wav", storedName: "absent.wav", mimeType: "audio/wav", size: 1 });
  mock.method(Track, "findOneAndDelete", () => ({ select: () => Promise.resolve(deleted) }));
  const many = mock.method(Comment, "deleteMany", () => Promise.resolve({ deletedCount: 2 }));
  mock.method(Favorite, "deleteMany", () => Promise.resolve({ deletedCount: 0 }));
  mock.method(fsPromises, "unlink", () => Promise.resolve());
  const r = await call("DELETE", `/api/tracks/${trackId}`, owner);
  assert.equal(r.status, 204);
  assert.equal(String(many.mock.calls[0].arguments[0].track), trackId);
});

// ---------- Fil d'activité ----------

const commented = (trackExtra = {}, extra = {}) => ({
  _id: oid(),
  type: "track_commented",
  createdAt: "2026-11-28T10:00:00.000Z",
  actor: { _id: friend, name: "Alice" },
  comment: { _id: commentId },
  track: { _id: trackId, title: "V2", ownerId: owner, visibility: "private", sharedWith: [friend], ...trackExtra },
  ...extra,
});

test("isStillVisible : « Alice a commenté » disparaît si le partage est retiré ou le commentaire supprimé", () => {
  assert.equal(isStillVisible(commented(), owner), true);
  assert.equal(isStillVisible(commented({ sharedWith: [] }), owner), false);
  assert.equal(isStillVisible(commented({ sharedWith: [], visibility: "public" }), owner), true);
  assert.equal(isStillVisible(commented({}, { comment: null }), owner), false);
  assert.equal(isStillVisible(commented({ ownerId: stranger }), owner), false);
});

test("buildFeed garde un seul « a commenté » par ami et par piste", () => {
  const bob = oid();
  const other = { ...commented({ sharedWith: [friend, bob] }), actor: { _id: bob, name: "Bob" } };
  const feed = buildFeed([commented(), commented(), other], owner, 10);
  assert.equal(feed.length, 2);
  assert.equal(feed[0].type, "track_commented");
  assert.deepEqual(feed[0].user, { id: friend, name: "Alice" });
});
