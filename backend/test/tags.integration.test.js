// Runs against a real MySQL/TiDB database loaded with schema.sql (CI starts one).
// Skipped when DB_HOST is not set.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

process.env.TOKEN_KEY ||= "integration-test-key";
const skip = !process.env.DB_HOST && "set DB_HOST to run the database tests";

let server, base, db, connection, userId, token;
const ids = {};

const api = async (path, options = {}) => {
  const res = await fetch(`${base}/api${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  return { status: res.status, body: await res.json() };
};

const share = (id, tags, description = "test") =>
  api("/art/share-project", {
    method: "POST",
    body: JSON.stringify({ token, id, tags, description }),
  });

// Ids of this test's projects returned by a filter, so other data in the DB doesn't matter
const filter = async (tags, search) => {
  const query = new URLSearchParams();
  if (tags !== undefined) query.set("tags", JSON.stringify(tags));
  if (search !== undefined) query.set("search", search);
  const { status, body } = await api(`/art/shared-projects?${query}`);
  assert.equal(status, 200, JSON.stringify(body));
  const ours = new Set(Object.values(ids));
  return body
    .filter((p) => ours.has(p.id))
    .map((p) => p.id)
    .sort();
};

const tagsOf = async (projectId) =>
  (
    await db.queryDataBase(
      "SELECT name FROM Tag WHERE projectId=? ORDER BY name",
      [projectId],
    )
  ).map((r) => r.name);

before(async () => {
  if (skip) return;
  db = require("../resources/db");
  ({ connection } = require("../global"));
  const auth = require("../resources/auth");
  const app = require("../app");

  const name = `tags-test-${Date.now()}`;
  const user = await db.queryDataBase(
    "INSERT INTO User (username,email,password) VALUES (?,?,?)",
    [name, `${name}@example.test`, "not-a-real-hash"],
  );
  userId = user.insertId;
  token = await auth.sign({ username: name, id: userId });

  for (const key of ["retroCats", "retro", "dogs", "unshared", "invalid"]) {
    const project = await db.queryDataBase(
      "INSERT INTO Project (name,author,size) VALUES (?,?,16)",
      [key, userId],
    );
    ids[key] = project.insertId;
  }
  // Sharing only accepts tags from the catalog: make sure the ones used here exist
  for (const tag of ["Retro games", "Cats", "Dogs"]) {
    const found = await db.queryDataBase(
      "SELECT 1 FROM TagName WHERE LOWER(name)=LOWER(?)",
      [tag],
    );
    if (!found.length)
      await db.queryDataBase("INSERT INTO TagName (name) VALUES (?)", [tag]);
  }
  // A tag on a project that is never shared must not make it show up
  await db.queryDataBase("INSERT INTO Tag (projectId,name) VALUES (?,?)", [
    ids.unshared,
    "Cats",
  ]);

  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (skip) return;
  if (userId) {
    await db.queryDataBase("DELETE FROM TagName WHERE createdBy=?", [userId]);
    await db.queryDataBase("DELETE FROM User WHERE id=?", [userId]); // cascades to projects and tags
  }
  server?.close();
  await connection.promise().end();
});

test("sharing stores cleaned tags", { skip }, async () => {
  assert.equal(
    (await share(ids.retroCats, ["  Retro   games ", "Cats", "cats", ""]))
      .status,
    200,
  );
  assert.equal((await share(ids.retro, ["retro GAMES"])).status, 200);
  assert.equal(
    (await share(ids.dogs, ["Dogs"], "A sleepy dog, 100% pixels")).status,
    200,
  );

  assert.deepEqual(await tagsOf(ids.retroCats), ["Cats", "Retro games"]);
});

test(
  "sharing with invalid tags is refused and the project stays private",
  { skip },
  async () => {
    const res = await share(ids.invalid, "Cats");
    assert.equal(res.status, 401);
    assert.match(res.body.error, /list/);
    const [project] = await db.queryDataBase(
      "SELECT shared FROM Project WHERE id=?",
      [ids.invalid],
    );
    assert.equal(project.shared, 0);
  },
);

test("no tags lists every shared project", { skip }, async () => {
  const all = [ids.retroCats, ids.retro, ids.dogs].sort();
  assert.deepEqual(await filter([]), all);
  assert.deepEqual(await filter(undefined), all);
});

test("one tag matches ignoring case and spacing", { skip }, async () => {
  assert.deepEqual(
    await filter(["retro games"]),
    [ids.retroCats, ids.retro].sort(),
  );
  assert.deepEqual(
    await filter([" RETRO   Games"]),
    [ids.retroCats, ids.retro].sort(),
  );
});

test(
  "several tags only match projects that have all of them",
  { skip },
  async () => {
    assert.deepEqual(await filter(["Retro games", "cats"]), [ids.retroCats]);
    assert.deepEqual(
      await filter(["Retro games", "Retro GAMES"]),
      [ids.retroCats, ids.retro].sort(),
    );
  },
);

test(
  "tags of private projects and unknown tags match nothing extra",
  { skip },
  async () => {
    assert.deepEqual(await filter(["Cats"]), [ids.retroCats]);
    assert.deepEqual(await filter(["No such tag"]), []);
  },
);

test("a malformed tag filter is an error, not a crash", { skip }, async () => {
  const res = await api("/art/shared-projects?tags=Cats");
  assert.equal(res.status, 401);
  assert.match(res.body.error, /JSON list/);
});

test(
  "search matches the name or the description, ignoring case",
  { skip },
  async () => {
    assert.deepEqual(
      await filter([], "RETRO"),
      [ids.retroCats, ids.retro].sort(),
    );
    assert.deepEqual(await filter([], "  sleepy   dog "), [ids.dogs]);
    assert.deepEqual(await filter([], "nothing like this"), []);
  },
);

test("search treats % and _ as plain characters", { skip }, async () => {
  assert.deepEqual(await filter([], "100%"), [ids.dogs]);
  assert.deepEqual(await filter([], "_"), []);
});

test("search and tags combine", { skip }, async () => {
  assert.deepEqual(await filter(["Cats"], "retro"), [ids.retroCats]);
  assert.deepEqual(await filter(["Dogs"], "retro"), []);
});

const createTag = (name) =>
  api("/tags", { method: "POST", body: JSON.stringify({ token, name }) });

test(
  "sharing with a tag that is not in the catalog is refused",
  { skip },
  async () => {
    const res = await share(ids.invalid, ["Cats", "Not a real tag"]);
    assert.equal(res.status, 400);
    assert.deepEqual(res.body, {
      error: "Unknown tag: Not a real tag",
      field: "tags",
    });
  },
);

test("users create tags for everyone, at most 10 each", { skip }, async () => {
  const prefix = `t${Date.now()}`;
  const first = await createTag(`  ${prefix}   one `);
  assert.deepEqual(first, { status: 200, body: { name: `${prefix} one` } });

  const again = await createTag(`${prefix} ONE`);
  assert.equal(again.status, 400);
  assert.equal(again.body.error, `The tag "${prefix} one" already exists`);

  for (let i = 2; i <= 9; i++)
    assert.equal((await createTag(`${prefix} ${i}`)).status, 200);
  const last = await Promise.all([
    createTag(`${prefix} ten`),
    createTag(`${prefix} extra`),
  ]);
  assert.deepEqual(last.map((r) => r.status).sort(), [200, 400]);
  const list = await api(`/tags?key=${token}`);
  assert.equal(list.body.createdByMe, 10);
  assert.ok(list.body.tags.includes(`${prefix} one`));

  const eleventh = await createTag(`${prefix} 11`);
  assert.equal(eleventh.status, 400);
  assert.deepEqual(eleventh.body, {
    error: "You can create at most 10 tags",
    field: "newTag",
  });
});

test("a failed transaction rolls back its writes", { skip }, async () => {
  await assert.rejects(
    db.transaction(async (query) => {
      await query("UPDATE Project SET shared=1 WHERE id=?", [ids.invalid]);
      throw new Error("cancel");
    }),
    /cancel/,
  );
  const [row] = await db.queryDataBase(
    "SELECT shared FROM Project WHERE id=?",
    [ids.invalid],
  );
  assert.equal(row.shared, 0);
});

test(
  "private projects require the owner and shared projects remain public",
  { skip },
  async () => {
    const headers = { Authorization: token };
    const other = await require("../resources/auth").sign({ id: userId + 1 });
    assert.equal((await api("/art/projects")).status, 401);
    const mine = await api("/art/projects?group=null", { headers });
    assert.equal(mine.body.length, Object.keys(ids).length);
    for (const route of ["project-owner", "project-canvas", "is-shared"]) {
      const path = `/art/${route}/`;
      assert.equal((await api(path + ids.unshared)).status, 404);
      assert.equal(
        (await api(path + ids.unshared, { headers: { Authorization: other } }))
          .status,
        404,
      );
      assert.equal((await api(path + ids.unshared, { headers })).status, 200);
      assert.equal((await api(path + ids.retro)).status, 200);
    }
  },
);

test(
  "parallel first saves create just one private image",
  { skip },
  async () => {
    const art = require("../controllers/art/art");
    const data = Buffer.from("test-" + Date.now());
    const save = () =>
      art.addImageToProject(
        token,
        { buffer: data, mimetype: "image/png" },
        ids.unshared,
      );
    try {
      await Promise.all([save(), save()]);
      const rows = await db.queryDataBase("SELECT id FROM Image WHERE data=?", [
        data,
      ]);
      assert.equal(rows.length, 1);
      const url = base + "/api/art/project-image/" + ids.unshared;
      assert.equal((await fetch(url)).status, 404);
      const res = await fetch(url, { headers: { Authorization: token } });
      assert.equal(res.status, 200);
      assert.deepEqual(Buffer.from(await res.arrayBuffer()), data);
    } finally {
      await db.queryDataBase("DELETE FROM Image WHERE data=?", [data]);
    }
  },
);

test("sharing again preserves tags without duplicates", { skip }, async () => {
  assert.equal((await share(ids.retroCats, ["Cats"])).status, 200);
  assert.deepEqual(await tagsOf(ids.retroCats), ["Cats", "Retro games"]);
});

test("only shared projects can receive likes", { skip }, async () => {
  const likes = require("../controllers/likes/likes");
  await assert.rejects(likes.likePost(token, ids.unshared), { status: 404 });
  assert.equal(await likes.getLikes(ids.unshared), 0);
  await likes.likePost(token, ids.retro);
  assert.equal(await likes.getLikes(ids.retro), 1);
});

test("registration links the photo to the new account", { skip }, async () => {
  const user = require("../controllers/user/user");
  const name = "photo-" + Date.now();
  const buffer = Buffer.from(name);
  try {
    const result = await user.addUser(
      name,
      name + "@example.test",
      "test-password",
      { buffer, mimetype: "image/png" },
    );
    const photo = await user.getPhoto(result.insertId);
    assert.deepEqual(photo.data, buffer);
  } finally {
    await db.queryDataBase("DELETE FROM User WHERE username=?", [name]);
    await db.queryDataBase("DELETE FROM Image WHERE data=?", [buffer]);
  }
});
