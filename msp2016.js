require("dotenv").config();

const cluster = require("cluster");
const { hostname, cpus } = require("os");
const { readdir } = require("fs");

const express = require("express");
const bodyParser = require("body-parser");
require("body-parser-xml")(bodyParser);
const cors = require("cors");

const { connect, connection } = require("mongoose");
const { BlobServiceClient } = require("@azure/storage-blob");

const { sanitizeJSON } = require("./Utils/Util.js");
const { ensureMsp2016Data } = require("./Utils/Msp2016Bootstrap.js");
const { grantFreePurchase } = require("./Utils/FreePurchase.js");
const { timingSafeEqual } = require("crypto");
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
	const corsOrigins = (process.env.CORS_ORIGINS || "")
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

	// Liveness only. A 200 here does NOT prove game features work; /api/ready checks the database.
	app.get("/api/health", (req, res) => {
		res.json({ ok: true, service: "msp-2016-api", time: new Date().toISOString() });
	});

	app.get("/api/ready", (req, res) => {
		const dbOk = connection.readyState === 1;
		res.status(dbOk ? 200 : 503).json({ ok: dbOk, database: dbOk ? "connected" : "unavailable" });
	});

	app.get("/api/startup", (req, res) => {
		const secret = process.env.MSP_INTERNAL_SECRET;
		const given = Buffer.from(String(req.header("X-Internal-Secret") || ""));
		const want = Buffer.from(String(secret || ""));
		if (!secret || given.length !== want.length || !timingSafeEqual(given, want))
			return res.status(403).json({ ok: false, message: "forbidden" });
		res.json({
			ok: true,
			routes: Object.keys(API),
			soapActions: Object.keys(SOAPActions)
		});
	});

	const handleClaimFreeVip = async (req, res) => {
		const actorId = Number(req.body && req.body.actorId);
		const key = String((req.body && req.body.key) || "");
		if (!actorId || !key) return res.status(400).json({ ok: false, message: "missing params" });
		const secret = process.env.MSP_INTERNAL_SECRET;
		const given = Buffer.from(String(req.header("X-Internal-Secret") || ""));
		const want = Buffer.from(String(secret || ""));
		// Fail closed: with no secret configured the endpoint is disabled, never open.
		if (!secret || given.length !== want.length || !timingSafeEqual(given, want))
			return res.status(403).json({ ok: false, message: "forbidden" });
		try {
			const result = await grantFreePurchase(actorId, key);
			res.json(result);
		} catch (e) {
			console.error("[claim-free-vip]", e);
			res.status(500).json({ ok: false, message: "internal error" });
		}
	};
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

	app.listen(process.env.PORT || 10000, async () => {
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
			console.error("FATAL: MongoDB URI is missing. Set CUSTOMCONNSTR_URIMongoDB or MONGODB_URI.");
			process.exit(1);
		}
		for (const name of ["CUSTOMCONNSTR_SaltDB", "CUSTOMCONNSTR_TicketSalt"]) {
			if (!process.env[name]) {
				console.error(`FATAL: ${name} is not set.`);
				process.exit(1);
			}
		}
		try {
			await connect(mongoUri, mongoOptions);
			console.log("Connected to MongoDB - Worker: " + process.pid);
			await ensureMsp2016Data();
		} catch (error) {
			// Fail fast so Render shows a failed deploy instead of a "healthy" server that loses data.
			console.error("FATAL: MongoDB connection failed", error);
			process.exit(1);
		}

		console.log("The server is online! - Worker: " + process.pid);
		setValue("fmsUpdates", {});
	});

	exports.SOAPActions = SOAPActions;
	exports.API = API;
}