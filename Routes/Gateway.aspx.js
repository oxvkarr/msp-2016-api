const Amf = require("../Utils/Amf.js");
const Router = require("../Utils/AmfRouter.js");

exports.data = {
	Name: "Gateway.aspx",
	Method: "POST"
};

// Express route handler (also called directly)
exports.run = async (req, res) => {
	const method = (req.query && req.query.method) || (req.body && req.body.method) || "";
	try {
		const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || "", "binary");
		const envelope = Amf.parseEnvelope(buffer);
		const version = envelope ? envelope.version : 0;
		const responseUri = envelope && envelope.messages && envelope.messages[0] ? envelope.messages[0].response : "/1";
		let decodedArgs = [];
		if (envelope && envelope.messages && envelope.messages[0]) {
			try {
				decodedArgs = Amf.decodeBody(envelope.messages[0].body) || [];
				if (!Array.isArray(decodedArgs)) decodedArgs = [decodedArgs];
			} catch (e) {
				decodedArgs = [];
			}
		}
		const result = await Router.handle({ method, args: decodedArgs, ip: req.ip });
		const useLegacy =
			method === "MovieStarPlanet.WebService.User.AMFUserServiceWeb.Login" ||
			String(method).endsWith("LoadDataForRegisterNewUser") ||
			String(method).endsWith("SaveBirthInfoWithTicket") ||
			/CreateNewUser/i.test(String(method));
		const responseBody = Amf.buildResponse(version, responseUri, result, {
			amf3: require("../Utils/AmfData.js").shouldUseAmf3(method, result),			legacy: useLegacy
		});
		res.type("application/x-amf").send(responseBody);
	} catch (err) {
		console.error("[Gateway]", err);
		let fallback = { Success: false, success: false, Status: 1, status: 1, Message: String(err && err.message ? err.message : err), message: String(err && err.message ? err.message : err) };
		if (/CreateNewUser/i.test(method)) {
			fallback = { __class: "MovieStarPlanet.WebService.User.UserService+CreateNewUserStatus", actor: null, hDetails: "", adCountryMap: [], ticket: "", amsHash: "", features: [] };
		} else if (/Login2?$/i.test(method)) {
			fallback = require("../Utils/AmfData.js").invalidLoginStatus2(/Login2$/i.test(method));
		}
		const body = Amf.buildResponse(0, "/1", fallback, { amf3: true });
		res.type("application/x-amf").send(body);
	}
};

// Also support being mounted as express handler directly
module.exports = exports;