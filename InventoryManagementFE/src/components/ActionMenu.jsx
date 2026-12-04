import React from "react";

export const ActionGroup = ({ children, align = "left", style }) => (
  <div
    className="pq-actions-group"
    style={{
      justifyContent: align === "right" ? "flex-end" : align === "center" ? "center" : "flex-start",
      ...style,
    }}
  >
    {children}
  </div>
);

export const ActionBtn = ({
  onClick,
  title,
  variant = "default",
  disabled = false,
  children,
  style,
  type = "button",
}) => (
  <button
    type={type}
    className="pq-action-btn"
    data-variant={variant}
    onClick={onClick}
    title={title}
    aria-label={title}
    disabled={disabled}
    style={style}
  >
    {children}
  </button>
);
