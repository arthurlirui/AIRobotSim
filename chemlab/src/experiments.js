import * as THREE from 'three';
import { REAGENTS } from './chemistry.js';

// ============ 引导实验手册 ============
// 每个实验：目标、器材清单（自动摆放）、分步引导（含完成条件检测）

export const EXPERIMENTS = [
  {
    id: 'acid_base_titration',
    name: 'Acid–Base Titration (NaOH titrates HCl)',
    level: 'High school · Quantitative',
    objective: 'Titrate hydrochloric acid of unknown concentration with NaOH of known concentration; master titration technique and endpoint detection (phenolphthalein turns red and stays red for 30 s).',
    principles: 'HCl + NaOH → NaCl + H₂O; phenolphthalein changes color between pH 8.2–10.0.',
    setup: {
      stand: true, burette: 'NaOH', flask: 'HCl', indicator: 'phenolphthalein'
    },
    steps: [
      { text: 'Check the burette: click NaOH solution on the reagent shelf, then choose Fill → Burette', check: (s) => s.buretteFilled },
      { text: 'Pipette 20.00 mL of HCl into the conical flask (click HCl on the reagent shelf → Conical flask)', check: (s) => s.flaskFilled },
      { text: 'Add 2–3 drops of phenolphthalein indicator to the flask', check: (s) => s.indicatorAdded },
      { text: 'Control the burette valve with your left hand (slow drip) while swirling the flask with your right', check: (s) => s.dropped },
      { text: 'When the solution turns red and the color persists after swirling, close the valve immediately and read the volume', check: (s) => s.endPoint },
      { text: 'Record the data and repeat 2–3 times, then average the results', check: (s) => s.endPoint && s.recorded }
    ]
  },
  {
    id: 'fe_oxyhydrogen',
    name: 'Single Displacement: Iron in Copper Sulfate',
    level: 'Middle school · Displacement',
    objective: 'Observe the displacement reaction between iron and copper(II) sulfate solution: red copper deposits on the iron while the solution fades from blue to pale green.',
    principles: 'Fe + CuSO₄ → FeSO₄ + Cu (metal activity Fe > Cu).',
    setup: { beaker: 'CuSO4', solid: 's_Fe' },
    steps: [
      { text: 'Take a beaker and pour in some copper(II) sulfate solution (blue)', check: (s) => s.reagentAdded },
      { text: 'Use tweezers or a spatula to add iron powder to the beaker', check: (s) => s.solidAdded },
      { text: 'Observe: a red solid deposits on the iron while the solution gradually turns pale green', check: (s) => s.reacted },
      { text: 'Record your observations in the log panel', check: (s) => s.logged }
    ]
  },
  {
    id: 'co2_generation',
    name: 'Preparing and Testing Carbon Dioxide',
    level: 'Middle school · Gas preparation',
    objective: 'Generate CO₂ from limestone and dilute hydrochloric acid, then confirm it with limewater (turns cloudy).',
    principles: 'CaCO₃ + 2HCl → CaCl₂ + H₂O + CO₂↑; CO₂ + Ca(OH)₂ → CaCO₃↓ + H₂O.',
    setup: {},
    steps: [
      { text: 'Take a test tube and add lump limestone solid', check: (s) => s.solidAdded },
      { text: 'Add dilute hydrochloric acid to the test tube and watch the vigorous bubbling', check: (s) => s.gasProduced },
      { text: 'Pass the gas produced into limewater (this platform simplifies the gas-collecting setup: add limewater to a system containing CO₂)', check: (s) => s.turbidity },
      { text: 'Observe the limewater turning cloudy and record the observation', check: (s) => s.turbidity && s.logged }
    ]
  },
  {
    id: 'fe3_detection',
    name: 'Testing for Fe³⁺ (thiocyanate method)',
    level: 'High school · Ion detection',
    objective: 'Use KSCN to test for Fe³⁺ in solution: it turns blood red.',
    principles: 'Fe³⁺ + 3SCN⁻ → Fe(SCN)₃ (blood red).',
    setup: { beaker: 'FeCl3' },
    steps: [
      { text: 'Take a test tube and add a small amount of iron(III) chloride solution (yellow)', check: (s) => s.reagentAdded },
      { text: 'Add potassium thiocyanate solution drop by drop', check: (s) => s.scnAdded },
      { text: 'Observe the solution turning blood red → confirms Fe³⁺ is present', check: (s) => s.reacted },
      { text: 'Contrast: add KSCN to iron(II) sulfate solution — no visible change', check: (s) => s.contrastDone }
    ]
  },
  {
    id: 'cuoh2_prepare',
    name: 'Preparing and Decomposing Copper Hydroxide',
    level: 'Middle–High school · Precipitation',
    objective: 'Prepare blue Cu(OH)₂ precipitate from NaOH and CuSO₄, then heat it to decompose into black CuO.',
    principles: 'CuSO₄ + 2NaOH → Cu(OH)₂↓ + Na₂SO₄; Cu(OH)₂ —Δ→ CuO + H₂O.',
    setup: {},
    steps: [
      { text: 'Take a test tube and add copper(II) sulfate solution', check: (s) => s.reagentAdded },
      { text: 'Add sodium hydroxide solution drop by drop; a blue flocculent precipitate forms', check: (s) => s.precipitate },
      { text: 'Light the alcohol lamp and heat the test tube (held with a tube clamp, preheat first)', check: (s) => s.heated },
      { text: 'Observe the blue precipitate turning black (CuO forms)', check: (s) => s.decomposed }
    ]
  },
  {
    id: 'free_explore',
    name: 'Free Exploration: try any reagent',
    level: 'Free mode',
    objective: 'Pick any reagents and apparatus from the shelves, mix and heat them freely, and watch what happens.',
    principles: '40+ reagents and 40+ reaction rules — mix and see the results.',
    setup: {},
    steps: [
      { text: 'Click a reagent on the left "Reagent shelf" → choose a target container to add it', check: () => true },
      { text: 'Add apparatus to the bench from the right "Apparatus" panel', check: () => true },
      { text: 'Select a container to access actions such as Heat / Stir / Pour / Inspect', check: () => true }
    ]
  }
];

export function newExperimentState() {
  return {
    buretteFilled: false, flaskFilled: false, indicatorAdded: false, dropped: false,
    endPoint: false, recorded: false, reagentAdded: false, solidAdded: false, reacted: false,
    logged: false, gasProduced: false, turbidity: false, scnAdded: false, contrastDone: false,
    precipitate: false, heated: false, decomposed: false
  };
}
