// SVG chart components

// Horizontal bar chart as inline SVG (no library, works offline). items:
// [{ label, value }]. The table next to it stays as the text alternative,
// so the SVG is announced as one image with a summary label.
function svgBarChart(items, ariaLabel){
  const data = items.filter(i => Number(i.value) >= 0);
  if(!data.length) return '';
  const max = Math.max(1, ...data.map(i => Number(i.value)));
  const rowH = 26, labelW = 142, valW = 40, W = 400, barMax = W - labelW - valW - 8; // 380-wide viewBox keeps text ~12px in a half-width column
  const H = data.length * rowH + 6;
  const rowsSvg = data.map((i, n) => {
    const w = Math.max(2, Math.round(barMax * Number(i.value) / max));
    const y = n * rowH + 3;
    const label = String(i.label).length > 21 ? String(i.label).slice(0, 20) + '\u2026' : String(i.label);
    return `<text x="${labelW - 8}" y="${y + 15}" text-anchor="end" font-size="12" fill="var(--ink)">${escapeHtml(label)}</text>
      <rect x="${labelW}" y="${y + 3}" width="${w}" height="16" rx="3" fill="var(--green)"></rect>
      <text x="${labelW + w + 6}" y="${y + 15}" font-size="12" fill="var(--muted)">${fmtNum(i.value)}</text>`;
  }).join('');
  const summary = data.map(i => `${i.label}: ${i.value}`).join(', ');
  return `<svg class="bar-chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${escapeHtml(ariaLabel + '. ' + summary)}" style="max-width:400px;display:block;margin:0 0 12px;">${rowsSvg}</svg>`;
}
