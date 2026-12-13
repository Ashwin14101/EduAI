/**
 * OneNotePageList: the notebook's page list down the left side.
 *
 * Each page is one lesson step (or one line of working in maths mode). The selected page has
 * OneNote's purple marker. Clicking a page moves the board to it: pages already written stay on
 * the board, and jumping back simply shows the earlier board in full.
 */

import React from "react";
import { STUDIO } from "@/components/onenote/studioTheme";

export interface OneNotePage {
  title: string;
  note?: string;
}

export interface OneNotePageListProps {
  pages: OneNotePage[];
  selected: number;
  onSelect: (index: number) => void;
  label: string;
  onAddPage?: () => void;
}

const ACCENT = STUDIO.paperAccent;

export function OneNotePageList({ pages, selected, onSelect, label, onAddPage }: OneNotePageListProps) {
  return (
    <nav aria-label={label} style={{ display: "flex", flexDirection: "column", minHeight: 0, height: "100%", background: STUDIO.paperSide }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "6px",
          fontSize: "12px",
          fontWeight: 600,
          color: STUDIO.paperText,
          padding: "10px 12px 8px",
          borderBottom: `1px solid ${STUDIO.paperRule}`,
          textTransform: "uppercase",
          letterSpacing: "0.04em",
        }}
      >
        <span>{label}</span>
        {onAddPage ? (
          <button
            type="button"
            onClick={onAddPage}
            aria-label="Add page"
            title="Add a new OneNote page"
            style={{
              background: STUDIO.paperAccentSoft,
              color: ACCENT,
              border: `1px solid ${ACCENT}`,
              borderRadius: "4px",
              padding: "2px 8px",
              fontSize: "11px",
              fontWeight: 600,
              cursor: "pointer",
              textTransform: "none",
            }}
          >
            + Page
          </button>
        ) : null}
      </div>
      <ol style={{ listStyle: "none", margin: 0, padding: "6px 0", overflowY: "auto", flex: 1 }}>
        {pages.map((page, i) => {
          const active = i === selected;
          return (
            <li key={`${i}-${page.title}`}>
              <button
                type="button"
                aria-current={active ? "step" : undefined}
                onClick={() => onSelect(i)}
                style={{
                  width: "100%",
                  display: "flex",
                  gap: "8px",
                  alignItems: "flex-start",
                  textAlign: "left",
                  padding: "7px 10px 7px 12px",
                  border: "none",
                  borderLeft: active ? `3px solid ${ACCENT}` : "3px solid transparent",
                  background: active ? STUDIO.paper : "transparent",
                  cursor: "pointer",
                  color: STUDIO.paperText,
                  fontSize: "13px",
                  lineHeight: 1.3,
                }}
              >
                <span style={{ minWidth: "22px", color: active ? ACCENT : STUDIO.paperMuted, fontWeight: 600 }}>{i + 1}</span>
                <span style={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 }}>
                  <span style={{ fontWeight: active ? 600 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {page.title || `Page ${i + 1}`}
                  </span>
                  {page.note ? <span style={{ fontSize: "11px", color: STUDIO.paperMuted }}>{page.note}</span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
