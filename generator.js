const UP = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LO = "abcdefghijklmnopqrstuvwxyz";
const DG = "0123456789";
export const COMMON_SYM = "!@#$%&*-_+=?";
const AMBIG = "0O1lI";
export const MIN_LEN = 4;
export const MAX_LEN = 128;

export const DEFAULT_PRESETS = [
  { id: "max32", name: "", len: 32, upper: true, lower: true, digit: true, sym: true, symbols: COMMON_SYM, each: true, ambig: false, alphaStart: false },
  { id: "std20", name: "", len: 20, upper: true, lower: true, digit: true, sym: true, symbols: COMMON_SYM, each: true, ambig: false, alphaStart: false },
  { id: "nosym24", name: "", len: 24, upper: true, lower: true, digit: true, sym: false, symbols: "", each: true, ambig: false, alphaStart: false },
  { id: "max16", name: "", len: 16, upper: true, lower: true, digit: true, sym: true, symbols: "!@#$%&*-_", each: true, ambig: false, alphaStart: true },
  { id: "bank12", name: "", len: 12, upper: true, lower: true, digit: true, sym: false, symbols: "", each: true, ambig: true, alphaStart: true },
];

export function findPreset(presets, id) {
  return presets.find((p) => p.id === id) ?? presets[0];
}

export function normalizePreset(x) {
  const len = Math.round(Number(x?.len));
  const p = {
    id: typeof x?.id === "string" && x.id ? x.id : crypto.randomUUID(),
    name: String(x?.name ?? "").trim(),
    len: Number.isFinite(len) ? Math.min(MAX_LEN, Math.max(MIN_LEN, len)) : 16,
    upper: !!x?.upper,
    lower: !!x?.lower,
    digit: !!x?.digit,
    sym: !!x?.sym,
    symbols: String(x?.symbols ?? ""),
    each: !!x?.each,
    ambig: !!x?.ambig,
    alphaStart: !!x?.alphaStart,
  };
  if (p.name === presetLabel({ ...p, name: "" })) p.name = "";
  return p;
}

export function presetLabel(p) {
  if (p.name) return p.name;
  const alpha = p.upper && p.lower ? "英大小" : p.upper ? "英大" : p.lower ? "英小" : "";
  const kinds = [alpha, p.digit && "数字", p.sym && "記号"].filter(Boolean);
  return `${kinds.join("") || "文字種なし"}${p.len}`;
}

const uniq = (s) => [...new Set(s)].join("");

function filt(set, o) {
  return uniq([...set].filter((c) => !(o.ambig && AMBIG.includes(c)) && c !== " ").join(""));
}

function rand(n) {
  const lim = Math.floor(0x100000000 / n) * n;
  const b = new Uint32Array(1);
  do crypto.getRandomValues(b);
  while (b[0] >= lim);
  return b[0] % n;
}

const pick = (s) => s[rand(s.length)];

function prepare(o) {
  const groups = [];
  if (o.upper) groups.push(filt(UP, o));
  if (o.lower) groups.push(filt(LO, o));
  if (o.digit) groups.push(filt(DG, o));
  if (o.sym) groups.push(filt(o.symbols, o));
  const g = groups.filter((x) => x.length);
  if (!g.length) throw new Error("使える文字がありません。文字種か記号を選んでください");
  const alpha = filt((o.upper ? UP : "") + (o.lower ? LO : ""), o);
  if (o.alphaStart && !alpha) throw new Error("先頭英字には大文字か小文字が必要です");
  if (o.each && g.length > o.len) throw new Error("文字数が少なすぎて全文字種を含められません");
  return { g, pool: uniq(g.join("")), alpha };
}

export function poolSize(o) {
  return prepare(o).pool.length;
}

export function generate(o) {
  const { g, pool, alpha } = prepare(o);
  const a = Array.from({ length: o.len }, () => pick(pool));
  if (o.each) {
    const pos = [...Array(o.len).keys()].filter((i) => !(o.alphaStart && i === 0));
    for (let i = pos.length - 1; i > 0; i--) {
      const j = rand(i + 1);
      [pos[i], pos[j]] = [pos[j], pos[i]];
    }
    g.forEach((set, k) => {
      if (k < pos.length) a[pos[k]] = pick(set);
    });
  }
  if (o.alphaStart) a[0] = pick(alpha);
  if (o.each && !g.every((set) => a.some((c) => set.includes(c)))) return generate(o);
  return a.join("");
}
