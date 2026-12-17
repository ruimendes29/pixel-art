const { connection } = require("../global");
const pool = connection.promise();

// Keep query() array expansion for IN (?) and bulk VALUES ?.
const queryWith =
  (client) =>
  async (sql, params = []) =>
    (await client.query(sql, params))[0];

module.exports.queryDataBase = queryWith(pool);

module.exports.transaction = async (work) => {
  const client = await pool.getConnection();
  try {
    await client.beginTransaction();
    const result = await work(queryWith(client));
    await client.commit();
    return result;
  } catch (error) {
    try {
      await client.rollback();
    } catch {
      client.destroy();
    }
    throw error;
  } finally {
    client.release();
  }
};
