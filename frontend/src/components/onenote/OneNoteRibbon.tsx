/**
 * OneNoteRibbon: one simple toolbar above the board.
 *
 * Everything is in one row, in the order a student uses it: choose a tool, pick a colour and size,
 * then edit and change the view. Each tool has a short label under its icon. The current tool,
 * colour and size are highlighted. Colour and size apply to the selected ink, or to new ink if
 * nothing is selected. Pen and text share one colour and one size control.
 */

import React from "react";
import {
  Bold,
  Circle,
  Eraser,
  Highlighter,
  MousePointer2,
  PanelLeft,
  PenTool,
  Redo2,
  Sigma,
  Slash,
  Square,
  Trash2,
  Type,
  Undo2,
  XCircle,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { INK_COLORS, InkAction, InkState, InkTool, SizeLevel } from "@/components/onenote/inkStore";
import { STUDIO } from "@/components/onenote/studioTheme";

export const ZOOM_MIN = 60;
export const ZOOM_MAX = 160;
export const ZOOM_STEP = 10;

export interface OneNoteRibbonProps {
  ink: InkState;
  dispatch: React.Dispatch<InkAction>;
  page: number;
  zoom: number;
  onZoom: (zoom: number) => void;
  showPages: boolean;
  onTogglePages: () => void;
  canUndo: boolean;
  canRedo: boolean;
  pageInkCount: number;
}

/** The size level that matches the current pen thickness. */
function currentSizeLevel(width: number): SizeLevel {
  if (width <= 2) return 0;
  if (width <= 4) return 1;
  return 2;
}

export function OneNoteRibbon({ ink, dispatch, page, zoom, onZoom, showPages, onTogglePages, canUndo, canRedo, pageInkCount }: OneNoteRibbonProps) {
  const hasSelection = ink.selectedId !== null;
  const sizeLevel = currentSizeLevel(ink.penWidth);

  const tool = (value: InkTool, label: string, text: string, icon: React.ReactNode) => {
    const active = ink.tool === value;
    return (
      <button
        key={value}
        type="button"
        aria-label={label}
        aria-pressed={active}
        title={label}
        onClick={() => dispatch({ type: "setTool", tool: value })}
        style={toolStyle(active)}
      >
        {icon}
        <span style={labelStyle}>{text}</span>
      </button>
    );
  };

  const action = (label: string, text: string, icon: React.ReactNode, onClick: () => void, disabled = false) => (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} style={toolStyle(false, disabled)}>
      {icon}
      <span style={labelStyle}>{text}</span>
    </button>
  );

  return (
    <div
      role="toolbar"
      aria-label="Board tools"
      style={{ display: "flex", flexWrap: "wrap", alignItems: "stretch", background: STUDIO.chrome, borderBottom: `1px solid ${STUDIO.chromeBorder}` }}
    >
      {/* 1. Tools */}
      <div style={groupStyle}>
        {tool("select", "Select and move ink", "Select", <MousePointer2 size={18} />)}
        {tool("pen", "Pen", "Pen", <PenTool size={18} />)}
        {tool("highlighter", "Highlighter", "Highlight", <Highlighter size={18} />)}
        {tool("eraser", "Eraser", "Eraser", <Eraser size={18} />)}
        {tool("text", "Text box", "Text", <Type size={18} />)}
        {tool("math", "Math formula (LaTeX)", "Formula", <Sigma size={18} />)}
        {tool("line", "Line", "Line", <Slash size={18} />)}
        {tool("rect", "Rectangle", "Box", <Square size={18} />)}
        {tool("ellipse", "Ellipse", "Circle", <Circle size={18} />)}
      </div>

      {/* 2. Colour and size */}
      <div style={groupStyle}>
        <div style={{ display: "flex", gap: "6px", alignItems: "center", padding: "0 4px" }}>
          {INK_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              aria-label={`${c.name} ink`}
              aria-pressed={ink.penColor === c.value}
              title={`${c.name} ink`}
              onClick={() => dispatch({ type: "setColor", color: c.value })}
              style={{
                width: "22px",
                height: "22px",
                borderRadius: "50%",
                border: ink.penColor === c.value ? `2px solid ${STUDIO.accentBright}` : `1px solid ${STUDIO.chromeBorder}`,
                background: c.value,
                padding: 0,
                cursor: "pointer",
                boxShadow: ink.penColor === c.value ? `0 0 0 2px ${STUDIO.chrome} inset` : "none",
              }}
            />
          ))}
        </div>
        <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
          {(["S", "M", "L"] as const).map((name, level) => (
            <button
              key={name}
              type="button"
              aria-label={["Small", "Medium", "Large"][level]}
              aria-pressed={sizeLevel === level}
              title={["Small", "Medium", "Large"][level]}
              onClick={() => dispatch({ type: "setSize", level: level as SizeLevel })}
              style={{ ...toolStyle(sizeLevel === level), minWidth: "34px", height: "36px", fontWeight: 700 }}
            >
              {name}
            </button>
          ))}
          <button type="button" aria-label="Bold" aria-pressed={ink.textBold} title="Bold text" onClick={() => dispatch({ type: "toggleBold" })} style={toolStyle(ink.textBold)}>
            <Bold size={16} />
          </button>
        </div>
      </div>

      {/* 3. Edit */}
      <div style={groupStyle}>
        {action("Undo", "Undo", <Undo2 size={18} />, () => dispatch({ type: "undo" }), !canUndo)}
        {action("Redo", "Redo", <Redo2 size={18} />, () => dispatch({ type: "redo" }), !canRedo)}
        {action("Delete selected ink", "Delete", <Trash2 size={18} />, () => dispatch({ type: "deleteSelected" }), !hasSelection)}
        {action("Clear this page's ink", "Clear page", <XCircle size={18} />, () => dispatch({ type: "clearPage", page }), pageInkCount === 0)}
      </div>

      {/* 4. View */}
      <div style={{ ...groupStyle, borderRight: "none", marginLeft: "auto" }}>
        {action("Zoom out", "Smaller", <ZoomOut size={18} />, () => onZoom(zoom - ZOOM_STEP), zoom <= ZOOM_MIN)}
        <button
          type="button"
          aria-label="Reset zoom to 100 percent"
          title="Reset zoom to 100%"
          onClick={() => onZoom(100)}
          style={{ ...toolStyle(zoom === 100), minWidth: "56px", height: "52px", fontSize: "13px", fontWeight: 600 }}
        >
          {zoom}%
        </button>
        {action("Zoom in", "Bigger", <ZoomIn size={18} />, () => onZoom(zoom + ZOOM_STEP), zoom >= ZOOM_MAX)}
        <button type="button" aria-label="Show page list" aria-pressed={showPages} title="Show or hide the page list" onClick={onTogglePages} style={toolStyle(showPages)}>
          <PanelLeft size={18} />
          <span style={labelStyle}>Pages</span>
        </button>
      </div>
    </div>
  );
}

const groupStyle: React.CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "4px",
  padding: "6px 10px",
  borderRight: `1px solid ${STUDIO.chromeBorder}`,
};

const labelStyle: React.CSSProperties = { fontSize: "11px", lineHeight: 1, marginTop: "3px", whiteSpace: "nowrap" };

function toolStyle(active: boolean, disabled = false): React.CSSProperties {
  return {
    minWidth: "52px",
    height: "52px",
    display: "inline-flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    padding: "4px 6px",
    borderRadius: "8px",
    border: active ? `1px solid ${STUDIO.accent}` : "1px solid transparent",
    background: active ? STUDIO.accentSoft : "transparent",
    color: disabled ? STUDIO.textDisabled : active ? STUDIO.accentBright : STUDIO.text,
    cursor: disabled ? "default" : "pointer",
    fontFamily: "var(--font-sans)",
  };
}
