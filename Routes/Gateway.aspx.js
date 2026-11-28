const Amf = require("../Utils/Amf.js");
const Router = require("../Utils/AmfRouter.js");

exports.data = {
	Name: "Gateway.aspx",
	Method: "POST"
};

// Express route handler (also called directly)
exports.run = async (req, res) => {
	try {
		const method = (req.query && req.query.method) || (req.body && req.body.method) || "";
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
		const body = Amf.buildResponse(0, "/1", { Success: true, success: true, Status: 0, status: 0, Message: "", message: "" }, { amf3: true });
		res.type("application/x-amf").send(body);
	}
};

// Also support being mounted as express handler directly
module.exports = exports;