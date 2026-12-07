/* =========================================
   FOCUSFORGE PUZZLE ENGINE
   Mechanics are registered independently from campaign flow.
========================================= */

(() => {
  "use strict";

  const mechanics = new Map();

  function requireMechanic(type) {
    const mechanic = mechanics.get(type);
    if (!mechanic) throw new Error("Unknown FocusForge puzzle mechanic: " + type);
    return mechanic;
  }

  function register(type, mechanic) {
    if (typeof type !== "string" || !/^[a-z][a-z0-9-]*$/.test(type)) {
      throw new TypeError("Puzzle mechanic names must be lowercase identifiers.");
    }
    if (mechanics.has(type)) throw new Error("Puzzle mechanic already registered: " + type);
    if (!mechanic || typeof mechanic.generate !== "function" ||
        typeof mechanic.render !== "function" || typeof mechanic.isTarget !== "function" ||
        typeof mechanic.getPresentation !== "function") {
      throw new TypeError("A puzzle mechanic must provide generate, render, isTarget, and getPresentation.");
    }
    mechanics.set(type, Object.freeze(mechanic));
  }

  function generate(type, config, random = Math.random) {
    if (typeof random !== "function") throw new TypeError("The puzzle random source must be a function.");
    return requireMechanic(type).generate(config, random);
  }

  function render(type, context) {
    return requireMechanic(type).render(context);
  }

  function isTarget(type, model, index) {
    const correct = !!requireMechanic(type).isTarget(model, index);
    if (window.FocusForgeFeedback) window.FocusForgeFeedback.play(correct ? "correct" : "wrong");
    return correct;
  }

  function getTargetIndices(type, model) {
    const mechanic = requireMechanic(type);
    if (typeof mechanic.getTargetIndices === "function") return mechanic.getTargetIndices(model);
    const tiles = Array.isArray(model?.tiles) ? model.tiles : [];
    return tiles.map((_, index) => mechanic.isTarget(model, index) ? index : -1).filter(index => index >= 0);
  }

  function getPresentation(type, model) {
    return requireMechanic(type).getPresentation(model);
  }

  function randomIndex(length, random) {
    const value = Number(random());
    const safeValue = Number.isFinite(value) ? Math.max(0, Math.min(0.999999999999, value)) : 0.5;
    return Math.floor(safeValue * length);
  }

  function shuffle(items, random) {
    for (let index = items.length - 1; index > 0; index--) {
      const swapIndex = randomIndex(index + 1, random);
      [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
    }
    return items;
  }

  function validateConfig({ colors, shapes, boardSize, targetCount }) {
    if (!Array.isArray(colors) || !colors.length || !Array.isArray(shapes) || !shapes.length) {
      throw new TypeError("Puzzles need at least one color and one shape.");
    }
    if (!Number.isInteger(boardSize) || boardSize < 1 || boardSize > 100) {
      throw new RangeError("Puzzle board size must be between 1 and 100.");
    }
    if (!Number.isInteger(targetCount) || targetCount < 1 || targetCount > boardSize) {
      throw new RangeError("Puzzle target count must fit on the board.");
    }
    if (colors.some(color => !color || typeof color.name !== "string" || typeof color.hex !== "string") ||
        shapes.some(shape => !shape || typeof shape.name !== "string" || typeof shape.glyph !== "string")) {
      throw new TypeError("Puzzle colors and shapes need names and display values.");
    }
  }

  function renderGrid({ grid, tiles, onSelect, columns = 4, decorateTile = null }) {
    if (!grid || typeof grid.replaceChildren !== "function" || !Array.isArray(tiles) ||
        typeof onSelect !== "function") {
      throw new TypeError("Puzzle rendering requires a grid, tiles, and a selection callback.");
    }

    grid.replaceChildren();
    grid.style.gridTemplateColumns = "repeat(" + columns + ",minmax(0,1fr))";
    const fragment = document.createDocumentFragment();
    const buttons = [];

    tiles.forEach((tile, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tile";
      button.setAttribute("aria-label", tile.color.name + " " + tile.shape.name);
      const symbol = document.createElement("span");
      symbol.style.color = tile.color.hex;
      symbol.style.display = "inline-block";
      symbol.textContent = tile.shape.glyph;
      if (Number.isFinite(tile.rotation)) {
        symbol.style.transform = "rotate(" + tile.rotation + "deg)";
      }
      button.appendChild(symbol);

      if (tile.decoy) {
        button.classList.add("tile-decoy");
        button.style.position = "relative";
        button.setAttribute("aria-label", "Decoy: " + tile.color.name + " " + tile.shape.name + ", marked with an exclamation point");
        const marker = document.createElement("span");
        marker.textContent = "!";
        marker.setAttribute("aria-hidden", "true");
        Object.assign(marker.style, {
          position: "absolute",
          top: "5px",
          right: "8px",
          width: "18px",
          height: "18px",
          borderRadius: "50%",
          lineHeight: "18px",
          fontSize: "12px",
          fontWeight: "900",
          color: "#ffffff",
          background: "#d94665",
          boxShadow: "0 0 0 2px rgba(20,24,44,.8)",
          pointerEvents: "none"
        });
        button.appendChild(marker);
      }

      if (typeof decorateTile === "function") decorateTile({ button, tile, index, symbol });
      button.addEventListener("click", () => onSelect(index, button));
      fragment.appendChild(button);
      buttons.push(button);
    });

    grid.appendChild(fragment);
    return buttons;
  }

  function createClassicModel(config, random) {
    validateConfig(config);
    const { colors, shapes, boardSize, targetCount } = config;
    if (colors.length * shapes.length < 2 && targetCount < boardSize) {
      throw new Error("Classic puzzles need at least one distinct distractor.");
    }

    const target = {
      color: colors[randomIndex(colors.length, random)],
      shape: shapes[randomIndex(shapes.length, random)]
    };
    const tiles = Array.from({ length: targetCount }, () => ({
      color: target.color,
      shape: target.shape,
      match: true
    }));

    while (tiles.length < boardSize) {
      const color = colors[randomIndex(colors.length, random)];
      const shape = shapes[randomIndex(shapes.length, random)];
      if (color.name === target.color.name && shape.name === target.shape.name) continue;
      tiles.push({ color, shape, match: false });
    }

    shuffle(tiles, random);
    return { target, tiles };
  }

  function getClassicPresentation(model) {
    return {
      instruction: "Find every " + model.target.color.name + " " + model.target.shape.name,
      symbol: model.target.shape.glyph,
      color: model.target.color.hex,
      symbols: [{ glyph: model.target.shape.glyph, color: model.target.color.hex }]
    };
  }

  function isClassicTarget(model, index) {
    return !!model.tiles[index]?.match;
  }

  register("classic", {
    generate: createClassicModel,
    getPresentation: getClassicPresentation,
    getTargetIndices(model) {
      return model.tiles.map((tile, index) => tile.match ? index : -1).filter(index => index >= 0);
    },
    isTarget: isClassicTarget,
    render({ grid, model, onSelect, columns = 4 }) {
      renderGrid({ grid, tiles: model.tiles, onSelect, columns });
    }
  });

  register("rotating", {
    generate(config, random) {
      validateConfig(config);
      const visibleShapes = config.shapes.filter(shape => shape.name !== "CIRCLE");
      if (!visibleShapes.length) throw new Error("Rotating puzzles need a shape with a visible orientation.");
      const targetShape = visibleShapes[randomIndex(visibleShapes.length, random)];
      const rotations = targetShape.name === "SQUARE" ? [0, 45] :
        targetShape.name === "DIAMOND" ? [0, 45] : [0, 45, 90, 135, 180, 225, 270, 315];
      const target = {
        color: config.colors[randomIndex(config.colors.length, random)],
        shape: targetShape,
        rotation: rotations[randomIndex(rotations.length, random)]
      };
      const tiles = Array.from({ length: config.targetCount }, () => ({ ...target, match: true }));
      while (tiles.length < config.boardSize) {
        const color = config.colors[randomIndex(config.colors.length, random)];
        const shape = visibleShapes[randomIndex(visibleShapes.length, random)];
        const options = shape.name === "SQUARE" ? [0, 45] :
          shape.name === "DIAMOND" ? [0, 45] : [0, 45, 90, 135, 180, 225, 270, 315];
        const rotation = options[randomIndex(options.length, random)];
        if (color.name === target.color.name && shape.name === target.shape.name && rotation === target.rotation) continue;
        tiles.push({ color, shape, rotation, match: false });
      }
      shuffle(tiles, random);
      return { target, tiles };
    },
    getPresentation(model) {
      return {
        instruction: "Find every " + model.target.color.name + " " + model.target.shape.name +
          " rotated " + model.target.rotation + "° clockwise",
        symbol: model.target.shape.glyph,
        color: model.target.color.hex,
        rotation: model.target.rotation,
        symbols: [{ glyph: model.target.shape.glyph, color: model.target.color.hex, rotation: model.target.rotation }]
      };
    },
    getTargetIndices(model) {
      return model.tiles.map((tile, index) => tile.match ? index : -1).filter(index => index >= 0);
    },
    isTarget: isClassicTarget,
    render({ grid, model, onSelect, columns = 4 }) {
      renderGrid({ grid, tiles: model.tiles, onSelect, columns });
    }
  });

  register("dual-rule", {
    generate(config, random) {
      validateConfig(config);
      if (config.colors.length * config.shapes.length < 2) {
        throw new Error("Dual-rule puzzles need at least two different color-and-shape pairs.");
      }
      const first = {
        color: config.colors[randomIndex(config.colors.length, random)],
        shape: config.shapes[randomIndex(config.shapes.length, random)]
      };
      let second = null;
      for (let attempt = 0; attempt < 100 && !second; attempt++) {
        const candidate = {
          color: config.colors[randomIndex(config.colors.length, random)],
          shape: config.shapes[randomIndex(config.shapes.length, random)]
        };
        if (candidate.color.name !== first.color.name || candidate.shape.name !== first.shape.name) second = candidate;
      }
      if (!second) throw new Error("Could not create a second distinct puzzle rule.");

      const firstCount = Math.ceil(config.targetCount / 2);
      const secondCount = config.targetCount - firstCount;
      const rules = [first, second];
      const tiles = [
        ...Array.from({ length: firstCount }, () => ({ ...first, match: true, ruleIndex: 0 })),
        ...Array.from({ length: secondCount }, () => ({ ...second, match: true, ruleIndex: 1 }))
      ];
      while (tiles.length < config.boardSize) {
        const color = config.colors[randomIndex(config.colors.length, random)];
        const shape = config.shapes[randomIndex(config.shapes.length, random)];
        const matchesRule = rules.some(rule => color.name === rule.color.name && shape.name === rule.shape.name);
        if (matchesRule) continue;
        tiles.push({ color, shape, match: false, ruleIndex: -1 });
      }
      shuffle(tiles, random);
      return { rules, tiles };
    },
    getPresentation(model) {
      const [first, second] = model.rules;
      return {
        instruction: "Find " + first.color.name + " " + first.shape.name + " AND " +
          second.color.name + " " + second.shape.name,
        symbol: first.shape.glyph + " + " + second.shape.glyph,
        color: "#75cfff",
        symbols: [
          { glyph: first.shape.glyph, color: first.color.hex },
          { glyph: second.shape.glyph, color: second.color.hex }
        ]
      };
    },
    getTargetIndices(model) {
      return model.tiles.map((tile, index) => tile.match ? index : -1).filter(index => index >= 0);
    },
    isTarget: isClassicTarget,
    render({ grid, model, onSelect, columns = 4 }) {
      renderGrid({ grid, tiles: model.tiles, onSelect, columns });
    }
  });

  register("decoy", {
    generate(config, random) {
      validateConfig(config);
      const target = {
        color: config.colors[randomIndex(config.colors.length, random)],
        shape: config.shapes[randomIndex(config.shapes.length, random)]
      };
      const tiles = Array.from({ length: config.targetCount }, () => ({ ...target, match: true, decoy: false }));
      const available = config.boardSize - config.targetCount;
      const decoyCount = Math.min(available, Math.max(1, Math.floor(available / 5)));
      for (let index = 0; index < decoyCount; index++) {
        tiles.push({ ...target, match: false, decoy: true });
      }
      while (tiles.length < config.boardSize) {
        const color = config.colors[randomIndex(config.colors.length, random)];
        const shape = config.shapes[randomIndex(config.shapes.length, random)];
        if (color.name === target.color.name && shape.name === target.shape.name) continue;
        tiles.push({ color, shape, match: false, decoy: false });
      }
      shuffle(tiles, random);
      return { target, tiles };
    },
    getPresentation(model) {
      return {
        instruction: "Find every " + model.target.color.name + " " + model.target.shape.name +
          ". Avoid decoys marked !",
        symbol: model.target.shape.glyph + "  !",
        color: model.target.color.hex,
        symbols: [{ glyph: model.target.shape.glyph, color: model.target.color.hex }],
        warning: true
      };
    },
    getTargetIndices(model) {
      return model.tiles.map((tile, index) => tile.match ? index : -1).filter(index => index >= 0);
    },
    isTarget: isClassicTarget,
    render({ grid, model, onSelect, columns = 4 }) {
      renderGrid({ grid, tiles: model.tiles, onSelect, columns });
    }
  });

  register("memory", {
    generate(config, random) {
      const model = requireMechanic("classic").generate(config, random);
      model.memory = true;
      return model;
    },
    getPresentation(model) {
      const presentation = getClassicPresentation(model);
      return {
        ...presentation,
        instruction: "MEMORIZE: " + presentation.instruction,
        status: "Study the board! All tiles hide after a short preview."
      };
    },
    getTargetIndices(model) {
      return model.tiles.map((tile, index) => tile.match ? index : -1).filter(index => index >= 0);
    },
    isTarget: isClassicTarget,
    render({ grid, model, onSelect, columns = 4 }) {
      const buttons = renderGrid({ grid, tiles: model.tiles, onSelect, columns });
      buttons.forEach(button => { button.disabled = true; });
      const timer = setTimeout(() => {
        buttons.forEach(button => {
          button.textContent = "?";
          button.classList.add("memory-hidden");
          button.setAttribute("aria-label", "Hidden tile — choose if it matched the rule");
          button.disabled = false;
        });
      }, 1800);
      return { timer };
    }
  });

  window.FocusForgePuzzleEngine = Object.freeze({
    register,
    generate,
    render,
    isTarget,
    getTargetIndices,
    getPresentation
  });
})();
