const service = require("./Service.js");

exports.data = {
	Name: "WebService/ParentalConsent/ParentalConsentWebService.asmx",
	Method: "POST"
};

exports.run = service.run;
