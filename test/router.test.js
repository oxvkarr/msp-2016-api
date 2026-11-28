process.env.CUSTOMCONNSTR_SaltDB = "test-db-salt";
process.env.CUSTOMCONNSTR_TicketSalt = "test-ticket-salt";
const test = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");
const { generateTicket } = require("../Utils/Ticket.js");
const { hashPassword, verifyPassword } = require("../Utils/Password.js");
const Schemas = require("../Utils/Schemas.js");
const Router = require("../Utils/AmfRouter.js");
const D = require("../Utils/AmfData.js");

let dbUp = true;
Object.defineProperty(mongoose.connection, "readyState", { get: () => (dbUp ? 1 : 0), configurable: true });

const users = new Map();
const chain = v => ({ collation: () => Promise.resolve(v), then: (r, j) => Promise.resolve(v).then(r, j) });
Schemas.userModel.findOne = q => chain([...users.values()].find(u => (q.Name ? u.Name.toLowerCase() === q.Name.toLowerCase() : u.ActorId === q.ActorId)) || null);
Schemas.userModel.exists = q => chain([...users.values()].some(u => u.Name.toLowerCase() === q.Name.toLowerCase()) ? { _id: 1 } : null);
Schemas.userModel.updateOne = async () => ({});
Schemas.ticketModel.prototype.save = async function () { return this; };

const seed = (id, name, pw, mod = 0) => users.set(id, { ActorId: id, Name: name, Password: hashPassword(pw), LevelModerator: mod, Progression: { Money: 5, Fame: 0, Fortune: 0 }, Clinic: {} });
seed(1000, "Alice", "secret123");
const ticketFor = id => generateTicket(id, "", "1.2.3.4");
const call = (method, args = []) => Router.handle({ method, args, ip: "1.2.3.4" });

test("password verify accepts right, rejects wrong", () => {
	const h = hashPassword("pw-123456");
	assert.ok(verifyPassword("pw-123456", h));
	assert.ok(!verifyPassword("wrong", h));
});

test("unauthenticated request is rejected", async () => {
	await assert.rejects(call("X.LoadActorDetails", [1000]), Router.AuthError);
});

test("forged legacy 'local-<name>-ticket' is rejected", async () => {
	await assert.rejects(call("X.LoadActorDetails", ["local-Alice-ticket"]), Router.AuthError);
});

test("clients cannot award money/VIP even with a valid ticket", async () => {
	await assert.rejects(call("X.awardActorVIP", [ticketFor(1000), 1000]), /Forbidden/);
	await assert.rejects(call("X.awardActorMoneySecure", [ticketFor(1000), 1000, 999999]), /Forbidden/);
});

test("IsModerator / IsAdminSite derive from the account, not 'true'", async () => {
	assert.strictEqual(await call("X.IsModerator", [ticketFor(1000)]), false);
	assert.strictEqual(await call("X.IsAdminSite", [ticketFor(1000)]), false);
});

test("registering an existing name does not return a session for it", async () => {
	await assert.rejects(call("X.CreateNewUser", [{ ChosenActorName: "alice", ChosenPassword: "whatever1" }]), /NameTaken/);
});

test("registration validates name and password; no generated credentials", async () => {
	await assert.rejects(call("X.CreateNewUser", [{}]), /InvalidUsername/);
	await assert.rejects(call("X.CreateNewUser", [{ ChosenActorName: "ok_name", ChosenPassword: "123" }]), /InvalidPassword/);
});

test("login: wrong password -> InvalidCredentials, no ticket", async () => {
	const r = await call("X.AMFUserServiceWeb.Login2", ["Alice", "nope"]);
	assert.strictEqual(r.loginStatus.status, "InvalidCredentials");
	assert.strictEqual(r.loginStatus.ticket, "");
});

test("login: correct password -> signed ticket that resolves to the actor", async () => {
	const r = await call("X.AMFUserServiceWeb.Login2", ["Alice", "secret123"]);
	assert.strictEqual(r.loginStatus.status, "Success");
	const { validateTicket } = require("../Utils/Ticket.js");
	const v = validateTicket(r.loginStatus.ticket);
	assert.ok(v.isValid);
	assert.strictEqual(Number(v.data.ActorId), 1000);
});

test("database down -> real error, never success", async () => {
	dbUp = false;
	await assert.rejects(call("X.AMFUserServiceWeb.Login2", ["Alice", "secret123"]), /Database unavailable/);
	await assert.rejects(call("X.CreateNewUser", [{ ChosenActorName: "newbie", ChosenPassword: "abcdef" }]), /Database unavailable/);
	dbUp = true;
});

test("unimplemented methods fail loudly instead of faking success", async () => {
	await assert.rejects(call("X.BuyClothes", [ticketFor(1000)]), D.NotImplementedError);
	await assert.rejects(call("X.SaveActorDetails", [ticketFor(1000)]), D.NotImplementedError);
});
