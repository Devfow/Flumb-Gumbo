# Adventures in Lepidoptera 3D
## Briefing for the next Claude session

---

## What this project is

A 3D browser-based evolution and genetics simulation — **butterflies and flowers
sharing a universal DNA system**, built on top of the engine developed for
*Flumb Gumbo Garden*. The working title is **Adventures in Lepidoptera 3D**.

The previous butterfly project the developer worked on got stuck because children
didn't visually read as related to their parents, even when inheritance was
mathematically correct. This project fixes that with a nucleotide-level genome.

---

## The base engine — read this first

The engine lives in:

```
FlumbGumboEvolution/flumb-gumbo-garden.html   (main sim, ~2400 lines)
FlumbGumboEvolution/flumb-gumbo-generator-v12.html  (genome editor)
```

Run it with:
```
python -m http.server 7890
```
then open `http://localhost:7890/flumb-gumbo-garden.html`

### What the engine already has (reuse all of this)
- Three.js scene: renderer, camera, OrbitControls, skybox, fog, floor
- Configurable start screen with sliders (pop cap, garden size, longevity, etc.)
- Simulation loop with `dt`-scaled physics, wander-target locomotion
- Sprite-based creatures using `CanvasTexture` portraits rendered offscreen
- Breeding / crossover / mutation system
- Food pellet system (attraction, eating, life restore, speed burst)
- Particle system for birth/death ceremonies
- Web Audio API sound system (birth tones, death, ambient drone)
- Trait evolution chart (live line graph)
- Speciation detection with torus ring markers
- Floating HTML name labels in 3D screen-space
- Memorial wall (deceased portraits in stats panel)
- Save / load garden state via `localStorage`
- Challenge / evolutionary pressure system (4 modes)
- Sculpt tool (attract/repel force field at cursor)
- Light/dark theme toggle

### What needs to be replaced / redesigned
- The **SDF raymarched blob renderer** → replaced with 2D canvas butterfly/flower renderer
- The **float-vector genome** → replaced with the nucleotide chromosome system below
- Creature movement → graceful flapping flight + flower stillness
- Food pellets → flowers with regrowable nectar

---

## The genome system — the core design decision

### Nucleotides
Internally: `0 1 2 3`
Displayed / exported: `A T G C`

Each gene is encoded by **3 nucleotides (a codon)** → `4^3 = 64` possible values (0–63).
- Continuous traits: `codon_value / 63` → `0.0 – 1.0`
- Boolean traits: `codon_value > 32` → expressed
- Discrete traits: `Math.floor((codon_value / 63) * N)` → pick from N options

### Diploid chromosomes
Every organism has **6 chromosome pairs** (12 chromosomes total).
Each chromosome is a flat array of nucleotides: `8 genes × 3 nucleotides = 24 ints`.

```
Chromosome 1  BODY PLAN
  gene 0  has_head         boolean
  gene 1  has_thorax       boolean
  gene 2  has_abdomen      boolean
  gene 3  has_wings        boolean   — butterfly if > 0.5
  gene 4  leg_count        0–6 discrete
  gene 5  has_antennae     boolean
  gene 6  has_proboscis    boolean   — butterfly if > 0.4
  gene 7  body_width       continuous

Chromosome 2  WING MORPHOLOGY
  gene 0  wing_span        continuous
  gene 1  wing_elongation  continuous
  gene 2  forewing_width   continuous
  gene 3  hindwing_size    continuous
  gene 4  tail_length      continuous
  gene 5  vein_density     continuous
  gene 6  wing_texture     0–3 discrete (smooth/veined/fuzzy/scaled)
  gene 7  wing_opacity     continuous

Chromosome 3  PRIMARY COLOR
  gene 0  primary_hue      0–360
  gene 1  primary_sat      continuous
  gene 2  primary_light    continuous
  gene 3  secondary_hue    0–360
  gene 4  secondary_sat    continuous
  gene 5  secondary_light  continuous
  gene 6  tertiary_hue     0–360
  gene 7  iridescence      continuous

Chromosome 4  PATTERN        ← THE KEY CHROMOSOME for cross-species splicing
  gene 0  pattern_type     0–7 discrete (solid/stripes/spots/gradient/eyespot/mosaic/bands/marbling)
  gene 1  pattern_scale    continuous
  gene 2  pattern_density  continuous
  gene 3  pattern_contrast continuous
  gene 4  pattern_symmetry continuous
  gene 5  coverage         continuous (% of wing/petal covered)
  gene 6  border_width     continuous
  gene 7  border_pattern   0–3 discrete

Chromosome 5  BEHAVIOUR
  gene 0  flight_speed     continuous
  gene 1  flight_style     continuous  (0=glide, 1=dart)
  gene 2  gregariousness   continuous
  gene 3  nectar_affinity  continuous
  gene 4  territory_size   continuous
  gene 5  activity_level   continuous
  gene 6  lifespan_mod     continuous
  gene 7  migration_urge   continuous

Chromosome 6  FLORA
  gene 0  petal_count      0–12 discrete  — flower if > 0.5
  gene 1  petal_length     continuous
  gene 2  petal_width      continuous
  gene 3  petal_shape      0–3 discrete (oval/pointed/lobed/ruffled)
  gene 4  stem_height      continuous   — flower if > 0.4
  gene 5  stem_thickness   continuous
  gene 6  leaf_count       0–8 discrete
  gene 7  nectar_richness  continuous
```

### Entity type detection (from genome, not hardcoded)
```javascript
function getEntityType(phenotype) {
  const isButterfly = phenotype.has_wings && phenotype.has_proboscis;
  const isFlower    = phenotype.petal_count >= 3 && phenotype.stem_height > 0.4;
  if (isButterfly && !isFlower) return 'butterfly';
  if (isFlower && !isButterfly) return 'flower';
  if (isButterfly && isFlower)  return 'hybrid';  // mutation surprise
  return 'organism';  // undefined form
}
```

### Phenotype expression (diploid rules)
```javascript
// Both homologs read; dominance rule varies by gene type
function readCodon(chromosome, geneIndex) {
  const pos = geneIndex * 3;
  return chromosome[pos] * 16 + chromosome[pos+1] * 4 + chromosome[pos+2]; // 0–63
}

function getPhenotype(dna, chrIdx, geneIdx, type = 'continuous') {
  const a = readCodon(dna[chrIdx][0], geneIdx);  // homolog A
  const b = readCodon(dna[chrIdx][1], geneIdx);  // homolog B
  switch (type) {
    case 'boolean':    return (a > 32 || b > 32);            // dominant presence
    case 'dominant':   return Math.max(a, b) / 63;           // higher allele wins
    case 'continuous': return (a + b) / 2 / 63;              // co-dominance blend
    case 'discrete':   return Math.round((Math.max(a,b)/63)); // pick dominant
  }
}
```

### Breeding (crossover + mutation)
```javascript
function makeGamete(dna) {
  // For each chromosome pair, contribute one homolog with crossover
  return dna.map(pair => {
    const [a, b] = pair;
    const crossover = Math.floor(Math.random() * a.length);
    const gamete = [
      ...a.slice(0, crossover),
      ...b.slice(crossover)
    ];
    // Point mutation
    return gamete.map(n =>
      Math.random() < MUTATION_RATE ? Math.floor(Math.random() * 4) : n
    );
  });
}

function breedDNA(dnaA, dnaB) {
  const gameteA = makeGamete(dnaA);
  const gameteB = makeGamete(dnaB);
  // Each chromosome pair: one from each parent
  return gameteA.map((chrA, i) => [chrA, gameteB[i]]);
}
```

---

## Why children will look like their parents this time

- **Pattern type** uses dominant expression → child always shows one exact parent pattern
- **Primary hue** uses co-dominant blend → color obviously interpolates
- A typical mutation flips 1–2 nucleotides → changes 1 codon → shifts 1 trait slightly
- You can display the chromosome diff (highlight changed codons in amber) so the relationship is literally visible

---

## The gene splicing mechanic (CRISPR interface)

Select a butterfly + a flower simultaneously. A "🧬 Splice" button appears.

Opens a modal with both genomes displayed side by side:
```
BUTTERFLY  CHR 4          FLOWER  CHR 4
ATG·GCA·TTT·CGG·...       ATG·GCC·TTT·CGA·...
pat eysp scl dens ...     pat  sol scl dens ...
```

Click a gene row to transfer it from one organism to the other.
The portrait re-renders live as you edit.
Confirm → the organism's DNA is permanently modified, particle burst plays.

This works because both the wing renderer AND the petal renderer read from
chromosome 4 for their pattern. No translation layer — it's the same data.

---

## The renderer (what needs to be built)

Replace the SDF raymarcher with a **2D canvas butterfly renderer**:

```javascript
function renderButterfly(canvas, phenotype) {
  const ctx = canvas.getContext('2d');
  // 1. Draw forewings as bezier curves (symmetric about vertical axis)
  // 2. Draw hindwings
  // 3. Apply pattern texture using phenotype.pattern_type, .primary_hue, etc.
  // 4. Draw narrow segmented body on top
  // 5. Draw antennae as curved lines with club tips
  // 6. Add iridescence shimmer layer (globalCompositeOperation: 'screen')
}

function renderFlower(canvas, phenotype) {
  const ctx = canvas.getContext('2d');
  // 1. Draw stem (line with slight curve)
  // 2. Draw leaves
  // 3. Draw petals radially (count and shape from genome)
  //    — petal fill uses same primary_hue, pattern_type, coverage as butterfly wings
  // 4. Draw center disc
}
```

Both call `getPhenotype(dna, 3, ...)` for color and `getPhenotype(dna, 4, ...)` for
pattern. Same genes, different visual output. That's the whole point.

---

## Wing animation

Butterflies flap. Each frame:
```javascript
// In the animate loop, per butterfly sprite:
const flapAngle = Math.sin(simTime * (4 + phenotype.flight_speed * 8) + c.breathPhase);
// Scale x-axis of sprite to simulate wing fold (0.4 at bottom of flap, 1.0 at top)
const xScale = 0.4 + 0.6 * (flapAngle * 0.5 + 0.5);
c.sprite.scale.x = baseScale * xScale;
```

Gliding butterflies: slow flap rate, wider wings. Darting: fast flap, smaller amplitude.
Flowers: very slight sway using a slow sine on position.y.

---

## Flower nectar system

Flowers replace the food pellet system:

- Flowers are spawned at init (configurable count on start screen)
- Each flower has `nectarLevel: 1.0` that slowly refills (`+= 0.0001 * dt * 60`)
- When `nectarLevel < 0.2` flower wilts (portrait darkens, slight droop)
- Butterflies within `NECTAR_RANGE` are attracted to flowers with nectar
- On landing: butterfly's `simAge` reduced (life restored), flower's `nectarLevel -= 0.4`
- Flowers do NOT die from age — they persist and wilt/bloom cyclically
- Butterfly population is naturally limited by flower density (not just overcrowding)

---

## Start screen config sliders (additions for lepidoptera)

Keep all existing sliders from the garden, add:
- **Flower Density** — how many flowers spawned initially (2–30)
- **Nectar Regrow Rate** — how fast flowers refill (slow/medium/fast)
- **Flight Elegance** — scales flight smoothness (affects wander-target lerp)
- **Enable Hybridization** — toggles whether butterfly+flower can produce hybrid offspring

---

## Session 1 goal

1. Create `lepidoptera.html` forked from `flumb-gumbo-garden.html`
2. Implement the DNA data structures and helper functions
3. Build the butterfly canvas renderer (wings + body + antennae, pattern applied)
4. Get two butterflies moving around, breeding, and producing visually-related children
5. Verify that changing one codon in the pattern chromosome changes the portrait live

Session 2: flower renderer, nectar system, CRISPR splice UI
Session 3: polish, hybridization, advanced flight behaviors

---

## Important notes from the developer

- They care deeply that children **visually look like their parents** — this was the
  failure mode of their previous butterfly project. Prioritize visual inheritance clarity
  above all other features.
- The nucleotide string should be **copy-pasteable** as plain text (e.g., into a file
  or a chat message) so the developer can share genomes.
- "Everything alive has DNA" — a flower is not hardcoded. It's an organism whose
  wing genes are suppressed and whose flora genes are expressed. This should feel
  philosophically consistent in the code, not hacked.
- The developer has good aesthetic taste and enjoys visual polish. Take time on the
  renderer even in early sessions.
