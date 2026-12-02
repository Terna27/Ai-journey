import test from "node:test";
import assert from "node:assert/strict";

import { formatDisplayLabel } from "../utils/displayLabels.ts";

test("formatDisplayLabel removes standalone straight and curly 'n tokens", () => {
  assert.equal(formatDisplayLabel("Chill ’n Focus"), "Chill Focus");
  assert.equal(formatDisplayLabel("Chill 'n Focus"), "Chill Focus");
  assert.equal(formatDisplayLabel("Chill ’N Focus"), "Chill Focus");
  assert.equal(formatDisplayLabel("Chill 'N Focus"), "Chill Focus");
});

test("formatDisplayLabel collapses extra spaces and trims edges", () => {
  assert.equal(formatDisplayLabel("  Chill   ’n   Focus  "), "Chill Focus");
  assert.equal(formatDisplayLabel("’n Focus"), "Focus");
  assert.equal(formatDisplayLabel("Chill ’n"), "Chill");
  assert.equal(formatDisplayLabel("Vibe ’n Chill ’n Focus"), "Vibe Chill Focus");
});

test("formatDisplayLabel leaves normal words and contractions intact", () => {
  assert.equal(formatDisplayLabel("What's your mood?"), "What's your mood?");
  assert.equal(formatDisplayLabel("Afrobeats"), "Afrobeats");
  assert.equal(formatDisplayLabel("Rock'n'Roll"), "Rock'n'Roll");
  assert.equal(formatDisplayLabel(""), "");
  assert.equal(formatDisplayLabel(null), "");
  assert.equal(formatDisplayLabel(undefined), "");
});
