const mongoose = require("mongoose");

const materialSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    semester: { type: Number, required: true, min: 1, max: 8 },
    type: {
      type: String,
      enum: ["past-paper", "solved-paper", "notes"],
      required: true,
    },
    fileUrl: { type: String, required: true },
    publicId: { type: String, required: true },
    resourceType: String,
    format: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model("Material", materialSchema);
