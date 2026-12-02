/**
 * OneNoteRibbon: the toolbar above the board, with OneNote's tabs (Home, Insert, Draw, View).
 *
 * Pen and text controls apply to the selected ink if something is selected, and otherwise set the
 * style of new ink. The active tool, colour and size are highlighted. Each tab shows its own groups.
 */

import React, { useState } from "react";
import {
  Bold,
  Circle,
  Eraser,
  Highlighter,
  Maximize2,
  Minus,
  MousePointer2,
  PanelLeft,
  PenTool,
  Plus,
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
import {
  HIGHLIGHT_COLOR,
  INK_COLORS,
  InkAction,
  InkState,
  InkTool,
  PEN_WIDTHS,
  TEXT_SIZE_MAX,
  TEXT_SIZE_MIN,
  TEXT_SIZE_STEP,
} from "@/components/onenote/inkStore";

export const ZOOM_MIN = 60;
export const ZOOM_MAX = 160;
export const ZOOM_STEP = 10;

type RibbonTab = "home" | "insert" | "draw" | "view";

const TABS: { id: RibbonTab; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "insert", label: "Insert" },
  { id: "draw", label: "Draw" },
  { id: "view", label: "View" },
];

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

const ACCENT = "#7719aa";
const CHROME = "#f3f2f1";
const BORDER = "#d2d0ce";

const groupStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "stretch",
  gap: "4px",
  padding: "6px 10px 4px",
  borderRight: `1px solid ${BORDER}`,
};

const rowStyle: React.CSSProperties = { display: "flex", alignItems: "center", gap: "4px" };

const captionStyle: React.CSSProperties = {
  fontSize: "11px",
  color: "#605e5c",
  textAlign: "center",
  lineHeight: 1,
  paddingTop: "2px",
};

function iconButton(active: boolean, disabled = false): React.CSSProperties {
  return {
    width: "32px",
    height: "32px",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "4px",
    border: active ? `1px solid ${ACCENT}` : "1px solid transparent",
    background: active ? "#ead7f5" : "transparent",
    color: disabled ? "#a19f9d" : active ? ACCENT : "#323130",
    cursor: disabled ? "default" : "pointer",
    padding: 0,
  };
}

function Group({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <div style={groupStyle}>
      <div style={rowStyle}>{children}</div>
      <div style={captionStyle}>{caption}</div>
    </div>
  );
}

export function OneNoteRibbon({
  ink,
  dispatch,
  page,
  zoom,
  onZoom,
  showPages,
  onTogglePages,
  canUndo,
  canRedo,
  pageInkCount,
}: OneNoteRibbonProps) {
  const [tab, setTab] = useState<RibbonTab>("home");
  const hasSelection = ink.selectedId !== null;

  const toolButton = (value: InkTool, label: string, icon: React.ReactNode) => (
    <button
      key={value}
      type="button"
      aria-label={label}
      aria-pressed={ink.tool === value}
      title={label}
      onClick={() => dispatch({ type: "setTool", tool: value })}
      style={iconButton(ink.tool === value)}
    >
      {icon}
    </button>
  );

  const swatch = (color: string, name: string, selected: boolean, onPick: () => void) => (
    <button
      key={`${name}-${color}`}
      type="button"
      aria-label={`${name} ink`}
      aria-pressed={selected}
      title={`${name} ink`}
      onClick={onPick}
      style={{
        width: "18px",
        height: "18px",
        borderRadius: "50%",
        border: selected ? `2px solid ${ACCENT}` : `1px solid ${BORDER}`,
        background: color,
        padding: 0,
        cursor: "pointer",
        boxShadow: selected ? "0 0 0 2px #fff inset" : "none",
      }}
    />
  );

  const textSizeButtons = (
    <div style={rowStyle}>
      <button
        type="button"
        aria-label="Smaller text"
        title="Smaller text"
        disabled={ink.textSize <= TEXT_SIZE_MIN}
        onClick={() => dispatch({ type: "setTextSize", size: ink.textSize - TEXT_SIZE_STEP })}
        style={iconButton(false, ink.textSize <= TEXT_SIZE_MIN)}
      >
        <Minus size={14} />
      </button>
      <span aria-label="Text size" style={{ minWidth: "34px", textAlign: "center", fontSize: "13px", color: "#323130" }}>
        {ink.textSize}
      </span>
      <button
        type="button"
        aria-label="Larger text"
        title="Larger text"
        disabled={ink.textSize >= TEXT_SIZE_MAX}
        onClick={() => dispatch({ type: "setTextSize", size: ink.textSize + TEXT_SIZE_STEP })}
        style={iconButton(false, ink.textSize >= TEXT_SIZE_MAX)}
      >
        <Plus size={14} />
      </button>
      <button type="button" aria-label="Bold" aria-pressed={ink.textBold} title="Bold" onClick={() => dispatch({ type: "toggleBold" })} style={iconButton(ink.textBold)}>
        <Bold size={15} />
      </button>
    </div>
  );

  const penSwatches = (
    <div style={rowStyle}>
      {INK_COLORS.map((c) =>
        swatch(c.value, c.name, ink.penColor === c.value && ink.tool === "pen", () => dispatch({ type: "setPenColor", color: c.value }))
      )}
      {swatch(HIGHLIGHT_COLOR, "Highlighter yellow", ink.tool === "highlighter", () => dispatch({ type: "setTool", tool: "highlighter" }))}
    </div>
  );

  const penWidthButtons = (
    <div style={rowStyle}>
      {PEN_WIDTHS.map((w) => (
        <button
          key={w}
          type="button"
          aria-label={`Pen thickness ${w}`}
          aria-pressed={ink.penWidth === w}
          title={`Thickness ${w}`}
          onClick={() => dispatch({ type: "setPenWidth", width: w })}
          style={{ ...iconButton(ink.penWidth === w), width: "32px" }}
        >
          <span style={{ display: "block", width: "18px", height: `${w}px`, background: "currentColor", borderRadius: "2px" }} />
        </button>
      ))}
    </div>
  );

  const textColorSwatches = (
    <div style={rowStyle}>
      {INK_COLORS.map((c) => swatch(c.value, `Text ${c.name.toLowerCase()}`, ink.textColor === c.value, () => dispatch({ type: "setTextColor", color: c.value })))}
    </div>
  );

  const zoomControls = (
    <div style={rowStyle}>
      <button type="button" aria-label="Zoom out" title="Zoom out" disabled={zoom <= ZOOM_MIN} onClick={() => onZoom(zoom - ZOOM_STEP)} style={iconButton(false, zoom <= ZOOM_MIN)}>
        <ZoomOut size={16} />
      </button>
      <button
        type="button"
        aria-label="Reset zoom to 100 percent"
        title="Fit to width (100%)"
        onClick={() => onZoom(100)}
        style={{ ...iconButton(zoom === 100), width: "auto", padding: "0 8px", fontSize: "13px" }}
      >
        {zoom}%
      </button>
      <button type="button" aria-label="Zoom in" title="Zoom in" disabled={zoom >= ZOOM_MAX} onClick={() => onZoom(zoom + ZOOM_STEP)} style={iconButton(false, zoom >= ZOOM_MAX)}>
        <ZoomIn size={16} />
      </button>
      <button type="button" aria-label="Fit to width" title="Fit to width" onClick={() => onZoom(100)} style={iconButton(false)}>
        <Maximize2 size={15} />
      </button>
    </div>
  );

  let content: React.ReactNode;
  if (tab === "home") {
    content = (
      <>
        <Group caption="Select">
          {toolButton("select", "Select and move ink", <MousePointer2 size={16} />)}
        </Group>
        <Group caption="Text">
          {textSizeButtons}
          {textColorSwatches}
        </Group>
        <Group caption="Edit">
          <div style={rowStyle}>
            <button type="button" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={() => dispatch({ type: "undo" })} style={iconButton(false, !canUndo)}>
              <Undo2 size={16} />
            </button>
            <button type="button" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={() => dispatch({ type: "redo" })} style={iconButton(false, !canRedo)}>
              <Redo2 size={16} />
            </button>
            <button
              type="button"
              aria-label="Delete selected ink"
              title="Delete the selected ink (Delete key)"
              disabled={!hasSelection}
              onClick={() => dispatch({ type: "deleteSelected" })}
              style={iconButton(false, !hasSelection)}
            >
              <Trash2 size={16} />
            </button>
            <button
              type="button"
              aria-label="Clear this page's ink"
              title="Clear all the ink on this page (undoable)"
              disabled={pageInkCount === 0}
              onClick={() => dispatch({ type: "clearPage", page })}
              style={iconButton(false, pageInkCount === 0)}
            >
              <XCircle size={16} />
            </button>
          </div>
        </Group>
      </>
    );
  } else if (tab === "insert") {
    content = (
      <>
        <Group caption="Text & Math">
          <div style={rowStyle}>
            {toolButton("text", "Text box", <Type size={16} />)}
            {toolButton("math", "Math formula (LaTeX)", <Sigma size={16} />)}
          </div>
        </Group>
        <Group caption="Shapes">
          <div style={rowStyle}>
            {toolButton("line", "Line", <Slash size={16} />)}
            {toolButton("rect", "Rectangle", <Square size={16} />)}
            {toolButton("ellipse", "Ellipse", <Circle size={16} />)}
          </div>
        </Group>
      </>
    );
  } else if (tab === "draw") {
    content = (
      <>
        <Group caption="Tools">
          <div style={rowStyle}>
            {toolButton("pen", "Pen", <PenTool size={16} />)}
            {toolButton("highlighter", "Highlighter", <Highlighter size={16} />)}
            {toolButton("eraser", "Eraser", <Eraser size={16} />)}
          </div>
        </Group>
        <Group caption="Pen">
          {penSwatches}
          {penWidthButtons}
        </Group>
      </>
    );
  } else {
    content = (
      <>
        <Group caption="Zoom">{zoomControls}</Group>
        <Group caption="Pages">
          <button type="button" aria-label="Show page list" aria-pressed={showPages} title="Show or hide the page list" onClick={onTogglePages} style={iconButton(showPages)}>
            <PanelLeft size={16} />
          </button>
        </Group>
      </>
    );
  }

  return (
    <div style={{ background: CHROME, borderBottom: `1px solid ${BORDER}` }} role="toolbar" aria-label="Board tools">
      <div role="tablist" aria-label="Ribbon tabs" style={{ display: "flex", alignItems: "flex-end", gap: "18px", padding: "4px 12px 0" }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            style={{
              fontSize: "13px",
              fontWeight: 600,
              color: tab === t.id ? ACCENT : "#323130",
              background: "transparent",
              border: "none",
              borderBottom: tab === t.id ? `2px solid ${ACCENT}` : "2px solid transparent",
              padding: "4px 2px 6px",
              cursor: "pointer",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" style={{ display: "flex", alignItems: "stretch", flexWrap: "wrap", borderTop: `1px solid ${BORDER}`, background: "#faf9f8" }}>
        {content}
      </div>
    </div>
  );
}
