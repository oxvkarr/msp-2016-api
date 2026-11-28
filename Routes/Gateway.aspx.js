const Amf = require("../Utils/Amf.js");
const Router = require("../Utils/AmfRouter.js");
const AmfData = require("../Utils/AmfData.js");

exports.data = {
	Name: "Gateway.aspx",
	Method: "POST"
};

const failedCall = (method, err) => {
	if (/CreateNewUser/i.test(method)) {
		return {
			__class: "MovieStarPlanet.WebService.User.UserService+CreateNewUserStatus", actor: null,
			hDetails: "", adCountryMap: [], ticket: "", amsHash: "", features: []
		};
	}
	if (/Login2?$/i.test(method)) return AmfData.invalidLoginStatus2(/Login2$/i.test(method));
	const message = err?.message || String(err);
	return { Success: false, success: false, Status: 1, status: 1, Message: message, message };
};

exports.run = async (req, res) => {
	const hint = req.query?.method || req.body?.method;
	const requestedMethod = typeof hint === "string" ? hint : "";
	let envelope;
	try {
		const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || "", "binary");
		envelope = Amf.parseEnvelope(buffer);
	} catch (err) {
		console.error("[Gateway] Invalid AMF envelope:", err.message);
		const reply = Amf.buildResponse(0, "/1", failedCall(requestedMethod, err), { amf3: true });
		return res.type("application/x-amf").send(reply);
	}

	const messages = envelope?.messages?.length ? envelope.messages : [{}];
	const results = [];
	for (const message of messages) {
		const method = messages.length === 1
			? requestedMethod || message.target || ""
			: message.target || requestedMethod;
		let args = [];
		if (message.body) {
			try {
				const decoded = Amf.decodeBody(message.body) || [];
				args = Array.isArray(decoded) ? decoded : [decoded];
			} catch {
				// Some clients send no argument array for catalog and bootstrap methods.
			}
		}
		let value, options;
		try {
			value = await Router.handle({ method, args, ip: req.ip });
			const legacy = method === "MovieStarPlanet.WebService.User.AMFUserServiceWeb.Login"
				|| method.endsWith("LoadDataForRegisterNewUser")
				|| method.endsWith("SaveBirthInfoWithTicket")
				|| /CreateNewUser/i.test(method);
			options = { amf3: AmfData.shouldUseAmf3(method, value), legacy };
		} catch (err) {
			console.error("[Gateway]", err);
			value = failedCall(method, err);
			options = { amf3: true };
		}
		results.push({ responseUri: message.response, value, options });
	}
	return res.type("application/x-amf").send(Amf.buildResponses(envelope?.version || 0, results));
};

module.exports = exports;
