const express = require("express");
const app = express();

app.use(express.json({ limit: "15mb" }));

const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const MODEL = "gemini-2.5-flash";

function normalizeMathText(text = "") {
  return text
    .replace(/\r/g, "")
    .replace(/\\text\{([^}]*)\}/g, "$1")
    .replace(/\$\$/g, "")
    .replace(/\$/g, "")
    .replace(/[#*`]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function callGeminiWithRetry(contents, retries = 3) {
  if (!GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is missing");
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(
    GEMINI_API_KEY
  )}`;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents })
      });

      const data = await resp.json().catch(() => ({}));
      if (resp.ok) {
        const raw =
          data?.candidates?.[0]?.content?.parts?.[0]?.text || "No answer";
        return normalizeMathText(raw);
      }

      if ((resp.status === 503 || resp.status === 429) && attempt < retries) {
        await new Promise((r) => setTimeout(r, attempt * 1000));
        continue;
      }

      throw new Error(`Gemini HTTP ${resp.status}`);
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, attempt * 1000));
    }
  }
}

app.get("/", (req, res) => {
  res.json({ status: "ok", service: "gemcam-v2-backend" });
});

app.post("/ask", async (req, res) => {
  try {
    const question = (req.body?.question || "").trim();
    if (!question) {
      return res.status(400).json({ error: "question is required" });
    }

    const answer = await callGeminiWithRetry([
      {
        parts: [
          {
            text:
              "Give a short, accurate answer suitable for a small OLED screen. Avoid LaTeX dollar signs.\n\nQuestion: " +
              question
          }
        ]
      }
    ]);

    res.json({ answer });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/analyze", async (req, res) => {
  try {
    const imageBase64 = req.body?.imageBase64;
    const mimeType = req.body?.mimeType || "image/jpeg";
    if (!imageBase64) {
      return res.status(400).json({ error: "imageBase64 is required" });
    }

    const answer = await callGeminiWithRetry([
      {
        parts: [
          {
            text:
              "Solve the academic question in this image concisely for a small OLED screen. Avoid LaTeX dollar signs."
          },
          {
            inline_data: {
              mime_type: mimeType,
              data: imageBase64
            }
          }
        ]
      }
    ]);

    res.json({ answer });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
