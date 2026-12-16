const router = require("express").Router();
const multer = require("multer");
const cloudinary = require("../config/cloudinary");
const Material = require("../models/Material");
const Chunk = require("../models/chunk");
const { indexMaterial } = require("../services/indexer");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok =
      file.mimetype === "application/pdf" || file.mimetype.startsWith("image/");
    cb(ok ? null : new Error("Only PDF or image files allowed"), ok);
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
  try {
    const { title, semester, type } = req.body;
    if (!req.file) return res.status(400).json({ message: "File is required" });

    const result = await uploadToCloudinary(req.file.buffer);

    const material = await Material.create({
      title,
      semester: Number(semester),
      type,
      fileUrl: result.secure_url,
      publicId: result.public_id,
      resourceType: result.resource_type,
      format: result.format,
    });

   res.status(201).json(material);
indexMaterial(material, req.file.buffer, req.file.mimetype); // background mein
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/materials?search=&type=&semester=
router.get("/", async (req, res) => {
  try {
    const { search, type, semester } = req.query;
    const query = {};

    if (search) {
      const safe = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.title = { $regex: safe, $options: "i" };
    }
    if (type && type !== "all") query.type = type;
    if (semester) query.semester = Number(semester);

    const items = await Material.find(query).sort({ createdAt: -1 });
    res.json(items);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// DELETE /api/materials/:id
router.delete("/:id", async (req, res) => {
  try {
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
