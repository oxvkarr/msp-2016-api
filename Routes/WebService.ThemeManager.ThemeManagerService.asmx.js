const service = require("./Service.js");

exports.data = {
	Name: "WebService/ThemeManager/ThemeManagerService.asmx",
	Method: "POST"
};

exports.run = service.run;
