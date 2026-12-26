const mongoose = require("mongoose");

const chunkSchema = new mongoose.Schema({
  materialId: { type: mongoose.Schema.Types.ObjectId, ref: "Material", index: true },
  title: String,
  semester: Number,
  text: String,
  embedding: [Number],
  idx : Number,
});

module.exports = mongoose.model("Chunk", chunkSchema);