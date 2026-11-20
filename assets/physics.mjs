// Pure numerical functions, shared by the teaching UI and regression tests.
export function period(length, gravity = 9.80665) {
  if (![length, gravity].every(x => Number.isFinite(x) && x > 0)) throw new Error('摆长与重力加速度必须为正数。');
  return 2 * Math.PI * Math.sqrt(length / gravity);
}

export function fitCSV(text) {
  if (typeof text !== 'string' || text.length > 50000) throw new Error('CSV 过大或格式不正确。');
  const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  if (lines.shift()?.trim() !== 'length_m,trial,cycles,elapsed_s') throw new Error('表头须为 length_m,trial,cycles,elapsed_s。');
  const groups = new Map();
  const trials = new Set();
  let observations = 0;
  for (const [i, line] of lines.entries()) {
    if (!line.trim()) continue;
    const fields = line.split(',');
    const [length, trial, cycles, elapsed] = fields.map(Number);
    if (fields.length !== 4 || fields.some(x => !x.trim()) || ![length, trial, cycles, elapsed].every(x => Number.isFinite(x) && x > 0) || !Number.isInteger(trial) || !Number.isInteger(cycles)) {
      throw new Error(`第 ${i + 2} 行：须为四个正数，trial 与 cycles 为整数。`);
    }
    const key = `${length}/${trial}`;
    if (trials.has(key)) throw new Error(`第 ${i + 2} 行：同一长度的 trial 重复。`);
    trials.add(key);
    if (!groups.has(length)) groups.set(length, []);
    groups.get(length).push(elapsed / cycles);
    observations++;
  }
  const points = [...groups].sort((a,b) => a[0] - b[0]).map(([x, times]) => ({ x, y: (times.reduce((a,b) => a + b, 0) / times.length) ** 2 }));
  const n = points.length;
  if (n < 3) throw new Error('至少需要三个不同的摆长，才能估计残差方差。');
  const mx = points.reduce((s,p) => s + p.x, 0) / n;
  const my = points.reduce((s,p) => s + p.y, 0) / n;
  const sxx = points.reduce((s,p) => s + (p.x - mx) ** 2, 0);
  const slope = points.reduce((s,p) => s + (p.x - mx) * (p.y - my), 0) / sxx;
  const intercept = my - slope * mx;
  if (!(slope > 0) || !Number.isFinite(slope)) throw new Error('拟合斜率须为正且有限；请检查数据与单位。');
  points.forEach(p => { p.fitted = slope * p.x + intercept; p.residual = p.y - p.fitted; });
  const variance = points.reduce((s,p) => s + p.residual ** 2, 0) / (n - 2);
  const gravity = 4 * Math.PI ** 2 / slope;
  const uncertainty = gravity * Math.sqrt(variance / sxx) / slope;
  if (![intercept, gravity, uncertainty, ...points.flatMap(p => [p.y,p.fitted,p.residual])].every(Number.isFinite)) throw new Error('数值超出计算范围，请检查单位与输入。');
  return { observations, n, slope, intercept, gravity, uncertainty, points };
}
