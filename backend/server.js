import express from "express";
import { GoogleGenerativeAI } from "@google/generative-ai";
import dotenv from "dotenv";
import cors from "cors";
import multer from "multer";
import fs from "fs";
import { exec } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

import { db } from "./db.js";

dotenv.config();
const app = express();
const upload = multer({ dest: "./uploads" });
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// In-memory session store
const chatSessions = {};

app.use(express.json());
app.use(cors());
app.use(express.static(path.join(__dirname, "dist")));

const genAI = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

// Helper function: extract text from PDF using pdftotext
function extractPdfText(filePath) {
    return new Promise((resolve, reject) => {
        exec(`pdftotext "${filePath}" -`, (err, stdout, stderr) => {
            if (err) return reject(err);
            resolve(stdout);
        });
    });
}

// --- Upload PDF & extract text ---
app.post("/api/upload", upload.single("file"), async (req, res) => {
    try {
        const { sessionId } = req.body;
        if (!sessionId) {
            return res.status(400).json({ error: "sessionId Missing" });
        }
        const {
            originalname,
            filename,
            size,
            path: filePath
        } = req.file;
        await db.query(
            "INSERT INTO files (session_id, original_name, stored_name, size) VALUES (?, ?, ?, ?)",
            [sessionId, originalname, filename, size]
        );
        const text = await extractPdfText(filePath);
        fs.unlinkSync(filePath);
        res.json({ text });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Upload failed" });
    }
});

// --- Ask Gemini with optional PDF text ---
app.post("/api/ask", async (req, res) => {
    const { sessionId, prompt, pdfText } = req.body;
    if (!sessionId) return res.status(400).json({ error: "sessionId required" });

    try {
        if (!chatSessions[sessionId]) chatSessions[sessionId] = [];
        // Add user message
        chatSessions[sessionId].push({ sender: "user", text: prompt });

        // Build history string
        const history = chatSessions[sessionId].map(m => `${m.sender}: ${m.text}`).join("\n");
        console.log(chatSessions[sessionId]); // DEBUGGING

        const fullPrompt = pdfText
            ? `PDF Context:\n${pdfText}\n\nChat History:\n${history}\n\nBot:`
            : `Chat History:\n${history}\n\nBot:`;

        const result = await model.generateContent(fullPrompt);
        const gemReply = result.response.text();
        console.log(gemReply); // DEBUGGING

        // Add bot reply to session
        chatSessions[sessionId].push({ sender: "bot", text: gemReply });

        res.json({ reply: gemReply });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: err.message});
    }
});

// Get uploaded files for a session
app.get("/api/files/:sessionId", async (req, res) => {
    const { sessionId } = req.params;

    try {
        const [rows] = await db.query(
            `
            SELECT 
                id,
                original_name,
                size,
                created_at
            FROM files
            WHERE session_id = ?
            ORDER BY created_at DESC
            `,
            [sessionId]
        );

        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to fetch files" });
    }
});

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "dist", "index.html"));
});

app.get(/.*/, (req, res) => {
    res.sendFile(path.join(__dirname, "dist", "index.html"));
});

app.listen(3001, () => console.log("Backend running on 3001"));
