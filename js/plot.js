// Shared pgfplots-style chart setup for Chart.js (a global loaded from vendor/).

export const INK = "#111", GREY = "#777", RED = "#b3261e";

export function applyChartDefaults() {
  Chart.defaults.font.family = getComputedStyle(document.documentElement).getPropertyValue("--serif").trim();
  Chart.defaults.font.size = 13;
  Chart.defaults.color = INK;
}

// Closed axis box with short inward ticks on all four sides, as pgfplots draws by default.
export const pgfFrame = {
  id: "pgfFrame",
  afterDraw(c) {
    const { ctx, chartArea: a, scales } = c;
    const tick = 4;
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.8;
    ctx.strokeRect(a.left, a.top, a.right - a.left, a.bottom - a.top);
    ctx.beginPath();
    scales.x.ticks.forEach((t) => {
      const px = scales.x.getPixelForValue(t.value);
      ctx.moveTo(px, a.bottom); ctx.lineTo(px, a.bottom - tick);
      ctx.moveTo(px, a.top); ctx.lineTo(px, a.top + tick);
    });
    scales.y.ticks.forEach((t) => {
      const py = scales.y.getPixelForValue(t.value);
      ctx.moveTo(a.left, py); ctx.lineTo(a.left + tick, py);
      ctx.moveTo(a.right, py); ctx.lineTo(a.right - tick, py);
    });
    ctx.stroke();
    ctx.restore();
  },
};

export const axis = (title) => ({
  title: { display: true, text: title, font: { size: 14 } },
  grid: { display: false },
  border: { display: false },
  ticks: { padding: 6, color: INK, includeBounds: false },
});

export const tooltip = (callbacks) => ({
  backgroundColor: "#fffffe", borderColor: INK, borderWidth: 0.8, cornerRadius: 0,
  titleColor: INK, bodyColor: INK, titleFont: { weight: "400" }, displayColors: false,
  callbacks,
});

// Legend swatches drawn to match the chart marks.
export const lineSample = (stroke, dash) =>
  `<svg width="26" height="8" aria-hidden="true"><line x1="0" y1="4" x2="26" y2="4" stroke="${stroke}" stroke-width="1.4" ${dash ? 'stroke-dasharray="4 3"' : ""}/></svg>`;
export const crossSample = (stroke = RED) =>
  `<svg width="26" height="8" aria-hidden="true"><path d="M10 1 L16 7 M16 1 L10 7" stroke="${stroke}" stroke-width="1.3"/></svg>`;
export const circleSample = (stroke = INK) =>
  `<svg width="26" height="8" aria-hidden="true"><circle cx="13" cy="4" r="2.8" fill="none" stroke="${stroke}" stroke-width="1"/></svg>`;
