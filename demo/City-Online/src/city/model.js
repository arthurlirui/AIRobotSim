// CityModel — the serializable source of truth. Meshes in city/build.js are a
// pure function of this data; every editor command mutates the model and then
// rebuilds only what changed.

let NEXT_ID = 1;
export function newId(prefix) {
  return `${prefix}-${(NEXT_ID++).toString(36)}`;
}

export function createModel() {
  return {
    version: 1,
    name: 'Untitled city',
    extentM: [1000, 1000],
    mpp: 2,
    buildings: [], // { id, footprint:[[x,z]...], heightM, zone, blockId?, source }
    roads: [], // { id, polyline:[[x,z]...], widthM, class, source }
    trees: [], // { id, x, z, heightM, crownM, type, source }
    blocks: [], // { id, polygon:[[x,z]...], kind, label?, source }
    waters: [], // [[x,z]...] polygons
  };
}

export function adopt(result) {
  const model = createModel();
  model.extentM = result.extentM;
  model.mpp = result.mpp;

  for (const blk of result.blocks) {
    blk.id = newId('blk');
    model.blocks.push(blk);
  }
  for (const b of result.buildings) {
    b.id = newId('b');
    b.blockId = b.blockId ?? null;
    model.buildings.push(b);
  }
  for (const r of result.roads) {
    r.id = newId('r');
    model.roads.push(r);
  }
  for (const t of result.trees) {
    t.id = newId('t');
    model.trees.push(t);
  }
  model.waters = result.waters || [];
  return model;
}

// ---------------------------------------------------------------- mutations
// All mutations go through these helpers so listener-based side effects
// (stats, autosave) stay consistent.

export function connectModel(model, onChange) {
  let suppress = 0;
  const notify = () => {
    if (!suppress && onChange) onChange();
  };
  return {
    notify,
    batch(fn) {
      suppress++;
      try {
        fn();
      } finally {
        suppress--;
        notify();
      }
    },

    addBuilding(b) {
      b.id = b.id || newId('b');
      model.buildings.push(b);
      notify();
      return b;
    },
    removeBuilding(id) {
      const i = model.buildings.findIndex((b) => b.id === id);
      if (i >= 0) {
        const [removed] = model.buildings.splice(i, 1);
        notify();
        return removed;
      }
      return null;
    },
    updateBuilding(id, patch) {
      const b = model.buildings.find((x) => x.id === id);
      if (!b) return null;
      Object.assign(b, patch);
      notify();
      return b;
    },

    addRoad(r) {
      r.id = r.id || newId('r');
      model.roads.push(r);
      notify();
      return r;
    },
    removeRoad(id) {
      const i = model.roads.findIndex((r) => r.id === id);
      if (i >= 0) {
        const [removed] = model.roads.splice(i, 1);
        notify();
        return removed;
      }
      return null;
    },
    updateRoad(id, patch) {
      const r = model.roads.find((x) => x.id === id);
      if (!r) return null;
      Object.assign(r, patch);
      notify();
      return r;
    },

    addTrees(list) {
      for (const t of list) t.id = t.id || newId('t');
      model.trees.push(...list);
      notify();
      return list;
    },
    removeTrees(ids) {
      const set = new Set(ids);
      const before = model.trees.length;
      model.trees = model.trees.filter((t) => !set.has(t.id));
      const removed = before - model.trees.length;
      if (removed) notify();
      return removed;
    },

    setBlockKind(id, kind) {
      const blk = model.blocks.find((b) => b.id === id);
      if (!blk) return null;
      blk.kind = kind;
      notify();
      return blk;
    },
    setBlockLabel(id, label) {
      const blk = model.blocks.find((b) => b.id === id);
      if (blk) {
        blk.label = label;
        notify();
      }
      return blk;
    },
  };
}

// ---------------------------------------------------------------- stats

export function modelStats(model) {
  let roadM = 0;
  for (const r of model.roads) {
    for (let i = 1; i < r.polyline.length; i++) {
      roadM += Math.hypot(r.polyline[i][0] - r.polyline[i - 1][0], r.polyline[i][1] - r.polyline[i - 1][1]);
    }
  }
  return {
    buildings: model.buildings.length,
    roadKm: roadM / 1000,
    trees: model.trees.length,
    blocks: model.blocks.length,
  };
}

// ---------------------------------------------------------------- serialize

export function serializeModel(model) {
  return {
    version: 1,
    name: model.name,
    extentM: model.extentM,
    mpp: model.mpp,
    buildings: model.buildings,
    roads: model.roads,
    trees: model.trees,
    blocks: model.blocks,
    waters: model.waters,
  };
}

export function deserializeModel(json) {
  if (!json || json.version !== 1) throw new Error('Unsupported city file version');
  for (const key of ['buildings', 'roads', 'trees', 'blocks', 'waters']) {
    if (!Array.isArray(json[key])) throw new Error(`City file missing "${key}" array`);
  }
  const model = createModel();
  model.name = String(json.name || 'Imported city');
  model.extentM = json.extentM || [1000, 1000];
  model.mpp = json.mpp || 2;
  model.buildings = json.buildings;
  model.roads = json.roads;
  model.trees = json.trees;
  model.blocks = json.blocks;
  model.waters = json.waters;
  return model;
}
