const { validateTicket, generateTicket } = require("./Ticket.js");
const { getIPData } = require("./IPUtils.js");
const Amf = require("./Amf.js");
const D = require("./AmfData.js");
const { hashPassword, verifyPassword } = require("./Password.js");
const { userModel, ticketModel, friendModel } = require("./Schemas.js");
const { getNewId } = require("./Util.js");
const { connection } = require("mongoose");

class AuthError extends Error {
	constructor(message = "Not authenticated") {
		super(message);
		this.name = "AuthError";
	}
}

const USERNAME_RE = /^[A-Za-z0-9_.-]{3,20}$/;
const PASSWORD_MIN = 6;
const PASSWORD_MAX = 128;

// Public methods are handled explicitly above the auth gate in handle(); everything below it needs a signed ticket.
const NEEDS_NO_DB = ["GetAppSettings", "GetAppSetting", "ClientLog", "LogClient", "GetLatestServerException"];

const endsWithAny = (method, list) => list.some(s => method.endsWith(s));
const dbReady = () => connection.readyState === 1;

const cleanTicket = t => {
	if (!t) return "";
	const m = String(t).match(/^(eyJ[\w-]+\.[\w-]+\.[\w-]+)/);
	return m ? m[1] : String(t);
};

const ticketFromArgs = args => {
	const first = args && args[0];
	if (first && typeof first === "object" && first.Ticket) return cleanTicket(first.Ticket);
	for (const a of args || []) {
		if (typeof a === "string" && /^eyJ/.test(a)) return cleanTicket(a);
		if (a && typeof a === "object" && typeof a.Ticket === "string") return cleanTicket(a.Ticket);
	}
	return "";
};

// Identity comes ONLY from a verified, signed ticket. Never from a client-supplied number.
const actorIdFromTicket = ticket => {
	const t = cleanTicket(ticket);
	if (!t) return null;
	const v = validateTicket(t);
	if (v && v.isValid && v.data && v.data.ActorId) return Number(v.data.ActorId);
	return null;
};

// Target of a read (e.g. "show me profile of actor X"): a client-supplied number is fine for READS of public data.
const targetNumber = args => {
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

const firstString = args => (args || []).find(a => typeof a === "string" && !/^eyJ/.test(a)) || "";

function credentialsFromArgs(args) {
	if (typeof args[0] === "string" && typeof args[1] === "string") {
		return { username: args[0].trim(), password: args[1] };
	}
	const na = args[0];
	if (na && typeof na === "object" && (na.ChosenActorName || na.ChosenPassword)) {
		return { username: String(na.ChosenActorName || "").trim(), password: String(na.ChosenPassword || "") };
	}
	// No guessing and no generated fallbacks: missing credentials are a hard error.
	return { username: "", password: "" };
}

async function findUser(username, password) {
	if (!username || !password) return null;
	const user = await userModel.findOne({ Name: username }).collation({ locale: "en", strength: 2 });
	if (!user || /\bDeleted User\b/.test(String(user.Name).trim())) return null;
	return verifyPassword(password, user.Password) ? user : null;
}

async function issueTicket(actorId, ip) {
	const ticket = generateTicket(actorId, "", ip || "");
	let IPId = 0;
	try {
		({ IPId } = await getIPData(ip || "127.0.0.1"));
	} catch (e) {}
	await new ticketModel({ ActorId: actorId, Date: Date.now() + 72 * 3600000, Disable: false, IPId }).save();
	return ticket;
}

const asRecord = user => ({
	actorId: user.ActorId,
	name: user.Name,
	level: user.Level || 1,
	money: (user.Progression && user.Progression.Money) || 0,
	fame: (user.Progression && user.Progression.Fame) || 0,
	fortune: (user.Progression && user.Progression.Fortune) || 0,
	skinSWF: user.Clinic && user.Clinic.SkinSWF,
	skinColor: user.Clinic && user.Clinic.SkinColor,
	eyeId: user.Clinic && user.Clinic.EyeId,
	noseId: user.Clinic && user.Clinic.NoseId,
	mouthId: user.Clinic && user.Clinic.MouthId
});

async function createAccount(args, ip) {
	if (process.env.REGISTRATION_ENABLED === "false") throw new Error("Registration is disabled");
	const na = args && args[0] && typeof args[0] === "object" ? args[0] : {};
	const { username, password } = credentialsFromArgs(args);

	if (!USERNAME_RE.test(username)) throw new Error("InvalidUsername");
	if (typeof password !== "string" || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX)
		throw new Error("InvalidPassword");

	const existing = await userModel.findOne({ Name: username }).collation({ locale: "en", strength: 2 });
	// Never hand out a session for an existing account.
	if (existing) throw new Error("NameTaken");

	const ActorId = (await getNewId("actor_id")) + 100;
	const skinSWF = na.SkinIsMale === false ? "femaleskin" : "maleskin";

	const user = new userModel({
		ActorId,
		LevelModerator: 0,
		Name: username,
		LastName: "",
		Password: hashPassword(password),
		BlockedIpAsInt: 0,
		Email: { Email: "", FirstEmail: "", Token: "", EmailValidated: 0, MoneyReceived: 0, EmailSettings: 0 },
		Clinic: {
			SkinSWF: skinSWF,
			SkinColor: na.SkinColor || "0xffd1b3",
			NoseId: Number(na.NoseId) || 1,
			EyeId: Number(na.EyeId) || 2,
			MouthId: Number(na.MouthId) || 1,
			EyeColors: na.EyeColors || "0x5b351c",
			MouthColors: na.MouthColors || "0xd45a6a"
		},
		Progression: { Money: 25000, Fame: 0, Fortune: 0 },
		Favorites: { FavoriteMovie: "", FavoriteActor: "", FavoriteActress: "", FavoriteSinger: "", FavoriteSong: "" },
		Profile: { ProfileText: "", ProfileDisplays: [], Created: new Date(), LastLogin: new Date() },
		Room: { RoomActorLikes: [], Wallpaper: "wall0302.jpg", Floor: "n02-1.jpg" },
		Autographs: { NumberOfAutographsReceived: 0, NumberOfAutographsGiven: 0, TimeOfLastAutographGiven: new Date(0) },
		Gifts: { ValueOfGiftsReceived: 0, ValueOfGiftsGiven: 0 },
		VIP: {
			MembershipPurchasedDate: new Date(0),
			MembershipTimeoutDate: new Date(0),
			MembershipGiftRecievedDate: new Date(0),
			PurchaseTimeoutDate: new Date(0),
			TotalVipDays: 0
		},
		Extra: {
			IsExtra: 0, GiftStatus: 2, BadWordCount: 0, HasUnreadMessages: 0, AwardMoney: 0,
			InvitedByActorId: Number(na.InvitedByActorId) || 0, RetentionStatus: 0,
			MarketingNextStepLogins: 1, MarketingStep: 1, RecyclePoints: 0, FacebookId: ""
		},
		Mood: { FigureAnimation: "stand", FaceAnimation: "neutral", MouthAnimation: "none", TextLine: "" },
		DiscordId: ""
	});
	await user.save(); // throws on DB failure -> surfaced as a real error, no pretend-success

	const ticket = await issueTicket(ActorId, ip);
	return D.createNewUserStatus(asRecord(user), ticket);
}

exports.handle = async ({ method, args, ip }) => {
	method = String(method || "");
	args = Array.isArray(args) ? args : [];

	if (!dbReady() && !endsWithAny(method, NEEDS_NO_DB)) throw new Error("Database unavailable");

	// ---------- Public, no-DB ----------
	if (method.endsWith("GetAppSettings")) {
		const keys = Array.isArray(args[1]) ? args[1] : Array.isArray(args[0]) ? args[0] : [];
		return appSettingsForKeys(keys);
	}
	if (method.endsWith("GetAppSetting")) return String(appSettingValue(firstString(args)));
	if (method.endsWith("ClientLog") || method.endsWith("LogClient")) {
		console.warn("[ClientLog]", JSON.stringify(args).slice(0, 500));
		return true;
	}
	if (method.endsWith("GetLatestServerException")) return { Version: "20161102_160430", Exception: "" };

	// ---------- Public, DB ----------
	if (method.endsWith("Login2") || method.endsWith("Login")) {
		const isV2 = method.endsWith("Login2");
		const { username, password } = credentialsFromArgs(args);
		const user = await findUser(username, password);
		if (!user) return D.invalidLoginStatus2(isV2);
		const ticket = await issueTicket(user.ActorId, ip);
		await userModel.updateOne({ ActorId: user.ActorId }, { $set: { "Profile.LastLogin": new Date() } });
		return D.loginStatus2(asRecord(user), isV2, ticket);
	}
	if (/CreateNewUser/i.test(method)) return await createAccount(args, ip);
	if (method.endsWith("LoadDataForRegisterNewUser")) return await D.registerNewUserData();
	if (/(IsActorNameUsed|IsNameUsed|CheckActorName)$/.test(method)) {
		const name = firstString(args).trim();
		if (!USERNAME_RE.test(name)) return true; // invalid names are treated as unavailable
		return !!(await userModel.exists({ Name: name }).collation({ locale: "en", strength: 2 }));
	}

	// ---------- Everything else: authenticated ----------
	const actorId = actorIdFromTicket(ticketFromArgs(args));
	if (!actorId) throw new AuthError();
	const me = await userModel.findOne({ ActorId: actorId });
	if (!me) throw new AuthError("Unknown actor");

	if (method.endsWith("SaveBirthInfoWithTicket")) {
		// TODO(protocol): birth data has no field in the current schema; the registration flow only
		// needs the session confirmed. Not persisted — see README "Not implemented".
		return D.createNewUserStatus(asRecord(me), cleanTicket(ticketFromArgs(args)));
	}
	if (method.endsWith("GetActorIdFromName")) {
		const name = firstString(args);
		const u = name ? await userModel.findOne({ Name: name }).collation({ locale: "en", strength: 2 }) : null;
		return u ? u.ActorId : 0;
	}
	if (method.endsWith("GetActorNameFromId")) {
		const u = await userModel.findOne({ ActorId: targetNumber(args) || actorId });
		return u ? u.Name : "";
	}
	if (method.endsWith("GetActorLocale")) return "en_US";
	if (/LoadActorDetails(2|Extended)?$/.test(method)) {
		return await D.actorDetailsFromDb(targetNumber(args) || actorId, actorId);
	}
	if (method.endsWith("LoadActorDetailsSecure")) {
		const id = targetNumber(args) || actorId;
		if (id !== actorId) throw new AuthError("Forbidden");
		const ad = await D.actorDetailsFromDb(id, actorId);
		// Password is never returned.
		return Amf.typed("MovieStarPlanet.Webservice.UserSession.AMFUserSessionService.ActorDetailSecure", {
			actorDetails: ad,
			password: ""
		});
	}
	if (method.endsWith("GetPostLoginBundle") || method.endsWith("LoadState")) {
		return await D.postLoginData(actorId, actorId);
	}
	if (method.endsWith("IsModerator")) return Number(me.LevelModerator) > 0;
	if (method.endsWith("IsAdminSite") || method.endsWith("IsDevSite")) return false;
	if (method.endsWith("awardActorMoneySecure") || method.endsWith("awardActorVIP")) {
		throw new AuthError("Forbidden: clients cannot award money or VIP");
	}
	if (/GetFriendList(WithName(AndScore)?)?$/.test(method)) {
		const uid = targetNumber(args) || actorId;
		const friends = await friendModel.aggregate([
			{ $match: { $or: [{ RequesterId: uid, Status: 1 }, { ReceiverId: uid, Status: 1 }] } },
			{ $project: { _id: 0, int: { $cond: [{ $eq: ["$RequesterId", uid] }, "$ReceiverId", "$RequesterId"] } } }
		]);
		return friends.map(f => f.int);
	}

	// Anything not implemented fails loudly (logged, visible in the worklist) — no fake success.
	console.warn(`[AMF not implemented] ${method} (actor ${actorId})`);
	throw new D.NotImplementedError(method);
};

exports.AuthError = AuthError;

function appSettingsForKeys(keys) {
	const settings = { CdnPath: "", AssetPath: "", Language: "en", RegistrationEnabled: process.env.REGISTRATION_ENABLED === "false" ? "false" : "true" };
	if (!keys || !keys.length) return settings;
	const out = {};
	for (const k of keys) out[k] = settings[k] !== undefined ? settings[k] : "";
	return out;
}

function appSettingValue(name) {
	const v = appSettingsForKeys([name])[name];
	return v === undefined ? "" : v;
}
