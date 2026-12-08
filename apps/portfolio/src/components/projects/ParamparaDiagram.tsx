export function ParamparaDiagram() {
  return (
    <div
      className="flex h-full w-full flex-col justify-between bg-[var(--bg-prussian)] p-5 text-[var(--ink-on-dark)] sm:p-6"
      role="img"
      aria-label="Parampara Descendants Flow generational graph illustration showing root ancestors, partner nodes, and descending branches stored locally in IndexedDB"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-dark)] pb-3 text-xs">
        <span className="font-mono-tech text-[var(--ink-on-dark-muted)]">
          @xyflow/react · Descendants Flow
        </span>
        <span className="font-mono-tech rounded border border-[var(--border-dark)] bg-[var(--bg-prussian-elevated)] px-2.5 py-1 text-[11px] text-[var(--accent-viridian-on-dark)]">
          IndexedDB · Offline-First
        </span>
      </div>

      <svg
        viewBox="0 0 560 280"
        className="my-3 h-auto w-full max-w-full"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M222 64 H338 M280 64 V112 M280 112 H163 V132 M280 112 H393 V132"
          stroke="rgba(244,246,249,0.34)"
          strokeWidth="2"
        />
        <path
          d="M218 154 H230 M224 154 V200 M224 200 H125 V222 M224 200 H245 V222"
          stroke="#4F7DFF"
          strokeWidth="2"
        />
        <path
          d="M393 176 V200 H435 V222"
          stroke="rgba(244,246,249,0.34)"
          strokeWidth="2"
        />

        <rect
          x="112"
          y="42"
          width="110"
          height="44"
          rx="8"
          fill="#122A63"
          stroke="rgba(244,246,249,0.28)"
        />
        <text
          x="167"
          y="62"
          textAnchor="middle"
          fill="#F4F6F9"
          fontSize="11"
          fontWeight="600"
          fontFamily="var(--font-body)"
        >
          Ancestor A
        </text>
        <text
          x="167"
          y="77"
          textAnchor="middle"
          fill="#B8C4DB"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          GEN 01 · ROOT
        </text>

        <rect
          x="338"
          y="42"
          width="110"
          height="44"
          rx="8"
          fill="#122A63"
          stroke="rgba(244,246,249,0.28)"
        />
        <text
          x="393"
          y="62"
          textAnchor="middle"
          fill="#F4F6F9"
          fontSize="11"
          fontWeight="600"
          fontFamily="var(--font-body)"
        >
          Spouse Node
        </text>
        <text
          x="393"
          y="77"
          textAnchor="middle"
          fill="#B8C4DB"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          PARTNER
        </text>

        <rect x="108" y="132" width="110" height="44" rx="8" fill="#1A4BFF" />
        <text
          x="163"
          y="152"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="11"
          fontWeight="700"
          fontFamily="var(--font-body)"
        >
          Generation 02
        </text>
        <text
          x="163"
          y="167"
          textAnchor="middle"
          fill="#DCE6FF"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          LINEAGE NODE
        </text>

        <rect
          x="230"
          y="132"
          width="96"
          height="44"
          rx="8"
          fill="#122A63"
          stroke="#4F7DFF"
        />
        <text
          x="278"
          y="152"
          textAnchor="middle"
          fill="#F4F6F9"
          fontSize="11"
          fontWeight="600"
          fontFamily="var(--font-body)"
        >
          Partner Node
        </text>
        <text
          x="278"
          y="167"
          textAnchor="middle"
          fill="#B8C4DB"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          SPOUSE
        </text>

        <rect
          x="338"
          y="132"
          width="110"
          height="44"
          rx="8"
          fill="#122A63"
          stroke="rgba(244,246,249,0.28)"
        />
        <text
          x="393"
          y="152"
          textAnchor="middle"
          fill="#F4F6F9"
          fontSize="11"
          fontWeight="600"
          fontFamily="var(--font-body)"
        >
          Branch Node
        </text>
        <text
          x="393"
          y="167"
          textAnchor="middle"
          fill="#B8C4DB"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          GEN 02 · BRANCH
        </text>

        <rect
          x="74"
          y="222"
          width="102"
          height="40"
          rx="8"
          fill="#071538"
          stroke="rgba(244,246,249,0.28)"
        />
        <text
          x="125"
          y="246"
          textAnchor="middle"
          fill="#F4F6F9"
          fontSize="11"
          fontWeight="600"
          fontFamily="var(--font-body)"
        >
          Child A
        </text>

        <rect
          x="194"
          y="222"
          width="102"
          height="40"
          rx="8"
          fill="#071538"
          stroke="#3DD6A5"
        />
        <text
          x="245"
          y="246"
          textAnchor="middle"
          fill="#3DD6A5"
          fontSize="11"
          fontWeight="600"
          fontFamily="var(--font-body)"
        >
          Child B
        </text>

        <rect
          x="384"
          y="222"
          width="102"
          height="40"
          rx="8"
          fill="#071538"
          stroke="rgba(244,246,249,0.28)"
        />
        <text
          x="435"
          y="246"
          textAnchor="middle"
          fill="#F4F6F9"
          fontSize="11"
          fontWeight="600"
          fontFamily="var(--font-body)"
        >
          Branch C
        </text>
      </svg>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-dark)] pt-3 text-xs text-[var(--ink-on-dark-muted)]">
        <span>Generic structural topology preview</span>
        <span className="font-mono-tech">Dexie.js · JSON Time-Capsule Export</span>
      </div>
    </div>
  );
}
