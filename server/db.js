import mongoose from "mongoose";

const comparisonSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 140 },
  baseline: { type: mongoose.Schema.Types.Mixed, required: true },
  latest: { type: mongoose.Schema.Types.Mixed, required: true },
  result: {
    changes: { type: [mongoose.Schema.Types.Mixed], required: true },
    summary: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  source: { type: String, required: true, trim: true, maxlength: 60 },
}, { timestamps: true, versionKey: false });

export const Comparison = mongoose.models.Comparison || mongoose.model("Comparison", comparisonSchema);

const contractSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 140 },
  url: { type: String, required: true, trim: true, maxlength: 2048 },
  baseline: { type: mongoose.Schema.Types.Mixed, required: true },
  baselineStatus: { type: Number },
  validationRules: { type: mongoose.Schema.Types.Mixed, default: null },
  lastComparisonResult: { type: mongoose.Schema.Types.Mixed, default: null },
}, { timestamps: true, versionKey: false });

export const Contract = mongoose.models.Contract || mongoose.model("Contract", contractSchema);

const suiteSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 140 },
  description: { type: String, trim: true, maxlength: 500, default: "" },
  contractIds: { type: [String], default: [] },
}, { timestamps: true, versionKey: false });
export const Suite = mongoose.models.Suite || mongoose.model("Suite", suiteSchema);

// One SuiteRun document per execution. results[] holds one entry per endpoint.
const suiteRunSchema = new mongoose.Schema({
  suiteId: { type: String, required: true, index: true },
  suiteName: { type: String, required: true, trim: true, maxlength: 140 },
  status: { type: String, enum: ["passed", "failed", "warning", "skipped", "running"], default: "running" },
  durationMs: { type: Number, default: 0 },
  summary: {
    total: { type: Number, default: 0 },
    passed: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    warning: { type: Number, default: 0 },
    skipped: { type: Number, default: 0 },
  },
  results: { type: [mongoose.Schema.Types.Mixed], default: [] },
}, { timestamps: true, versionKey: false });
export const SuiteRun = mongoose.models.SuiteRun || mongoose.model("SuiteRun", suiteRunSchema);

export const isDatabaseConfigured = () => Boolean(process.env.MONGODB_URI);
export const isDatabaseConnected = () => mongoose.connection.readyState === 1;

mongoose.connection.on("disconnected", () => {
  console.warn("MongoDB disconnected. ResponseRadar is continuing in local demo mode.");
});
mongoose.connection.on("error", () => {
  console.warn("MongoDB connection error. ResponseRadar is continuing in local demo mode.");
});

export async function connectDatabase() {
  if (!isDatabaseConfigured()) {
    console.log("MongoDB is not configured. Running in local demo mode.");
    return false;
  }
  if (isDatabaseConnected()) return true;
  try {
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000, connectTimeoutMS: 5000 });
    console.log("MongoDB connected.");
    return true;
  } catch(error) {
    console.warn(error.message);
    console.error("Error:", error.message);
    return false;
  }
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}
