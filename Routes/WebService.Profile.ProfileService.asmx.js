const service = require("./Service.js");

exports.data = {
	Name: "WebService/Profile/ProfileService.asmx",
	Method: "POST"
};

exports.run = service.run;
