"use client";

import { useState } from "react";

// --- Tooltip Helper ---
interface TooltipProps {
  x: number;
  y: number;
  content: string;
}

function ChartTooltip({ x, y, content }: TooltipProps) {
  return (
    <g transform={`translate(${x}, ${y - 35})`} className="pointer-events-none transition-all duration-200">
      <rect
        x="-60"
        y="-10"
        width="120"
        height="26"
        rx="6"
        fill="#1e293b"
        className="shadow-lg"
      />
      <text
        x="0"
        y="7"
        fill="#ffffff"
        fontSize="10px"
        fontWeight="bold"
        textAnchor="middle"
      >
        {content}
      </text>
      <polygon points="0,16 -4,11 4,11" fill="#1e293b" />
    </g>
  );
}

// ==========================================
// 1. LINE CHART COMPONENT
// ==========================================
interface DataPoint {
  label: string;
  value: number;
}

interface ChartProps {
  data: DataPoint[];
  width?: number;
  height?: number;
}

export function SVGLineChart({ data, width = 500, height = 220 }: ChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });

  if (!data || data.length === 0) {
    return <div className="flex items-center justify-center h-full text-slate-400 text-sm">No data available</div>;
  }

  const padding = { top: 20, right: 30, bottom: 30, left: 40 };
  const maxVal = Math.max(5, ...data.map((d) => d.value)) * 1.15;

  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  // Convert points to coordinates
  const points = data.map((d, index) => {
    const x = padding.left + (index / (data.length - 1 || 1)) * chartWidth;
    const y = padding.top + chartHeight - (d.value / maxVal) * chartHeight;
    return { x, y, label: d.label, value: d.value };
  });

  // Construct Line Path
  let linePath = "";
  let areaPath = "";
  if (points.length > 0) {
    linePath = `M ${points[0].x} ${points[0].y} ` + points.slice(1).map((p) => `L ${p.x} ${p.y}`).join(" ");
    areaPath = `${linePath} L ${points[points.length - 1].x} ${padding.top + chartHeight} L ${points[0].x} ${padding.top + chartHeight} Z`;
  }

  const handleMouseMove = (index: number, e: React.MouseEvent<SVGCircleElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const svgEl = e.currentTarget.ownerSVGElement;
    if (svgEl) {
      const svgRect = svgEl.getBoundingClientRect();
      const pt = points[index];
      setTooltipPos({ x: pt.x, y: pt.y });
      setHoveredIndex(index);
    }
  };

  return (
    <svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none">
      <defs>
        <linearGradient id="lineGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4f46e5" stopOpacity="0.25" />
          <stop offset="100%" stopColor="#4f46e5" stopOpacity="0.0" />
        </linearGradient>
      </defs>

      {/* Grid Lines */}
      {[0, 0.25, 0.5, 0.75, 1].map((pct, idx) => {
        const y = padding.top + chartHeight * pct;
        const label = Math.round(maxVal * (1 - pct));
        return (
          <g key={idx} className="opacity-40">
            <line
              x1={padding.left}
              y1={y}
              x2={width - padding.right}
              y2={y}
              stroke="#e2e8f0"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
            <text x={padding.left - 8} y={y + 4} fill="#64748b" fontSize="9px" textAnchor="end">
              {label}
            </text>
          </g>
        );
      })}

      {/* Area Gradient */}
      {areaPath && <path d={areaPath} fill="url(#lineGrad)" className="transition-all duration-300" />}

      {/* Line Path */}
      {linePath && (
        <path
          d={linePath}
          fill="none"
          stroke="#4f46e5"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="transition-all duration-300"
        />
      )}

      {/* X Axis Labels */}
      {points.map((p, idx) => (
        <text
          key={idx}
          x={p.x}
          y={height - 8}
          fill="#64748b"
          fontSize="9px"
          textAnchor="middle"
          className="opacity-90"
        >
          {p.label}
        </text>
      ))}

      {/* Interactive Hover Circles */}
      {points.map((p, idx) => (
        <g key={idx}>
          <circle
            cx={p.x}
            cy={p.y}
            r="4"
            fill="#ffffff"
            stroke="#4f46e5"
            strokeWidth="2"
            className="transition-all duration-150 cursor-pointer hover:r-6"
            onMouseEnter={(e) => handleMouseMove(idx, e)}
            onMouseLeave={() => setHoveredIndex(null)}
          />
          {/* Transparent larger trigger overlay */}
          <circle
            cx={p.x}
            cy={p.y}
            r="12"
            fill="transparent"
            className="cursor-pointer"
            onMouseEnter={(e) => handleMouseMove(idx, e)}
            onMouseLeave={() => setHoveredIndex(null)}
          />
        </g>
      ))}

      {/* Render Tooltip */}
      {hoveredIndex !== null && (
        <ChartTooltip
          x={tooltipPos.x}
          y={tooltipPos.y}
          content={`${data[hoveredIndex].label}: ${data[hoveredIndex].value}`}
        />
      )}
    </svg>
  );
}

// ==========================================
// 2. BAR CHART COMPONENT
// ==========================================
export function SVGBarChart({ data, width = 500, height = 220 }: ChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });

  if (!data || data.length === 0) {
    return <div className="flex items-center justify-center h-full text-slate-400 text-sm">No data available</div>;
  }

  const padding = { top: 20, right: 20, bottom: 30, left: 40 };
  const maxVal = Math.max(5, ...data.map((d) => d.value)) * 1.15;

  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  const barWidth = (chartWidth / data.length) * 0.6;
  const gap = (chartWidth / data.length) * 0.4;

  const bars = data.map((d, index) => {
    const x = padding.left + index * (barWidth + gap) + gap / 2;
    const barHeight = (d.value / maxVal) * chartHeight;
    const y = padding.top + chartHeight - barHeight;
    return { x, y, w: barWidth, h: barHeight, value: d.value, label: d.label };
  });

  const handleMouseEnter = (index: number, e: React.MouseEvent<SVGRectElement>) => {
    const bar = bars[index];
    setTooltipPos({ x: bar.x + bar.w / 2, y: bar.y });
    setHoveredIndex(index);
  };

  return (
    <svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} className="overflow-visible select-none">
      <defs>
        <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#4f46e5" />
        </linearGradient>
      </defs>

      {/* Grid Lines */}
      {[0, 0.25, 0.5, 0.75, 1].map((pct, idx) => {
        const y = padding.top + chartHeight * pct;
        const label = Math.round(maxVal * (1 - pct));
        return (
          <g key={idx} className="opacity-40">
            <line
              x1={padding.left}
              y1={y}
              x2={width - padding.right}
              y2={y}
              stroke="#e2e8f0"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
            <text x={padding.left - 8} y={y + 4} fill="#64748b" fontSize="9px" textAnchor="end">
              {label}
            </text>
          </g>
        );
      })}

      {/* Bars */}
      {bars.map((b, idx) => (
        <rect
          key={idx}
          x={b.x}
          y={b.y}
          width={b.w}
          height={Math.max(2, b.h)}
          rx="4"
          fill="url(#barGrad)"
          className="transition-all duration-300 cursor-pointer hover:opacity-90"
          onMouseEnter={(e) => handleMouseEnter(idx, e)}
          onMouseLeave={() => setHoveredIndex(null)}
        />
      ))}

      {/* X Axis labels */}
      {bars.map((b, idx) => (
        <text
          key={idx}
          x={b.x + b.w / 2}
          y={height - 8}
          fill="#64748b"
          fontSize="9px"
          textAnchor="middle"
          className="opacity-90"
        >
          {b.label}
        </text>
      ))}

      {/* Tooltip */}
      {hoveredIndex !== null && (
        <ChartTooltip
          x={tooltipPos.x}
          y={tooltipPos.y}
          content={`${data[hoveredIndex].label}: ${data[hoveredIndex].value}`}
        />
      )}
    </svg>
  );
}

// ==========================================
// 3. DONUT (PIE) CHART COMPONENT
// ==========================================
export function SVGPieChart({ data }: { data: DataPoint[] }) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const total = data.reduce((acc, curr) => acc + curr.value, 0);
  if (total === 0) {
    return <div className="flex items-center justify-center h-full text-slate-400 text-sm">No data available</div>;
  }

  const colors = ["#4f46e5", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899"];

  let accumulatedPercent = 0;
  const slices = data.map((d, index) => {
    const percent = (d.value / total) * 100;
    const offset = 100 - accumulatedPercent + 25; // 25 to offset starting from top
    accumulatedPercent += percent;
    return {
      label: d.label,
      value: d.value,
      percent,
      offset,
      color: colors[index % colors.length]
    };
  });

  return (
    <div className="flex flex-col sm:flex-row items-center justify-around gap-4 h-full w-full p-2">
      {/* Donut Circle SVG */}
      <div className="relative w-36 h-36 shrink-0">
        <svg viewBox="0 0 42 42" className="w-full h-full transform -rotate-90 overflow-visible select-none">
          <circle cx="21" cy="21" r="15.915" fill="transparent" stroke="#f1f5f9" strokeWidth="4.5" />
          {slices.map((slice, idx) => (
            <circle
              key={idx}
              cx="21"
              cy="21"
              r="15.915"
              fill="transparent"
              stroke={slice.color}
              strokeWidth={hoveredIndex === idx ? "6" : "4.5"}
              strokeDasharray={`${slice.percent} ${100 - slice.percent}`}
              strokeDashoffset={slice.offset}
              className="transition-all duration-200 cursor-pointer"
              onMouseEnter={() => setHoveredIndex(idx)}
              onMouseLeave={() => setHoveredIndex(null)}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-lg font-bold text-slate-800">
            {hoveredIndex !== null ? slices[hoveredIndex].value : total}
          </span>
          <span className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider">
            {hoveredIndex !== null ? slices[hoveredIndex].label : "Total"}
          </span>
        </div>
      </div>

      {/* Legends list */}
      <div className="flex flex-col gap-2.5 max-w-[200px] w-full pr-2">
        {slices.map((slice, idx) => (
          <div
            key={idx}
            className={`flex items-center justify-between text-xs rounded-lg p-1.5 transition-colors cursor-default ${
              hoveredIndex === idx ? "bg-slate-50" : ""
            }`}
            onMouseEnter={() => setHoveredIndex(idx)}
            onMouseLeave={() => setHoveredIndex(null)}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: slice.color }} />
              <span className="font-semibold text-slate-700 truncate">{slice.label}</span>
            </div>
            <span className="font-bold text-slate-500 ml-2 tabular-nums">
              {slice.value} ({Math.round(slice.percent)}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ==========================================
// 4. ACTIVITY HEATMAP COMPONENT
// ==========================================
export function SVGActivityHeatmap({ data }: { data: Record<string, number> }) {
  const [hoveredCell, setHoveredCell] = useState<{ date: string; count: number; x: number; y: number } | null>(null);

  // Generate grid for last 12 weeks
  const today = new Date();
  const cells: { dateStr: string; count: number; dayOfWeek: number; weekIndex: number }[] = [];

  // Align start to 12 weeks ago (Sunday of that week)
  const startDate = new Date();
  startDate.setDate(today.getDate() - 12 * 7);
  const startDay = startDate.getDay();
  startDate.setDate(startDate.getDate() - startDay); // Offset to preceding Sunday

  let tempDate = new Date(startDate);
  for (let week = 0; week < 13; week++) {
    for (let day = 0; day < 7; day++) {
      const dateStr = tempDate.toISOString().split("T")[0];
      const count = data[dateStr] || 0;
      cells.push({
        dateStr,
        count,
        dayOfWeek: day,
        weekIndex: week
      });
      tempDate.setDate(tempDate.getDate() + 1);
    }
  }

  // Map count to color shades
  const getShade = (count: number) => {
    if (count === 0) return "#f1f5f9"; // Empty shade
    if (count < 3) return "#e0e7ff";  // Indigo-100
    if (count < 7) return "#c7d2fe";  // Indigo-200
    if (count < 15) return "#818cf8"; // Indigo-400
    return "#4f46e5";                 // Indigo-600
  };

  const cellSize = 10;
  const gap = 2;
  const paddingLeft = 25;
  const paddingTop = 15;

  const handleCellHover = (
    cell: { dateStr: string; count: number; weekIndex: number; dayOfWeek: number },
    e: React.MouseEvent<SVGRectElement>
  ) => {
    const x = paddingLeft + cell.weekIndex * (cellSize + gap) + cellSize / 2;
    const y = paddingTop + cell.dayOfWeek * (cellSize + gap);
    setHoveredCell({
      date: cell.dateStr,
      count: cell.count,
      x,
      y
    });
  };

  const dayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  return (
    <div className="relative w-full overflow-x-auto flex items-center justify-center p-2">
      <svg width="220" height="110" className="overflow-visible select-none shrink-0">
        {/* Day of Week Labels */}
        {dayLabels.map((lbl, idx) => (
          idx % 2 === 1 && (
            <text
              key={idx}
              x={5}
              y={paddingTop + idx * (cellSize + gap) + 8}
              fill="#94a3b8"
              fontSize="7px"
              fontWeight="semibold"
            >
              {lbl}
            </text>
          )
        ))}

        {/* Heatmap Grid Cells */}
        {cells.map((cell, idx) => {
          const x = paddingLeft + cell.weekIndex * (cellSize + gap);
          const y = paddingTop + cell.dayOfWeek * (cellSize + gap);
          return (
            <rect
              key={idx}
              x={x}
              y={y}
              width={cellSize}
              height={cellSize}
              rx="1.5"
              fill={getShade(cell.count)}
              className="cursor-pointer transition-colors duration-150 hover:stroke-indigo-300 hover:stroke-[1]"
              onMouseEnter={(e) => handleCellHover(cell, e)}
              onMouseLeave={() => setHoveredCell(null)}
            />
          );
        })}

        {/* Tooltip Overlay */}
        {hoveredCell && (
          <ChartTooltip
            x={hoveredCell.x}
            y={hoveredCell.y}
            content={`${hoveredCell.date}: ${hoveredCell.count} actions`}
          />
        )}
      </svg>
    </div>
  );
}
