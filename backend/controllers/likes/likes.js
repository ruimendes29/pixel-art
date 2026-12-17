const { ValidationError } = require("../../resources/fields");
const auth = require("../../resources/auth");
const sqlQuery = require("../../resources/db");

const likePost = async (token, projectId) => {
  const user = await auth.verify(token);
  const sql = `INSERT INTO Likes (userId,postId) SELECT ?,id FROM Project WHERE id=? AND shared=1`;
  const inserted = await sqlQuery.queryDataBase(sql, [user.id, projectId]);
  if (!inserted.affectedRows)
    throw new ValidationError("Project not found", "id", 404);
  return inserted;
};

const unlikePost = async (token, projectId) => {
  const user = await auth.verify(token);
  const sql = `DELETE FROM Likes WHERE userId=? and postId=?`;
  const deleted = await sqlQuery.queryDataBase(sql, [user.id, projectId]);
  return deleted;
};

const doesUserLikePost = async (token, projectId) => {
  const user = await auth.verify(token);
  const sql = `SELECT COUNT(*) as total FROM Likes WHERE userId=? and postId=?`;
  const liked = await sqlQuery.queryDataBase(sql, [user.id, projectId]);
  return liked[0].total > 0;
};

const getLikes = async (projectId) => {
  const sql = `SELECT COUNT(*) as total FROM Likes l JOIN Project p ON p.id=l.postId WHERE p.shared=1 AND l.postId=?`;
  const count = await sqlQuery.queryDataBase(sql, [projectId]);
  return count[0].total;
};

module.exports = { likePost, getLikes, doesUserLikePost, unlikePost };
