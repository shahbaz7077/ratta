const router = require("express").Router();
const multer = require("multer");
const mongoose = require("mongoose");
const cloudinary = require("../config/cloudinary");
const Material = require("../models/Material");
const Chunk = require("../models/chunk");

const TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = TYPES.includes(file.mimetype);
    cb(ok ? null : new Error("Only PDF, JPG, PNG or WEBP files allowed"), ok);
  },
});

const uploadToCloudinary = (buffer) =>
  new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        { folder: "acavault", resource_type: "auto" },
        (err, result) => (err ? reject(err) : resolve(result))
      )
      .end(buffer);
  });

// POST /api/materials
router.post("/", upload.single("file"), async (req, res) => {
  let result;
  try {
    const { title, semester, type } = req.body || {};
    if (!req.file) return res.status(400).json({ message: "File is required" });

    // Cloudinary par upload se pehle fields check karo
    const material = new Material({
      title,
      semester: Number(semester),
      type,
      fileUrl: "pending",
      publicId: "pending",
    });
    await material.validate();

    result = await uploadToCloudinary(req.file.buffer);
    material.set({
      fileUrl: result.secure_url,
      publicId: result.public_id,
      resourceType: result.resource_type,
      format: result.format,
    });
    await material.save();

    res.status(201).json(material);
  } catch (err) {
    if (result) {
      await cloudinary.uploader
        .destroy(result.public_id, { resource_type: result.resource_type })
        .catch(() => {});
    }
    res.status(err.name === "ValidationError" ? 400 : 500).json({ message: err.message });
  }
});

// GET /api/materials?search=&type=&semester=
router.get("/", async (req, res) => {
  try {
    const { search, type, semester } = req.query;
    const query = {};

    if (search) {
      const safe = String(search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.title = { $regex: safe, $options: "i" };
    }
    if (type && type !== "all") query.type = type;
    if (semester && Number(semester)) query.semester = Number(semester);

    const items = await Material.find(query).sort({ createdAt: -1 });
    res.json(items);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// DELETE /api/materials/:id
router.delete("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Not found" });
    }
    const material = await Material.findById(req.params.id);
    if (!material) return res.status(404).json({ message: "Not found" });

    await cloudinary.uploader.destroy(material.publicId, {
      resource_type: material.resourceType || "image",
    });
    await material.deleteOne();
    await Chunk.deleteMany({ materialId: material._id });

    res.json({ message: "Deleted" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;