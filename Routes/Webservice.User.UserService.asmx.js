const service = require("./Service.js");

exports.data = {
	Name: "Webservice/User/UserService.asmx",
	Method: "POST"
};

exports.run = service.run;
