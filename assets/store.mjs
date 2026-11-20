export const KEY = 'illudew-life-physics-v1';
export const LESSONS = { observe:'观察与预测', model:'选择系统与假设', derive:'从模型得到预测', evidence:'用数据检验', transfer:'迁移与边界', reflect:'反思与重返' };
export function emptyState() { return { version:1, lessons:{}, entries:[] }; }
const isDate = value => value === null || (typeof value === 'string' && value.length < 40 && Number.isFinite(Date.parse(value)));
export function validateState(raw) {
  if (new TextEncoder().encode(JSON.stringify(raw)).length > 2 * 1024 * 1024) throw new Error('记录超过 2 MB，请先导出并整理。');
  if (!raw || raw.version !== 1 || !raw.lessons || typeof raw.lessons !== 'object' || Array.isArray(raw.lessons) || !Array.isArray(raw.entries) || raw.entries.length > 500) throw new Error('不是支持的学习备份（version 1）。');
  const clean = emptyState();
  for (const [key, value] of Object.entries(raw.lessons)) {
    if (!Object.hasOwn(LESSONS,key) || !value || typeof value.note !== 'string' || value.note.length > 12000 || typeof value.complete !== 'boolean' || !isDate(value.updated) || !isDate(value.due)) throw new Error('路线记录格式不正确。');
    if (value.complete && !value.note.trim()) throw new Error('自评完成的记录不能为空。');
    clean.lessons[key] = {note:value.note, complete:value.complete, updated:value.updated, due:value.due};
  }
  const ids = new Set();
  for (const value of raw.entries) {
    if (!value || typeof value.id !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(value.id) || ids.has(value.id) || typeof value.title !== 'string' || !value.title.trim() || value.title.length > 160 || typeof value.body !== 'string' || !value.body.trim() || value.body.length > 12000 || typeof value.created !== 'string' || !isDate(value.created)) throw new Error('问题簿记录格式不正确或编号重复。');
    ids.add(value.id);
    clean.entries.push({ id:value.id,title:value.title,body:value.body,created:value.created });
  }
  return clean;
}

// Fail visibly: never silently overwrite a malformed or inaccessible saved record.
export function createStore(storage, warn = () => {}) {
  let state = emptyState();
  let readable = true;
  let baseline = null;
  try {
    const saved = storage.getItem(KEY);
    baseline = saved;
    if (saved) state = validateState(JSON.parse(saved));
  } catch {
    readable = false;
    warn('无法读取原有记录，自动保存已停用，旧数据没有被覆盖。可先导出原始记录备份，再使用有效 JSON 恢复，或明确清除后重新开始。');
  }
  return {
    get: () => structuredClone(state),
    raw: () => storage.getItem(KEY),
    update: (next, recover = false) => {
      let valid;
      try { valid = validateState(next); } catch(error) { warn(error.message); return false; }
      if (!readable && !recover) return false;
      try {
        if (!recover && storage.getItem(KEY) !== baseline) { warn('其他标签页已修改记录。当前文字尚未保存，请先复制，再刷新读取最新记录后合并。'); return false; }
        const encoded = JSON.stringify(valid);
        storage.setItem(KEY,encoded); baseline = encoded; state = valid; readable = true; return true;
      }
      catch { warn('浏览器未能保存记录（可能禁用存储或空间不足）。当前输入仍留在页面，请复制备份；不要关闭或刷新。'); return false; }
    },
    clear: () => {
      try { storage.removeItem(KEY); baseline = null; state = emptyState(); readable = true; return true; }
      catch { warn('无法清除本地记录，请在浏览器设置中管理本站数据。'); return false; }
    }
  };
}
