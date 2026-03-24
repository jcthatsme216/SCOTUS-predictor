import { useState, useRef, useEffect } from "react";

const API_BASE = "http://localhost:8000";

const JUSTICES = ["Roberts","Thomas","Alito","Sotomayor","Kagan","Gorsuch","Kavanaugh","Barrett","Jackson"];

export default function SCOTUSOracle() {
  const [messages, setMessages] = useState([{
    role: "assistant",
    content: "Welcome to **SCOTUS Oracle**.\n\nData is **pre-loaded** (voting records + case text). You can:\n\n• **Ask about SCOTUS** — holdings, doctrine, how justices have opined or voted.\n• **Predict outcomes** — how the Court or individual justices would likely rule on a new question.\n\nTry: *\"What was the holding in Bruen?\"* or *\"How would the Court rule on a First Amendment challenge to a social media content moderation law?\"*",
    id: 0,
  }]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [health, setHealth] = useState(null);
  const [activeTab, setActiveTab] = useState("chat"); // chat | ingest | codebook
  const [ingestStatus, setIngestStatus] = useState("");
  const [ingestLoading, setIngestLoading] = useState(false);
  const [codebook, setCodebook] = useState({});
  const [cbCol, setCbCol] = useState("");
  const [cbCode, setCbCode] = useState("");
  const [cbLabel, setCbLabel] = useState("");
  const [cbStatus, setCbStatus] = useState("");
  const [cbJsonText, setCbJsonText] = useState("");
  const cbFileRef = useRef(null);
  const chatHistory = useRef([]);
  const messagesEndRef = useRef(null);
  const pdfInputRef = useRef(null);
  const csvInputRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    fetch(`${API_BASE}/health`)
      .then(r => r.json())
      .then(setHealth)
      .catch(() => setHealth(null));
    fetchCodebook();
  }, []);

  const fetchCodebook = () => {
    fetch(`${API_BASE}/codebook`)
      .then(r => r.json())
      .then(d => setCodebook(d.codebook || {}))
      .catch(() => {});
  };

  const saveCodebookEntry = async () => {
    if (!cbCol.trim() || !cbCode.trim() || !cbLabel.trim()) return;
    setCbStatus("Saving…");
    try {
      await fetch(`${API_BASE}/codebook`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ column_name: cbCol.trim(), code: cbCode.trim(), label: cbLabel.trim() }),
      });
      setCbStatus(`✓ Saved ${cbCol}[${cbCode}] = ${cbLabel}`);
      setCbCol(""); setCbCode(""); setCbLabel("");
      fetchCodebook();
    } catch { setCbStatus("✗ Failed to save"); }
  };

  const deleteCodebookEntry = async (col, code) => {
    await fetch(`${API_BASE}/codebook/${encodeURIComponent(col)}/${encodeURIComponent(code)}`, { method: "DELETE" });
    fetchCodebook();
  };

  const uploadCodebookJson = async (file) => {
    const text = await file.text();
    try {
      const mappings = JSON.parse(text);
      setCbStatus("Uploading codebook JSON…");
      const res = await fetch(`${API_BASE}/codebook/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mappings }),
      });
      const data = await res.json();
      setCbStatus(`✓ ${data.message}`);
      fetchCodebook();
    } catch { setCbStatus("✗ Invalid JSON or upload failed"); }
  };

  const applyCodebookJson = async () => {
    try {
      const mappings = JSON.parse(cbJsonText);
      setCbStatus("Saving…");
      const res = await fetch(`${API_BASE}/codebook/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mappings }),
      });
      const data = await res.json();
      setCbStatus(`✓ ${data.message}`);
      setCbJsonText("");
      fetchCodebook();
    } catch { setCbStatus("✗ Invalid JSON"); }
  };

  const sendMessage = async () => {
    if (!input.trim() || isLoading) return;
    const q = input.trim();
    setInput("");

    const userMsg = { role: "user", content: q, id: Date.now() };
    setMessages(prev => [...prev, userMsg]);
    setIsLoading(true);

    chatHistory.current.push({ role: "user", content: q });

    try {
      const res = await fetch(`${API_BASE}/query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, chat_history: chatHistory.current.slice(-8) }),
      });
      const data = await res.json();
      const answer = data.answer || "No response received.";
      chatHistory.current.push({ role: "assistant", content: answer });
      setMessages(prev => [...prev, { role: "assistant", content: answer, id: Date.now() }]);
    } catch (err) {
      setMessages(prev => [...prev, {
        role: "assistant",
        content: "⚠️ Could not reach the backend. Make sure the FastAPI server is running on port 8000.",
        id: Date.now(),
      }]);
    }
    setIsLoading(false);
  };

  const handleIngest = async (file, endpoint) => {
    if (!file) return;
    setIngestLoading(true);
    setIngestStatus(`Uploading ${file.name}…`);
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await fetch(`${API_BASE}/ingest/${endpoint}`, { method: "POST", body: form });
      const data = await res.json();
      setIngestStatus(`✓ ${data.message} (${data.chunks_stored || data.rows_added} items stored)`);
      const h = await fetch(`${API_BASE}/health`).then(r => r.json());
      setHealth(h);
    } catch {
      setIngestStatus("✗ Upload failed. Is the server running?");
    }
    setIngestLoading(false);
  };

  const renderMarkdown = (text) => {
    let html = text
      .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.*?)\*/g, "<em>$1</em>")
      .replace(/^#{1,3} (.+)$/gm, (_, t) => `<div class="section-header">${t}</div>`)
      .replace(/^- (.+)$/gm, (_, t) => `<div class="bullet">• ${t}</div>`)
      .replace(/\n\n/g, '<div class="spacer"></div>')
      .replace(/\n/g, "<br/>");
    return html;
  };

  const getPredictionColor = (text) => {
    if (/AFFIRM/i.test(text)) return "#4a9e6a";
    if (/REVERSE/i.test(text)) return "#c0392b";
    if (/SWING/i.test(text)) return "#c9a227";
    return "#888";
  };

  return (
    <div style={{
      fontFamily: "'Palatino Linotype', 'Book Antiqua', Palatino, serif",
      background: "#0e0c09",
      minHeight: "100vh",
      display: "flex",
      flexDirection: "column",
      color: "#e0d8c8",
    }}>
      {/* Header */}
      <div style={{
        background: "#0e0c09",
        borderBottom: "2px solid #2e2510",
        padding: "0 28px",
        display: "flex",
        alignItems: "stretch",
        gap: 0,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, paddingRight: 28, borderRight: "1px solid #2e2510" }}>
          <div style={{
            fontSize: 26, lineHeight: 1,
            background: "linear-gradient(135deg, #8b1a1a, #c9a227)",
            WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
          }}>⚖</div>
          <div>
            <div style={{ fontSize: 15, fontWeight: "bold", letterSpacing: "0.1em", color: "#c9a227" }}>SCOTUS ORACLE</div>
            <div style={{ fontSize: 10, color: "#5a4a20", letterSpacing: "0.15em", textTransform: "uppercase" }}>AI Ruling Predictor</div>
          </div>
        </div>

        {/* Tabs */}
        <div style={{ display: "flex", alignItems: "stretch", marginLeft: 8 }}>
          {[["chat","📜 Predict"],["codebook","🔢 Codebook"]].map(([tab,label]) => (
            <button key={tab} onClick={() => setActiveTab(tab)} style={{
              background: "none", border: "none",
              borderBottom: activeTab === tab ? "2px solid #c9a227" : "2px solid transparent",
              color: activeTab === tab ? "#c9a227" : "#5a4a20",
              padding: "0 18px", cursor: "pointer",
              fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase",
              fontFamily: "inherit", transition: "all 0.15s",
              marginBottom: -2,
            }}>
              {label}
            </button>
          ))}
        </div>

        {/* Health */}
        {health && (
          <div style={{ marginLeft: "auto", display: "flex", gap: 16, alignItems: "center" }}>
            <Stat label="Case Chunks" value={health.indexed_pdf_chunks} />
            <Stat label="Vote Records" value={health.voting_records} />
          </div>
        )}
      </div>

      {activeTab === "codebook" ? (
        // ── Codebook Panel ─────────────────────────────────────────────────────
        <div style={{ flex: 1, overflowY: "auto", padding: "40px 60px", maxWidth: 820 }}>
          <h2 style={{ color: "#c9a227", fontSize: 18, marginBottom: 6, fontWeight: "normal", letterSpacing: "0.05em" }}>
            Codebook — Numeric Code Mappings
          </h2>
          <p style={{ color: "#6a5a30", fontSize: 13, marginBottom: 28, lineHeight: 1.6 }}>
            Define what numeric codes in your CSV mean. Codes are decoded <strong style={{color:"#9a8040"}}>at ingest time</strong> — values are stored as human-readable labels in SQLite.
            Upload a JSON codebook or add entries manually below.
          </p>

          {/* Upload JSON */}
          <div style={{ marginBottom: 28, padding: 20, background: "#111009", border: "1px solid #2a2010", borderRadius: 10 }}>
            <div style={{ fontSize: 13, color: "#c9a227", marginBottom: 8 }}>📤 Upload Codebook JSON</div>
            <p style={{ fontSize: 12, color: "#6a5a30", marginBottom: 12, lineHeight: 1.6 }}>
              JSON format: <code style={{color:"#9a8040"}}>{'{"vote": {"1": "MAJORITY", "2": "DISSENT"}, "direction": {"1": "CONSERVATIVE", "2": "LIBERAL"}}'}</code>
            </p>
            <input ref={cbFileRef} type="file" accept=".json" style={{display:"none"}}
              onChange={e => { if(e.target.files[0]) uploadCodebookJson(e.target.files[0]); e.target.value=""; }} />
            <button onClick={() => cbFileRef.current?.click()} style={btnStyle}>Upload .json</button>

            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 11, color: "#5a4a20", marginBottom: 6, letterSpacing: "0.08em" }}>OR PASTE JSON:</div>
              <textarea
                value={cbJsonText}
                onChange={e => setCbJsonText(e.target.value)}
                placeholder={`{\n  "vote": {"1": "MAJORITY", "2": "DISSENT", "3": "CONCURRENCE"},\n  "direction": {"1": "CONSERVATIVE", "2": "LIBERAL", "3": "NEUTRAL"}\n}`}
                style={{ width: "100%", height: 110, background: "#0e0c09", border: "1px solid #2a2010", borderRadius: 6, padding: "10px 12px", color: "#c9a890", fontSize: 12, fontFamily: "monospace", resize: "vertical", outline: "none" }}
              />
              <button onClick={applyCodebookJson} disabled={!cbJsonText.trim()} style={{...btnStyle, marginTop: 8, opacity: cbJsonText.trim() ? 1 : 0.4}}>Apply JSON</button>
            </div>
          </div>

          {/* Manual entry */}
          <div style={{ marginBottom: 28, padding: 20, background: "#111009", border: "1px solid #2a2010", borderRadius: 10 }}>
            <div style={{ fontSize: 13, color: "#c9a227", marginBottom: 12 }}>✏️ Add / Edit Entry</div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
              <div>
                <div style={labelStyle}>Column Name</div>
                <input value={cbCol} onChange={e=>setCbCol(e.target.value)} placeholder="vote" style={inputStyle} />
              </div>
              <div>
                <div style={labelStyle}>Code</div>
                <input value={cbCode} onChange={e=>setCbCode(e.target.value)} placeholder="2" style={{...inputStyle, width: 80}} />
              </div>
              <div>
                <div style={labelStyle}>Label</div>
                <input value={cbLabel} onChange={e=>setCbLabel(e.target.value)} placeholder="DISSENT" style={inputStyle} />
              </div>
              <button onClick={saveCodebookEntry} disabled={!cbCol||!cbCode||!cbLabel} style={{...btnStyle, height: 36, alignSelf:"flex-end", opacity: (!cbCol||!cbCode||!cbLabel)?0.4:1}}>Save</button>
            </div>
          </div>

          {cbStatus && <div style={{ marginBottom: 20, padding: "10px 14px", background: "#151208", border: "1px solid #3a3010", borderRadius: 8, fontSize: 13, color: "#c9a227", fontFamily: "monospace" }}>{cbStatus}</div>}

          {/* Current codebook table */}
          {Object.keys(codebook).length > 0 ? (
            <div style={{ padding: 20, background: "#111009", border: "1px solid #2a2010", borderRadius: 10 }}>
              <div style={{ fontSize: 13, color: "#c9a227", marginBottom: 14 }}>📖 Active Codebook</div>
              {Object.entries(codebook).map(([col, mappings]) => (
                <div key={col} style={{ marginBottom: 18 }}>
                  <div style={{ fontSize: 11, color: "#8a7040", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 6 }}>{col}</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {Object.entries(mappings).map(([code, label]) => (
                      <div key={code} style={{ display: "flex", alignItems: "center", gap: 6, background: "#1a1608", border: "1px solid #3a3010", borderRadius: 6, padding: "4px 10px", fontSize: 12 }}>
                        <span style={{ color: "#6a5a30" }}>{code}</span>
                        <span style={{ color: "#5a4a20" }}>→</span>
                        <span style={{ color: "#c9a890" }}>{label}</span>
                        <button onClick={() => deleteCodebookEntry(col, code)} style={{ background: "none", border: "none", color: "#5a3020", cursor: "pointer", fontSize: 12, padding: "0 0 0 4px", lineHeight: 1 }}>✕</button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ color: "#4a3a20", fontSize: 13, fontStyle: "italic" }}>No codebook entries yet. Add some above before ingesting numeric CSVs.</div>
          )}
        </div>
      ) : (
        // ── Chat Panel ─────────────────────────────────────────────────────────
        <>
          <div style={{ flex: 1, overflowY: "auto", padding: "0" }}>
            {messages.map(msg => (
              <div key={msg.id} style={{
                padding: "18px 28px",
                borderBottom: "1px solid #16120a",
                display: "flex", gap: 14,
                background: msg.role === "user" ? "#0c0a07" : "transparent",
              }}>
                <div style={{
                  width: 32, height: 32, borderRadius: "50%", flexShrink: 0, marginTop: 2,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 14,
                  background: msg.role === "assistant"
                    ? "linear-gradient(135deg, #8b1a1a, #c9a227)"
                    : "#1a1810",
                  border: msg.role === "user" ? "1px solid #2a2410" : "none",
                  color: msg.role === "user" ? "#8a7050" : "#fff",
                }}>
                  {msg.role === "assistant" ? "⚖" : "✎"}
                </div>
                <div style={{ flex: 1, maxWidth: 800, fontSize: 14.5, lineHeight: 1.8, color: msg.role === "user" ? "#a09070" : "#ddd4bc" }}>
                  <div
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.content) }}
                    style={{ "--section-color": "#c9a227" }}
                  />
                </div>
              </div>
            ))}

            {isLoading && (
              <div style={{ padding: "18px 28px", display: "flex", gap: 14, alignItems: "center", borderBottom: "1px solid #16120a" }}>
                <div style={{ width: 32, height: 32, borderRadius: "50%", background: "linear-gradient(135deg, #8b1a1a, #c9a227)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>⚖</div>
                <div style={{ display: "flex", gap: 5 }}>
                  {[0,1,2].map(i => (
                    <div key={i} style={{
                      width: 7, height: 7, borderRadius: "50%", background: "#c9a227",
                      animation: "pulse 1.2s ease-in-out infinite",
                      animationDelay: `${i*0.2}s`, opacity: 0.6,
                    }}/>
                  ))}
                </div>
                <span style={{ fontSize: 12, color: "#5a4a20", letterSpacing: "0.08em" }}>RETRIEVING FROM CHROMADB + SQLITE…</span>
              </div>
            )}
            <div ref={messagesEndRef}/>
          </div>

          {/* Input */}
          <div style={{ borderTop: "1px solid #2a2010", padding: "14px 28px", background: "#0e0c09", display: "flex", gap: 10, alignItems: "flex-end" }}>
            <textarea
              value={input}
              onChange={e => {
                setInput(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = Math.min(e.target.scrollHeight, 130) + "px";
              }}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
              placeholder="Ask a legal question — SCOTUS Oracle will query case opinions + voting records to predict the ruling…"
              rows={1}
              style={{
                flex: 1, background: "#151208", border: "1px solid #2a2010",
                borderRadius: 8, padding: "10px 14px", color: "#e0d8c8",
                fontSize: 14, fontFamily: "inherit", resize: "none", outline: "none",
                lineHeight: 1.6, minHeight: 40, maxHeight: 130,
              }}
              onFocus={e => e.target.style.borderColor = "#5a4010"}
              onBlur={e => e.target.style.borderColor = "#2a2010"}
            />
            <button
              onClick={sendMessage}
              disabled={isLoading || !input.trim()}
              style={{
                width: 40, height: 40,
                background: isLoading || !input.trim() ? "#1a1810" : "linear-gradient(135deg, #8b1a1a, #c9a227)",
                border: "none", borderRadius: 8,
                color: isLoading || !input.trim() ? "#4a3a20" : "#fff",
                cursor: isLoading || !input.trim() ? "not-allowed" : "pointer",
                fontSize: 16, display: "flex", alignItems: "center", justifyContent: "center",
                flexShrink: 0, transition: "all 0.15s",
              }}
            >▲</button>
          </div>
        </>
      )}

      <style>{`
        @keyframes pulse { 0%,100%{opacity:.3;transform:scale(.85)} 50%{opacity:1;transform:scale(1)} }
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 5px; }
        ::-webkit-scrollbar-track { background: #0e0c09; }
        ::-webkit-scrollbar-thumb { background: #2a2010; border-radius: 3px; }
        .section-header { color: #c9a227; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; margin: 14px 0 4px; font-weight: bold; }
        .bullet { margin: 3px 0; padding-left: 8px; }
        .spacer { height: 8px; }
      `}</style>
    </div>
  );
}

const btnStyle = {
  background: "linear-gradient(135deg, #1a1208, #2a1e08)",
  border: "1px solid #4a3a10", borderRadius: 6,
  color: "#c9a227", padding: "8px 18px", cursor: "pointer",
  fontSize: 12, fontFamily: "inherit", letterSpacing: "0.06em",
};
const inputStyle = {
  background: "#0e0c09", border: "1px solid #2a2010", borderRadius: 6,
  padding: "8px 10px", color: "#e0d8c8", fontSize: 13,
  fontFamily: "inherit", outline: "none", width: 140,
};
const labelStyle = { fontSize: 11, color: "#5a4a20", letterSpacing: "0.08em", marginBottom: 4, textTransform: "uppercase" };

function Stat({ label, value }) {
  return (
    <div style={{ textAlign: "right" }}>
      <div style={{ fontSize: 16, color: "#c9a227", fontWeight: "bold" }}>{value ?? "—"}</div>
      <div style={{ fontSize: 10, color: "#5a4a20", letterSpacing: "0.08em", textTransform: "uppercase" }}>{label}</div>
    </div>
  );
}

function IngestCard({ icon, title, description, accept, inputRef, onUpload, loading }) {
  return (
    <div style={{
      marginBottom: 20, padding: 20,
      background: "#111009", border: "1px solid #2a2010",
      borderRadius: 10,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <span style={{ fontSize: 20 }}>{icon}</span>
        <span style={{ fontSize: 14, color: "#c9a227", fontWeight: "bold" }}>{title}</span>
      </div>
      <p style={{ fontSize: 12, color: "#6a5a30", lineHeight: 1.6, marginBottom: 14 }}>{description}</p>
      <input ref={inputRef} type="file" accept={accept} style={{ display: "none" }}
        onChange={e => { if (e.target.files[0]) onUpload(e.target.files[0]); e.target.value = ""; }} />
      <button
        onClick={() => inputRef.current?.click()}
        disabled={loading}
        style={{
          background: "linear-gradient(135deg, #1a1208, #2a1e08)",
          border: "1px solid #4a3a10", borderRadius: 6,
          color: "#c9a227", padding: "8px 18px", cursor: loading ? "not-allowed" : "pointer",
          fontSize: 12, fontFamily: "inherit", letterSpacing: "0.06em",
          opacity: loading ? 0.5 : 1,
        }}
      >
        {loading ? "Uploading…" : `Upload ${accept.toUpperCase()}`}
      </button>
    </div>
  );
}
