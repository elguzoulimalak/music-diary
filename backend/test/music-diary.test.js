/*
 * Music Diary : projets musicaux et versions (V1, V2, V3…).
 * Fonctions pures testées directement, routes testées en HTTP avec des
 * doublures Mongoose (pas besoin de MongoDB).
 */
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import fsPromises from "node:fs/promises";
import path from "node:path";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import { Activity } from "../src/models/Activity.js";
import { Project } from "../src/models/Project.js";
import { Track } from "../src/models/Track.js";
import {
  nextVersionNumber,
  parseNote,
  parseProjectFields,
  parseStatus,
  projectSummary,
} from "../src/projects/logic.js";
import { projectSearchFilter, withProjectSearch } from "../src/tracks/query.js";
import { fakeQuery } from "./helpers.js";

const SECRET = process.env.JWT_SECRET || "tp1-development-secret";
const oid = () => new mongoose.Types.ObjectId().toString();
const me = oid();
const projectId = oid();
const token = jwt.sign({ sub: me, email: "malak@test.fr" }, SECRET);
const json = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

let server, base;
test.before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());
test.beforeEach(() => {
  mock.method(Activity, "create", () => Promise.resolve({}));
  mock.method(Project, "find", () => fakeQuery([]));
});
test.afterEach(() => mock.restoreAll());

const call = (method, url, body) =>
  fetch(base + url, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });

/** Envoie un petit fichier audio en multipart, comme le frontend. */
function uploadVersion(fields = {}, mime = "audio/wav") {
  const form = new FormData();
  form.append("audio", new Blob([new Uint8Array(64)], { type: mime }), "maquette.wav");
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return fetch(`${base}/api/projects/${projectId}/versions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
}

const project = (extra = {}) => ({
  _id: projectId,
  ownerId: me,
  title: "Nuit à Sophia",
  status: "in_progress",
  genre: "Pop",
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-28T00:00:00.000Z",
  ...extra,
});
const version = (n, extra = {}) => ({
  _id: oid(),
  projectId,
  versionNumber: n,
  title: `V${n}`,
  note: "",
  originalName: `v${n}.wav`,
  mimeType: "audio/wav",
  size: 100 * n,
  visibility: "private",
  sharedWith: [],
  createdAt: `2026-11-0${n}T00:00:00.000Z`,
  ...extra,
});

// ---------- Fonctions pures ----------

test("parseStatus et parseProjectFields valident un projet", () => {
  assert.equal(parseStatus("done"), "done");
  assert.equal(parseStatus("", "idea"), "idea");
  assert.equal(parseStatus("archived"), null);

  assert.deepEqual(parseProjectFields({ title: "  Nuit à Sophia ", genre: " Pop " }), {
    value: { title: "Nuit à Sophia", genre: "Pop" },
  });
  assert.equal(parseProjectFields({}).error, "Titre du projet requis");
  assert.ok(parseProjectFields({ title: "x".repeat(101) }).error);
  assert.ok(parseProjectFields({ title: "A", status: "archived" }).error);
  assert.deepEqual(parseProjectFields({ status: "done" }, { partial: true }), { value: { status: "done" } });
  assert.deepEqual(parseProjectFields({ genre: "" }, { partial: true }), { value: { genre: null } });
  assert.equal(parseProjectFields({}, { partial: true }).error, "Rien à modifier");
});

test("parseNote limite la note à 280 caractères", () => {
  assert.deepEqual(parseNote(undefined), { value: "" });
  assert.deepEqual(parseNote("  Refaire le refrain  "), { value: "Refaire le refrain" });
  assert.ok(parseNote("x".repeat(281)).error);
  assert.ok(parseNote({ $ne: 1 }).error);
});

test("nextVersionNumber donne V1 puis le plus grand numéro + 1", () => {
  assert.equal(nextVersionNumber([]), 1);
  assert.equal(nextVersionNumber([{ versionNumber: 1 }, { versionNumber: 3 }]), 4);
});

test("projectSummary compte les versions et garde la dernière", () => {
  const other = { ...version(9), projectId: oid() };
  const summary = projectSummary(project(), [version(2), version(1), other]);
  assert.equal(summary.versionCount, 2);
  assert.equal(summary.latestVersion.versionNumber, 2);
  assert.equal(projectSummary(project(), []).latestVersion, null);
});

test("la recherche de Découvrir s'élargit aux projets trouvés (titre ou genre)", () => {
  assert.deepEqual(projectSearchFilter("pop"), {
    $or: [{ title: { $regex: "pop", $options: "i" } }, { genre: { $regex: "pop", $options: "i" } }],
  });
  const filter = { visibility: "public", title: { $regex: "nuit", $options: "i" } };
  assert.deepEqual(withProjectSearch(filter, []), filter);
  assert.deepEqual(withProjectSearch(filter, ["p1"]), {
    visibility: "public",
    $or: [{ title: { $regex: "nuit", $options: "i" } }, { projectId: { $in: ["p1"] } }],
  });
});

// ---------- Routes des projets ----------

test("GET /api/projects liste mes projets, filtre par statut, avec leur dernière version", async () => {
  mock.restoreAll();
  const find = mock.method(Project, "find", () => fakeQuery([project()]));
  const versions = mock.method(Track, "find", () => fakeQuery([version(1), version(2)]));

  const r = await call("GET", "/api/projects?status=in_progress");
  assert.equal(r.status, 200);
  assert.deepEqual(find.mock.calls[0].arguments[0], { ownerId: me, status: "in_progress" });
  assert.deepEqual(versions.mock.calls[0].arguments[0].projectId.$in.map(String), [projectId]);
  const body = await r.json();
  assert.equal(body.items[0].title, "Nuit à Sophia");
  assert.equal(body.items[0].versionCount, 2);
  assert.equal(body.items[0].latestVersion.title, "V2");

  assert.equal((await call("GET", "/api/projects?status=archived")).status, 400);
});

test("POST /api/projects crée un projet (Idée par défaut) et refuse un titre vide", async () => {
  const create = mock.method(Project, "create", (doc) =>
    Promise.resolve(new Project({ _id: projectId, ...doc })),
  );
  const r = await call("POST", "/api/projects", { title: "Nuit à Sophia", genre: "Pop" });
  assert.equal(r.status, 201);
  assert.deepEqual(create.mock.calls[0].arguments[0], { ownerId: me, title: "Nuit à Sophia", genre: "Pop" });
  const body = await r.json();
  assert.equal(body.status, "idea");
  assert.equal(body.id, projectId);

  assert.equal((await call("POST", "/api/projects", { title: " " })).status, 400);
  assert.equal(create.mock.callCount(), 1);
});

test("GET /api/projects/:id renvoie l'historique, seulement au propriétaire", async () => {
  const findOne = mock.method(Project, "findOne", () => Promise.resolve(new Project(project())));
  const versions = fakeQuery([version(1, { note: "Mélodie fredonnée" }), version(2)]);
  mock.method(Track, "find", () => versions);

  const r = await call("GET", `/api/projects/${projectId}`);
  assert.equal(r.status, 200);
  assert.deepEqual(findOne.mock.calls[0].arguments[0], { _id: projectId, ownerId: me });
  assert.deepEqual(versions.calls.sort, [{ versionNumber: 1 }]);
  const body = await r.json();
  assert.deepEqual(body.versions.map((v) => v.title), ["V1", "V2"]);
  assert.equal(body.versions[0].note, "Mélodie fredonnée");

  mock.method(Project, "findOne", () => Promise.resolve(null));
  assert.equal((await call("GET", `/api/projects/${oid()}`)).status, 404);
  assert.equal((await call("GET", "/api/projects/pas-un-id")).status, 404);
});

test("PATCH /api/projects/:id change le statut du propriétaire uniquement", async () => {
  const update = mock.method(Project, "findOneAndUpdate", () =>
    Promise.resolve(new Project(project({ status: "done" }))),
  );
  const r = await call("PATCH", `/api/projects/${projectId}`, { status: "done" });
  assert.equal(r.status, 200);
  assert.deepEqual(update.mock.calls[0].arguments[0], { _id: projectId, ownerId: me });
  assert.deepEqual(update.mock.calls[0].arguments[1], { $set: { status: "done" } });
  assert.equal((await r.json()).status, "done");

  assert.equal((await call("PATCH", `/api/projects/${projectId}`, {})).status, 400);
});

test("DELETE /api/projects/:id garde les versions comme pistes simples", async () => {
  mock.method(Project, "findOneAndDelete", () => Promise.resolve(new Project(project())));
  const detach = mock.method(Track, "updateMany", () => Promise.resolve({ modifiedCount: 2 }));
  const r = await call("DELETE", `/api/projects/${projectId}`);
  assert.equal(r.status, 204);
  assert.deepEqual(detach.mock.calls[0].arguments[1], { $set: { projectId: null, versionNumber: null } });
});

// ---------- Ajout d'une version ----------

test("POST /api/projects/:id/versions ajoute V3, privée par défaut, avec sa note", async () => {
  mock.method(Project, "findOne", () => Promise.resolve(new Project(project())));
  mock.method(Track, "find", () => fakeQuery([{ versionNumber: 1 }, { versionNumber: 2 }]));
  mock.method(Project, "updateOne", () => Promise.resolve({}));
  const create = mock.method(Track, "create", (doc) => Promise.resolve(new Track({ _id: oid(), ...doc })));

  const r = await uploadVersion({ note: "Ajout des percussions" });
  assert.equal(r.status, 201);
  const saved = create.mock.calls[0].arguments[0];
  assert.equal(saved.versionNumber, 3);
  assert.equal(saved.title, "V3");
  assert.equal(saved.visibility, "private");
  assert.equal(saved.note, "Ajout des percussions");
  assert.equal(String(saved.projectId), projectId);
  const body = await r.json();
  assert.equal(body.versionNumber, 3);
  assert.equal(body.projectId, projectId);
  assert.equal(Activity.create.mock.callCount(), 0); // privée : pas d'activité

  await fsPromises.unlink(path.resolve("data/uploads", saved.storedName));
});

test("POST /api/projects/:id/versions refuse un projet d'un autre utilisateur et supprime le fichier", async () => {
  mock.method(Project, "findOne", () => Promise.resolve(null));
  const create = mock.method(Track, "create", () => Promise.resolve(null));
  const before = await fsPromises.readdir(path.resolve("data/uploads"));

  const r = await uploadVersion({ title: "V9" });
  assert.equal(r.status, 404);
  assert.equal(create.mock.callCount(), 0);
  assert.deepEqual(await fsPromises.readdir(path.resolve("data/uploads")), before);

  assert.equal((await uploadVersion({ note: "x".repeat(281) })).status, 400);
  assert.equal((await uploadVersion({ visibility: "friends" })).status, 400);
});

// ---------- Mélange : version enregistrée par-dessus une autre ----------

test("POST /api/projects/:id/versions garde la version de base si elle est dans le projet", async () => {
  const baseId = oid();
  mock.method(Project, "findOne", () => Promise.resolve(new Project(project())));
  const findBase = mock.method(Track, "findOne", () => fakeQuery({ _id: baseId }));
  mock.method(Track, "find", () => fakeQuery([{ versionNumber: 1 }]));
  mock.method(Project, "updateOne", () => Promise.resolve({}));
  const create = mock.method(Track, "create", (doc) => Promise.resolve(new Track({ _id: oid(), ...doc })));

  const r = await uploadVersion({ baseVersionId: baseId, title: "V1 + piano" });
  assert.equal(r.status, 201);
  const where = findBase.mock.calls[0].arguments[0];
  assert.deepEqual({ ...where, projectId: String(where.projectId) }, { _id: baseId, projectId, ownerId: me });
  const saved = create.mock.calls[0].arguments[0];
  assert.equal(String(saved.baseVersionId), baseId);
  assert.equal(saved.versionNumber, 2);
  assert.equal((await r.json()).baseVersionId, baseId);
  await fsPromises.unlink(path.resolve("data/uploads", saved.storedName));
});

test("POST /api/projects/:id/versions refuse une version de base d'un autre projet ou mal formée", async () => {
  mock.method(Project, "findOne", () => Promise.resolve(new Project(project())));
  mock.method(Track, "findOne", () => fakeQuery(null));
  const create = mock.method(Track, "create", () => Promise.resolve(null));
  const before = await fsPromises.readdir(path.resolve("data/uploads"));

  const r = await uploadVersion({ baseVersionId: oid() });
  assert.equal(r.status, 400);
  assert.match((await r.json()).message, /Version de base/);
  assert.equal((await uploadVersion({ baseVersionId: "pas-un-id" })).status, 400);
  assert.equal(create.mock.callCount(), 0);
  assert.deepEqual(await fsPromises.readdir(path.resolve("data/uploads")), before);
});

// ---------- Notes et Découvrir ----------

test("PATCH /api/tracks/:id modifie la note d'une version sans toucher à la visibilité", async () => {
  const update = mock.method(Track, "findOneAndUpdate", () =>
    Promise.resolve(new Track({ _id: oid(), ownerId: me, title: "V2", originalName: "a", storedName: "b", mimeType: "audio/wav", size: 1, note: "Refaire le refrain" })),
  );
  const r = await call("PATCH", `/api/tracks/${oid()}`, { note: "Refaire le refrain" });
  assert.equal(r.status, 200);
  assert.deepEqual(update.mock.calls[0].arguments[1], { $set: { note: "Refaire le refrain" } });
  assert.equal((await r.json()).note, "Refaire le refrain");

  assert.equal((await call("PATCH", `/api/tracks/${oid()}`, { note: "x".repeat(281) })).status, 400);
});

test("Découvrir affiche le projet et le numéro de version, et cherche dans les projets", async () => {
  mock.restoreAll();
  const projects = mock.method(Project, "find", () => fakeQuery([{ _id: projectId }]));
  const query = fakeQuery([
    {
      ...version(3, { visibility: "public" }),
      ownerId: { _id: oid(), name: "Malak" },
      projectId: { _id: projectId, title: "Nuit à Sophia" },
    },
  ]);
  const find = mock.method(Track, "find", () => query);
  mock.method(Track, "countDocuments", () => Promise.resolve(1));

  const r = await call("GET", "/api/tracks/public?q=pop");
  assert.equal(r.status, 200);
  assert.deepEqual(projects.mock.calls[0].arguments[0], projectSearchFilter("pop"));
  assert.deepEqual(find.mock.calls[0].arguments[0].$or[1], { projectId: { $in: [projectId] } });
  assert.deepEqual(query.calls.populate, ["ownerId", "projectId"]);
  const item = (await r.json()).items[0];
  assert.equal(item.projectTitle, "Nuit à Sophia");
  assert.equal(item.versionNumber, 3);
  assert.equal(item.note, undefined);
});
