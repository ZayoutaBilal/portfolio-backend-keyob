import Groq from "groq-sdk";
import express from "express";

const router = express.Router();

// no second try: the portfolio falls back to the visitor's browser voice instead of making them wait
const groq = new Groq({
    apiKey: process.env.GROQ_API_KEY,
    maxRetries: 0,
    timeout: 15000
});

/** The longest text the voice model takes at once; the portfolio sends an answer piece by piece. */
const MAX_LENGTH = 200;

/** A man's voice for each language the model speaks. */
const VOICES = new Map([
    ["en", { model: "canopylabs/orpheus-v1-english", voice: "troy" }],
    ["ar", { model: "canopylabs/orpheus-arabic-saudi", voice: "fahad" }]
]);

/** The sound comes as a stream that doesn't know its own length, and not every browser opens a file like that. */
const withLength = (wav: Buffer) => {
    const data = wav.indexOf("data", 12);
    if (data > 0) {
        wav.writeUInt32LE(wav.length - 8, 4);
        wav.writeUInt32LE(wav.length - data - 8, data + 4);
    }
    return wav;
};

router.post("/", async (req, res) => {
    const { text, language = "en" } = req.body ?? {};
    const voice = VOICES.get(language);

    if (typeof text !== "string" || !text.trim() || text.length > MAX_LENGTH || !voice) {
        return res.status(400).json({ error: `Send a text of 1 to ${MAX_LENGTH} characters, in one of: ${[...VOICES.keys()].join(", ")}` });
    }

    try {
        const speech = await groq.audio.speech.create({ ...voice, input: text, response_format: "wav" });
        res.type("audio/wav").send(withLength(Buffer.from(await speech.arrayBuffer())));
    } catch (error) {
        const status = error instanceof Groq.APIError ? error.status : undefined;
        console.error("Speech error", status, error instanceof Error ? error.message : error);
        // 429: the free voice allowance is used up for now
        res.status(status === 429 ? 429 : 502).json({ error: "The voice is not available right now" });
    }
});

export default router;
