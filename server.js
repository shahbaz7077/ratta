require("dotenv").config();
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");

const missing = [
  "MONGO_URI",
  "GEMINI_API_KEY",
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
].filter((name) => !process.env[name]);

if (missing.length) {
  console.error("Missing env variables: " + missing.join(", "));
  process.exit(1);
}

const app = express();

const origins = (process.env.FRONTEND_URL || "")
  .split(",")
  .map((url) => url.trim().replace(/\/$/, ""))
  .filter(Boolean);

app.use(cors({ origin: origins.length ? origins : "*" }));
app.use(express.json());

app.get("/health", (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res
    .status(dbReady ? 200 : 503)
    .json({ status: dbReady ? "ok" : "db not connected" });
});

app.use("/api/materials", require("./routes/materials"));
app.use("/api/rag", require("./routes/rag"));

app.use((err, req, res, next) => {
  res.status(400).json({ message: err.message });
});

async function start() {
  try {
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
    console.log("MongoDB connected: " + mongoose.connection.name);

    const PORT = process.env.PORT || 5000;
    app.listen(PORT, () => console.log("Server running on port " + PORT));
  } catch (err) {
    console.error("Startup failed:", err.message);
    process.exit(1);
  }
}

start();