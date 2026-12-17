const sqlController = require("../../resources/db");
const auth = require("../../resources/auth");
const {
  normalizeTags,
  parseTagsQuery,
  parseSearchQuery,
  escapeLike,
} = require("../../resources/tags");
const { resolveTags } = require("../tag/tag");
require("dotenv").config();

const createProject = async (
  token,
  projectName,
  projectDescription,
  canvasSize,
  projectGroup,
) => {
  //token, author, name, description, group
  const user = await auth.verify(token);
  if (projectGroup) {
    const checkGroup = `SELECT id FROM Grupo WHERE owner=? and id=?`;
    const groupRows = await sqlController.queryDataBase(checkGroup, [
      user.id,
      projectGroup,
    ]);
    if (groupRows.length === 0) {
      throw new Error("Group does not exist or user is not the owner.");
    }
  }
  const insertSQL = `INSERT INTO Project (name,author,grupo,description,shared,size) values (?,?,?,?,false,?)`;
  const inserted = await sqlController.queryDataBase(insertSQL, [
    projectName,
    user.id,
    projectGroup || null,
    projectDescription,
    canvasSize,
  ]);
  return inserted;
};

const { ValidationError } = require("../../resources/fields");
const missing = () => new ValidationError("Project not found", "id", 404);

const lockProject = async (query, id, author) => {
  const [row] = await query(
    "SELECT image FROM Project WHERE id=? AND author=? FOR UPDATE",
    [id, author],
  );
  if (!row) throw missing();
  return row;
};

const addImageToProject = async (token, image, projectId) => {
  const user = await auth.verify(token);
  return sqlController.transaction(async (query) => {
    const project = await lockProject(query, projectId, user.id);
    const data = [image.buffer, image.mimetype];
    if (project.image)
      return query("UPDATE Image SET data=?, mime=? WHERE id=?", [
        ...data,
        project.image,
      ]);
    const inserted = await query(
      "INSERT INTO Image (data,mime) VALUES (?,?)",
      data,
    );
    return query("UPDATE Project SET image=? WHERE id=?", [
      inserted.insertId,
      projectId,
    ]);
  });
};

const visibleRow = async (sql, id, token) => {
  const viewer = token ? (await auth.verify(token)).id : null;
  const [row] = await sqlController.queryDataBase(
    sql + " WHERE p.id=? AND (p.shared=1 OR p.author=?)",
    [id, viewer],
  );
  if (!row) throw missing();
  return row;
};

const getImage = (id, token) =>
  visibleRow(
    "SELECT i.data,i.mime FROM Project p JOIN Image i ON i.id=p.image",
    id,
    token,
  );
const getCanvas = (id, token) =>
  visibleRow(
    "SELECT p.name,p.size,p.shared,p.author,p.image IS NOT NULL AS hasImage FROM Project p",
    id,
    token,
  );

const getProjects = async (token, group) => {
  const user = await auth.verify(token);
  const params = [user.id];
  let sql = "SELECT * FROM Project WHERE author=?";
  if (group === "null") sql += " AND grupo IS NULL";
  else if (group) {
    sql += " AND grupo=?";
    params.push(group);
  }
  return sqlController.queryDataBase(sql, params);
};

// Shared projects that have every tag asked for (ignoring case) and whose name
// or description contains the search text, newest first.
const getShared = async (tagsQuery, searchQuery) => {
  const tags = parseTagsQuery(tagsQuery).map((t) => t.toLowerCase());
  const search = parseSearchQuery(searchQuery);
  const params = [];
  let sql = `SELECT Project.* FROM Project`;
  if (tags.length > 0) {
    // `IN (?)` expands an array into a list of escaped values
    sql += ` JOIN (SELECT projectId FROM Tag WHERE LOWER(name) IN (?)
      GROUP BY projectId HAVING COUNT(DISTINCT LOWER(name)) = ?) AS tagged
      ON Project.id = tagged.projectId`;
    params.push(tags, tags.length);
  }
  sql += ` WHERE shared=1`;
  if (search) {
    const pattern = `%${escapeLike(search.toLowerCase())}%`;
    sql += ` AND (LOWER(Project.name) LIKE ? OR LOWER(COALESCE(Project.description,'')) LIKE ?)`;
    params.push(pattern, pattern);
  }
  sql += ` ORDER BY Project.id DESC`;
  return sqlController.queryDataBase(sql, params);
};

const shareProject = async (token, projectId, rawTags, description) => {
  const user = await auth.verify(token);
  const names = normalizeTags(rawTags ?? []);
  return sqlController.transaction(async (query) => {
    await lockProject(query, projectId, user.id);
    const tags = await resolveTags(names, query);
    const result = await query(
      "UPDATE Project SET shared=1,description=? WHERE id=?",
      [description, projectId],
    );
    if (tags.length)
      await query(
        "INSERT INTO Tag (projectId,name) VALUES ? ON DUPLICATE KEY UPDATE projectId=Tag.projectId",
        [tags.map((tag) => [projectId, tag])],
      );
    return result;
  });
};

module.exports = {
  createProject,
  addImageToProject,
  getImage,
  getCanvas,
  getProjects,
  getShared,
  shareProject,
};
