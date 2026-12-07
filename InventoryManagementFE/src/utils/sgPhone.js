import React from "react";

/**
 * Extract up to 8 local Singapore phone digits from any string (e.g. "+65 9860 4001" -> "98604001").
 */
export const extractSgDigits = (val) => {
  const str = String(val || "").trim();
  const strippedPrefix = str.replace(/^\+?65[\s-]*/, "");
  const digits = strippedPrefix.replace(/\D/g, "");
  return digits.slice(0, 8);
};

/**
 * Format stored Singapore phone number cleanly as "+65 XXXXXXXX" when digits exist.
 */
export const formatSgPhone = (val) => {
  const digits = extractSgDigits(val);
  return digits ? `+65 ${digits}` : "";
};

/**
 * Validate Singapore 8-digit phone number.
 */
export const isValidSgPhone = (val, { required = false } = {}) => {
  const digits = extractSgDigits(val);
  if (!digits) return !required;
  return digits.length === 8;
};

/**
 * Reusable Singapore (+65) 8-digit phone input with fixed non-editable +65 country code prefix.
 */
export const SgPhoneInput = ({
  value,
  onChange,
  name,
  placeholder = "8 digits (e.g. 98604001)",
  required = false,
  disabled = false,
  style = {},
  inputStyle = {},
  light = false,
}) => {
  const digits = extractSgDigits(value);

  const wrapperStyle = {
    display: "flex",
    alignItems: "center",
    width: "100%",
    backgroundColor: light ? "#ffffff" : "#0f172a",
    border: light ? "1px solid #cbd5e1" : "1px solid #334155",
    borderRadius: "8px",
    overflow: "hidden",
    boxSizing: "border-box",
    ...style,
  };

  const prefixStyle = {
    padding: "9px 10px",
    fontSize: "13px",
    fontWeight: "700",
    color: light ? "#0f172a" : "#38bdf8",
    backgroundColor: light ? "#f1f5f9" : "#111827",
    borderRight: light ? "1px solid #cbd5e1" : "1px solid #334155",
    userSelect: "none",
    flexShrink: 0,
    lineHeight: 1.2,
  };

  const fieldStyle = {
    flex: 1,
    width: "100%",
    minWidth: 0,
    border: "none",
    outline: "none",
    backgroundColor: "transparent",
    color: light ? "#0f172a" : "#ffffff",
    padding: "9px 12px",
    fontSize: "13px",
    boxSizing: "border-box",
    ...inputStyle,
  };

  return (
    <div style={wrapperStyle}>
      <span style={prefixStyle}>+65</span>
      <input
        type="tel"
        name={name}
        value={digits}
        maxLength={8}
        required={required}
        disabled={disabled}
        placeholder={placeholder}
        style={fieldStyle}
        onChange={(e) => {
          const clean = extractSgDigits(e.target.value);
          onChange(clean ? `+65 ${clean}` : "");
        }}
      />
    </div>
  );
};
