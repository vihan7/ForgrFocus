/* =========================================
   FOCUSFORGE PUZZLE ENGINE
   Mechanics are registered independently from campaign flow.
========================================= */

(() => {
  "use strict";

  const mechanics = new Map();

  function requireMechanic(type) {
    const mechanic = mechanics.get(type);
    if (!mechanic) {
      throw new Error("Unknown FocusForge puzzle mechanic: " + type);
    }
    return mechanic;
  }

  function register(type, mechanic) {
    if (typeof type !== "string" || !/^[a-z][a-z0-9-]*$/.test(type)) {
      throw new TypeError("Puzzle mechanic names must be lowercase identifiers.");
    }
    if (mechanics.has(type)) {
      throw new Error("Puzzle mechanic already registered: " + type);
    }
    if (
      !mechanic ||
      typeof mechanic.generate !== "function" ||
      typeof mechanic.render !== "function" ||
      typeof mechanic.isTarget !== "function" ||
      typeof mechanic.getPresentation !== "function"
    ) {
      throw new TypeError("A puzzle mechanic must provide generate, render, isTarget, and getPresentation.");
    }
    mechanics.set(type, Object.freeze(mechanic));
  }

  function generate(type, config, random = Math.random) {
    if (typeof random !== "function") {
      throw new TypeError("The puzzle random source must be a function.");
    }
    return requireMechanic(type).generate(config, random);
  }

  function render(type, context) {
    return requireMechanic(type).render(context);
  }

  function isTarget(type, model, index) {
    return !!requireMechanic(type).isTarget(model, index);
  }

  function getTargetIndices(type, model) {
    const mechanic = requireMechanic(type);
    if (typeof mechanic.getTargetIndices === "function") {
      return mechanic.getTargetIndices(model);
    }
    const tiles = Array.isArray(model?.tiles) ? model.tiles : [];
    return tiles.map((_, index) => mechanic.isTarget(model, index) ? index : -1)
      .filter(index => index >= 0);
  }

  function getPresentation(type, model) {
    return requireMechanic(type).getPresentation(model);
  }

  function randomIndex(length, random) {
    const value = Number(random());
    const safeValue = Number.isFinite(value) ? Math.max(0, Math.min(0.999999999999, value)) : 0.5;
    return Math.floor(safeValue * length);
  }

  register("classic", {
    generate({ colors, shapes, boardSize, targetCount }, random) {
      if (!Array.isArray(colors) || !colors.length || !Array.isArray(shapes) || !shapes.length) {
        throw new TypeError("Classic puzzles need at least one color and one shape.");
      }
      if (!Number.isInteger(boardSize) || boardSize < 1 || boardSize > 100) {
        throw new RangeError("Classic puzzle board size must be between 1 and 100.");
      }
      if (!Number.isInteger(targetCount) || targetCount < 1 || targetCount > boardSize) {
        throw new RangeError("Classic puzzle target count must fit on the board.");
      }
      if (colors.some(color => !color || typeof color.name !== "string" || typeof color.hex !== "string") ||
          shapes.some(shape => !shape || typeof shape.name !== "string" || typeof shape.glyph !== "string")) {
        throw new TypeError("Classic puzzle colors and shapes need names and display values.");
      }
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

      for (let index = tiles.length - 1; index > 0; index--) {
        const swapIndex = randomIndex(index + 1, random);
        [tiles[index], tiles[swapIndex]] = [tiles[swapIndex], tiles[index]];
      }

      return { target, tiles };
    },

    getPresentation(model) {
      return {
        instruction: "Find every " + model.target.color.name + " " + model.target.shape.name,
        symbol: model.target.shape.glyph,
        color: model.target.color.hex
      };
    },

    getTargetIndices(model) {
      return model.tiles.map((tile, index) => tile.match ? index : -1)
        .filter(index => index >= 0);
    },

    isTarget(model, index) {
      return !!model.tiles[index]?.match;
    },

    render({ grid, model, onSelect, columns = 4 }) {
      if (!grid || typeof grid.replaceChildren !== "function" || !Array.isArray(model?.tiles) ||
          typeof onSelect !== "function") {
        throw new TypeError("Classic puzzle rendering requires a grid, puzzle model, and selection callback.");
      }

      grid.replaceChildren();
      grid.style.gridTemplateColumns = "repeat(" + columns + ",minmax(0,1fr))";
      const fragment = document.createDocumentFragment();

      model.tiles.forEach((tile, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "tile";
        button.setAttribute("aria-label", tile.color.name + " " + tile.shape.name);

        const symbol = document.createElement("span");
        symbol.style.color = tile.color.hex;
        symbol.textContent = tile.shape.glyph;
        button.appendChild(symbol);

        button.addEventListener("click", () => onSelect(index, button));
        fragment.appendChild(button);
      });

      grid.appendChild(fragment);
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
