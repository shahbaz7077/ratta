const router = require("express").Router();
const mongoose = require("mongoose");
const Chunk = require("../models/chunk");
const { embed, answer } = require("../services/gemini");
const Material = require("../models/Material");
const { indexMaterial } = require("../services/indexer");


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
    const { question, materialId } = req.body;

    if (!question?.trim()) {
      return res.status(400).json({ message: "Question is required" });
    }
    if (!mongoose.isValidObjectId(materialId)) {
      return res.status(400).json({ message: "Pehle document select karo" });
    }

    const chunks = await Chunk.find({ materialId })
      .select("title text embedding")
      .lean();

      const top = chunks
  .map((c) => ({ ...c, score: cosine(qVec, c.embedding) }))
  .sort((a, b) => b.score - a.score)
  .slice(0, 8)                                   // 5 ki jagah 8
  .sort((a, b) => (a.idx ?? 0) - (b.idx ?? 0)); 

    if (!chunks.length) {
      return res.status(404).json({
        message: "Is document ka text abhi index nahi hua. Thodi der baad try karo.",
      });
    }

    const [qVec] = await embed([question], "RETRIEVAL_QUERY");

    // const top = chunks
    //   .map((c) => ({ ...c, score: cosine(qVec, c.embedding) }))
    //   .sort((a, b) => b.score - a.score)
    //   .slice(0, 5);

    const reply = await answer(question, top);
    res.json({ answer: reply });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post("/reindex/:id", async (req, res) => {
  try {
    const material = await Material.findById(req.params.id);
    if (!material) return res.status(404).json({ message: "Not found" });

    const fileRes = await fetch(material.fileUrl);
    if (!fileRes.ok) throw new Error("File download failed: " + fileRes.status);
    const buffer = Buffer.from(await fileRes.arrayBuffer());

    const fmt = material.format === "jpg" ? "jpeg" : material.format;
    const mimeType = fmt === "pdf" ? "application/pdf" : `image/${fmt}`;

    await Material.findByIdAndUpdate(material._id, { indexStatus: "pending" });
    res.json({ message: "Reindex started" });
    indexMaterial(material, buffer, mimeType).catch(console.error);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;