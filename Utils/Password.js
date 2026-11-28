const { pbkdf2Sync, timingSafeEqual } = require("crypto");

// Same scheme as Services/Login.js and Services/CreateNewUser.js so SOAP and AMF stay compatible.
// TODO: migrate all services together to a per-user salted scrypt/argon2 hash.
function salt() {
	const s = process.env.CUSTOMCONNSTR_SaltDB;
	if (!s) throw new Error("CUSTOMCONNSTR_SaltDB is not configured");
	return s;
}

exports.hashPassword = password =>
	pbkdf2Sync(`MSPRETRO,${password}`, salt(), 1000, 64, "sha512").toString("hex");

exports.verifyPassword = (password, storedHash) => {
	if (typeof password !== "string" || typeof storedHash !== "string") return false;
	const a = Buffer.from(exports.hashPassword(password), "hex");
	const b = Buffer.from(storedHash, "hex");
	return a.length === b.length && timingSafeEqual(a, b);
};
