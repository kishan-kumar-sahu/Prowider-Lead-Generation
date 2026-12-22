import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import crypto from "node:crypto";
import dns from "node:dns";


dotenv.config();


dns.setServers(["8.8.8.8", "8.8.4.4"]);

const {
  MONGODB_URI,
  ADMIN_KEY,
  WEBHOOK_SECRET,
  CLIENT_ORIGIN,
  PORT = 5000,
} = process.env;
if (!MONGODB_URI || !ADMIN_KEY || !WEBHOOK_SECRET)
  throw Error("Set MONGODB_URI, ADMIN_KEY and WEBHOOK_SECRET");
const app = express();
app.use(cors({ origin: CLIENT_ORIGIN || "http://localhost:3000" }));
app.use(express.json({ limit: "32kb" }));
const S = mongoose.Schema,
  id = S.Types.ObjectId;
const model = (name, fields, indexes = []) => {
  const s = new S(fields, { timestamps: true });
  for (const [keys, opts] of indexes) s.index(keys, opts);
  return mongoose.model(name, s);
};
const Service = model("Service", {
  number: { type: Number, unique: true },
  name: String,
});
const Provider = model("Provider", {
  number: { type: Number, unique: true },
  name: String,
  services: [Number],
  active: { type: Boolean, default: true },
  month: String,
  used: { type: Number, default: 0 },
  quota: { type: Number, default: 10 },
  subscription: { type: String, default: "inactive" },
});
const Lead = model(
  "Lead",
  {
    name: String,
    mobile: String,
    city: String,
    service: Number,
    description: String,
    status: { type: String, default: "pending" },
    reason: String,
    providers: [Number],
  },
  [[{ mobile: 1, service: 1 }, { unique: true }]],
);
const Assignment = model(
  "Assignment",
  { lead: { type: id, ref: "Lead" }, provider: Number },
  [[{ lead: 1, provider: 1 }, { unique: true }]],
);
const Rotation = model("Rotation", {
  service: { type: Number, unique: true },
  cursor: { type: Number, default: 0 },
  version: { type: Number, default: 0 },
});
const Payment = model("Payment", {
  provider: Number,
  status: { type: String, default: "pending" },
});
const Event = model("PaymentEvent", {
  eventId: { type: String, unique: true },
  payment: { type: id },
  status: String,
});
const Notification = model(
  "Notification",
  {
    lead: { type: id },
    provider: Number,
    status: { type: String, default: "pending" },
    attempts: { type: Number, default: 0 },
    error: String,
  },
  [[{ lead: 1, provider: 1 }, { unique: true }]],
);
const month = () => new Date().toISOString().slice(0, 7);
const err = (status, message) => Object.assign(Error(message), { status });
const route = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res)).catch(next);
const equal = (a, b) => {
  const x = Buffer.from(String(a || "")),
    y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const admin = (req, res, next) =>
  equal(req.get("x-admin-key"), ADMIN_KEY)
    ? next()
    : next(err(401, "Testing access required"));
async function seed() {
  for (let n = 1; n <= 3; n++) {
    await Service.updateOne(
      { number: n },
      { $setOnInsert: { name: `Service ${n}` } },
      { upsert: true },
    );
    await Rotation.updateOne(
      { service: n },
      { $setOnInsert: { cursor: 0, version: 0 } },
      { upsert: true },
    );
  }
  for (let n = 1; n <= 8; n++)
    await Provider.updateOne(
      { number: n },
      {
        $setOnInsert: {
          name: `Provider ${n}`,
          services: n <= 4 ? [1, 3] : [2, 3],
          active: true,
          month: month(),
          used: 0,
          quota: 10,
        },
      },
      { upsert: true },
    );
}
// Every allocation for a service writes its rotation document, serializing competing transactions.
async function allocate(leadId) {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
      const lead = await Lead.findById(leadId).session(session);
      if (!lead || lead.status === "allocated") return lead;
      const rot = await Rotation.findOneAndUpdate(
        { service: lead.service },
        { $inc: { version: 1 } },
        { new: true, session },
      );
      const rules = {
        1: { must: [1], pool: [2, 3, 4], n: 2 },
        2: { must: [5], pool: [6, 7, 8], n: 2 },
        3: { must: [1, 4], pool: [2, 3, 5, 6, 7, 8], n: 1 },
      }[lead.service];
      const providers = await Provider.find(
        { number: { $in: [...rules.must, ...rules.pool] } },
        {},
        { session },
      );
      const eligible = (p) =>
        p && p.active && (p.month !== month() || p.used < p.quota);
      const by = new Map(providers.map((p) => [p.number, p]));
      const missing = rules.must.filter((n) => !eligible(by.get(n)));
      let selected = [...rules.must],
        cursor = rot.cursor;
      if (!missing.length) {
        for (let i = 0; i < rules.pool.length && selected.length < 3; i++) {
          let idx = (rot.cursor + i) % rules.pool.length;
          let n = rules.pool[idx];
          if (eligible(by.get(n))) {
            selected.push(n);
            cursor = (idx + 1) % rules.pool.length;
          }
        }
      }
      if (missing.length || selected.length < 3) {
        lead.reason = missing.length
          ? `Mandatory provider unavailable: ${missing.join(", ")}`
          : "Not enough eligible providers";
        await lead.save({ session });
        return lead;
      }
      for (const n of selected) {
        const p = by.get(n);
        if (p.month !== month()) {
          p.month = month();
          p.used = 0;
        }
        p.used++;
        await p.save({ session });
        await Assignment.create([{ lead: lead._id, provider: n }], { session });
        await Notification.create(
          [{ lead: lead._id, provider: n, status: "pending" }],
          { session },
        );
      }
      rot.cursor = cursor;
      await rot.save({ session });
      lead.providers = selected;
      lead.status = "allocated";
      lead.reason = "";
      await lead.save({ session });
      return lead;
    });
  } finally {
    await session.endSession();
  }
}
async function createLead(body) {
  const name = String(body.name || "").trim(),
    mobile = String(body.mobile || "").trim(),
    city = String(body.city || "").trim(),
    description = String(body.description || "").trim(),
    service = Number(body.service);
  if (
    !name ||
    !city ||
    !description ||
    !/^\d{10}$/.test(mobile) ||
    ![1, 2, 3].includes(service) ||
    name.length > 120 ||
    city.length > 120 ||
    description.length > 2000
  )
    throw err(
      400,
      "Enter valid name, 10-digit mobile, city, service and description.",
    );
  let lead;
  try {
    lead = await Lead.create({ name, mobile, city, description, service });
  } catch (e) {
    if (e.code === 11000)
      throw err(409, "This mobile already requested this service.");
    throw e;
  }
  try {
    return await allocate(lead._id);
  } catch (e) {
    await Lead.updateOne(
      { _id: lead._id },
      { $set: { reason: "Allocation failed; retry from testing panel" } },
    );
    return await Lead.findById(lead._id);
  }
}
app.get("/api/health", (q, r) => r.json({ ok: true }));
app.post(
  "/api/enquiries",
  route(async (q, r) => r.status(201).json(await createLead(q.body))),
);
app.get(
  "/api/dashboard",
  admin,
  route(async (q, r) => {
    const service = Number(q.query.service) || 0;
    const page = Math.max(1, parseInt(q.query.page) || 1),
      limit = 10;
    const search = String(q.query.search || "")
      .slice(0, 100)
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const filter = {};
    if (service) filter.service = service;
    if (q.query.provider) filter.providers = Number(q.query.provider);
    if (search)
      filter.$or = ["name", "mobile", "city", "description"].map((k) => ({
        [k]: { $regex: search, $options: "i" },
      }));
    const providers = await Provider.find().sort({ number: 1 }).lean();
    const counts = await Assignment.aggregate([
      { $group: { _id: "$provider", total: { $sum: 1 } } },
    ]);
    const totals = new Map(counts.map((c) => [c._id, c.total]));
    const total = await Lead.countDocuments(filter);
    const leads = await Lead.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();
    r.json({
      providers: providers.map((p) => ({
        ...p,
        totalReceived: totals.get(p.number) || 0,
        used: p.month === month() ? p.used : 0,
      })),
      leads,
      total,
      page,
      limit,
    });
  }),
);
app.post(
  "/api/subscribe",
  admin,
  route(async (q, r) => {
    const provider = Number(q.body.provider);
    if (!(await Provider.exists({ number: provider })))
      throw err(404, "Provider not found");
    r.status(201).json(await Payment.create({ provider, status: "pending" }));
  }),
);
// Simulation signs canonical JSON.stringify({eventId,paymentId,status}) with HMAC-SHA256.
const signature = (body) =>
  crypto
    .createHmac("sha256", WEBHOOK_SECRET)
    .update(
      JSON.stringify({
        eventId: body.eventId,
        paymentId: body.paymentId,
        status: body.status,
      }),
    )
    .digest("hex");
app.post(
  "/api/webhook/payment-success",
  route(async (q, r) => {
    const b = q.body;
    if (!equal(q.get("x-webhook-signature"), signature(b)))
      throw err(401, "Invalid signature");
    if (
      typeof b.eventId !== "string" ||
      !b.eventId ||
      !mongoose.isValidObjectId(b.paymentId) ||
      !["success", "failed"].includes(b.status)
    )
      throw err(400, "Invalid event");
    const session = await mongoose.startSession();
    try {
      const result = await session.withTransaction(async () => {
        if (await Event.exists({ eventId: b.eventId }).session(session))
          return { duplicate: true };
        const payment = await Payment.findById(b.paymentId).session(session);
        if (!payment) throw err(404, "Payment not found");
        if (payment.status !== "pending")
          throw err(409, "Payment already finalized");
        await Event.create(
          [{ eventId: b.eventId, payment: payment._id, status: b.status }],
          { session },
        );
        payment.status = b.status;
        await payment.save({ session });
        if (b.status === "success")
          await Provider.updateOne(
            { number: payment.provider },
            {
              $set: {
                subscription: "active",
                month: month(),
                used: 0,
                quota: 10,
              },
            },
            { session },
          );
        return { processed: true };
      });
      r.json(result);
    } catch (e) {
      if (e.code === 11000) return r.json({ duplicate: true });
      throw e;
    } finally {
      await session.endSession();
    }
  }),
);
app.post(
  "/api/test/payment",
  admin,
  route(async (q, r) => {
    const { paymentId, status, mode } = q.body;
    if (!["success", "failed"].includes(status))
      throw err(400, "Invalid status");
    const b = {
      eventId: mode === "duplicate" ? `test-${paymentId}` : crypto.randomUUID(),
      paymentId,
      status,
    };
    if (mode === "duplicate") {
      const existing = await Event.findOne({ payment: paymentId });
      if (!existing) throw err(400, "Process a payment first");
      b.eventId = existing.eventId;
      b.status = existing.status;
    } // send through the same webhook endpoint
    const sig = mode === "invalid" ? "invalid" : signature(b);
    const response = await fetch(
      `http://127.0.0.1:${PORT}/api/webhook/payment-success`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-webhook-signature": sig,
        },
        body: JSON.stringify(b),
      },
    );
    r.status(response.status).json(await response.json());
  }),
);
app.post(
  "/api/test/leads",
  admin,
  route(async (q, r) => {
    const count = Number(q.body.count);
    if (![1, 10, 20].includes(count))
      throw err(400, "Count must be 1, 10 or 20");
    const batch = crypto.randomInt(1000000, 9999999);
    const results = await Promise.all(
      Array.from({ length: count }, (_, i) =>
        createLead({
          name: `Test ${i + 1}`,
          mobile: `9${batch}${String(i).padStart(2, "0")}`,
          city: "Test city",
          service: Number(q.body.service) || 1,
          description: "Generated test enquiry",
        })
          .then((l) => ({ id: l._id, status: l.status, reason: l.reason }))
          .catch((e) => ({ error: e.message })),
      ),
    );
    r.json({ results });
  }),
);
app.get(
  "/api/test/state",
  admin,
  route(async (q, r) =>
    r.json({
      pending: await Lead.find({ status: "pending" })
        .sort({ createdAt: -1 })
        .limit(100),
      notifications: await Notification.find({ status: { $ne: "sent" } }).limit(
        100,
      ),
      payments: await Payment.find().sort({ createdAt: -1 }).limit(30),
      providers: await Provider.find().sort({ number: 1 }),
    }),
  ),
);
app.post(
  "/api/test/retry",
  admin,
  route(async (q, r) => {
    if (q.body.kind === "allocation") {
      const pending = await Lead.find({ status: "pending" }).limit(100);
      const results = [];
      for (const l of pending) {
        try {
          const a = await allocate(l._id);
          results.push({ id: a._id, status: a.status, reason: a.reason });
        } catch (e) {
          results.push({ id: l._id, error: e.message });
        }
      }
      return r.json({ results });
    }
    if (q.body.kind === "notification") {
      // Local simulated delivery, not an external email service.
      const result = await Notification.updateMany(
        { status: { $in: ["pending", "failed"] } },
        { $set: { status: "sent", error: "" }, $inc: { attempts: 1 } },
      );
      return r.json({
        message: "Simulated notification delivery",
        modified: result.modifiedCount,
      });
    }
    throw err(400, "Unknown retry type");
  }),
);
app.post(
  "/api/test/notification-failure",
  admin,
  route(async (q, r) => {
    const result = await Notification.updateMany(
      { status: "pending" },
      {
        $set: { status: "failed", error: "Simulated delivery failure" },
        $inc: { attempts: 1 },
      },
    );
    r.json({ modified: result.modifiedCount });
  }),
);
app.use((e, q, r, n) => {
  console.error(e.message);
  r.status(e.status || 500).json({
    error: e.status ? e.message : "Internal server error",
  });
});
await mongoose.connect(MONGODB_URI);
await Promise.all(
  [
    Service,
    Provider,
    Lead,
    Assignment,
    Rotation,
    Payment,
    Event,
    Notification,
  ].map((m) => m.init()),
);
await seed();
app.listen(PORT, () => console.log(`API listening on ${PORT}`));
