require("dotenv").config();
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");

const app = express();

app.use(cors({ origin: process.env.FRONTEND_URL }));
app.use(express.json());

app.get("/health", (req, res) => res.send("ok"));
app.use("/api/materials", require("./routes/materials"));
app.use("/api/rag", require("./routes/rag"));

app.use((err, req, res, next) => {
  res.status(400).json({ message: err.message });
});

const PORT = process.env.PORT || 5000;

app.get("/health", (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({ status: dbReady ? "ok" : "db not connected" });
});

const frontend = (process.env.FRONTEND_URL || "").replace(/\/$/, "");
app.use(cors({ origin: frontend }));

app.listen(PORT, () => console.log("Server running on port " + PORT));

mongoose
  .connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 })
  .then(() => console.log("MongoDB connected: " + mongoose.connection.name))
  .catch((err) => console.error("MongoDB connection failed:", err.message));

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("MongoDB connected");
    app.listen(process.env.PORT || 5000, () =>
      console.log("Server running on port " + (process.env.PORT || 5000))
    );
  })
  .catch((err) => console.error(err));
