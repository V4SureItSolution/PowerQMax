import React from "react";
import { FaPlus, FaTrash } from "react-icons/fa";

export const formatTermLineHtml = (rawLine) => {
  const clean = String(rawLine ?? "").replace(/^\d+\.\s*/, "").trim();
  if (!clean) return "";
  const esc = (s) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const colonIdx = clean.indexOf(":");
  if (colonIdx > 0 && colonIdx <= 35 && !clean.slice(0, colonIdx).includes("http")) {
    return `<li><strong>${esc(clean.slice(0, colonIdx + 1))}</strong>${esc(clean.slice(colonIdx + 1))}</li>`;
  }
  return `<li>${esc(clean)}</li>`;
};

/**
 * Numbered line-by-line Terms & Conditions editor matching Purchase Order Summary.
 * Value is stored as newline-separated numbered lines ("1. ...\n2. ...").
 */
const TermsConditionsEditor = ({
  value,
  onChange,
  title = "Terms & Conditions",
  placeholderPrefix = "Enter term",
}) => {
  const lines = (value || "").split("\n");
  const displayLines = lines.length > 0 && (lines.length > 1 || lines[0] !== "") ? lines : ["1. "];

  const handleAddLine = () => {
    const nonEmpty = displayLines.filter((l) => l.trim() !== "");
    const nextNum = nonEmpty.length + 1;
    onChange([...nonEmpty, `${nextNum}. `].join("\n"));
  };

  const handleChangeLine = (idx, text) => {
    const updated = displayLines.map((l, i) =>
      i === idx ? `${i + 1}. ${text}` : `${i + 1}. ${l.replace(/^\d+\.\s*/, "")}`
    );
    onChange(updated.join("\n"));
  };

  const handleRemoveLine = (idx) => {
    const remaining = displayLines
      .filter((_, i) => i !== idx)
      .map((l, i) => `${i + 1}. ${l.replace(/^\d+\.\s*/, "")}`);
    onChange(remaining.join("\n"));
  };

  return (
    <div
      style={{
        backgroundColor: "#0f172a",
        borderRadius: "10px",
        padding: "14px",
        border: "1px solid #334155",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "12px",
          gap: "10px",
        }}
      >
        <h4
          style={{
            margin: 0,
            fontSize: "13.5px",
            fontWeight: "700",
            color: "#38bdf8",
            textTransform: "uppercase",
            letterSpacing: "0.4px",
          }}
        >
          {title}
        </h4>
        <button
          type="button"
          onClick={handleAddLine}
          style={{
            backgroundColor: "#334155",
            color: "#f8fafc",
            border: "none",
            borderRadius: "6px",
            padding: "6px 12px",
            fontSize: "12px",
            fontWeight: "600",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            cursor: "pointer",
          }}
        >
          <FaPlus size={11} /> Add Line
        </button>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        {displayLines.map((rawLine, idx) => {
          const cleanText = rawLine.replace(/^\d+\.\s*/, "");
          return (
            <div key={idx} style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span style={{ color: "#38bdf8", fontWeight: "700", fontSize: "13px", minWidth: "24px" }}>
                {idx + 1}.
              </span>
              <input
                type="text"
                value={cleanText}
                placeholder={`${placeholderPrefix} ${idx + 1}...`}
                onChange={(e) => handleChangeLine(idx, e.target.value)}
                style={{
                  flex: 1,
                  backgroundColor: "#1e293b",
                  border: "1px solid #334155",
                  borderRadius: "8px",
                  padding: "8px 12px",
                  color: "#ffffff",
                  fontSize: "13px",
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
              {displayLines.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleRemoveLine(idx)}
                  title="Remove line"
                  style={{
                    backgroundColor: "#dc2626",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "6px",
                    padding: "8px 10px",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <FaTrash size={12} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default TermsConditionsEditor;
