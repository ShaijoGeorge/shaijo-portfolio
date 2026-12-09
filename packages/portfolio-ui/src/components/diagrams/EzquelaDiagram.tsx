export function EzquelaDiagram() {
  return (
    <div
      className="flex h-full w-full flex-col justify-between bg-[var(--bg-prussian)] p-5 text-[var(--ink-on-dark)] sm:p-6"
      role="img"
      aria-label="Ezquela face recognition attendance architecture diagram showing webcam Haar Cascade detection, LBPH recognition, timetable session validation, MySQL connection pooling, and three role portals"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-dark)] pb-3 text-xs">
        <span className="font-mono-tech text-[var(--ink-on-dark-muted)]">
          OpenCV LBPH · Flask · MySQL PooledDB
        </span>
        <span className="font-mono-tech rounded border border-[var(--border-dark)] bg-[var(--bg-prussian-elevated)] px-2.5 py-1 text-[11px] text-[var(--accent-viridian-on-dark)]">
          Docker Compose
        </span>
      </div>

      <svg
        viewBox="0 0 560 280"
        className="my-3 h-auto w-full max-w-full"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M174 68 H212 M348 68 H386 M473 96 V126 M473 126 H280 V142 M280 188 V206 M280 206 H96 V222 M280 206 V222 M280 206 H464 V222"
          stroke="rgba(244,246,249,0.34)"
          strokeWidth="2"
        />

        <rect
          x="20"
          y="40"
          width="154"
          height="56"
          rx="8"
          fill="#122A63"
          stroke="rgba(244,246,249,0.28)"
        />
        <text
          x="97"
          y="64"
          textAnchor="middle"
          fill="#F4F6F9"
          fontSize="11"
          fontWeight="600"
          fontFamily="var(--font-body)"
        >
          Webcam Stream
        </text>
        <text
          x="97"
          y="81"
          textAnchor="middle"
          fill="#B8C4DB"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          Haar Cascade Crop
        </text>

        <rect x="212" y="40" width="136" height="56" rx="8" fill="#1A4BFF" />
        <text
          x="280"
          y="64"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="11"
          fontWeight="700"
          fontFamily="var(--font-body)"
        >
          LBPH Recognizer
        </text>
        <text
          x="280"
          y="81"
          textAnchor="middle"
          fill="#DCE6FF"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          Auto-Retraining
        </text>

        <rect
          x="386"
          y="40"
          width="154"
          height="56"
          rx="8"
          fill="#122A63"
          stroke="#3DD6A5"
        />
        <text
          x="463"
          y="64"
          textAnchor="middle"
          fill="#3DD6A5"
          fontSize="11"
          fontWeight="600"
          fontFamily="var(--font-body)"
        >
          Session Validator
        </text>
        <text
          x="463"
          y="81"
          textAnchor="middle"
          fill="#B8C4DB"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          1-Hr Deduplication
        </text>

        <rect
          x="175"
          y="142"
          width="210"
          height="46"
          rx="8"
          fill="#071538"
          stroke="#4F7DFF"
        />
        <text
          x="280"
          y="162"
          textAnchor="middle"
          fill="#F4F6F9"
          fontSize="11"
          fontWeight="600"
          fontFamily="var(--font-body)"
        >
          MySQL (DBUtils PooledDB)
        </text>
        <text
          x="280"
          y="177"
          textAnchor="middle"
          fill="#B8C4DB"
          fontSize="9.5"
          fontFamily="var(--font-mono)"
        >
          Live AJAX Roster &amp; Alerts
        </text>

        <rect
          x="34"
          y="222"
          width="124"
          height="40"
          rx="8"
          fill="#071538"
          stroke="rgba(244,246,249,0.28)"
        />
        <text
          x="96"
          y="246"
          textAnchor="middle"
          fill="#F4F6F9"
          fontSize="11"
          fontWeight="600"
          fontFamily="var(--font-body)"
        >
          Admin Portal
        </text>

        <rect
          x="218"
          y="222"
          width="124"
          height="40"
          rx="8"
          fill="#071538"
          stroke="rgba(244,246,249,0.28)"
        />
        <text
          x="280"
          y="246"
          textAnchor="middle"
          fill="#F4F6F9"
          fontSize="11"
          fontWeight="600"
          fontFamily="var(--font-body)"
        >
          Teacher Portal
        </text>

        <rect
          x="402"
          y="222"
          width="124"
          height="40"
          rx="8"
          fill="#071538"
          stroke="rgba(244,246,249,0.28)"
        />
        <text
          x="464"
          y="246"
          textAnchor="middle"
          fill="#F4F6F9"
          fontSize="11"
          fontWeight="600"
          fontFamily="var(--font-body)"
        >
          Student Portal
        </text>
      </svg>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-dark)] pt-3 text-xs text-[var(--ink-on-dark-muted)]">
        <span>Timetable validation &amp; leave workflows</span>
        <span className="font-mono-tech">3 Role-Based Portals</span>
      </div>
    </div>
  );
}
