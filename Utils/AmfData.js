const { userModel, clothModel, eyeModel, noseModel, mouthModel, friendModel } = require("./Schemas.js");
const { getActorDetails, formatDate, buildLevel } = require("./Util.js");
const { typed, md5 } = require("./Amf.js");
const { connection } = require("mongoose");

const ACTOR_DETAILS_ALIAS = "MovieStarPlanet.DBML.ActorDetails";
const ACTOR_PERSONAL_INFO_ALIAS = "MovieStarPlanet.DBML.ActorPersonalInfo";
const ACTOR_STATUS_ALIAS = "MovieStarPlanet.DBML.ActorStatus";
const COMBAT_CATEGORISATION_ALIAS = "MovieStarPlanet.Model.Combat.ValueObjects.CombatCategorisation";
const CREATE_NEW_USER_STATUS_ALIAS = "MovieStarPlanet.WebService.User.UserService+CreateNewUserStatus";
const REGISTER_NEW_USER_DATA_ALIAS = "MovieStarPlanet.WebService.MovieStar.MovieStarService+RegisterNewUserData";
const ACTOR_CLOTHES_REL_ALIAS = "MovieStarPlanet.DBML.ActorClothesRel";
const CLOTH_ALIAS = "MovieStarPlanet.DBML.Cloth";
const CLOTHES_CATEGORY_ALIAS = "MovieStarPlanet.DBML.ClothesCategory";
const SLOT_TYPE_ALIAS = "MovieStarPlanet.DBML.SlotType";
const LOOK_ITEM_ALIAS = "MovieStarPlanet.DBML.LookItem";
const POST_LOGIN_DATA_ALIAS = "MovieStarPlanet.WebService.State.PostLogin.PostLoginData";
const PROFILE_SUMMARY_ALIAS = "MovieStarPlanet.Profile.ValueObjects.ProfileSummary";

const DEV_ACTOR_ID = 1;
const DEV_USERNAME = "admin";
const DEV_PASSWORD = "admin";

const actorDefaults = (actorRecord = {}) => {
	const a = actorRecord || {};
	return {
		actorId: a.actorId || a.ActorId || DEV_ACTOR_ID,
		name: a.name || a.Name || DEV_USERNAME,
		level: a.level || a.Level || 1,
		money: a.money || a.Money || 0,
		diamonds: a.diamonds || a.Diamonds || 0,
		fame: a.fame || a.Fame || 0,
		fortune: a.fortune || a.Fortune || 0,
		skinSWF: a.skinSWF || a.SkinSWF || "maleskin",
		skinColor: a.skinColor || a.SkinColor || "0xffd1b3",
		eyeId: a.eyeId || a.EyeId || 2,
		noseId: a.noseId || a.NoseId || 1,
		mouthId: a.mouthId || a.MouthId || 1
	};
};

const clothFromDoc = (doc) => {
	const c = doc || {};
	const categoryId = c.ClothesCategoryId || 0;
	const slotTypeId = ({ 1: 2, 2: 3, 3: 4, 10: 5 }[Number(categoryId)] || categoryId);
	const swf = String(c.Filename || c.SWF || "").replace(/\.swf$/i, "");
	const cat = typed(CLOTHES_CATEGORY_ALIAS, {
		ClothesCategoryId: categoryId,
		_ClothesCategoryId: categoryId,
		SlotTypeId: slotTypeId,
		_SlotTypeId: slotTypeId,
		SlotType: typed(SLOT_TYPE_ALIAS, { SlotTypeId: slotTypeId, _SlotTypeId: slotTypeId }),
		_SlotType: typed(SLOT_TYPE_ALIAS, { SlotTypeId: slotTypeId, _SlotTypeId: slotTypeId }),
		Name: c.ClothesCategoryName || ""
	});
	return typed(CLOTH_ALIAS, {
		ClothesId: c.ClothesId,
		_ClothesId: c.ClothesId,
		ClothesCategoryId: categoryId,
		_ClothesCategoryId: categoryId,
		SWF: swf,
		_SWF: swf,
		Filename: swf,
		_Filename: swf,
		Price: c.Price || 0,
		_Price: c.Price || 0,
		ShopId: c.ShopId || 0,
		_ShopId: c.ShopId || 0,
		SkinId: c.SkinId || 0,
		_SkinId: c.SkinId || 0,
		Scale: c.Scale || 1,
		_Scale: c.Scale || 1,
		Vip: c.Vip || 0,
		_Vip: c.Vip || 0,
		RegNewUser: c.RegNewUser || 0,
		_RegNewUser: c.RegNewUser || 0,
		sortorder: c.Sortorder || 0,
		_sortorder: c.Sortorder || 0,
		New: c.New || 0,
		_New: c.New || 0,
		Discount: c.Discount || 0,
		_Discount: c.Discount || 0,
		DiamondsPrice: c.DiamondsPrice || 0,
		_DiamondsPrice: c.DiamondsPrice || 0,
		ColorScheme: c.ColorScheme || "",
		_ColorScheme: c.ColorScheme || "",
		Name: c.Name || "",
		ClothesCategory: cat,
		_ClothesCategory: cat
	});
};

const buildRel = (rel, clothDoc) => {
	const cloth = clothFromDoc(clothDoc);
	return typed(ACTOR_CLOTHES_REL_ALIAS, {
		ActorClothesRelId: rel.ClothesRellId,
		_ActorClothesRelId: rel.ClothesRellId,
		ClothesId: rel.ClothId,
		_ClothesId: rel.ClothId,
		Color: rel.Colors || "",
		_Color: rel.Colors || "",
		IsWearing: Boolean(rel.IsWearing),
		_IsWearing: Boolean(rel.IsWearing),
		x: rel.x || 0,
		_x: rel.x || 0,
		y: rel.y || 0,
		_y: rel.y || 0,
		Cloth: cloth,
		_Cloth: cloth
	});
};

exports.buildActorClothesRelTyped = buildRel;

exports.actorDetailsFromDb = async (actorId, viewerId, password) => {
	const raw = await getActorDetails(actorId, viewerId || actorId, password || "");
	if (!raw || !raw.ActorId) {
		// fallback dev
		return typed(ACTOR_DETAILS_ALIAS, devActorDetailsObj(actorDefaults({ actorId })));
	}
	const { connection } = require("mongoose");
	const user = connection.readyState === 1 ? await userModel.findOne({ ActorId: actorId }) : null;
	const rels = await (async () => {
		const { getActorClothesRels } = require("./Util.js");
		// not exported; recompute via idModel
		const { connection } = require("mongoose");
		if (connection.readyState !== 1) return [];
		const { idModel } = require("./Schemas.js");
		const docs = await idModel.find({ ActorId: actorId, IsWearing: 1, IsRecycled: { $ne: 1 } });
		const out = [];
		for (const r of docs) {
			const c = await clothModel.findOne({ ClothesId: r.ClothId });
			if (c) out.push(buildRel(r, c));
		}
		return out;
	})();
	const isFemale = String(raw.SkinSWF).toLowerCase() === "femaleskin";
	const actorStatus = typed(ACTOR_STATUS_ALIAS, {
		ActorId: raw.ActorId,
		SoundMute: false,
		CampaignViewed: 0,
		MobileStartAward: 0,
		FameLevelConvert: false,
		NotificationActive: false,
		PhotoShareRulesAccepted: true,
		ArtbookShareRulesAccepted: true,
		LogOutWhenClickingExternalAppLinkAccepted: true,
		AnchorFriendshipAccepted: false,
		AnchorGiftsGiven: 0,
		ThirdPartyCreation: false,
		PreviousLoginDate: new Date()
	});
	const personalInfo = typed(ACTOR_PERSONAL_INFO_ALIAS, {
		ActorId: raw.ActorId,
		ParentEmail: "",
		ChatAllowed: 1,
		ActorEmailAllowed: 1,
		BirthMonth: 1,
		BirthYear: 2000,
		ParentConsentEmailSent: false,
		UserEmailParentOptOut: false,
		ParentEmailConfirmed: true,
		RealBirthdayCollected: true,
		YoutubeAllowed: true
	});
	const combat = typed(COMBAT_CATEGORISATION_ALIAS, {
		ActorId: raw.ActorId,
		Category: "",
		Level: 0,
		DurationMinutes: 0,
		CombatAction: 0,
		CombatModerator: 0,
		DateCreated: null,
		DateProcessed: null
	});
	const obj = {
		ActorId: raw.ActorId,
		Name: raw.Name,
		Level: raw.Level,
		SkinSWF: raw.SkinSWF,
		_SkinSWF: raw.SkinSWF,
		SkinColor: raw.SkinColor,
		NoseId: raw.NoseId,
		EyeId: raw.EyeId,
		MouthId: raw.MouthId,
		Money: raw.Money,
		EyeColors: raw.EyeColors,
		MouthColors: raw.MouthColors,
		Fame: raw.Fame,
		Fortune: raw.Fortune,
		FriendCount: raw.FriendCount,
		ProfileText: raw.ProfileText,
		Created: raw.Created ? new Date(raw.Created) : new Date(),
		LastLogin: raw.LastLogin ? new Date(raw.LastLogin) : new Date(),
		Moderator: raw.Moderator,
		ProfileDisplays: raw.ProfileDisplays,
		FavoriteMovie: raw.FavoriteMovie,
		FavoriteActor: raw.FavoriteActor,
		FavoriteActress: raw.FavoriteActress,
		FavoriteSinger: raw.FavoriteSinger,
		FavoriteSong: raw.FavoriteSong,
		IsExtra: raw.IsExtra,
		HasUnreadMessages: raw.HasUnreadMessages,
		InvitedByActorId: raw.InvitedByActorId,
		PollTaken: raw.PollTaken,
		ValueOfGiftsReceived: raw.ValueOfGiftsReceived,
		ValueOfGiftsGiven: raw.ValueOfGiftsGiven,
		NumberOfGiftsGiven: raw.NumberOfGiftsGiven,
		NumberOfGiftsReceived: raw.NumberOfGiftsReceived,
		NumberOfAutographsReceived: raw.NumberOfAutographsReceived,
		NumberOfAutographsGiven: raw.NumberOfAutographsGiven,
		TimeOfLastAutographGiven: raw.TimeOfLastAutographGiven ? new Date(raw.TimeOfLastAutographGiven) : null,
		FacebookId: raw.FacebookId,
		BoyfriendId: raw.BoyfriendId,
		BoyfriendStatus: raw.BoyfriendStatus,
		MembershipPurchasedDate: raw.MembershipPurchasedDate ? new Date(raw.MembershipPurchasedDate) : new Date(0),
		MembershipTimeoutDate: raw.MembershipTimeoutDate ? new Date(raw.MembershipTimeoutDate) : new Date(0),
		MembershipGiftRecievedDate: raw.MembershipGiftRecievedDate ? new Date(raw.MembershipGiftRecievedDate) : null,
		BehaviourStatus: raw.BehaviourStatus,
		LockedUntil: raw.LockedUntil ? new Date(raw.LockedUntil) : new Date(0),
		LockedText: raw.LockedText,
		BadWordCount: raw.BadWordCount,
		PurchaseTimeoutDate: raw.PurchaseTimeoutDate ? new Date(raw.PurchaseTimeoutDate) : new Date(),
		EmailValidated: raw.EmailValidated,
		RetentionStatus: raw.RetentionStatus,
		GiftStatus: raw.GiftStatus,
		MarketingNextStepLogins: raw.MarketingNextStepLogins,
		MarketingStep: raw.MarketingStep,
		TotalVipDays: raw.TotalVipDays,
		RecyclePoints: raw.RecyclePoints,
		EmailSettings: raw.EmailSettings,
		TimeOfLastAutographGivenStr: raw.TimeOfLastAutographGivenStr,
		BestFriendId: raw.BestFriendId || 0,
		BestFriendStatus: raw.BestFriendStatus || 0,
		FriendCountVIP: raw.FriendCountVIP || 0,
		ForceNameChange: raw.ForceNameChange || 0,
		CreationRewardStep: raw.CreationRewardStep || 0,
		NameBeforeDeleted: raw.NameBeforeDeleted || "",
		LastTransactionId: raw.LastTransactionId || 0,
		AllowCommunication: raw.AllowCommunication || 1,
		Diamonds: raw.Diamonds || 0,
		PopUpStyleId: raw.PopUpStyleId || 0,
		VipTier: 0,
		EyeShadowId: 0,
		EyeShadowColors: "",
		BoyFriend: raw.BoyFriend && Object.keys(raw.BoyFriend).length ? raw.BoyFriend : null,
		ActorClothesRels: rels,
		_ActorClothesRels: rels,
		ActorClothesRels2: rels,
		_ActorClothesRels2: rels,
		Animations: [{ ActorAnimationRelId: 1, AnimationId: 1, SWF: "swf/animationtest.swf", Name: "stand", InitialAnimation: "stand" }],
		ActorPersonalInfo: personalInfo,
		ActorRelationships: [],
		ActorStatus: actorStatus,
		CombatCategorisation: combat,
		RoomLikes: raw.RoomLikes || 0,
		Password: raw.Password || ""
	};
	return typed(ACTOR_DETAILS_ALIAS, obj);
};

function devActorDetailsObj(d) {
	const actor = d;
	const rels = [];
	return {
		ActorId: actor.actorId,
		Name: actor.name,
		Level: actor.level,
		SkinSWF: actor.skinSWF,
		_SkinSWF: actor.skinSWF,
		SkinColor: actor.skinColor,
		NoseId: actor.noseId,
		EyeId: actor.eyeId,
		MouthId: actor.mouthId,
		Money: actor.money,
		EyeColors: "0x5b351c",
		MouthColors: "0xd45a6a",
		Fame: actor.fame,
		Fortune: actor.fortune,
		FriendCount: 0,
		ProfileText: "Local admin/dev account",
		Created: new Date(),
		LastLogin: new Date(),
		Moderator: 0,
		ProfileDisplays: 0,
		FavoriteMovie: "",
		FavoriteActor: "",
		FavoriteActress: "",
		FavoriteSinger: "",
		FavoriteSong: "",
		IsExtra: 0,
		HasUnreadMessages: 0,
		InvitedByActorId: 0,
		PollTaken: 1,
		ValueOfGiftsReceived: 0,
		ValueOfGiftsGiven: 0,
		NumberOfGiftsGiven: 0,
		NumberOfGiftsReceived: 0,
		NumberOfAutographsReceived: 0,
		NumberOfAutographsGiven: 0,
		TimeOfLastAutographGiven: null,
		FacebookId: "",
		BoyfriendId: 0,
		BoyfriendStatus: 0,
		MembershipPurchasedDate: new Date(),
		MembershipTimeoutDate: new Date(Date.now() + 3650 * 86400000),
		MembershipGiftRecievedDate: null,
		BehaviourStatus: 0,
		LockedUntil: null,
		LockedText: "",
		BadWordCount: 0,
		PurchaseTimeoutDate: null,
		EmailValidated: 1,
		RetentionStatus: 0,
		GiftStatus: 0,
		MarketingNextStepLogins: 0,
		MarketingStep: 0,
		TotalVipDays: 9999,
		RecyclePoints: 0,
		EmailSettings: 0,
		TimeOfLastAutographGivenStr: "",
		BestFriendId: 0,
		BestFriendStatus: 0,
		FriendCountVIP: 0,
		ForceNameChange: 0,
		CreationRewardStep: 0,
		NameBeforeDeleted: "",
		LastTransactionId: 0,
		AllowCommunication: 1,
		Diamonds: actor.diamonds,
		PopUpStyleId: 0,
		VipTier: 0,
		EyeShadowId: 0,
		EyeShadowColors: "",
		BoyFriend: null,
		ActorClothesRels: [],
		_ActorClothesRels: [],
		ActorClothesRels2: [],
		_ActorClothesRels2: [],
		Animations: [{ ActorAnimationRelId: 1, AnimationId: 1, SWF: "swf/animationtest.swf", Name: "stand", InitialAnimation: "stand" }],
		ActorPersonalInfo: typed(ACTOR_PERSONAL_INFO_ALIAS, { ActorId: actor.actorId, ParentEmail: "", ChatAllowed: 1, ActorEmailAllowed: 1, BirthMonth: 1, BirthYear: 2000, ParentConsentEmailSent: false, UserEmailParentOptOut: false, ParentEmailConfirmed: true, RealBirthdayCollected: true, YoutubeAllowed: true }),
		ActorRelationships: [],
		ActorStatus: typed(ACTOR_STATUS_ALIAS, { ActorId: actor.actorId, SoundMute: false, CampaignViewed: 0, MobileStartAward: 0, FameLevelConvert: false, NotificationActive: false, PhotoShareRulesAccepted: true, ArtbookShareRulesAccepted: true, LogOutWhenClickingExternalAppLinkAccepted: true, AnchorFriendshipAccepted: false, AnchorGiftsGiven: 0, ThirdPartyCreation: false, PreviousLoginDate: new Date() }),
		CombatCategorisation: typed(COMBAT_CATEGORISATION_ALIAS, { ActorId: actor.actorId, Category: "", Level: 0, DurationMinutes: 0, CombatAction: 0, CombatModerator: 0, DateCreated: null, DateProcessed: null }),
		RoomLikes: 0
	};
}

exports.devActorDetails = (actorRecord = null) => typed(ACTOR_DETAILS_ALIAS, devActorDetailsObj(actorDefaults(actorRecord)));

exports.loginStatus = (actorRecord = null) => {
	const a = actorDefaults(actorRecord);
	const actor = exports.devActorDetails(actorRecord);
	const status = typed("com.moviestarplanet.valueObjects.LoginStatus", {
		status: "Success",
		actor,
		statusDetails: "",
		actorLocale: [],
		lbs: [],
		userType: "Approved",
		adCountryMap: [],
		postLoginSeq: typed("com.moviestarplanet.valueObjects.PostLoginSequenceDomain", { ShowCampaign: false, ShowVipRebuy: false }),
		previousLastLogin: "",
		version: "20161102_160430",
		userIp: 2130706433,
		ticket: `local-${a.name}-ticket`,
		piggyBank: null,
		purchaseTypeId: 0
	});
	return status;
};

exports.serviceLoginStatus = (actorRecord = null) => {
	const a = actorDefaults(actorRecord);
	const actor = exports.devActorDetails(actorRecord);
	const status = exports.loginStatus(actorRecord);
	status.__class = "com.moviestarplanet.services.userservice.valueObjects.LoginStatus";
	status.mutedUntil = null;
	status.helpMessage = "";
	status.amsHash = "";
	status.postLoginSeq = null;
	return status;
};

exports.loginStatus2 = (actorRecord = null, useServiceTypes = false) => {
	const status = useServiceTypes ? exports.serviceLoginStatus(actorRecord) : exports.loginStatus(actorRecord);
	const actor = status.actor;
	const hash = md5(`idu!2*;d${status.status}${actor.ActorId}${actor.Moderator}${actor.Money}${actor.Diamonds}${actor.Fame}${actor.Level}`);
	const hDetails = md5(`wiurh2i${actor.ActorId}`);
	return typed(useServiceTypes ? "com.moviestarplanet.services.userservice.valueObjects.LoginStatus2" : "com.moviestarplanet.valueObjects.LoginStatus2", {
		loginStatus: status,
		hDetails,
		hash
	});
};

exports.invalidLoginStatus2 = (useServiceTypes = false) => {
	const status = useServiceTypes ? exports.serviceLoginStatus() : exports.loginStatus();
	status.status = "InvalidCredentials";
	status.statusDetails = "";
	status.actor = null;
	status.actorLocale = [];
	status.lbs = [];
	status.ticket = "";
	return typed(useServiceTypes ? "com.moviestarplanet.services.userservice.valueObjects.LoginStatus2" : "com.moviestarplanet.valueObjects.LoginStatus2", {
		loginStatus: status,
		hDetails: "",
		hash: ""
	});
};

exports.createNewUserStatus = (actorRecord = null, ticket) => {
	const a = actorDefaults(actorRecord);
	const actor = exports.devActorDetails(actorRecord);
	return typed(CREATE_NEW_USER_STATUS_ALIAS, {
		actor,
		hDetails: md5(`wiurh2i${a.actorId}`),
		adCountryMap: [],
		ticket: ticket || `local-${a.name}-ticket${Math.random().toString(16).slice(2)}`,
		amsHash: "",
		features: []
	});
};

// The creator uses its own class aliases and a numeric audience filter.
const creatorFlag = (item) => {
	const flag = Number(item.RegNewUser);
	if (flag === 3) return 3;
	const skin = Number(item.SkinId);
	return skin === 1 || skin === 2 ? skin : (flag === 1 || flag === 2 ? flag : 3);
};

const creatorFace = (name, item) => typed(name, {
	[name + "Id"]: item[name + "Id"],
	Name: item.Name || "",
	SWF: item.SWF || "",
	DragonBone: Boolean(item.DragonBone),
	RegNewUser: creatorFlag(item),
	SkinId: item.SkinId || 0,
	DefaultColors: item.DefaultColors || ""
});

const creatorAssetName = (value) => {
	const name = typeof value === "string" ? value.trim() : "";
	return name && !/[\\/:?#%\u0000-\u001f]/.test(name) && name !== "." && name !== ".." ? name : "";
};

const creatorClothAsset = (item) => {
	const filename = creatorAssetName(item.Filename);
	if (/\.(?:png|jpe?g|gif)$/i.test(filename)) return { Filename: filename };
	const swf = (filename || creatorAssetName(item.SWF)).replace(/(?:\.swf)+$/i, "");
	return swf ? { Filename: "", SWF: swf } : null;
};

const creatorCloth = (item, asset) => {
	const categoryId = Number(item.ClothesCategoryId);
	const slotId = Number(item.SlotTypeId) || categoryId;
	return typed("Cloth", {
		ClothesId: item.ClothesId, Name: item.Name || "", SWF: item.SWF || "",
		...asset,
		ClothesCategoryId: categoryId, SkinId: item.SkinId || 0, Price: item.Price || 0,
		ShopId: item.ShopId || 0, Scale: item.Scale || 1, Vip: item.Vip || 0,
		RegNewUser: creatorFlag(item), ColorScheme: item.ColorScheme || "",
		sortorder: item.Sortorder || 0,
		ClothesCategory: typed("ClothesCategory", {
			ClothesCategoryId: categoryId, SlotTypeId: slotId, Name: item.ClothesCategoryName || "",
			SlotType: typed("SlotType", { SlotTypeId: slotId })
		})
	});
};

const creatorClothingGroups = [
	[1, 5], [2, 6, 7], [3, 8, 9, 60, 61], [10, 11, 12, 70, 71], [13, 14, 15]
];

const readCreatorClothes = async (model, visible) => {
	const groups = await Promise.all(creatorClothingGroups.flatMap((categories) =>
		[1, 2].map((gender) => model.find({
			...visible,
			ClothesCategoryId: { $in: categories },
			$or: [
				{ RegNewUser: 3 },
				{ RegNewUser: { $in: [1, 2] }, SkinId: gender },
				{ RegNewUser: gender, SkinId: { $nin: [1, 2] } }
			]
		}).sort({ Sortorder: 1, ClothesId: 1 }).limit(20))
	));
	const items = groups.flatMap((group) => group.filter(creatorClothAsset).slice(0, 10));
	return [...new Map(items.map((item) => [item.ClothesId, item])).values()];
};

exports.registerNewUserData = async () => {
	let eyes = [], noses = [], mouths = [], clothes = [];
	if (connection.readyState === 1) {
		try {
			const { eyeModel, noseModel, mouthModel, clothModel } = require("./Schemas.js");
			const available = { RegNewUser: { $in: [1, 2, 3] }, IsHidden: { $ne: 1 } };
			[eyes, noses, mouths, clothes] = await Promise.all([
				eyeModel.find(available).sort({ EyeId: 1 }).limit(50),
				noseModel.find(available).sort({ NoseId: 1 }).limit(50),
				mouthModel.find(available).sort({ MouthId: 1 }).limit(50),
				readCreatorClothes(clothModel, available)
			]);
		} catch (error) {
			console.warn("[Creator] Could not read the starter catalog:", error.name);
		}
	}
	const fallbackIfEmpty = (items, collection) =>
		items.length ? items : require("../seed/msp2016/" + collection + ".json");
	const categories = new Set(creatorClothingGroups.flat());
	const creatorClothes = (items) => items.flatMap((item) => {
		if (!categories.has(Number(item.ClothesCategoryId))) return [];
		const asset = creatorClothAsset(item);
		return asset ? [creatorCloth(item, asset)] : [];
	});
	const availableClothes = creatorClothes(clothes);
	return typed("RegisterNewUserData", {
		eyes: fallbackIfEmpty(eyes, "eyes").map((item) => creatorFace("Eye", item)),
		noses: fallbackIfEmpty(noses, "noses").map((item) => creatorFace("Nose", item)),
		mouths: fallbackIfEmpty(mouths, "mouths").map((item) => creatorFace("Mouth", item)),
		eyeShadows: [],
		clothes: availableClothes.length ? availableClothes : creatorClothes(require("../seed/msp2016/clothes.json"))
	});
};

exports.postLoginData = async (actorId, viewerId) => {
	const actor = await exports.actorDetailsFromDb(actorId, viewerId || actorId, "");
	return typed(POST_LOGIN_DATA_ALIAS, {
		ActorDetails: actor,
		actorDetails: actor,
		ProfileSummary: typed(PROFILE_SUMMARY_ALIAS, {
			ActorId: actor.ActorId,
			Name: actor.Name,
			Level: actor.Level,
			Fame: actor.Fame,
			Fortune: actor.Fortune,
			Money: actor.Money,
			Diamonds: actor.Diamonds,
			ProfileText: actor.ProfileText,
			FriendCount: actor.FriendCount,
			Clothes: [],
			Looks: [],
			Movies: [],
			Pets: [],
			WallPosts: []
		}),
		ProfileSummary: null,
		Friends: [],
		friends: [],
		Messages: [],
		messages: [],
		Notifications: [],
		notifications: [],
		News: [],
		news: [],
		Quests: [],
		quests: [],
		Gifts: [],
		gifts: [],
		Campaigns: [],
		campaigns: [],
		ServerTime: new Date(),
		serverTime: new Date()
	});
};

// fix duplicate key above by rebuilding object cleanly
exports.postLoginData = async (actorId, viewerId) => {
	const actor = await exports.actorDetailsFromDb(actorId, viewerId || actorId, "");
	const profile = typed(PROFILE_SUMMARY_ALIAS, {
		ActorId: actor.ActorId,
		Name: actor.Name,
		Level: actor.Level,
		Fame: actor.Fame,
		Fortune: actor.Fortune,
		Money: actor.Money,
		Diamonds: actor.Diamonds,
		ProfileText: actor.ProfileText,
		FriendCount: actor.FriendCount,
		Clothes: [],
		Looks: [],
		Movies: [],
		Pets: [],
		WallPosts: []
	});
	return typed(POST_LOGIN_DATA_ALIAS, {
		ActorDetails: actor,
		actorDetails: actor,
		ProfileSummary: profile,
		profileSummary: profile,
		Friends: [],
		friends: [],
		Messages: [],
		messages: [],
		Notifications: [],
		notifications: [],
		News: [],
		news: [],
		Quests: [],
		quests: [],
		Gifts: [],
		gifts: [],
		Campaigns: [],
		campaigns: [],
		ServerTime: new Date(),
		serverTime: new Date()
	});
};

exports.okResult = (data = null) => ({ Success: true, success: true, Status: 0, status: 0, Message: "", message: "", Data: data, data });
exports.emptyPagedList = () => ({ TotalRecords: 0, totalRecords: 0, PageIndex: 0, pageIndex: 0, PageSize: 50, pageSize: 50, Items: [], items: [], list: [], Result: [], result: [] });

exports.genericReadResult = (method, leaf) => {
	const key = `${method}.${leaf}`;
	if (/ActorDetails|ActorDetail/i.test(leaf)) return exports.devActorDetails();
	if (/ActorPersonalInfo|PersonalInfo/i.test(leaf)) return exports.devActorDetails().ActorPersonalInfo;
	if (/ProfileSummary|Profile/i.test(key)) return typed(PROFILE_SUMMARY_ALIAS, { ActorId: DEV_ACTOR_ID, Name: DEV_USERNAME, Level: 101, Fame: 999999999, Fortune: 999999999, Money: 999999999, Diamonds: 999999999, ProfileText: "Local admin/dev account", FriendCount: 0, Clothes: [], Looks: [], Movies: [], Pets: [], WallPosts: [] });
	if (/LoadState|PostLogin|OfflineTodo|Todo/i.test(leaf)) return exports.postLoginData(DEV_ACTOR_ID, DEV_ACTOR_ID);
	if (/ActorIdFromName/i.test(leaf)) return DEV_ACTOR_ID;
	if (/ActorNameFromId|Username/i.test(leaf)) return DEV_USERNAME;
	if (/Locale/i.test(leaf)) return "en_US";
	if (/Look/i.test(key)) return [];
	if (/Shop|Cloth|Clothes|Spending|Inventory|Wardrobe|BeautyClinic|GiftableItems|ContextClothes/i.test(key)) {
		const clothes = [];
		return (/(Paged|Page|Highscore|Browser|Search|List)/i.test(leaf)) ? Object.assign(exports.emptyPagedList(), { Items: clothes, items: clothes, list: clothes, Result: clothes }) : clothes;
	}
	if (/Payment|Transaction|Price|Vip|Diamond|StarCoin|Money/i.test(key)) return [];
	if (/Friend|Invitation|Block|Blocked|Blocking/i.test(key)) return [];
	if (/Message|Mail|Chat|Conversation/i.test(key)) return [];
	if (/Movie|News|Forum|Club|Quest|Gift|Pet|PetPet|Boonie|Room|Highscore|Autograph|Status|Notification|Campaign|Poll/i.test(key)) {
		return (/(Paged|Page|Highscore|Browser|Search|List)/i.test(leaf)) ? exports.emptyPagedList() : [];
	}
	return (/(Paged|Page|Highscore|Browser|Search|List)/i.test(leaf)) ? exports.emptyPagedList() : [];
};

exports.genericWriteResult = (method, leaf) => {
	const key = `${method}.${leaf}`;
	if (/Buy|Purchase|Spend/i.test(key)) return exports.okResult(exports.devActorDetails());
	if (/Award|Give|Claim|Redeem|Reward/i.test(key)) return exports.okResult(exports.devActorDetails());
	if (/SaveLook/i.test(leaf)) return exports.okResult([]);
	return exports.okResult();
};

exports.shouldUseAmf3 = (method, result) => {
	if (method.endsWith("Login")) return true;
	if (method.endsWith("Login2")) return false;
	if (method.endsWith("GetAppSettings")) return true;
	if (result && typeof result === "object" && result.__class) return true;
	return /Login|LoadDataForRegisterNewUser|LoadActorDetails|UserSession|UserService|MovieStar|Shopping|Shop|Spending|Profile|Friend|Movie|Look|News|Quest|Gift|Admin|Payment|Messaging|Room|Inventory|Wardrobe|Logging/i.test(method);
};

exports.DEV_ACTOR_ID = DEV_ACTOR_ID;
exports.DEV_USERNAME = DEV_USERNAME;
exports.DEV_PASSWORD = DEV_PASSWORD;
exports.aliases = { ACTOR_DETAILS_ALIAS, ACTOR_CLOTHES_REL_ALIAS, CLOTH_ALIAS, CLOTHES_CATEGORY_ALIAS, SLOT_TYPE_ALIAS, LOOK_ITEM_ALIAS, REGISTER_NEW_USER_DATA_ALIAS, CREATE_NEW_USER_STATUS_ALIAS, POST_LOGIN_DATA_ALIAS, PROFILE_SUMMARY_ALIAS, ACTOR_PERSONAL_INFO_ALIAS, ACTOR_STATUS_ALIAS, COMBAT_CATEGORISATION_ALIAS };
