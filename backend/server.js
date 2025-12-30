// imports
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

// load .env variables
dotenv.config();
const app = express();

// multer config
const upload = multer({ dest: "./uploads" });

// ES module requirements for __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// save chats in memory
const chatSessions = {};

// parse json request bodies
app.use(express.json());

// enable cors
app.use(cors());

// serve frontend build files
app.use(express.static(path.join(__dirname, "dist")));

// init gemini client using key
const genAI = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY);

// choose gemini model
const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

// extract text from pdf using pdftotext, runs cli tool, captures stdout
function extractPdfText(filePath) {
    return new Promise((resolve, reject) => {
        exec(`pdftotext "${filePath}" -`, (err, stdout, stderr) => {
            if (err) return reject(err);
            resolve(stdout);
        });
    });
}

// upload pdf, extract text
app.post("/api/upload", upload.single("file"), async (req, res) => {
    try {
        const { sessionId } = req.body;

        // ensure sessionid exists
        if (!sessionId) {
            return res.status(400).json({ error: "sessionId Missing" });
        }

        // destructure file metadata for mysql
        const {
            originalname,
            filename,
            size,
            path: filePath
        } = req.file;

        // store file metedata in mysql
        await db.query(
            "INSERT INTO files (session_id, original_name, stored_name, size) VALUES (?, ?, ?, ?)",
            [sessionId, originalname, filename, size]
        );

        // extract text from pdf
        const text = await extractPdfText(filePath);

        // delete temp file after processing
        fs.unlinkSync(filePath);

        // send extracted text back to frontend
        res.json({ text });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Upload failed" });
    }
});

// ask gemini with optional pdf text
app.post("/api/ask", async (req, res) => {
    const { sessionId, prompt, pdfText } = req.body;

    // validate session
    if (!sessionId) return res.status(400).json({ error: "sessionId required" });

    try {

        // initialize session if it doesnt exist
        if (!chatSessions[sessionId]) chatSessions[sessionId] = [];

        // add user message to session history
        chatSessions[sessionId].push({ sender: "user", text: prompt });

        // build chat history string
        const history = chatSessions[sessionId].map(m => `${m.sender}: ${m.text}`).join("\n");

        // construct prompt with optional pdf context
        const fullPrompt = pdfText
            ? `PDF Context:\n${pdfText}\n\nChat History:\n${history}\n\nBot:`
            : `Chat History:\n${history}\n\nBot:`;

            // generate response
        const result = await model.generateContent(fullPrompt);
        const gemReply = result.response.text();

        // store bot reply in session
        chatSessions[sessionId].push({ sender: "bot", text: gemReply });

        // send response to frontend
        res.json({ reply: gemReply });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: err.message});
    }
});

// get uploaded files in a session
app.get("/api/files/:sessionId", async (req, res) => {
    const { sessionId } = req.params;
    try {

        // fetch uploaded file metadata in session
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

// serve react app entry point
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "dist", "index.html"));
});

// catch-all route for client-side routing
app.get(/.*/, (req, res) => {
    res.sendFile(path.join(__dirname, "dist", "index.html"));
});

// server startup
app.listen(3001, () => console.log("Backend running on 3001"));
