// imports
import React, { useState, useEffect, useRef } from "react";
import "./App.css";

// variables
export default function App() {
    const [pdfUrl, setPdfUrl] = useState(null);
    const [pdfText, setPdfText] = useState("");
    const [query, setQuery] = useState("");
    const [messages, setMessages] = useState([]);
    const [loading, setLoading] = useState(false);
    const [showUploadedFiles, setShowUploadedFiles] = useState(false);
    const [uploadedFiles, setUploadedFiles] = useState([]);
    const chatWindowRef = useRef(null);
    const sessionIdRef = useRef(`session_${Date.now()}`);
    const API_BASE = window.location.origin.includes("ngrok")
        ? window.location.origin
        : "http://localhost:3001";

    // message change -> autoscroll to bottom
    useEffect(() => {
        if (chatWindowRef.current) {
            chatWindowRef.current.scrollTop = chatWindowRef.current.scrollHeight;
        }
    }, [messages]);

    // workaround for ngrok
    useEffect(() => {
        const savedMessages = localStorage.getItem("chatMessages");
        if (savedMessages) setMessages(JSON.parse(savedMessages));
    }, []);

    // messages to localstorage
    useEffect(() => {
        localStorage.setItem("chatMessages", JSON.stringify(messages));
    }, [messages]);

    // upload pdf to backend and extract text
    const handleFileChange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        // create local url for pdf preview
        const url = URL.createObjectURL(file);
        setPdfUrl(url);

        // multipart form data
        const formData = new FormData();
        formData.append("file", file);
        formData.append("sessionId", sessionIdRef.current);

        try {
            // pdf -> backend to parse pdf
            const res = await fetch(`${API_BASE}/api/upload`, {
                method: "POST",
                body: formData,
            });
            const data = await res.json();
            setPdfText(data.text);

            // initial system/bot message after parsing
            setMessages((prev) => [
                ...prev,
                { sender: "bot", text: "PDF Parsed. Note: Hand-written notes may not be parsed properly. Please keep in mind that AI may not be 100% accurate. Double-check important information." },
            ]);
        } catch (err) {
            console.error(err);
            // error message
            setMessages((prev) => [
                ...prev,
                { sender: "bot", text: `PDF upload error: ${err.message}. Try allowing local network access and refresh the page.` },
            ]);
        }
    };

    // question + pdf context to llm
    const askLLM = async (prompt) => {
        const res = await fetch(`${API_BASE}/api/ask`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId: sessionIdRef.current, prompt, pdfText }),
        });
        const data = await res.json();

        // clean up model outputs format
        return data.reply.replace(/\*/g, "").replace(/\n/g, "");
    };

    // handle query submit
    const handleAsk = async () => {
        if (!query.trim() || loading) return;
        setLoading(true);

        // add user message
        setMessages((prev) => [...prev, { sender: "user", text: query }]);
        try {
            const r = await askLLM(query);

            // add bot response
            setMessages((prev) => [...prev, { sender: "bot", text: r }]);
            console.log(Date.now())
        } catch (err) {
            setMessages((prev) => [...prev, { sender: "bot", text: `Error: ${err.message}` }]);
        } finally {
            setLoading(false);
        }

        // clear textarea
        setQuery("");
    };

    const fetchFiles = async () => {
        try {
            const res = await fetch(
                `${API_BASE}/api/files/${sessionIdRef.current}`
            );
            if (!res.ok) throw new Error("Failed to fetch files");
            const data = await res.json();

            // toggle modal visibility
            setShowUploadedFiles(prev => !prev);

            // store file list
            setUploadedFiles(data);

        } catch (err) {
            console.error(err);
        }
    };

    // jsx
    return (
        <>
            {!pdfUrl ? null : (
                <header>
                    <h1 className="header-text">
                        <a href="https://github.com/sethj34">Second Prof</a>
                    </h1>
                    <div className="button-container">
                        <button onClick={fetchFiles}>Uploaded Files</button>
                    </div>
                </header>
            )}
            <div className="app">
                <div className="flex-container">
                    {!pdfUrl ? (
                        <div className="init-text">
                            <h1 className="upload">Upload a File</h1>
                            <h1 className="unintended">Note: Hand-written notes may not work as intended</h1>
                            <input type="file" accept="application/pdf" onChange={handleFileChange} />
                        </div>
                    ) : (
                        <>
                            <embed src={pdfUrl} type="application/pdf" className="flex-item item1" />
                            <div className="flex-item item2">
                                <div className="chat-window" ref={chatWindowRef}>
                                    {messages.map((msg, index) => (
                                        <div
                                            key={index}
                                            className={`chat-bubble ${msg.sender === "user" ? "user-bubble" : "bot-bubble"
                                                }`}
                                        >
                                            {msg.text}
                                        </div>
                                    ))}
                                </div>
                                <div className="user-container">
                                    <label htmlFor="pdf-upload" className="file-circle">
                                        +
                                    </label>
                                    <input
                                        id="pdf-upload"
                                        type="file"
                                        accept="application/pdf"
                                        onChange={handleFileChange}
                                        className="add-files-button"
                                        hidden
                                    />
                                    <textarea
                                        className="query-area"
                                        value={query}
                                        onChange={(e) => setQuery(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter" && !e.shiftKey) {
                                                e.preventDefault();
                                                handleAsk();
                                            }
                                        }}
                                        placeholder="Type your question..."
                                        style={{ color: loading ? "grey" : "white" }}
                                    />
                                    <button
                                        onClick={handleAsk}
                                        disabled={loading || query.trim().length === 0}
                                        className="query-submit-button input-button"
                                    >
                                        <img src="https://cdn-icons-png.flaticon.com/512/3838/3838680.png"></img>
                                    </button>
                                </div>
                            </div>
                        </>

                    )}
                    {!showUploadedFiles ? null : (
                        <>
                            <div className="overlay" onClick={() => setShowUploadedFiles(false)}></div>
                            <div className="uploaded-files">
                                <h2>Uploaded Files</h2>
                                {uploadedFiles.length === 0 ? (
                                    <p>No files uploaded yet</p>
                                ) : (
                                    <ol>

                                        {uploadedFiles.map((file) => (
                                            <li className="uploaded-file">{file.original_name}</li>
                                        ))
                                        }
                                    </ol>
                                )}

                                <button className="close-modal" onClick={() => setShowUploadedFiles(false)}>x</button>
                            </div>
                        </>

                    )}
                </div>
            </div>
        </>
    );
}
