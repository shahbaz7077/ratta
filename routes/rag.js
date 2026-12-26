const router = require("express").Router();
const mongoose = require("mongoose");
const Chunk = require("../models/chunk");
const Material = require("../models/Material");
const { embed, answer } = require("../services/gemini");
const { enqueue, isQueued } = require("../services/indexer");

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

// POST /api/rag/ask  { question, materialId }
router.post("/ask", async (req, res) => {
  try {
    const { question, materialId } = req.body || {};

    if (typeof question !== "string" || !question.trim()) {
      return res.status(400).json({ message: "Question is required" });
    }
    if (!mongoose.isValidObjectId(materialId)) {
      return res.status(400).json({ message: "Pehle document select karo" });
    }

    const chunks = await Chunk.find({ materialId }).select("title text embedding idx").lean();

    if (!chunks.length) {
      return res.status(404).json({
        message: "Is document ka text abhi index nahi hua. Thodi der baad try karo.",
      });
    }

    const [qVec] = await embed([question], "RETRIEVAL_QUERY");

    const top = chunks
      .map((c) => ({ ...c, score: cosine(qVec, c.embedding) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .sort((a, b) => (a.idx ?? 0) - (b.idx ?? 0));

    const reply = await answer(question, top);
    res.json({ answer: reply });
  } catch (err) {
    console.error("ASK ERROR:", err.message);
    res.status(500).json({ message: err.message });
  }
});

// POST /api/rag/prepare/:id  (file select hone par sirf usi ki indexing)
router.post("/prepare/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Not found" });
    }
    const material = await Material.findById(req.params.id);
    if (!material) return res.status(404).json({ message: "Not found" });

    if (material.indexStatus === "done") return res.json({ status: "done" });
    if (isQueued(material._id)) return res.json({ status: "pending" });

    // fail hui file sirf tab dobara chalao jab user ne dobara select kiya ho
    if (material.indexStatus === "failed" && req.query.retry !== "1") {
      return res.json({ status: "failed", error: material.indexError });
    }

    await Material.findByIdAndUpdate(material._id, { indexStatus: "pending", indexError: "" });
    enqueue(material._id);
    res.json({ status: "pending" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/rag/reindex/:id
router.post("/reindex/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Not found" });
    }
    const material = await Material.findByIdAndUpdate(req.params.id, {
      indexStatus: "pending",
      indexError: "",
    });
    if (!material) return res.status(404).json({ message: "Not found" });

    res.json({ message: "Reindex started" });
    enqueue(material._id);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;