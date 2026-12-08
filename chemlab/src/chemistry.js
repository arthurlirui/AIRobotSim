// ============ 化学引擎：试剂数据库 + 反应规则 + 现象模拟 ============

// 试剂数据库（常用教学/科研试剂）
// type: aqueous 水溶液 | solid 固体 | liquid 纯液体 | indicator 指示剂
export const REAGENTS = {
  H2O:      { name: 'Distilled water', type: 'liquid', color: 0xa8d4e6, conc: null, pH: 7.0 },
  HCl:      { name: 'Dilute hydrochloric acid', type: 'aqueous', color: 0xbfe3ec, conc: '1 mol/L', pH: 0.5, hazard: ['Corrosive'] },
  H2SO4:    { name: 'Dilute sulfuric acid', type: 'aqueous', color: 0xcde9ef, conc: '1 mol/L', pH: 0.3, hazard: ['Corrosive'] },
  HNO3:     { name: 'Dilute nitric acid', type: 'aqueous', color: 0xd2ecf2, conc: '1 mol/L', pH: 0.5, hazard: ['Corrosive', 'Oxidizing'] },
  CH3COOH:  { name: 'Acetic acid', type: 'aqueous', color: 0xe8f2f4, conc: '1 mol/L', pH: 2.9 },
  NaOH:     { name: 'Sodium hydroxide solution', type: 'aqueous', color: 0xd8e8ea, conc: '1 mol/L', pH: 13.5, hazard: ['Corrosive'] },
  CaOH2:    { name: 'Limewater', type: 'aqueous', color: 0xe6f0f2, conc: 'saturated', pH: 12.4 },
  NH3_H2O:  { name: 'Ammonia solution', type: 'aqueous', color: 0xdcecef, conc: '1 mol/L', pH: 11.6, hazard: ['Irritant'] },
  NaCl:     { name: 'Sodium chloride solution', type: 'aqueous', color: 0xdfeef2, conc: '1 mol/L', pH: 7.0 },
  Na2CO3:   { name: 'Sodium carbonate solution', type: 'aqueous', color: 0xdff0ea, conc: '1 mol/L', pH: 11.6 },
  NaHCO3:   { name: 'Sodium bicarbonate solution', type: 'aqueous', color: 0xe4f2ee, conc: '1 mol/L', pH: 8.3 },
  CuSO4:    { name: 'Copper(II) sulfate solution', type: 'aqueous', color: 0x2e86c8, conc: '0.5 mol/L', pH: 4.0, colorStrong: true },
  FeCl3:    { name: 'Iron(III) chloride solution', type: 'aqueous', color: 0xb8752a, conc: '0.5 mol/L', pH: 2.0, colorStrong: true },
  FeCl2:    { name: 'Iron(II) chloride solution', type: 'aqueous', color: 0x7fae8a, conc: '0.5 mol/L', pH: 4.5, colorStrong: true },
  FeSO4:    { name: 'Iron(II) sulfate solution', type: 'aqueous', color: 0x8fc4a0, conc: '0.5 mol/L', pH: 3.5, colorStrong: true },
  AgNO3:    { name: 'Silver nitrate solution', type: 'aqueous', color: 0xe4eef2, conc: '0.1 mol/L', pH: 5.5 },
  BaCl2:    { name: 'Barium chloride solution', type: 'aqueous', color: 0xe0ecf0, conc: '0.5 mol/L', pH: 6.5 },
  KMnO4:    { name: 'Potassium permanganate solution', type: 'aqueous', color: 0x7a1f6e, conc: '0.02 mol/L', pH: 7.0, colorStrong: true },
  K2Cr2O7:  { name: 'Potassium dichromate solution', type: 'aqueous', color: 0xd88a20, conc: '0.1 mol/L', pH: 4.0, colorStrong: true, hazard: ['Carcinogenic'] },
  KI:       { name: 'Potassium iodide solution', type: 'aqueous', color: 0xe6f0ec, conc: '0.5 mol/L', pH: 6.5 },
  KSCN:     { name: 'Potassium thiocyanate solution', type: 'aqueous', color: 0xeaf0f2, conc: '0.5 mol/L', pH: 6.5 },
  Pb_NO3_2: { name: 'Lead(II) nitrate solution', type: 'aqueous', color: 0xe6eef0, conc: '0.2 mol/L', pH: 4.5, hazard: ['Toxic'] },
  ZnSO4:    { name: 'Zinc sulfate solution', type: 'aqueous', color: 0xe6f0f2, conc: '0.5 mol/L', pH: 5.0 },
  MgCl2:    { name: 'Magnesium chloride solution', type: 'aqueous', color: 0xe6f0f2, conc: '0.5 mol/L', pH: 6.0 },
  CuCl2:    { name: 'Copper(II) chloride solution', type: 'aqueous', color: 0x2aa198, conc: '0.5 mol/L', pH: 4.0, colorStrong: true },
  Na2S:     { name: 'Sodium sulfide solution', type: 'aqueous', color: 0xdfe8e2, conc: '0.2 mol/L', pH: 12.5, hazard: ['Irritant'] },
  glucose:  { name: 'Glucose solution', type: 'aqueous', color: 0xeef6f4, conc: '10%', pH: 6.5 },
  starch:   { name: 'Starch solution', type: 'aqueous', color: 0xe9eddc, conc: '1%', pH: 7.0 },
  H2O2:     { name: 'Hydrogen peroxide solution', type: 'aqueous', color: 0xe2eef2, conc: '3%', pH: 5.5, hazard: ['Oxidizing'] },
  phenolphthalein: { name: 'Phenolphthalein indicator', type: 'indicator', color: 0xf5f0fa, conc: '0.1% in ethanol', pH: null },
  methyl_orange:   { name: 'Methyl orange indicator', type: 'indicator', color: 0xf0a860, conc: '0.1%', pH: null },
  litmus:          { name: 'Litmus indicator', type: 'indicator', color: 0x9a7fc0, conc: '0.5%', pH: null },
  // 固体
  s_CuSO4_5H2O: { name: 'Copper sulfate pentahydrate (blue vitriol)', type: 'solid', color: 0x2e86c8, crystal: true },
  s_NaOH:    { name: 'Sodium hydroxide (solid)', type: 'solid', color: 0xf0f0ec, hazard: ['Corrosive'] },
  s_NaCl:    { name: 'Sodium chloride (table salt)', type: 'solid', color: 0xf4f4f0 },
  s_Na2CO3:  { name: 'Sodium carbonate (soda ash)', type: 'solid', color: 0xf2f4ee },
  s_CaCO3:   { name: 'Calcium carbonate (limestone)', type: 'solid', color: 0xe8e4d8 },
  s_Zn:      { name: 'Zinc granules', type: 'solid', color: 0x9aa4ad, metal: true },
  s_Fe:      { name: 'Iron powder', type: 'solid', color: 0x6a6f75, metal: true },
  s_Cu:      { name: 'Copper strip', type: 'solid', color: 0xb87333, metal: true },
  s_Mg:      { name: 'Magnesium ribbon', type: 'solid', color: 0xc8ccd0, metal: true },
  s_S:       { name: 'Sulfur powder', type: 'solid', color: 0xd8cc30 },
  s_I2:      { name: 'Iodine crystals', type: 'solid', color: 0x4a2a6a, crystal: true },
  s_KMnO4:   { name: 'Potassium permanganate (solid)', type: 'solid', color: 0x5a1550, crystal: true },
  s_CaO:     { name: 'Quicklime (CaO)', type: 'solid', color: 0xece8e0 },
  s_NH4Cl:   { name: 'Ammonium chloride crystals', type: 'solid', color: 0xf2f2ee },
  s_MnO2:    { name: 'Manganese dioxide (catalyst)', type: 'solid', color: 0x2a2a2a },
  s_KNO3:    { name: 'Potassium nitrate', type: 'solid', color: 0xf2f0ec },
  alcohol:   { name: 'Anhydrous ethanol', type: 'liquid', color: 0xe4f0f4, flammable: true },
  ether:     { name: 'Diethyl ether', type: 'liquid', color: 0xe8f0f2, flammable: true, hazard: ['Flammable', 'Anesthetic'] },
  acetone:   { name: 'Acetone', type: 'liquid', color: 0xe8f2f4, flammable: true },
};

// 反应规则表：reactants 集合（已排序键）→ 产物与现象
// 每条: { keys: [..], result: { color?, precipitate?, gas?, pH?, tempDelta?, equation, note } }
export const REACTIONS = [
  // —— 酸碱中和 ——
  { keys: ['HCl', 'NaOH'], result: { color: 0xd8e8ea, tempDelta: 8, equation: 'HCl + NaOH → NaCl + H₂O', note: 'Exothermic neutralization, temperature rises' } },
  { keys: ['H2SO4', 'NaOH'], result: { color: 0xd8e8ea, tempDelta: 9, equation: 'H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O', note: 'Exothermic reaction' } },
  { keys: ['CH3COOH', 'NaOH'], result: { color: 0xe4ece8, tempDelta: 3, equation: 'CH₃COOH + NaOH → CH₃COONa + H₂O', note: 'Forms sodium acetate, mildly basic' } },
  { keys: ['HCl', 'NH3_H2O'], result: { color: 0xdce8ea, tempDelta: 6, equation: 'HCl + NH₃·H₂O → NH₄Cl + H₂O', note: 'White fumes (when concentrated)' } },
  // —— 中和（指示剂颜色由 pH 计算，见 indicatorColor）——
  // —— 沉淀反应 ——
  { keys: ['CuSO4', 'NaOH'], result: { color: 0x88c0d0, precipitate: { color: 0x4a90c8, name: 'Cu(OH)₂ blue flocculent precipitate' }, equation: 'CuSO₄ + 2NaOH → Cu(OH)₂↓ + Na₂SO₄', note: 'Blue copper(II) hydroxide precipitate forms' } },
  { keys: ['FeCl3', 'NaOH'], result: { color: 0xa87838, precipitate: { color: 0x8a4a18, name: 'Fe(OH)₃ red-brown precipitate' }, equation: 'FeCl₃ + 3NaOH → Fe(OH)₃↓ + 3NaCl', note: 'Red-brown iron(III) hydroxide precipitate forms' } },
  { keys: ['FeCl2', 'NaOH'], result: { color: 0x9ab890, precipitate: { color: 0x6a9a70, name: 'Fe(OH)₂ white→gray-green precipitate' }, equation: 'FeCl₂ + 2NaOH → Fe(OH)₂↓ + 2NaCl', note: 'White precipitate quickly turns gray-green (oxidation)' } },
  { keys: ['MgCl2', 'NaOH'], result: { color: 0xd8e8ea, precipitate: { color: 0xf0f4f6, name: 'Mg(OH)₂ white precipitate' }, equation: 'MgCl₂ + 2NaOH → Mg(OH)₂↓ + 2NaCl', note: 'White magnesium hydroxide precipitate forms' } },
  { keys: ['AgNO3', 'HCl'], result: { color: 0xe0eaee, precipitate: { color: 0xf0f2f4, name: 'AgCl white precipitate (insoluble in nitric acid)' }, equation: 'AgNO₃ + HCl → AgCl↓ + HNO₃', note: 'White silver chloride precipitate' } },
  { keys: ['AgNO3', 'NaCl'], result: { color: 0xe0eaee, precipitate: { color: 0xf0f2f4, name: 'AgCl white precipitate' }, equation: 'AgNO₃ + NaCl → AgCl↓ + NaNO₃', note: 'Classic test for chloride ions' } },
  { keys: ['BaCl2', 'H2SO4'], result: { color: 0xe0eaee, precipitate: { color: 0xf4f4f4, name: 'BaSO₄ white precipitate (insoluble in acid)' }, equation: 'BaCl₂ + H₂SO₄ → BaSO₄↓ + 2HCl', note: 'Test for sulfate ions' } },
  { keys: ['BaCl2', 'Na2CO3'], result: { color: 0xe0eee8, precipitate: { color: 0xf4f4f0, name: 'BaCO₃ white precipitate (dissolves in acid)' }, equation: 'BaCl₂ + Na₂CO₃ → BaCO₃↓ + 2NaCl', note: 'White barium carbonate precipitate' } },
  { keys: ['CuSO4', 'Na2S'], result: { color: 0x8aa8b8, precipitate: { color: 0x2a2a30, name: 'CuS black precipitate' }, equation: 'CuSO₄ + Na₂S → CuS↓ + Na₂SO₄', note: 'Black copper(II) sulfide forms' } },
  { keys: ['Pb_NO3_2', 'KI'], result: { color: 0xe0e8ec, precipitate: { color: 0xd8c820, name: 'PbI₂ yellow precipitate' }, equation: 'Pb(NO₃)₂ + 2KI → PbI₂↓ + 2KNO₃', note: 'Golden-yellow lead(II) iodide precipitate ("golden rain")' } },
  { keys: ['AgNO3', 'KI'], result: { color: 0xe0e8ec, precipitate: { color: 0xd8cca8, name: 'AgI yellow precipitate' }, equation: 'AgNO₃ + KI → AgI↓ + KNO₃', note: 'Yellow silver iodide precipitate' } },
  // —— 气体生成 ——
  { keys: ['HCl', 'Na2CO3'], result: { color: 0xdfeef0, gas: { name: 'CO₂', color: 0xd0e0e8, acidity: 'turns limewater cloudy' }, equation: 'Na₂CO₃ + 2HCl → 2NaCl + H₂O + CO₂↑', note: 'Colorless, odorless gas produced (carbon dioxide)' } },
  { keys: ['HCl', 'NaHCO3'], result: { color: 0xe0f0ec, gas: { name: 'CO₂', color: 0xd0e0e8 }, equation: 'NaHCO₃ + HCl → NaCl + H₂O + CO₂↑', note: 'Bubbling, carbon dioxide released' } },
  { keys: ['CaOH2', 'CO2'], result: { color: 0xe8f0ee, precipitate: { color: 0xf0f0ec, name: 'CaCO₃ white cloudiness' }, equation: 'CO₂ + Ca(OH)₂ → CaCO₃↓ + H₂O', note: 'Limewater turns cloudy' } },
  { keys: ['H2O2', 'MnO2_mix'], result: { color: 0xe0eef2, gas: { name: 'O₂', color: 0xe8f4f8 }, catalyst: 'MnO₂', equation: '2H₂O₂ —MnO₂→ 2H₂O + O₂↑', note: 'Vigorous bubbling (oxygen; relights a glowing splint)' } },
  // —— 金属与酸 ——
  { keys: ['HCl', 's_Zn'], result: { color: 0xd4e6ec, gas: { name: 'H₂', color: 0xe8f2f8 }, tempDelta: 10, equation: 'Zn + 2HCl → ZnCl₂ + H₂↑', note: 'Bubbles on the zinc, hydrogen released (pops with a flame)' } },
  { keys: ['H2SO4', 's_Zn'], result: { color: 0xd4e6ec, gas: { name: 'H₂', color: 0xe8f2f8 }, tempDelta: 10, equation: 'Zn + H₂SO₄ → ZnSO₄ + H₂↑', note: 'Hydrogen released, test tube warms up' } },
  { keys: ['HCl', 's_Fe'], result: { color: 0xa8c8b8, gas: { name: 'H₂', color: 0xe8f2f8 }, tempDelta: 8, equation: 'Fe + 2HCl → FeCl₂ + H₂↑', note: 'Pale-green iron(II) chloride and hydrogen form' } },
  { keys: ['HCl', 's_Mg'], result: { color: 0xd4e6ec, gas: { name: 'H₂', color: 0xe8f2f8 }, tempDelta: 15, equation: 'Mg + 2HCl → MgCl₂ + H₂↑', note: 'Vigorous reaction, highly exothermic' } },
  { keys: ['HCl', 's_Cu'], result: { color: 0xd4e6ec, equation: 'Cu + HCl ⟶ no reaction', note: 'Copper does not react with dilute HCl (below hydrogen in the activity series)' } },
  // —— 特征显色 ——
  { keys: ['FeCl3', 'KSCN'], result: { color: 0xb01830, colorStrong: true, equation: 'Fe³⁺ + 3SCN⁻ → Fe(SCN)₃', note: 'Solution turns blood red (test for Fe³⁺)' } },
  { keys: ['FeCl3', 'KI'], result: { color: 0x8a6a3a, equation: '2FeCl₃ + 2KI → 2FeCl₂ + I₂ + 2KCl', note: 'Redox reaction, iodine liberated (turns blue with starch)' } },
  { keys: ['starch', 'I2_mix'], result: { color: 0x1a2a6a, colorStrong: true, equation: 'I₂ + starch → blue', note: 'Starch–iodine test: deep blue solution' } },
  { keys: ['KMnO4', 'H2O2'], result: { color: 0xd8dce4, gas: { name: 'O₂', color: 0xe8f4f8 }, equation: '2KMnO₄ + 5H₂O₂ + 3H₂SO₄ → ... ', note: 'Purple fades, oxygen produced' } },
  { keys: ['KMnO4', 'Na2S'], result: { color: 0xd8dce4, precipitate: { color: 0x4a4a50, name: 'S milky-white sulfur suspension' }, equation: 'KMnO₄ oxidizes S²⁻ → S↓', note: 'Purple fades, milky sulfur suspension appears' } },
  { keys: ['CuSO4', 's_Fe'], result: { color: 0x9ab8a0, precipitate: { color: 0xb86a30, name: 'Cu red metal deposit' }, equation: 'Fe + CuSO₄ → FeSO₄ + Cu↓', note: 'Red copper deposits on the iron, solution fades from blue to pale green' } },
  { keys: ['CuSO4', 's_Zn'], result: { color: 0xc8d8d8, precipitate: { color: 0xb86a30, name: 'Cu metal deposit' }, equation: 'Zn + CuSO₄ → ZnSO₄ + Cu↓', note: 'Red copper deposits on the zinc' } },
  { keys: ['AgNO3', 'Na2S'], result: { color: 0xd8dce4, precipitate: { color: 0x1a1a20, name: 'Ag₂S black precipitate' }, equation: '2AgNO₃ + Na₂S → Ag₂S↓ + 2NaNO₃', note: 'Black silver sulfide forms' } },
  { keys: ['CuSO4', 'Na2CO3'], result: { color: 0x8ab8c8, precipitate: { color: 0x3a9ab8, name: 'Cu₂(OH)₂CO₃ blue-green basic copper carbonate' }, equation: '2CuSO₄ + 2Na₂CO₃ + H₂O → Cu₂(OH)₂CO₃↓ + ...', note: 'Blue-green precipitate' } },
  // —— 银镜 / 费林（简化）——
  { keys: ['CuSO4', 'NaOH', 'glucose'], result: { color: 0x88b8b0, precipitate: { color: 0xa83818, name: 'Cu₂O brick-red precipitate' }, equation: 'Fehling reaction: 2Cu(OH)₂ + C₆H₁₂O₆ → Cu₂O↓ + ...', note: 'Water-bath heating yields brick-red copper(I) oxide (reducing-sugar test)', requireHeat: 60 } },
  // —— 石灰石与盐酸 ——
  { keys: ['HCl', 's_CaCO3'], result: { color: 0xd4e6ec, gas: { name: 'CO₂', color: 0xd0e0e8 }, equation: 'CaCO₃ + 2HCl → CaCl₂ + H₂O + CO₂↑', note: 'Vigorous bubbling on the solid surface' } },
  // —— 乙酸 + 碳酸盐 ——
  { keys: ['CH3COOH', 'Na2CO3'], result: { color: 0xe0ece8, gas: { name: 'CO₂', color: 0xd0e0e8 }, equation: '2CH₃COOH + Na₂CO₃ → 2CH₃COONa + H₂O + CO₂↑', note: 'Shows acetic acid is stronger than carbonic acid' } },
  // —— 氨的检验 ——
  { keys: ['NH3_H2O', 's_CaO'], result: { color: 0xe0e8ec, gas: { name: 'NH₃', color: 0xe8f0f4, odor: 'pungent ammonia smell' }, tempDelta: 20, equation: 'NH₃·H₂O + CaO → NH₃↑ + Ca(OH)₂', note: 'Quicklime drives ammonia out of the solution, exothermic' } },
  // —— 硫氰化钾 + 亚铁 ——
  { keys: ['FeSO4', 'KSCN'], result: { color: 0x9ac0a8, equation: 'Fe²⁺ + SCN⁻ → no visible change', note: 'Fe²⁺ gives no color with SCN⁻ (contrast with Fe³⁺)' } },
];

// 查找反应：传入试剂 key 数组（可含重复），返回匹配的反应（要求所有 keys 都存在且无多余活性试剂）
export function findReaction(reagentKeys, { heated = false } = {}) {
  const set = new Set(reagentKeys.filter(k => REAGENTS[k] && REAGENTS[k].type !== 'liquid' || k !== 'H2O'));
  const active = reagentKeys.filter(k => k !== 'H2O' && k !== 'alcohol' && k !== 'ether' && k !== 'acetone');
  if (active.length === 0) return null;
  const activeSet = new Set(active);
  for (const r of REACTIONS) {
    if (r.requireHeat && !heated) continue;
    if (r.keys.every(k => activeSet.has(k)) && active.every(k => r.keys.includes(k) || INERT_KEYS.has(k))) {
      return r;
    }
  }
  // 多组份：允许 3 元反应
  for (const r of REACTIONS) {
    if (r.keys.length !== 3 || (r.requireHeat && !heated)) continue;
    const rset = new Set(r.keys);
    if (r.keys.every(k => activeSet.has(k)) && active.every(k => rset.has(k))) return r;
  }
  return null;
}

export const INERT_KEYS = new Set(['starch_I2_products', 'phenolphthalein', 'methyl_orange', 'litmus']);

// 指示剂变色：按 pH 返回颜色，未加指示剂返回 null
export function indicatorColor(entries, pH) {
  const has = (k) => entries.some(e => e.key === k && e.volume > 0);
  if (has('phenolphthalein')) return pH >= 8.2 ? 0xe0457f : 0xf0f0f5;   // 酸无色 / 碱红
  if (has('methyl_orange')) return pH < 3.1 ? 0xe05030 : pH > 4.4 ? 0xe8a020 : 0xe08a30; // 红/黄
  if (has('litmus')) return pH < 5 ? 0xc04070 : pH > 8 ? 0x3858b0 : 0x8a6aa8; // 红/蓝/紫
  return null;
}

// 估算混合液颜色：体积加权（强色试剂权重放大）
export function mixColors(entries) {
  // entries: [{ key, volume }]
  let r = 0, g = 0, b = 0, w = 0;
  for (const { key, volume } of entries) {
    const re = REAGENTS[key];
    if (!re || volume <= 0) continue;
    const c = new (class { constructor(h) { this.r = (h >> 16 & 255) / 255; this.g = (h >> 8 & 255) / 255; this.b = (h & 255) / 255; } })(re.color);
    const weight = volume * (re.colorStrong ? 3 : 1) * (re.type === 'indicator' ? 2 : 1);
    r += c.r * weight; g += c.g * weight; b += c.b * weight; w += weight;
  }
  if (w === 0) return 0xa8d4e6;
  return (Math.round(r / w * 255) << 16) | (Math.round(g / w * 255) << 8) | Math.round(b / w * 255);
}

// 简易 pH 估算（体积加权，酸碱以 H+ / OH- 近似）
export function estimatePH(entries) {
  let acid = 0, base = 0, vol = 0;
  const concM = { HCl: 1, H2SO4: 1, HNO3: 1, CH3COOH: 0.02, NaOH: 1, CaOH2: 0.02, NH3_H2O: 0.01, Na2CO3: 0.05, NaHCO3: 0.005 };
  for (const { key, volume } of entries) {
    const re = REAGENTS[key];
    if (!re || volume <= 0) continue;
    vol += volume;
    const c = concM[key] ?? 0;
    if (['HCl', 'H2SO4', 'HNO3', 'CH3COOH'].includes(key)) acid += c * volume;
    if (['NaOH', 'CaOH2', 'NH3_H2O', 'Na2CO3', 'NaHCO3'].includes(key)) base += c * volume;
  }
  if (vol === 0) return 7;
  const net = (acid - base) / vol; // mol/L
  if (Math.abs(net) < 1e-4) return 7;
  if (net > 0) return Math.max(0, -Math.log10(net));
  return Math.min(14, 14 + Math.log10(-net));
}

// 容器内容状态
export class ContainerContent {
  constructor() {
    this.entries = [];        // [{key, volume}]  volume: mL
    this.temperature = 25;    // ℃
    this.precipitate = null;  // { color, name }
    this.precipitateAmount = 0;
    this.gasProducing = null; // { name, ... }
    this.lastReaction = null;
    this.stirred = false;
    this.dirty = false;
  }
  totalVolume() { return this.entries.reduce((s, e) => s + e.volume, 0); }
  add(key, volume) {
    const e = this.entries.find(e => e.key === key);
    if (e) e.volume += volume; else this.entries.push({ key, volume });
    this.dirty = true;
  }
  color() {
    const pH = this.pH();
    const ind = indicatorColor(this.entries, pH);
    if (ind !== null) return ind;
    if (this.lastReaction?.result?.colorStrong && this.totalVolume() > 0) return this.lastReaction.result.color;
    return mixColors(this.entries);
  }
  pH() {
    if (this.lastReaction?.result?.pH !== undefined) return this.lastReaction.result.pH;
    return estimatePH(this.entries);
  }
}
