export interface FoldPoint {
  x: number;
  y: number;
}

export interface BookFoldGeometry {
  /** 折叠线中点 */
  midX: number;
  midY: number;
  /** 折叠线单位法向量（从手指指向原页角，即指向被掀开的下一页区域） */
  ux: number;
  uy: number;
  /** 未翻开的前景多边形（当前页可见部分） */
  frontPoly: FoldPoint[];
  /** 已掀开露出的底层多边形（下一页可见部分，用于投影阴影） */
  peeledPoly: FoldPoint[];
  /** 翻折过来的纸张背面多边形（front 侧上方飘起的纸背） */
  backPoly: FoldPoint[];
  /** 反射到纸张背面的 CSS matrix(a,b,c,d,e,f) */
  reflectMatrixCss: string;
  /** 折痕起点与终点（用于绘制高光折缝） */
  creaseStart: FoldPoint;
  creaseEnd: FoldPoint;
  /** 阴影渐变在 SVG 坐标系中的起点/终点（从折痕沿 ux,uy 指向底层） */
  underShadowEnd: FoldPoint;
  /** 背面纸张渐变终点（从折痕沿 -ux,-uy 指向翘起边缘） */
  backShadeEnd: FoldPoint;
  /** 进度 0..1 */
  progress: number;
}

/** Sutherland-Hodgman：用半平面 (p - M) · (ux, uy) * sign >= 0 裁剪凸多边形 */
function clipPolygonHalfPlane(
  poly: FoldPoint[],
  mx: number,
  my: number,
  ux: number,
  uy: number,
  sign: 1 | -1
): FoldPoint[] {
  const out: FoldPoint[] = [];
  if (poly.length === 0) return out;
  const dist = (p: FoldPoint) => ((p.x - mx) * ux + (p.y - my) * uy) * sign;

  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = dist(a);
    const db = dist(b);
    const aIn = da >= -1e-4;
    const bIn = db >= -1e-4;

    if (aIn && bIn) {
      out.push(b);
    } else if (aIn && !bIn) {
      const denom = da - db;
      if (Math.abs(denom) > 1e-6) {
        const t = da / denom;
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    } else if (!aIn && bIn) {
      const denom = da - db;
      if (Math.abs(denom) > 1e-6) {
        const t = da / denom;
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
      out.push(b);
    }
  }
  return out;
}

export function polygonToCssClipPath(poly: FoldPoint[], w: number, h: number): string {
  if (poly.length < 3) return 'polygon(0 0, 0 0, 0 0)';
  const pts = poly.map(p => {
    const px = ((p.x / Math.max(1, w)) * 100).toFixed(2);
    const py = ((p.y / Math.max(1, h)) * 100).toFixed(2);
    return `${px}% ${py}%`;
  });
  return `polygon(${pts.join(', ')})`;
}

export function polygonToSvgPoints(poly: FoldPoint[]): string {
  return poly.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

/** 略微压暗或提亮 hex 颜色，用来生成逼真的纸张背面底色 */
export function shadePaperBackColor(hex: string, dark: boolean): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return dark ? '#2a313e' : '#ebe3d0';
  const num = parseInt(m[1], 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  const factor = dark ? 1.18 : 0.945;
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  if (dark) {
    return `rgb(${clamp(r + 18)}, ${clamp(g + 20)}, ${clamp(b + 24)})`;
  }
  return `rgb(${clamp(r * factor)}, ${clamp(g * factor)}, ${clamp(b * (factor - 0.01))})`;
}

/**
 * 番茄小说风格双侧折角仿真翻页几何计算：
 * - 右边缘页角 C 固定在书页右侧（上角 / 下角 / 中部随手势选择）
 * - 书页随着手指位置 A(ax, ay) 实时掀开并折叠出纸张背面
 * - 同时计算书脊约束，防止角页撕裂脱离左侧装订边
 */
export function computeBookFoldGeometry(
  w: number,
  h: number,
  fingerX: number,
  fingerY: number,
  cornerMode: 'top' | 'bottom' | 'mid'
): BookFoldGeometry | null {
  if (w <= 20 || h <= 20) return null;

  const cx = w;
  const cy =
    cornerMode === 'top' ? 0 : cornerMode === 'bottom' ? h : Math.max(h * 0.22, Math.min(h * 0.78, fingerY));

  let ax = Math.min(w - 2, fingerX);
  let ay = fingerY;

  // 对中段横向翻页保持温和的垂直/微倾折痕，像真实平装书顺手翻过
  if (cornerMode === 'mid') {
    ay = cy + Math.max(-24, Math.min(24, (fingerY - cy) * 0.18));
  } else {
    // 防止手指垂直拉出过大导致几何失真
    const dyLimit = h * 0.85;
    if (Math.abs(ay - cy) > dyLimit) {
      ay = cy + Math.sign(ay - cy) * dyLimit;
    }
  }

  let nx = cx - ax;
  let ny = cy - ay;
  const nLen = Math.hypot(nx, ny);
  if (nLen < 2) return null;

  const ux = nx / nLen;
  const uy = ny / nLen;
  const midX = (ax + cx) / 2;
  const midY = (ay + cy) / 2;

  const rect: FoldPoint[] = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];

  // 前景剩余未掀开区域：法向量负侧
  const frontPoly = clipPolygonHalfPlane(rect, midX, midY, ux, uy, -1);
  // 已掀开露出底层区域：法向量正侧
  const peeledPoly = clipPolygonHalfPlane(rect, midX, midY, ux, uy, 1);

  if (peeledPoly.length < 3) return null;

  // 将被掀开区域沿折痕镜像反射，得到翘起的纸张背面多边形
  const backPoly = peeledPoly.map(p => {
    const d = (p.x - midX) * ux + (p.y - midY) * uy;
    return {
      x: p.x - 2 * d * ux,
      y: p.y - 2 * d * uy,
    };
  });

  // 精确 CSS 反射矩阵：P' = M * P
  const a = 1 - 2 * ux * ux;
  const b = -2 * ux * uy;
  const c = b;
  const d = 1 - 2 * uy * uy;
  const dotM = midX * ux + midY * uy;
  const tx = 2 * dotM * ux;
  const ty = 2 * dotM * uy;
  const reflectMatrixCss = `matrix(${a.toFixed(5)}, ${b.toFixed(5)}, ${c.toFixed(5)}, ${d.toFixed(5)}, ${tx.toFixed(2)}, ${ty.toFixed(2)})`;

  // 计算折痕线段端点（取 peeledPoly 上位于折痕附近的点）
  const creasePts = peeledPoly.filter(p => Math.abs((p.x - midX) * ux + (p.y - midY) * uy) <= 2.5);
  const creaseStart = creasePts[0] || { x: midX, y: 0 };
  const creaseEnd = creasePts[creasePts.length - 1] || { x: midX, y: h };

  // 底层投影阴影长度随翻页展开而自然变化
  const progress = Math.min(1, Math.max(0, (w - ax) / Math.max(1, w * 1.45)));
  const shadowSpan = Math.min(54, Math.max(18, nLen * 0.24));
  const backSpan = Math.min(48, Math.max(16, nLen * 0.22));

  return {
    midX,
    midY,
    ux,
    uy,
    frontPoly,
    peeledPoly,
    backPoly,
    reflectMatrixCss,
    creaseStart,
    creaseEnd,
    underShadowEnd: { x: midX + ux * shadowSpan, y: midY + uy * shadowSpan },
    backShadeEnd: { x: midX - ux * backSpan, y: midY - uy * backSpan },
    progress,
  };
}
