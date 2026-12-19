// Read-only access to the bot's database. Never prints the URI.
// MONGO_URI comes from the environment or from the env file named in WRAPPED_ENV.
// The driver is not a dependency of quote-api: `npm i --no-save mongodb`, or point MONGODB_PATH at an installed copy.
const fs = require('fs'), mongo = require(process.env.MONGODB_PATH || 'mongodb')
const uri = () => process.env.MONGO_URI || require('util').parseEnv(fs.readFileSync(process.env.WRAPPED_ENV, 'utf8')).MONGO_URI
exports.mongo = mongo
exports.oid = (d) => mongo.ObjectId.createFromTime(Math.floor(new Date(d).getTime() / 1000))
exports.withDb = async (fn) => {
  const c = new mongo.MongoClient(new URL(uri()).toString(), { serverSelectionTimeoutMS: 8000, appName: 'wrapped-readonly', maxPoolSize: 1 })
  try { await c.connect(); await fn(c.db()) } catch (e) { console.log('failed:', e.codeName || e.name); process.exitCode = 2 } finally { await c.close() }
}
