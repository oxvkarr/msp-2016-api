require("dotenv").config();

const cluster = require("cluster");
const { hostname, cpus } = require("os");
const { readdir } = require("fs");

const express = require("express");
const bodyParser = require("body-parser");
require("body-parser-xml")(bodyParser);
const cors = require("cors");

const { connect } = require("mongoose");
const { BlobServiceClient } = require("@azure/storage-blob");

const { sanitizeJSON } = require("./Utils/Util.js");
const { ensureMsp2016Data } = require("./Utils/Msp2016Bootstrap.js");
const { grantFreePurchase } = require("./Utils/FreePurchase.js");
const { deleteValue, setValue } = require("./Utils/Globals.js");
const { setError, clearError } = require("./Utils/ErrorManager.js");

async function ensureStarterCatalog() {
	const { ensureMsp2016Data } = require("./Utils/Msp2016Bootstrap.js");
	await ensureMsp2016Data();
}

const useCluster = process.env.CLUSTER_ENABLED === "true";

if (cluster.isMaster && useCluster) {
	let workers = [];

	cpus().forEach(() => workers.push(cluster.fork()));

	function messageHandler(msg) {
		if (msg.msg) {
			for (let worker of workers) worker.send(msg);
		}
	}

	for (const id in cluster.workers)
		cluster.workers[id].on("message", messageHandler);

	cluster.on("exit", function (worker) {
		console.log("Worker", worker.id, " has exitted.");
	});
} else {
	process.on("message", async msg => {
		switch (msg.msg) {
			case "setValueInvoked":
				setValue(msg.data.key, msg.data.value, false);

				break;
			case "deleteValueInvoked":
				deleteValue(msg.data.key, false);

				break;
			case "setErrorInvoked":
				await setError(msg.data.err, false);

				break;
			case "deleteErrorInvoked":
				clearError(false);

				break;
		}
	});

	const app = express();

	let SOAPActions = {};
	let API = {};

	app.use(bodyParser.urlencoded({ extended: false }));
	app.use("/StripeWebhook", bodyParser.raw({ type: "*/*" }));
	app.use("/Gateway.aspx", bodyParser.raw({ type: "*/*", limit: "20mb" }));
	app.use(bodyParser.json());
	app.use(bodyParser.xml());
	const corsOrigins = (process.env.CORS_ORIGINS ||
		"https://mspretro.com,https://cdn.mspretro.com,https://beta.mspretro.com")
		.split(",")
		.map(origin => origin.trim())
		.filter(Boolean);

	app.use(
		cors({
			origin: corsOrigins,
			methods: ["GET", "POST", "OPTIONS"],
			allowedHeaders: ["Content-Type", "SOAPAction", "checksum-client"],
			maxAge: 86400
		})
	);

	app.get("/api/health", (req, res) => {
		res.json({
			ok: true,
			service: "msp-2016-api",
			commit: "startup-debug-1",
			time: new Date().toISOString()
		});
	});

	app.get("/api/startup", (req, res) => {
		res.json({
			ok: true,
			routes: Object.keys(API),
			soapActions: Object.keys(SOAPActions)
		});
	});

	const handleClaimFreeVip = async (req, res) => {
		const actorId = Number(req.query.actorId || (req.body && req.body.actorId));
		const key = String(req.query.key || (req.body && req.body.key) || "");
		if (!actorId || !key) return res.status(400).json({ ok: false, message: "missing params" });
		const secret = process.env.MSP_INTERNAL_SECRET;
		if (secret && req.header("X-Internal-Secret") !== secret)
			return res.status(403).json({ ok: false, message: "forbidden" });
		try {
			const result = await grantFreePurchase(actorId, key);
			res.json(result);
		} catch (e) {
			console.error("[claim-free-vip]", e);
			res.status(500).json({ ok: false, message: e.message });
		}
	};
	app.get("/api/claim-free-vip", handleClaimFreeVip);
	app.post("/api/claim-free-vip", handleClaimFreeVip);

	app.get("/WebService/Service.asmx", (req, res) => {
		res.type("text/plain").send(
			"MSP 2016 SOAP endpoint is online. Use POST with SOAPAction header."
		);
	});

	// Explicit 2016 endpoints
	const gatewayRoute = require("./Routes/Gateway.aspx.js");
	app.all(/^\/+Gateway\.aspx\/?$/i, async (req, res) => {
		await gatewayRoute.run(req, res);
	});

	const soapServices = [
		"./Routes/WebService.Service.asmx.js",
		"./Routes/WebService.User.UserService.asmx.js",
		"./Routes/WebService.Profile.ProfileService.asmx.js",
		"./Routes/WebService.ThemeManager.ThemeManagerService.asmx.js",
		"./Routes/WebService.ParentalConsent.ParentalConsentWebService.asmx.js"
	];
	// Mount SOAP dispatchers via generic handler by name
	app.all(/^\/+Webservice\/+User\/+UserService\.asmx\/?$/i, async (req, res) => {
		const r = require("./Routes/Webservice.User.UserService.asmx.js");
		await r.run(req, res);
	});
	app.all(/^\/+WebService\/+Profile\/+ProfileService\.asmx\/?$/i, async (req, res) => {
		const r = require("./Routes/WebService.Profile.ProfileService.asmx.js");
		await r.run(req, res);
	});
	app.all(/^\/+WebService\/+ThemeManager\/+ThemeManagerService\.asmx\/?$/i, async (req, res) => {
		const r = require("./Routes/WebService.ThemeManager.ThemeManagerService.asmx.js");
		await r.run(req, res);
	});
	app.all(/^\/+WebService\/+ParentalConsent\/+ParentalConsentWebService\.asmx\/?$/i, async (req, res) => {
		const r = require("./Routes/WebService.ParentalConsent.ParentalConsentWebService.asmx.js");
		await r.run(req, res);
	});

	app.all("*", async (req, res) => {
		try {
			const contentType = req.header("Content-Type");
			const url = req.path.slice(1);

			if (
				contentType &&
				url !== "StripeWebhook" &&
				(contentType.includes("application/x-www-form-urlencoded") ||
					contentType.includes("application/json"))
			) {
				req.body = JSON.parse(JSON.stringify(req.body));
				req.body = sanitizeJSON(req.body);
			}

			const method = req.method;
			const data = API[`${url}-${method}`];

			if (!data || data.data.Method !== method) return res.sendStatus(404);

			res.set("HandledBy", `${hostname()}_${process.pid}`);

			return await data.run(req, res);
		} catch (error) {
			console.error(`[Request error] ${req.method} ${req.path}`);
			console.error(error);
			if (!res.headersSent) return res.sendStatus(500);
		}
	});

	app.listen(process.env.PORT, async () => {
		console.log("The server is starting... - Worker: " + process.pid);
		readdir("./Services/", (error, f) => {
			if (error) return console.error(error);

			let actions = f.filter(f => f.split(".").pop() === "js");

			actions.forEach(f => {
				let action = require(`./Services/${f}`);

				SOAPActions[action.data.SOAPAction] = action;

				if (process.env.DevServer === "true")
					console.log(`${f} action loaded!`);
			});
			if (process.env.DevServer === "true")
				console.log(`Loaded ${Object.keys(SOAPActions).length} API's!`);
		});

		readdir("./Routes/", (error, f) => {
			if (error) return console.error(error);

			let routes = f.filter(f => f.split(".").pop() === "js");

			routes.forEach(f => {
				let action = require(`./Routes/${f}`);

				API[`${action.data.Name}-${action.data.Method}`] = action;

				if (process.env.DevServer === "true")
					console.log(`${f} routes loaded!`);
			});
			if (process.env.DevServer === "true")
				console.log(`Loaded ${Object.keys(API).length} routes!`);
		});

		const mongoUri =
			process.env.CUSTOMCONNSTR_URIMongoDB || process.env.MONGODB_URI;
		const mongoOptions = process.env.MONGODB_DB
			? { dbName: process.env.MONGODB_DB }
			: undefined;

		if (!mongoUri) {
			console.log(
				"MongoDB URI is missing. Set CUSTOMCONNSTR_URIMongoDB or MONGODB_URI."
			);
		} else {
			await connect(mongoUri, mongoOptions)
				.then(async () => {
					console.log("Connected to MongoDB - Worker: " + process.pid);
					await ensureMsp2016Data();
				})
				.catch(error => {
					console.log(
						"An error has occured with MongoDB - Worker: " + process.pid
					);
					console.error(error);
				});
		}

		console.log("The server is online! - Worker: " + process.pid);
		setValue("fmsUpdates", {});
	});

	exports.SOAPActions = SOAPActions;
	exports.API = API;
}