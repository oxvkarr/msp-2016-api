const { validateTicket } = require("./Ticket.js");
const { getIPData } = require("./IPUtils.js");
const Amf = require("./Amf.js");
const D = require("./AmfData.js");
const { userModel, clothModel, idModel } = require("./Schemas.js");
const { getActorDetails } = require("./Util.js");
const { connection } = require("mongoose");

const cleanTicket = (t) => {
	if (!t) return "";
	const m = String(t).match(/^(eyJ[\w-]+\.[\w-]+\.[\w-]+)/);
	return m ? m[1] : String(t);
};

const ticketFromArgs = (args) => {
	const first = args && args[0];
	if (first && typeof first === "object" && first.Ticket) return cleanTicket(first.Ticket);
	for (const a of args || []) {
		if (typeof a === "string" && /eyJ/.test(a)) return cleanTicket(a);
	}
	return "";
};

const actorIdFromTicket = (ticket) => {
	const t = cleanTicket(ticket);
	if (!t) return null;
	const v = validateTicket(t);
	if (v && v.isValid && v.data && v.data.ActorId) return Number(v.data.ActorId);
	return null;
};

const firstNumber = (args) => {
	for (const a of args || []) {
		if (typeof a === "number") return a;
		if (a && typeof a === "object") {
			for (const k of ["ActorId", "actorId", "userId", "UserId", "id"]) {
				if (typeof a[k] === "number") return a[k];
			}
		}
	}
	return null;
};

const passwordForActor = async (actorId) => {
	if (!actorId) return "";
	try {
		const u = await userModel.findOne({ ActorId: actorId });
		return (u && (u.Password ? "" : "")) || "";
	} catch (e) {
		return "";
	}
};

const isCreateNewUserMethod = (method) => /CreateNewUser/i.test(method);

exports.handle = async ({ method, args, ip }) => {
	const leaf = String(method || "").split(".").pop();
	const ticket = ticketFromArgs(args);
	const actorId = actorIdFromTicket(ticket) || firstNumber(args) || D.DEV_ACTOR_ID;

	// App settings
	if (method.endsWith("GetAppSettings")) {
		const requestedKeys = Array.isArray(args && args[1]) ? args[1] : (Array.isArray(args && args[0]) ? args[0] : []);
		return appSettingsForKeys(requestedKeys);
	}
	if (method.endsWith("GetAppSetting")) {
		const name = (args || []).find((a) => typeof a === "string") || "";
		return String(appSettingValue(name));
	}
	if (method.endsWith("GetCurrentPaymentPossibilities")) return [];
	if (method.endsWith("ClientLog") || method.endsWith("LogClient")) return true;
	if (method.endsWith("CreateTestException")) return true;
	if (method.endsWith("GetLatestServerException")) return { Version: "20161102_160430", Exception: "" };
	if (method.endsWith("GetRandomLookByLikes")) return [];

	// Login
	if (method.endsWith("Login2")) {
		const creds = credentialsFromArgs(args);
		const user = await findUserByCredentials(creds.username, creds.password);
		return user ? D.loginStatus2(user, true) : D.invalidLoginStatus2(true);
	}
	if (method.endsWith("Login")) {
		const creds = credentialsFromArgs(args);
		const user = await findUserByCredentials(creds.username, creds.password);
		return user ? D.loginStatus2(user, false) : D.invalidLoginStatus2(false);
	}
	// CreateNewUser
	if (isCreateNewUserMethod(method)) {
		return await createAccountFromArgs(args, ip);
	}
	// SaveBirthInfoWithTicket
	if (method.endsWith("SaveBirthInfoWithTicket")) {
		const t = args && args[0] ? String(args[0]) : ticket;
		let userRecord = null;
		const users = await userModel.find({});
		for (const u of users) {
			if (u.ticket === t || u.Ticket === t || u.loginTicket === t || u.LoginTicket === t) { userRecord = u; break; }
		}
		if (!userRecord && t) {
			const m = t.match(/^local-(.+?)-ticket/i);
			if (m) {
				const wanted = m[1].toLowerCase();
				userRecord = users.find((u) => String(u.Name || "").toLowerCase() === wanted);
			}
		}
		return D.createNewUserStatus(userRecord, t);
	}
	if (method.endsWith("LoadDataForRegisterNewUser")) {
		return await D.registerNewUserData();
	}
	if (method.endsWith("GetActorIdFromName")) {
		const name = (args || []).find((a) => typeof a === "string");
		if (name) {
			const u = await userModel.findOne({ Name: name }).collation({ locale: "en", strength: 2 });
			if (u) return u.ActorId;
		}
		return D.DEV_ACTOR_ID;
	}
	if (method.endsWith("GetActorNameFromId")) {
		const id = firstNumber(args) || D.DEV_ACTOR_ID;
		const u = await userModel.findOne({ ActorId: id });
		return u ? u.Name : D.DEV_USERNAME;
	}
	if (method.endsWith("GetActorLocale")) return "en_US";
	if (method.endsWith("LoadActorDetails") || method.endsWith("LoadActorDetails2") || method.endsWith("LoadActorDetailsExtended")) {
		const id = firstNumber(args) || actorId;
		return await D.actorDetailsFromDb(id, actorId);
	}
	if (method.endsWith("LoadActorDetailsSecure")) {
		const id = firstNumber(args) || actorId;
		const ad = await D.actorDetailsFromDb(id, actorId);
		return Amf.typed("MovieStarPlanet.Webservice.UserSession.AMFUserSessionService.ActorDetailSecure", { actorDetails: ad, password: D.DEV_PASSWORD });
	}
	if (method.endsWith("GetPostLoginBundle")) {
		const id = firstNumber(args) || actorId;
		return await D.postLoginData(id, actorId);
	}
	if (method.endsWith("LoadState")) {
		const id = firstNumber(args) || actorId;
		return await D.postLoginData(id, actorId);
	}
	if (method.endsWith("IsModerator") || method.endsWith("IsAdminSite") || method.endsWith("IsDevSite")) return true;
	if (method.endsWith("awardActorMoneySecure") || method.endsWith("awardActorVIP")) return null;
	if (method.endsWith("GetFriendList") || method.endsWith("GetFriendListWithName") || method.endsWith("GetFriendListWithNameAndScore")) {
		const { friendModel } = require("./Schemas.js");
		const uid = firstNumber(args) || actorId;
		const friends = await friendModel.aggregate([
			{ $match: { $or: [{ RequesterId: uid, Status: 1 }, { ReceiverId: uid, Status: 1 }] } },
			{ $project: { _id: 0, int: { $cond: [{ $eq: ["$RequesterId", uid] }, "$ReceiverId", "$RequesterId"] } } }
		]);
		return friends.map((f) => f.int);
	}
	if (/^(Is|Has|Can|Check)/i.test(leaf)) {
		if (/NameUsed|NameTaken|Blocked|Banned|Muted|Locked/i.test(leaf)) return false;
		return true;
	}
	if (/^(Get|Load|Find|Search|Browse|List)/i.test(leaf)) {
		return D.genericReadResult(method, leaf);
	}
	if (method.endsWith("SaveBirthInfoWithTicket")) {
		// handled above
	}
	if (/^(Save|Update|Delete|Remove|Add|Set|Send|Report|Claim|Redeem|Award|Give|Accept|Reject|Invite|Buy|Purchase|Block|Unblock)/i.test(leaf)) {
		return D.genericWriteResult(method, leaf);
	}
	return null;
};

// helpers
async function findUserByCredentials(username, password) {
	if (!username || !password) return null;
	const { userModel } = require("./Schemas.js");
	const crypto = require("crypto");
	const pbkdf2Sync = crypto.pbkdf2Sync;
	let hash = "";
	try {
		hash = pbkdf2Sync(`MSPRETRO,${password}`, process.env.CUSTOMCONNSTR_SaltDB, 1000, 64, "sha512").toString("hex");
	} catch (e) {}
	let user = null;
	if (connection.readyState === 1) {
		try { user = await userModel.findOne({ Name: username, Password: hash }).collation({ locale: "en", strength: 2 }); } catch (e) { user = null; }
	}
	if (!user && username === D.DEV_USERNAME && password === D.DEV_PASSWORD) {
		// dev fallback: ensure a dev user exists? just return synthetic
		return { ActorId: D.DEV_ACTOR_ID, Name: D.DEV_USERNAME, Password: D.DEV_PASSWORD, LevelModerator: 1, Progression: { Money: 999999, Fame: 999999, Fortune: 999999 }, Clinic: { SkinSWF: "maleskin", SkinColor: "0xffd1b3", NoseId: 1, EyeId: 2, MouthId: 1, EyeColors: "0x5b351c", MouthColors: "0xd45a6a" }, Extra: { Diamonds: 999999, BadWordCount: 0 }, VIP: { TotalVipDays: 9999 } };
	}
	return user;
}

function credentialsFromArgs(args) {
	if (typeof args[0] === "string" && typeof args[1] === "string") {
		return { username: args[0].trim(), password: args[1] };
	}
	if (args[0] && typeof args[0] === "object") {
		const na = args[0];
		if (na.ChosenActorName || na.ChosenPassword) {
			return { username: String(na.ChosenActorName || "").trim(), password: String(na.ChosenPassword || "") };
		}
	}
	const strings = collectStrings(args).map((v) => String(v || "").trim()).filter((v) => v.length >= 3 && v.length <= 32).filter((v) => !/^0x/i.test(v)).filter((v) => !/[\\/:]/.test(v));
	return { username: strings[0] || `player${Date.now()}`, password: strings[1] || cryptoRandom() };
}

function collectStrings(value, output = []) {
	if (typeof value === "string") output.push(value);
	else if (Array.isArray(value)) value.forEach((i) => collectStrings(i, output));
	else if (value && typeof value === "object") Object.keys(value).forEach((k) => { if (k !== "__class" && k !== "Ticket") collectStrings(value[k], output); });
	return output;
}

function cryptoRandom() { return require("crypto").randomBytes(8).toString("hex"); }

async function createAccountFromArgs(args, ip) {
	const { pbkdf2Sync } = require("crypto");
	const { userModel, idModel, clothModel, eyeModel, noseModel, mouthModel, ticketModel } = require("./Schemas.js");
	const { getIPData } = require("./IPUtils.js");
	const { buildLevel, formatDate, getNewId } = require("./Util.js");
	const { generateTicket } = require("./Ticket.js");
	const { setValue } = require("./Globals.js");
	const { connection } = require("mongoose");
	const D2 = require("./AmfData.js");

	const na = (args && args[0] && typeof args[0] === "object") ? args[0] : {};
	const creds = credentialsFromArgs(args);
	const username = creds.username;
	const password = creds.password;

	if (connection.readyState !== 1) {
		// still return a status with dev actor
		const actor = D2.devActorDetails({ actorId: D2.DEV_ACTOR_ID + Math.floor(Math.random() * 1000), name: username, level: 1, money: 25000, diamonds: 100, fame: 0, fortune: 0, skinSWF: na.SkinIsMale === false ? "femaleskin" : "maleskin", skinColor: na.SkinColor || "0xffd1b3", eyeId: Number(na.EyeId) || 2, noseId: Number(na.NoseId) || 1, mouthId: Number(na.MouthId) || 1 });
		return D2.createNewUserStatus({ actorId: actor.ActorId, name: username }, `local-${username}-ticket`);
	}

	// check existing
	const existing = await userModel.findOne({ Name: username }).collation({ locale: "en", strength: 2 });
	if (existing) {
		return D2.createNewUserStatus(existing, `local-${existing.Name}-ticket`);
	}

	let ActorId = (await getNewId("actor_id")) + 100;
	const skinSWF = na.SkinIsMale === false ? "femaleskin" : "maleskin";
	const SkinId = skinSWF === "femaleskin" ? 1 : 2;
	const hash = pbkdf2Sync(`MSPRETRO,${password}`, process.env.CUSTOMCONNSTR_SaltDB, 1000, 64, "sha512").toString("hex");

	const user = new userModel({
		ActorId,
		LevelModerator: 0,
		Name: username,
		LastName: "",
		Password: hash,
		BlockedIpAsInt: 0,
		Email: { Email: "", FirstEmail: "", Token: "", EmailValidated: 0, MoneyReceived: 0, EmailSettings: 0 },
		Clinic: { SkinSWF: skinSWF, SkinColor: na.SkinColor || "0xffd1b3", NoseId: Number(na.NoseId) || 1, EyeId: Number(na.EyeId) || 2, MouthId: Number(na.MouthId) || 1, EyeColors: na.EyeColors || "0x5b351c", MouthColors: na.MouthColors || "0xd45a6a" },
		Progression: { Money: 25000, Fame: 0, Fortune: 0 },
		Favorites: { FavoriteMovie: "", FavoriteActor: "", FavoriteActress: "", FavoriteSinger: "", FavoriteSong: "" },
		Profile: { ProfileText: "", ProfileDisplays: [], Created: new Date(), LastLogin: new Date() },
		Room: { RoomActorLikes: [], Wallpaper: "wall0302.jpg", Floor: "n02-1.jpg" },
		Autographs: { NumberOfAutographsReceived: 0, NumberOfAutographsGiven: 0, TimeOfLastAutographGiven: new Date(0) },
		Gifts: { ValueOfGiftsReceived: 0, ValueOfGiftsGiven: 0 },
		VIP: { MembershipPurchasedDate: new Date(0), MembershipTimeoutDate: new Date(0), MembershipGiftRecievedDate: new Date(0), PurchaseTimeoutDate: new Date(0), TotalVipDays: 0 },
		Extra: { IsExtra: 0, GiftStatus: 2, BadWordCount: 0, HasUnreadMessages: 0, AwardMoney: 0, InvitedByActorId: Number(na.InvitedByActorId) || 0, RetentionStatus: 0, MarketingNextStepLogins: 1, MarketingStep: 1, RecyclePoints: 0, FacebookId: "" },
		Mood: { FigureAnimation: "stand", FaceAnimation: "neutral", MouthAnimation: "none", TextLine: "" },
		DiscordId: ""
	});
	await user.save();

	const ticket = generateTicket(ActorId, password, ip || "");
	setValue(`${ActorId}-LEVEL`, 0);
	setValue(`${ActorId}-PASSWORD`, password);

	let IPId = 0;
	try { ({ IPId } = await getIPData(ip || "127.0.0.1")); } catch (e) {}
	const saveTicket = new ticketModel({ ActorId, Date: Date.now() + 72 * 3600000, Disable: false, IPId });
	await saveTicket.save();

	const actorRecord = { actorId: ActorId, name: username, level: 1, money: 25000, diamonds: 100, fame: 0, fortune: 0, skinSWF, skinColor: na.SkinColor || "0xffd1b3", eyeId: Number(na.EyeId) || 2, noseId: Number(na.NoseId) || 1, mouthId: Number(na.MouthId) || 1 };
	return D2.createNewUserStatus(actorRecord, ticket);
}

function appSettingsForKeys(keys) {
	const settings = {
		CdnPath: "",
		AssetPath: "",
		Language: "en",
		RegistrationEnabled: "true"
	};
	if (!keys || !keys.length) return settings;
	const out = {};
	for (const k of keys) out[k] = settings[k] !== undefined ? settings[k] : "";
	return out;
}

function appSettingValue(name) {
	const settings = { Language: "en", RegistrationEnabled: "true" };
	return settings[name] !== undefined ? settings[name] : "";
}