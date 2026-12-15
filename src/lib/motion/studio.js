import * as THREE4 from "three";
// src/lib/motion/motions.js
import * as THREE2 from "three";
// src/lib/motion/motions-more.js
import * as THREE from "three";
var TAU = Math.PI * 2;
var ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
var wrap = (v, len) => (v % len + len) % len;
var rand = (i, k = 0) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
var fitDist = (w, h, aspect, fov) => {
  const t = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  return Math.max(h / 2 / t, w / 2 / (t * aspect));
};
var R = (key, label, min, max, step, value, rebuild = false) => ({ key, label, min, max, step, value, rebuild });
var golden = Math.PI * (3 - Math.sqrt(5));
var stepped = (p, steps) => {
  const f = p * steps, b = Math.floor(f);
  return b + ease(Math.min(1, (f - b) / 0.6));
};
var MORE = [
  /* ---------------- rings & globes ---------------- */
  {
    id: "inside",
    name: "Inside Sphere",
    group: "Rings & globes",
    params: [R("count", "Cards", 40, 180, 1, 90, true), R("size", "Card size", 0.5, 1.6, 0.01, 1, true), R("turns", "Turns per loop", -2, 2, 1, 1), R("tilt", "Tilt", -0.6, 0.6, 0.01, 0.15)],
    build({ group, card, M }) {
      const n = M.count, rad = Math.sqrt(n * card.aspect / (4 * Math.PI)) * 1.3;
      const ball = new THREE.Group();
      group.add(ball);
      for (let i = 0; i < n; i++) {
        const y = 1 - i / (n - 1) * 2, r = Math.sqrt(1 - y * y), th = golden * i;
        const c = card(i);
        c.scale.setScalar(M.size);
        c.position.set(Math.cos(th) * r * rad, y * rad, Math.sin(th) * r * rad);
        c.lookAt(0, 0, 0);
        ball.add(c);
      }
      return {
        update(p, M2) {
          group.rotation.x = M2.tilt;
          ball.rotation.y = p * TAU * M2.turns;
        },
        camera: () => ({ pos: [0, 0, rad * 0.35], at: [0, 0, -rad], fov: 64, fade: [rad * 1.2, rad * 2.4] })
      };
    }
  },
  {
    id: "totem",
    name: "Totem",
    group: "Rings & globes",
    params: [R("rings", "Rings", 2, 8, 1, 5, true), R("perRing", "Cards per ring", 6, 20, 1, 11, true), R("turns", "Turns per loop", 1, 3, 1, 1), R("tilt", "Tilt", 0, 0.8, 0.01, 0.18), R("twist", "Twist between rings", 0, 1, 0.01, 0.3)],
    build({ group, card, M }) {
      const rad = M.perRing * card.aspect * 1.06 / TAU, rings = [];
      let k = 0;
      for (let r = 0; r < M.rings; r++) {
        const g = new THREE.Group();
        g.position.y = (r - (M.rings - 1) / 2) * 1.12;
        group.add(g);
        rings.push(g);
        for (let i = 0; i < M.perRing; i++) {
          const c = card(k++), a = i / M.perRing * TAU;
          c.position.set(Math.sin(a) * rad, 0, Math.cos(a) * rad);
          c.rotation.y = a;
          g.add(c);
        }
      }
      return {
        update(p, M2) {
          group.rotation.x = M2.tilt;
          rings.forEach((g, r) => g.rotation.y = (r % 2 ? -1 : 1) * p * TAU * M2.turns + r * M2.twist);
        },
        camera: (aspect) => {
          const d = fitDist(rad * 2.5, M.rings * 1.15 + 1.4, aspect, 32);
          return { pos: [0, d * 0.1, d], at: [0, 0, 0], fov: 32, fade: [d * 0.8, d + rad * 1.3] };
        }
      };
    }
  },
  {
    id: "rolodex",
    name: "Rolodex",
    group: "Rings & globes",
    params: [R("count", "Cards", 8, 28, 1, 14, true), R("spacing", "Spacing", 0.9, 1.6, 0.01, 1.08, true), R("turns", "Turns per loop", -3, 3, 1, 1), R("yaw", "Turn sideways", -0.8, 0.8, 0.01, 0.35)],
    build({ group, card, M }) {
      const n = M.count, rad = n * M.spacing / TAU, drum = new THREE.Group();
      group.add(drum);
      for (let i = 0; i < n; i++) {
        const c = card(i), a = i / n * TAU;
        c.position.set(0, Math.sin(a) * rad, Math.cos(a) * rad);
        c.rotation.x = -a;
        drum.add(c);
      }
      return {
        update(p, M2) {
          group.rotation.y = M2.yaw;
          drum.rotation.x = p * TAU * M2.turns;
        },
        camera: (aspect) => {
          const d = fitDist(card.aspect * 2.2, rad * 2.6, aspect, 30);
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 30, fade: [d * 0.8, d + rad * 1.2] };
        }
      };
    }
  },
  {
    id: "wheel",
    name: "Ferris Wheel",
    group: "Rings & globes",
    params: [R("count", "Cards", 6, 20, 1, 12, true), R("radius", "Radius", 2, 7, 0.1, 2.6, true), R("turns", "Turns per loop", -2, 2, 1, 1), R("lean", "Lean back", 0, 0.9, 0.01, 0.25)],
    build({ group, card, M }) {
      const n = M.count, cards = [];
      for (let i = 0; i < n; i++) {
        const c = card(i);
        group.add(c);
        cards.push(c);
      }
      return {
        update(p, M2) {
          group.rotation.x = -M2.lean;
          cards.forEach((c, i) => {
            const a = i / n * TAU + p * TAU * M2.turns;
            c.position.set(Math.cos(a) * M2.radius, Math.sin(a) * M2.radius, 0);
          });
        },
        camera: (aspect, M2) => {
          const d = fitDist(M2.radius * 2 + card.aspect + 0.6, M2.radius * 2 + 1.6, aspect, 32);
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 32, fade: [d * 1.2, d * 2] };
        }
      };
    }
  },
  {
    id: "bloom",
    name: "Bloom",
    group: "Rings & globes",
    params: [R("petals", "Petals", 5, 16, 1, 9, true), R("layers", "Layers", 1, 3, 1, 2, true), R("open", "Open", 0, 1.4, 0.01, 0.8), R("breathe", "Breathe", 0, 1, 0.01, 0.5), R("spin", "Spin per loop", -1, 1, 1, 1)],
    build({ group, card, M }) {
      const petals = [];
      let k = 0;
      for (let l = 0; l < M.layers; l++) for (let i = 0; i < M.petals; i++) {
        const stem = new THREE.Group();
        stem.rotation.z = i / M.petals * TAU + l * (Math.PI / M.petals);
        group.add(stem);
        const hinge = new THREE.Group();
        hinge.position.y = 0.4 + l * 0.35;
        stem.add(hinge);
        const c = card(k++);
        c.rotation.z = -Math.PI / 2;
        c.position.y = card.aspect / 2;
        c.position.z = -l * 0.05;
        hinge.add(c);
        petals.push({ hinge, l });
      }
      return {
        update(p, M2) {
          const o = M2.open * (1 - M2.breathe * 0.5 * (1 + Math.cos(p * TAU)));
          petals.forEach(({ hinge, l }) => hinge.rotation.x = o * (1 - l * 0.25));
          group.rotation.z = p * TAU * M2.spin * 0.25;
        },
        camera: (aspect, M2) => {
          const s = (card.aspect + 0.4 + M2.layers * 0.35) * 2.3;
          const d = fitDist(s, s, aspect, 32);
          return { pos: [0, -d * 0.15, d], at: [0, 0, 0], fov: 32, fade: [d * 1.2, d * 2] };
        }
      };
    }
  },
  {
    id: "vortex",
    name: "Vortex",
    group: "Rings & globes",
    params: [R("count", "Cards", 16, 70, 1, 30, true), R("arms", "Arms", 1, 5, 1, 3, true), R("twist", "Twist", 0.5, 4, 0.05, 1.8), R("loops", "Flow per loop", 1, 3, 1, 1), R("size", "Card size", 0.5, 2, 0.01, 1.6, true)],
    build({ group, card, M }) {
      const n = M.count, cards = [];
      for (let i = 0; i < n; i++) {
        const c = card(i);
        c.scale.setScalar(M.size);
        group.add(c);
        cards.push(c);
      }
      return {
        update(p, M2) {
          cards.forEach((c, i) => {
            const arm = i % M2.arms, k = wrap(Math.floor(i / M2.arms) / Math.ceil(n / M2.arms) + p * M2.loops, 1);
            const r = 0.6 + (1 - k) * 7, a = arm / M2.arms * TAU + (1 - k) * M2.twist * Math.PI;
            c.position.set(Math.cos(a) * r, Math.sin(a) * r, -k * 6);
            c.rotation.z = a + Math.PI / 2;
            c.scale.setScalar(M2.size * (0.35 + (1 - k) * 0.65));
            c.material.uniforms.opacity.value = Math.min(1, (1 - k) * 6, k * 10);
          });
        },
        camera: (aspect) => {
          const d = fitDist(15, 15, aspect, 40);
          return { pos: [0, 0, d], at: [0, 0, -2], fov: 40, fade: [d * 1.2, d * 2] };
        }
      };
    }
  },
  /* ---------------- depth ---------------- */
  {
    id: "parallax",
    name: "Parallax Layers",
    group: "Depth",
    params: [R("layers", "Layers", 2, 5, 1, 4, true), R("per", "Cards per layer", 4, 14, 1, 8, true), R("pan", "Pan", 0, 6, 0.1, 3), R("spread", "Spread", 4, 14, 0.1, 6.5, true)],
    build({ group, card, M }) {
      let k = 0;
      for (let l = 0; l < M.layers; l++) for (let i = 0; i < M.per; i++) {
        const c = card(k++);
        const z = -l * 5;
        c.position.set((rand(k, 1) - 0.5) * M.spread * (1 + l * 0.6), (rand(k, 2) - 0.5) * M.spread * 0.7 * (1 + l * 0.5), z + (rand(k, 3) - 0.5));
        c.scale.setScalar(1.4 - l * 0.1);
        c.rotation.z = (rand(k, 4) - 0.5) * 0.2;
        group.add(c);
      }
      const cam = { x: 0 };
      return {
        update(p, M2) {
          cam.x = Math.sin(p * TAU) * M2.pan;
          group.position.x = -cam.x * 0;
          group.userData.pan = cam.x;
        },
        camera: (aspect, M2) => {
          const x = group.userData.pan || 0;
          const d = fitDist(M2.spread * 0.9, M2.spread * 0.7, aspect, 40);
          return { pos: [x, 0, d], at: [x * 0.4, 0, -6], fov: 40, fade: [d + 14, d + 26] };
        }
      };
    }
  },
  {
    id: "diagonal",
    name: "Diagonal Run",
    group: "Depth",
    params: [R("count", "Cards", 6, 20, 1, 11, true), R("angle", "Angle", 0.2, 1.3, 0.01, 0.7), R("gap", "Gap", 1, 2.2, 0.01, 1.35, true), R("loops", "Run per loop", 1, 3, 1, 1), R("face", "Face the camera", 0, 1, 0.01, 0.5)],
    build({ group, card, M }) {
      const n = M.count, step = card.aspect * M.gap * 0.7, len = n * step, cards = [];
      for (let i = 0; i < n; i++) {
        const c = card(i);
        group.add(c);
        cards.push(c);
      }
      return {
        update(p, M2) {
          cards.forEach((c, i) => {
            const s = wrap(i * step + p * M2.loops * len, len) - len / 2;
            c.position.set(Math.cos(M2.angle) * s, 0, -Math.sin(M2.angle) * s);
            c.rotation.y = M2.angle * (1 - M2.face) - 0;
            c.material.uniforms.opacity.value = Math.min(1, (len / 2 - Math.abs(s)) * 0.9);
          });
        },
        camera: (aspect) => {
          const d = fitDist(card.aspect * 4, 2.6, aspect, 32);
          return { pos: [0.5, 0.6, d], at: [0, 0, -1], fov: 32, fade: [d * 1.1, d * 2.2] };
        }
      };
    }
  },
  /* ---------------- walls & strips ---------------- */
  {
    id: "mosaic",
    name: "Mosaic Drift",
    group: "Walls & strips",
    params: [R("cols", "Columns", 3, 9, 1, 6, true), R("tilt", "Tilt back", 0, 1, 0.01, 0.35), R("turn", "Turn", -0.8, 0.8, 0.01, -0.3), R("loops", "Scroll per loop", 1, 3, 1, 1)],
    build({ group, card, M }) {
      const plane = new THREE.Group();
      group.add(plane);
      const cw = card.aspect * 1.06, cols = [];
      let k = 0;
      for (let c = 0; c < M.cols; c++) {
        const items = [], big = c % 2 === 0;
        const s = big ? 1.25 : 0.95, pitch = s * 1.08, rows = Math.ceil(9 / s);
        for (let r = 0; r < rows; r++) {
          const m = card(k++);
          m.scale.setScalar(s);
          m.position.x = (c - (M.cols - 1) / 2) * cw * 1.12;
          plane.add(m);
          items.push(m);
        }
        cols.push({ items, pitch, total: pitch * rows, speed: c % 3 + 1, dir: c % 2 ? 1 : -1 });
      }
      return {
        update(p, M2) {
          plane.rotation.set(-M2.tilt, M2.turn, 0);
          cols.forEach((col) => col.items.forEach((m, r) => m.position.y = wrap(r * col.pitch + col.dir * p * M2.loops * col.total, col.total) - col.total / 2));
        },
        camera: (aspect, M2) => {
          const d = fitDist(Math.min(M2.cols * cw * 1.1, 10), 7, aspect, 34);
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 34, fade: [d * 0.9, d * 1.7] };
        }
      };
    }
  },
  {
    id: "feed",
    name: "Phone Feed",
    group: "Walls & strips",
    params: [R("tilt", "Tilt back", 0, 1.1, 0.01, 0.55), R("turn", "Turn", -0.9, 0.9, 0.01, 0.4), R("gap", "Gap", 0.02, 0.5, 0.01, 0.12, true), R("loops", "Scroll per loop", 1, 3, 1, 1), R("count", "Cards", 5, 14, 1, 8, true)],
    build({ group, card, M }) {
      const plane = new THREE.Group();
      group.add(plane);
      const pitch = 1 + M.gap, total = pitch * M.count, items = [];
      for (let i = 0; i < M.count; i++) {
        const m = card(i);
        m.scale.setScalar(1.6);
        plane.add(m);
        items.push(m);
      }
      return {
        update(p, M2) {
          plane.rotation.set(-M2.tilt, M2.turn, 0.05);
          items.forEach((m, i) => m.position.y = (wrap(i * pitch - p * M2.loops * total, total) - total / 2) * 1.6);
        },
        camera: (aspect) => {
          const d = fitDist(card.aspect * 2.4, 6, aspect, 34);
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 34, fade: [d * 0.8, d * 1.5] };
        }
      };
    }
  },
  {
    id: "columns",
    name: "Column Drift",
    group: "Walls & strips",
    params: [R("cols", "Columns", 3, 9, 1, 5, true), R("rows", "Rows", 3, 8, 1, 5, true), R("depth", "Depth between columns", 0, 3, 0.01, 1.2, true), R("loops", "Scroll per loop", 1, 3, 1, 1), R("angle", "View angle", -0.8, 0.8, 0.01, 0.4)],
    build({ group, card, M }) {
      const cw = card.aspect * 1.12, pitch = 1.12, total = pitch * M.rows, cols = [];
      let k = 0;
      for (let c = 0; c < M.cols; c++) {
        const items = [];
        for (let r = 0; r < M.rows; r++) {
          const m = card(k++);
          m.position.set((c - (M.cols - 1) / 2) * cw, 0, -Math.abs(c - (M.cols - 1) / 2) * M.depth);
          group.add(m);
          items.push(m);
        }
        cols.push({ items, dir: c % 2 ? 1 : -1 });
      }
      return {
        update(p, M2) {
          group.rotation.y = M2.angle;
          cols.forEach((col) => col.items.forEach((m, r) => m.position.y = wrap(r * pitch + col.dir * p * M2.loops * total, total) - total / 2));
        },
        camera: (aspect) => {
          const d = fitDist(M.cols * cw * 0.95, total * 0.75, aspect, 34);
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 34, fade: [d * 0.9, d * 1.7] };
        }
      };
    }
  },
  /* ---------------- carousels ---------------- */
  {
    id: "coverflowv",
    name: "Cover Flow Vertical",
    group: "Carousels",
    params: [R("count", "Cards", 5, 16, 1, 9, true), R("angle", "Angle", 0.2, 1.4, 0.01, 1), R("gap", "Gap", 0.1, 0.8, 0.01, 0.32), R("stepsPerLoop", "Steps per loop", 1, 16, 1, 9), R("lift", "Front lift", 0, 1.2, 0.01, 0.6)],
    build({ group, card, M }) {
      const n = M.count, cards = [];
      for (let i = 0; i < n; i++) {
        const c = card(i);
        group.add(c);
        cards.push(c);
      }
      return {
        update(p, M2) {
          const pos = stepped(p, M2.stepsPerLoop) * (n / M2.stepsPerLoop);
          cards.forEach((c, i) => {
            const s = wrap(i - pos + n / 2, n) - n / 2, side = Math.sign(s), a = Math.min(1, Math.abs(s));
            c.position.set(0, -(side * (0.62 * a + (Math.abs(s) - a) * M2.gap)), M2.lift * (1 - a) - Math.abs(s) * 0.1);
            c.rotation.x = -side * M2.angle * a;
            c.renderOrder = 100 - Math.round(Math.abs(s) * 10);
          });
        },
        camera: (aspect) => {
          const d = fitDist(card.aspect * 1.4, 4.2, aspect, 30);
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 30, fade: [d * 0.9, d * 1.8] };
        }
      };
    }
  },
  {
    id: "focus",
    name: "Focus Slider",
    group: "Carousels",
    params: [R("count", "Cards", 5, 14, 1, 8, true), R("stepsPerLoop", "Steps per loop", 1, 14, 1, 8), R("side", "Side size", 0.4, 0.9, 0.01, 0.62), R("push", "Push back", 0, 3, 0.01, 1.2)],
    build({ group, card, M }) {
      const n = M.count, cards = [];
      for (let i = 0; i < n; i++) {
        const c = card(i);
        group.add(c);
        cards.push(c);
      }
      return {
        update(p, M2) {
          const pos = stepped(p, M2.stepsPerLoop) * (n / M2.stepsPerLoop);
          cards.forEach((c, i) => {
            const s = wrap(i - pos + n / 2, n) - n / 2, a = Math.min(1, Math.abs(s));
            const sc = 1.6 * (1 - a * (1 - M2.side));
            c.scale.setScalar(sc);
            c.position.set(s * card.aspect * 1.18 * (0.5 + M2.side * 0.55) + Math.sign(s) * a * card.aspect * 0.35, 0, -a * M2.push);
            c.renderOrder = 100 - Math.round(Math.abs(s) * 10);
          });
        },
        camera: (aspect) => {
          const d = fitDist(card.aspect * 4.2, 2.4, aspect, 30);
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 30, fade: [d * 1.2, d * 2] };
        }
      };
    }
  },
  {
    id: "spotlight",
    name: "Spotlight",
    group: "Carousels",
    params: [R("count", "Cards round it", 6, 20, 1, 12, true), R("stepsPerLoop", "Pictures per loop", 1, 12, 1, 6), R("radius", "Ring size", 1.4, 4, 0.01, 2.4), R("tilt", "Ring tilt", 0, 1.3, 0.01, 1.05)],
    build({ group, card, M, pictures }) {
      const hero = card(0);
      hero.scale.setScalar(2.1);
      hero.renderOrder = 50;
      group.add(hero);
      const ring = new THREE.Group();
      group.add(ring);
      const small = [];
      for (let i = 0; i < M.count; i++) {
        const c = card(i + 1);
        c.scale.setScalar(0.62);
        ring.add(c);
        small.push(c);
      }
      return {
        update(p, M2) {
          const f = p * M2.stepsPerLoop, k = Math.floor(f), u = f - k;
          pictures.set(hero, k % M2.stepsPerLoop);
          hero.scale.setScalar(2.1 * (1 + u * 0.06));
          hero.material.uniforms.opacity.value = Math.min(1, u * 10, (1 - u) * 10);
          ring.rotation.set(M2.tilt, p * TAU, 0);
          small.forEach((c, i) => {
            const a = i / small.length * TAU;
            c.position.set(Math.sin(a) * M2.radius * 1.6, 0, Math.cos(a) * M2.radius * 1.6);
            c.rotation.y = a;
          });
        },
        camera: (aspect, M2) => {
          const d = fitDist(Math.max(card.aspect * 2.5, M2.radius * 3.4), 3, aspect, 32);
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 32, fade: [d * 1.1, d * 1.9] };
        }
      };
    }
  },
  {
    id: "peel",
    name: "Deck Peel",
    group: "Carousels",
    params: [R("count", "Cards", 3, 10, 1, 6, true), R("stepsPerLoop", "Peels per loop", 1, 12, 1, 6), R("tilt", "Tilt", 0, 0.9, 0.01, 0.4), R("depth", "Stack depth", 0.03, 0.3, 0.01, 0.08)],
    build({ group, card, M, pictures }) {
      const n = M.count, cards = [];
      for (let i = 0; i < n; i++) {
        const hinge = new THREE.Group();
        hinge.position.y = 0.5;
        group.add(hinge);
        const c = card(i);
        c.position.y = -0.5;
        hinge.add(c);
        cards.push({ hinge, c });
      }
      return {
        update(p, M2) {
          group.rotation.set(-M2.tilt * 0.5, M2.tilt, 0);
          const f = p * M2.stepsPerLoop, k = Math.floor(f), u = Math.min(1, (f - k) / 0.7);
          cards.forEach(({ hinge, c }, slot) => {
            pictures.set(c, (k + slot) % M2.stepsPerLoop);
            hinge.position.z = -slot * M2.depth + (slot > 0 ? ease(u) * M2.depth : 0);
            if (slot === 0) {
              const e = ease(u);
              hinge.rotation.x = -e * 2.2;
              c.material.uniforms.opacity.value = 1 - Math.max(0, e - 0.6) / 0.4;
            } else {
              hinge.rotation.x = 0;
              c.material.uniforms.opacity.value = 1;
            }
            c.renderOrder = 100 - slot;
          });
        },
        camera: (aspect) => {
          const d = fitDist(card.aspect * 2.2, 2.6, aspect, 30);
          return { pos: [0, 0.2, d], at: [0, 0.1, 0], fov: 30, fade: [d * 1.2, d * 2] };
        }
      };
    }
  },
  /* ---------------- grids ---------------- */
  {
    id: "flip",
    name: "Flip Grid",
    group: "Grids",
    params: [R("cols", "Columns", 2, 7, 1, 4, true), R("rows", "Rows", 2, 7, 1, 4, true), R("flips", "Flips per loop", 1, 6, 1, 3), R("gap", "Gap", 0.03, 0.5, 0.01, 0.12, true), R("tilt", "Tilt", -0.8, 0.8, 0.01, -0.25)],
    build({ group, card, M, pictures }) {
      const cw = card.aspect + M.gap, chh = 1 + M.gap, cells = [];
      let k = 0;
      for (let r = 0; r < M.rows; r++) for (let c = 0; c < M.cols; c++) {
        const m = card(k++);
        m.position.set((c - (M.cols - 1) / 2) * cw, (r - (M.rows - 1) / 2) * chh, 0);
        m.userData.i = k - 1;
        m.userData.d = (c + (M.rows - 1 - r)) / (M.cols + M.rows);
        group.add(m);
        cells.push(m);
      }
      return {
        update(p, M2) {
          group.rotation.set(0, M2.tilt, 0);
          cells.forEach((m) => {
            const q = p * M2.flips - m.userData.d * 0.5, k2 = Math.floor(q), u = Math.min(1, Math.max(0, (q - k2) / 0.45)), e = ease(u);
            m.rotation.y = e < 0.5 ? e * Math.PI : (e - 1) * Math.PI;
            pictures.set(m, m.userData.i + (k2 + (e >= 0.5 ? 1 : 0)) % M2.flips * 3);
          });
        },
        camera: (aspect) => {
          const d = fitDist(M.cols * cw * 1.08, M.rows * chh * 1.08, aspect, 32);
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 32, fade: [d * 1.2, d * 2] };
        }
      };
    }
  },
  {
    id: "pop",
    name: "Pop Grid",
    group: "Grids",
    params: [R("cols", "Columns", 3, 8, 1, 5, true), R("rows", "Rows", 3, 8, 1, 5, true), R("pop", "Pop out", 0.2, 3, 0.01, 1.2), R("pops", "Pops per loop", 1, 4, 1, 2), R("tilt", "Tilt", 0, 1, 0.01, 0.45)],
    build({ group, card, M }) {
      const cw = card.aspect * 1.08, chh = 1.08, cells = [];
      let k = 0;
      for (let r = 0; r < M.rows; r++) for (let c = 0; c < M.cols; c++) {
        const m = card(k++);
        m.position.set((c - (M.cols - 1) / 2) * cw, (r - (M.rows - 1) / 2) * chh, 0);
        m.userData.t = rand(k, 9);
        group.add(m);
        cells.push(m);
      }
      return {
        update(p, M2) {
          group.rotation.set(-M2.tilt * 0.6, M2.tilt * 0.5, 0);
          cells.forEach((m) => {
            const q = wrap(p * M2.pops - m.userData.t, 1), b = q < 0.3 ? Math.sin(q / 0.3 * Math.PI) : 0;
            m.position.z = b * M2.pop;
            m.scale.setScalar(1 + b * 0.12);
            m.renderOrder = b > 0 ? 50 : 0;
          });
        },
        camera: (aspect) => {
          const d = fitDist(M.cols * cw * 1.05, M.rows * chh * 1.05, aspect, 32);
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 32, fade: [d * 1.2, d * 2] };
        }
      };
    }
  },
  {
    id: "scatter",
    name: "Scatter Dial",
    group: "Grids",
    params: [R("count", "Cards", 8, 40, 1, 20, true), R("spread", "Spread", 2, 8, 0.1, 3.6, true), R("turns", "Turns per loop", -1, 1, 1, 1), R("depth", "Depth", 0, 3, 0.01, 1.2, true)],
    build({ group, card, M }) {
      const dial = new THREE.Group();
      group.add(dial);
      for (let i = 0; i < M.count; i++) {
        const c = card(i), a = rand(i, 1) * TAU, r = (0.25 + Math.sqrt(rand(i, 2)) * 0.75) * M.spread;
        c.position.set(Math.cos(a) * r, Math.sin(a) * r, (rand(i, 3) - 0.5) * M.depth * 2);
        c.rotation.set((rand(i, 4) - 0.5) * 0.5, (rand(i, 5) - 0.5) * 0.6, (rand(i, 6) - 0.5) * 0.4);
        c.scale.setScalar(0.8 + rand(i, 7) * 0.5);
        dial.add(c);
      }
      return {
        update(p, M2) {
          dial.rotation.z = -p * TAU * M2.turns * 0.25;
          group.rotation.x = -0.25;
        },
        camera: (aspect, M2) => {
          const d = fitDist(M2.spread * 2.3, M2.spread * 2.3, aspect, 32);
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 32, fade: [d * 1.1, d * 1.9] };
        }
      };
    }
  },
  {
    id: "isoring",
    name: "Iso Ring",
    group: "Isometric",
    maxFrame: 1.3,
    params: [R("count", "Cards", 6, 24, 1, 12, true), R("radius", "Radius", 2, 7, 0.1, 3.8, true), R("turns", "Turns per loop", -2, 2, 1, 1), R("stand", "Stand up", 0, 1.57, 0.01, 0.7)],
    build({ group, card, M }) {
      const ring = new THREE.Group(), cards = [];
      group.add(ring);
      for (let i = 0; i < M.count; i++) {
        const c = card(i);
        ring.add(c);
        cards.push(c);
      }
      return {
        update(p, M2) {
          ring.rotation.y = p * TAU * M2.turns;
          cards.forEach((c, i) => {
            const a = i / M2.count * TAU;
            c.position.set(Math.sin(a) * M2.radius, 0, Math.cos(a) * M2.radius);
            c.rotation.set(-Math.PI / 2 + M2.stand, a, 0, "YXZ");
          });
        },
        camera: (aspect, M2) => {
          const s = M2.radius * 2.8;
          const d = fitDist(s, s * 0.8, aspect, 22);
          return { pos: [d * 0.55, d * 0.6, d * 0.58], at: [0, 0, 0], fov: 22, fade: [d * 1.3, d * 2.2] };
        }
      };
    }
  }
];

// src/lib/motion/motions-extra.js
var EXTRA = [];

// src/lib/motion/motions.js
var TAU2 = Math.PI * 2;
var ease2 = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
var wrap2 = (v, len) => (v % len + len) % len;
var rand2 = (i, k = 0) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
var fitDist2 = (w, h, aspect, fov) => {
  const t = Math.tan(THREE2.MathUtils.degToRad(fov / 2));
  return Math.max(h / 2 / t, w / 2 / (t * aspect));
};
var R2 = (key, label, min, max, step, value, rebuild = false) => ({ key, label, min, max, step, value, rebuild });
var BASE = [
  {
    id: "orbit",
    name: "Orbit Ring",
    group: "Rings & globes",
    maxFrame: 1.3,
    params: [R2("count", "Cards", 6, 30, 1, 14, true), R2("spacing", "Spacing", 0.9, 1.8, 0.02, 1.12, true), R2("tilt", "Tilt", 0, 1.2, 0.01, 0.34), R2("turns", "Turns per loop", -3, 3, 1, 1), R2("wave", "Wave", 0, 1.5, 0.01, 0)],
    build({ group, card, M }) {
      const n = M.count, w = card.aspect * M.spacing, rad = n * w / TAU2;
      const ring = new THREE2.Group();
      group.add(ring);
      const cards = [];
      for (let i = 0; i < n; i++) {
        const c = card(i), a = i / n * TAU2;
        c.position.set(Math.sin(a) * rad, 0, Math.cos(a) * rad);
        c.rotation.y = a;
        ring.add(c);
        cards.push(c);
      }
      return {
        update(p, M2) {
          group.rotation.x = M2.tilt;
          ring.rotation.y = p * TAU2 * M2.turns;
          cards.forEach((c, i) => c.position.y = Math.sin(i / n * TAU2 * 2 + p * TAU2) * M2.wave);
        },
        camera: (aspect, M2) => {
          const d = fitDist2(rad * 2.6, rad * (1.1 + Math.sin(M2.tilt) * 1.3) + M2.wave * 2, aspect, 32);
          return { pos: [0, d * 0.12, d], at: [0, 0, 0], fov: 32, fade: [d * 0.75, d * 1.7] };
        }
      };
    }
  },
  {
    id: "band",
    name: "Crown Band",
    group: "Rings & globes",
    maxFrame: 1.3,
    params: [R2("count", "Cards", 10, 40, 1, 20, true), R2("height", "Camera height", 0.1, 1.4, 0.01, 0.62), R2("turns", "Turns per loop", -3, 3, 1, -1), R2("lean", "Lean in", -0.4, 0.4, 0.01, 0.1)],
    build({ group, card, M }) {
      const n = M.count, rad = n * card.aspect * 1.02 / TAU2;
      const cards = [];
      for (let i = 0; i < n; i++) {
        const c = card(i), a = i / n * TAU2;
        c.position.set(Math.sin(a) * rad, 0, Math.cos(a) * rad);
        c.rotation.y = a;
        group.add(c);
        cards.push(c);
      }
      return {
        update(p, M2) {
          group.rotation.y = p * TAU2 * M2.turns;
          cards.forEach((c) => c.rotation.x = M2.lean);
        },
        camera: (aspect, M2) => {
          const d = fitDist2(rad * 2.4, rad * 2.4 * 0.6, aspect, 30);
          return { pos: [0, d * M2.height, d], at: [0, 0, 0], fov: 30, fade: [d * 0.8, d * 1.6] };
        }
      };
    }
  },
  {
    id: "globe",
    name: "Card Globe",
    group: "Rings & globes",
    params: [R2("count", "Cards", 20, 140, 1, 60, true), R2("size", "Card size", 0.4, 1.4, 0.01, 0.75, true), R2("turns", "Turns per loop", -2, 2, 1, 1), R2("tilt", "Tilt", -0.8, 0.8, 0.01, 0.3)],
    build({ group, card, M }) {
      const n = M.count, rad = Math.sqrt(n * card.aspect * 0.75 * 0.75 / (4 * Math.PI)) * 1.25;
      const ball = new THREE2.Group();
      group.add(ball);
      const golden2 = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < n; i++) {
        const y = 1 - i / (n - 1) * 2, r = Math.sqrt(1 - y * y), th = golden2 * i;
        const c = card(i);
        c.scale.setScalar(M.size);
        c.position.set(Math.cos(th) * r * rad, y * rad, Math.sin(th) * r * rad);
        c.lookAt(c.position.clone().multiplyScalar(2));
        ball.add(c);
      }
      return {
        update(p, M2) {
          group.rotation.x = M2.tilt;
          ball.rotation.y = p * TAU2 * M2.turns;
        },
        camera: (aspect) => {
          const d = fitDist2(rad * 2.5, rad * 2.5, aspect, 30);
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 30, fade: [d - rad * 0.2, d + rad * 1.1] };
        }
      };
    }
  },
  {
    id: "helix",
    name: "Spiral Tower",
    group: "Rings & globes",
    params: [R2("count", "Cards", 12, 60, 1, 30, true), R2("twist", "Twist", 1, 4, 0.1, 2.4, true), R2("radius", "Radius", 2.5, 9, 0.1, 3.6, true), R2("rise", "Rise per loop", -3, 3, 1, 1), R2("spin", "Spin per loop", -2, 2, 1, 1)],
    build({ group, card, M }) {
      const n = M.count, hTotal = n * 0.42;
      const tower = new THREE2.Group();
      group.add(tower);
      const cards = [];
      for (let i = 0; i < n; i++) {
        const c = card(i);
        tower.add(c);
        cards.push(c);
      }
      const place = (p, M2) => {
        cards.forEach((c, i) => {
          const k = wrap2(i / n + p * M2.rise, 1), a = k * TAU2 * M2.twist;
          c.position.set(Math.sin(a) * M2.radius, k * hTotal - hTotal / 2, Math.cos(a) * M2.radius);
          c.rotation.set(0, a, 0);
          c.material.uniforms.opacity.value = Math.min(1, k * 8, (1 - k) * 8);
        });
        tower.rotation.y = p * TAU2 * M2.spin;
      };
      return {
        update: place,
        camera: (aspect, M2) => {
          const d = fitDist2(M2.radius * 2.6, hTotal * 0.9, aspect, 32);
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 32, fade: [d * 0.8, d + M2.radius * 1.6] };
        }
      };
    }
  },
  {
    id: "tunnel",
    name: "Card Tunnel",
    group: "Depth",
    params: [R2("rows", "Rows", 8, 26, 1, 16, true), R2("width", "Tunnel width", 2.5, 6, 0.1, 3.6, true), R2("loops", "Speed (rows per loop)", 1, 8, 1, 3), R2("roll", "Roll", -1, 1, 0.01, 0)],
    build({ group, card, M }) {
      const W2 = M.width, size = W2 * 0.62, step = size * card.aspect * 1.12, len = M.rows * step;
      const cards = [];
      let k = 0;
      for (let r = 0; r < M.rows; r++) for (let side = 0; side < 4; side++) {
        const c = card(k++);
        c.scale.setScalar(size);
        const holder = new THREE2.Group();
        holder.rotation.z = side * Math.PI / 2;
        holder.add(c);
        c.position.set(-W2, 0, 0);
        c.rotation.y = Math.PI / 2;
        holder.userData.z0 = -r * step;
        group.add(holder);
        cards.push(holder);
      }
      return {
        update(p, M2) {
          const off = p * M2.loops * step;
          for (const h of cards) h.position.z = wrap2(h.userData.z0 + off + len - step, len) - len + step;
          group.rotation.z = p * TAU2 * M2.roll;
        },
        camera: () => ({ pos: [0, 0, step * 0.8], at: [0, 0, -10], fov: 70, fade: [len * 0.35, len * 0.85] })
      };
    }
  },
  {
    id: "dive",
    name: "Grid Dive",
    group: "Depth",
    params: [R2("layers", "Layers", 4, 12, 1, 7, true), R2("grid", "Cards across", 2, 6, 1, 4, true), R2("gap", "Layer gap", 4, 16, 0.5, 8, true), R2("loops", "Layers per loop", 1, 4, 1, 1)],
    build({ group, card, M }) {
      const cols = M.grid, rows = Math.max(2, Math.round(cols * 1.2)), cw = card.aspect * 1.12, chh = 1.12;
      const layers = [];
      let k = 0;
      for (let l = 0; l < M.layers; l++) {
        const g = new THREE2.Group();
        group.add(g);
        layers.push(g);
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          if (rand2(k, l) < 0.18) {
            k++;
            continue;
          }
          const m = card(k++);
          m.scale.setScalar(1.5);
          m.position.set((c - (cols - 1) / 2) * cw * 1.7, (r - (rows - 1) / 2) * chh * 1.7, 0);
          g.add(m);
        }
      }
      const len = M.layers * M.gap;
      return {
        update(p, M2) {
          layers.forEach((g, l) => g.position.z = -wrap2(l * M2.gap - p * M2.loops * M2.gap, len));
        },
        camera: () => ({ pos: [0, 0, 6], at: [0, 0, -10], fov: 60, fade: [len * 0.4, len] })
      };
    }
  },
  {
    id: "depth",
    name: "Depth Field",
    group: "Depth",
    params: [R2("count", "Cards", 12, 60, 1, 26, true), R2("spread", "Spread", 2, 10, 0.1, 4.2, true), R2("size", "Card size", 1, 4, 0.05, 2.2, true), R2("loops", "Distance per loop", 1, 3, 1, 1), R2("drift", "Sideways drift", 0, 1, 0.01, 0.3)],
    build({ group, card, M }) {
      const n = M.count, len = n * 1.9;
      const cards = [];
      for (let i = 0; i < n; i++) {
        const c = card(i);
        c.scale.setScalar(M.size);
        c.userData.x = (rand2(i, 1) - 0.5) * 2 * M.spread;
        c.userData.y = (rand2(i, 2) - 0.5) * 2 * M.spread * 0.7;
        c.userData.z0 = -i * 1.9;
        c.userData.r = (rand2(i, 3) - 0.5) * 0.35;
        group.add(c);
        cards.push(c);
      }
      return {
        update(p, M2) {
          cards.forEach((c) => {
            const z = -wrap2(-(c.userData.z0 + p * M2.loops * len), len);
            c.position.set(c.userData.x + Math.sin(p * TAU2 + c.userData.x) * M2.drift, c.userData.y, z);
            c.rotation.z = c.userData.r;
            c.material.uniforms.opacity.value = Math.min(1, (len + z) / 4, -z / 2);
          });
        },
        camera: () => ({ pos: [0, 0, 6], at: [0, 0, -10], fov: 55, fade: [len * 0.45, len] })
      };
    }
  },
  {
    id: "wall",
    name: "Curved Wall",
    group: "Walls & strips",
    params: [R2("cols", "Columns", 3, 11, 1, 7, true), R2("rows", "Rows", 4, 10, 1, 7, true), R2("curve", "Curve", 0.4, 2.6, 0.02, 1.5, true), R2("loops", "Scroll per loop", 1, 4, 1, 1), R2("sway", "Sway", 0, 0.5, 0.01, 0.16)],
    build({ group, card, M }) {
      const ch = 1.6, pitch = ch * 1.12, rad = Math.max(7, M.cols * card.aspect * ch * 1.1 / M.curve);
      const cols = [];
      let k = 0;
      for (let c = 0; c < M.cols; c++) {
        const col = new THREE2.Group();
        col.rotation.y = -M.curve / 2 + (M.cols === 1 ? 0.5 : c / (M.cols - 1)) * M.curve;
        group.add(col);
        const items = [];
        for (let r = 0; r < M.rows; r++) {
          const m = card(k++);
          m.scale.setScalar(ch);
          m.position.z = rad;
          col.add(m);
          items.push(m);
        }
        cols.push({ items, dir: c % 2 ? 1 : -1 });
      }
      const total = pitch * M.rows;
      return {
        update(p, M2) {
          group.rotation.y = Math.sin(p * TAU2) * M2.sway;
          cols.forEach((col) => col.items.forEach((m, r) => m.position.y = wrap2(r * pitch + col.dir * p * M2.loops * total, total) - total / 2));
        },
        camera: (aspect) => {
          const w = 2 * rad * Math.sin(Math.min(M.curve / 2 + 0.15, 1.5)), d = rad + fitDist2(w * 1.05, total * 0.62, aspect, 34) * 0.85;
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 34, fade: [d - rad * 0.9, d + rad * 0.2] };
        }
      };
    }
  },
  {
    id: "ticker",
    name: "Tilted Ticker",
    group: "Walls & strips",
    params: [R2("rows", "Rows", 2, 7, 1, 4, true), R2("perRow", "Cards per row", 4, 14, 1, 8, true), R2("tilt", "Tilt back", 0, 1.2, 0.01, 0.55), R2("angle", "Angle", -0.8, 0.8, 0.01, -0.22), R2("loops", "Scroll per loop", 1, 3, 1, 1)],
    build({ group, card, M }) {
      const cw = card.aspect * 1.1, rowsArr = [];
      const plane = new THREE2.Group();
      group.add(plane);
      let k = 0;
      for (let r = 0; r < M.rows; r++) {
        const items = [];
        for (let i = 0; i < M.perRow; i++) {
          const m = card(k++);
          m.position.y = (r - (M.rows - 1) / 2) * 1.15;
          plane.add(m);
          items.push(m);
        }
        rowsArr.push({ items, dir: r % 2 ? 1 : -1 });
      }
      const len = M.perRow * cw;
      return {
        update(p, M2) {
          plane.rotation.set(-M2.tilt, 0, M2.angle);
          rowsArr.forEach((row) => row.items.forEach((m, i) => m.position.x = wrap2(i * cw + row.dir * p * M2.loops * len, len) - len / 2));
        },
        camera: (aspect, M2) => {
          const d = fitDist2(Math.min(len, 9), M2.rows * 1.2, aspect, 34) * 0.95;
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 34, fade: [d * 0.8, d * 1.9] };
        }
      };
    }
  },
  {
    id: "strip",
    name: "Film Strip",
    group: "Walls & strips",
    params: [R2("count", "Cards", 6, 24, 1, 12, true), R2("curve", "Curve", 0, 1.6, 0.01, 0.7), R2("tilt", "Tilt", -0.6, 0.6, 0.01, -0.12), R2("loops", "Slide per loop", 1, 3, 1, 1), R2("size", "Card size", 1, 3, 0.05, 2.3, true)],
    build({ group, card, M }) {
      const cw = card.aspect * M.size * 1.06, len = M.count * cw, cards = [];
      for (let i = 0; i < M.count; i++) {
        const c = card(i);
        c.scale.setScalar(M.size);
        group.add(c);
        cards.push(c);
      }
      return {
        update(p, M2) {
          group.rotation.x = M2.tilt;
          const rad = M2.curve > 0.01 ? len / (M2.curve * TAU2) : 1e6;
          cards.forEach((c, i) => {
            const x = wrap2(i * cw + p * M2.loops * len, len) - len / 2;
            const a = x / rad;
            c.position.set(Math.sin(a) * rad, 0, (Math.cos(a) - 1) * rad);
            c.rotation.y = a;
          });
        },
        camera: (aspect, M2) => {
          const d = fitDist2(Math.min(len * 0.55, 14), M2.size * 1.6, aspect, 32);
          return { pos: [0, 0, d], at: [0, 0, 0], fov: 32, fade: [d * 0.9, d * 2] };
        }
      };
    }
  },
  {
    id: "stairs",
    name: "Stairway",
    group: "Walls & strips",
    params: [R2("count", "Steps", 6, 24, 1, 12, true), R2("rise", "Rise", 0.2, 1.4, 0.01, 0.6, true), R2("turn", "Turn per step", -0.4, 0.4, 0.01, 0.12, true), R2("loops", "Steps per loop", 1, 6, 1, 2)],
    build({ group, card, M }) {
      const n = M.count, cards = [];
      for (let i = 0; i < n; i++) {
        const c = card(i);
        c.rotation.x = -1.1;
        group.add(c);
        cards.push(c);
      }
      return {
        update(p, M2) {
          cards.forEach((c, i) => {
            const s = wrap2(i - p * M2.loops, n) - n / 2;
            c.position.set(Math.sin(s * M2.turn) * 2.2, s * M2.rise, -s * 0.9);
            c.rotation.y = s * M2.turn;
            c.material.uniforms.opacity.value = Math.min(1, (n / 2 - Math.abs(s)) * 0.8);
          });
        },
        camera: (aspect, M2) => {
          const d = fitDist2(card.aspect * 2.4, n * M2.rise * 0.55, aspect, 34);
          return { pos: [d * 0.55, d * 0.25, d * 0.85], at: [0, 0, 0], fov: 34, fade: [d * 0.7, d * 1.7] };
        }
      };
    }
  },
  {
    id: "coverflow",
    name: "Cover Flow",
    group: "Carousels",
    params: [R2("count", "Cards", 5, 16, 1, 9, true), R2("angle", "Side angle", 0.2, 1.4, 0.01, 1), R2("gap", "Side gap", 0.15, 1, 0.01, 0.42), R2("stepsPerLoop", "Steps per loop", 1, 16, 1, 9), R2("lift", "Front lift", 0, 1.2, 0.01, 0.6)],
    build({ group, card, M }) {
      const n = M.count, cards = [];
      for (let i = 0; i < n; i++) {
        const c = card(i);
        group.add(c);
        cards.push(c);
      }
      return {
        update(p, M2) {
          const steps = M2.stepsPerLoop, f = p * steps, base = Math.floor(f), u = ease2(Math.min(1, (f - base) / 0.6));
          const pos = (base + u) * (n / steps);
          cards.forEach((c, i) => {
            let s = wrap2(i - pos + n / 2, n) - n / 2;
            const side = Math.sign(s), a = Math.min(1, Math.abs(s));
            c.position.set(s === 0 ? 0 : side * (card.aspect * 0.62 * a + (Math.abs(s) - a) * M2.gap), 0, M2.lift * (1 - a) - Math.abs(s) * 0.1);
            c.rotation.y = -side * M2.angle * a;
            c.renderOrder = 100 - Math.round(Math.abs(s) * 10);
          });
        },
        camera: (aspect) => {
          const d = fitDist2(card.aspect * 3.4, 1.6, aspect, 30);
          return { pos: [0, 0.15, d], at: [0, 0, 0], fov: 30, fade: [d * 0.9, d * 1.8] };
        }
      };
    }
  },
  {
    id: "deck",
    name: "Deck Shuffle",
    group: "Carousels",
    params: [R2("count", "Cards", 4, 12, 1, 7, true), R2("spread", "Stack depth", 0.05, 0.5, 0.01, 0.16), R2("tilt", "Tilt", 0, 0.9, 0.01, 0.35), R2("stepsPerLoop", "Shuffles per loop", 1, 12, 1, 7)],
    build({ group, card, M }) {
      const n = M.count, cards = [];
      for (let i = 0; i < n; i++) {
        const c = card(i);
        group.add(c);
        cards.push(c);
      }
      return {
        update(p, M2) {
          group.rotation.set(-M2.tilt * 0.4, M2.tilt, 0);
          const steps = M2.stepsPerLoop, f = p * steps, base = Math.floor(f), u = Math.min(1, (f - base) / 0.75);
          const shift = base * (n / steps);
          cards.forEach((c, i) => {
            const slot = wrap2(i - shift, n);
            const flying = Math.floor(slot) === 0 && u < 1;
            let x = 0, y = 0, z = -slot * M2.spread, rz = (rand2(i) - 0.5) * 0.06;
            if (flying) {
              const k = ease2(u);
              x = Math.sin(k * Math.PI) * card.aspect * 1.15;
              y = Math.sin(k * Math.PI) * 0.15;
              z = -k * (n - 1) * M2.spread + Math.sin(k * Math.PI) * 0.4;
              rz += Math.sin(k * Math.PI) * -0.25;
            } else if (u < 1) z += ease2(u) * M2.spread;
            c.position.set(x, y, z);
            c.rotation.z = rz;
            c.renderOrder = flying ? u < 0.5 ? 200 : 0 : 100 - Math.round(slot);
          });
        },
        camera: (aspect) => {
          const d = fitDist2(card.aspect * 2.7, 1.9, aspect, 30);
          return { pos: [0, 0, d], at: [card.aspect * 0.3, 0, 0], fov: 30, fade: [d * 1.2, d * 2] };
        }
      };
    }
  },
  {
    id: "fan",
    name: "Fan",
    group: "Carousels",
    params: [R2("count", "Cards", 3, 15, 1, 9, true), R2("arc", "Fan arc", 0.3, 3, 0.01, 1.6), R2("sway", "Sway", 0, 0.8, 0.01, 0.3), R2("breathe", "Open and close", 0, 1, 0.01, 0.35)],
    build({ group, card, M }) {
      const n = M.count, cards = [];
      for (let i = 0; i < n; i++) {
        const pivot = new THREE2.Group();
        group.add(pivot);
        const c = card(i);
        c.position.y = 1.4;
        pivot.add(c);
        cards.push(pivot);
      }
      return {
        update(p, M2) {
          const open = M2.arc * (1 - M2.breathe * 0.5 * (1 + Math.cos(p * TAU2)));
          cards.forEach((pv, i) => {
            const k = n === 1 ? 0 : i / (n - 1) - 0.5;
            pv.rotation.z = -k * open + Math.sin(p * TAU2) * M2.sway * 0.4;
            pv.position.z = i * 0.02;
          });
          group.rotation.y = Math.sin(p * TAU2) * M2.sway * 0.6;
        },
        camera: (aspect) => {
          const d = fitDist2(5.2, 4.2, aspect, 32);
          return { pos: [0, 1.2, d], at: [0, 1.1, 0], fov: 32, fade: [d * 1.2, d * 2] };
        }
      };
    }
  },
  {
    id: "iso",
    name: "Iso Cascade",
    group: "Isometric",
    params: [R2("cols", "Columns", 2, 7, 1, 4, true), R2("rows", "Rows", 2, 7, 1, 4, true), R2("lift", "Wave height", 0, 2, 0.01, 0.8), R2("gap", "Gap", 0.05, 0.8, 0.01, 0.25, true), R2("waves", "Waves per loop", 1, 3, 1, 1)],
    build({ group, card, M }) {
      const cw = card.aspect + M.gap, chh = 1 + M.gap, cells = [];
      const floor = new THREE2.Group();
      floor.rotation.x = -Math.PI / 2;
      group.add(floor);
      let k = 0;
      for (let r = 0; r < M.rows; r++) for (let c = 0; c < M.cols; c++) {
        const m = card(k++);
        m.position.set((c - (M.cols - 1) / 2) * cw, (r - (M.rows - 1) / 2) * chh, 0);
        m.userData.d = (c + r) / (M.cols + M.rows);
        floor.add(m);
        cells.push(m);
      }
      return {
        update(p, M2) {
          cells.forEach((m) => m.position.z = Math.max(0, Math.sin((p * M2.waves - m.userData.d) * TAU2)) * M2.lift);
          group.rotation.y = Math.PI / 4;
        },
        camera: (aspect) => {
          const span = Math.max(M.cols * cw, M.rows * chh) * 1.25, d = fitDist2(span, span * 0.75, aspect, 22);
          return { pos: [0, d * 0.62, d * 0.78], at: [0, 0, 0], fov: 22, fade: [d * 1.5, d * 2.5] };
        }
      };
    }
  }
];
var GROUPS = ["Rings & globes", "Depth", "Walls & strips", "Carousels", "Grids", "Isometric"];
var MOTIONS = [...BASE, ...MORE, ...EXTRA].sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group));
var MOTION = Object.fromEntries(MOTIONS.map((m) => [m.id, m]));
var defaultsFor = (m) => Object.fromEntries(m.params.map((p) => [p.key, p.value]));

// src/lib/motion/card.js
import * as THREE3 from "three";
var vertex = (
  /* glsl */
  `
  // entrance and exit (Animate tab): an offset, a turn and a scale in the card's own space, set every frame
  uniform vec3 fxMove;
  uniform vec3 fxTurn;
  uniform float fxScale;
  varying vec2 vUv;
  varying float vDepth;
  varying float vFacing;
  mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
  mat3 ry(float a) { float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
  mat3 rz(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
  void main() {
    vUv = uv;
    mat3 turn = ry(fxTurn.y) * rx(fxTurn.x) * rz(fxTurn.z);
    vec3 pos = turn * position * fxScale + fxMove;
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    vDepth = -mv.z;
    vec3 n = normalize(normalMatrix * (turn * normal));
    vFacing = abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`
);
var fragment = (
  /* glsl */
  `
  uniform sampler2D map;
  uniform vec2 uvScale;
  uniform vec2 uvOffset;
  uniform float aspect;
  uniform float radius;
  uniform float border;
  uniform vec3 borderColor;
  uniform float borderMix;
  uniform float brightness;
  uniform float backShade;
  uniform float opacity;
  uniform float fxAlpha;
  uniform float fadeNear;
  uniform float fadeFar;
  uniform float light;
  uniform float sheen;
  uniform float focus;
  uniform float focusRange;
  uniform float blur;
  varying vec2 vUv;
  varying float vDepth;
  varying float vFacing;
  float sdRound(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }
  void main() {
    vec2 uv = vUv;
    if (!gl_FrontFacing) uv.x = 1.0 - uv.x; // the back shows the picture the right way round
    float soft = clamp(abs(vDepth - focus) / focusRange, 0.0, 1.0) * blur; // 0 sharp \u2192 1 soft
    vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
    float r = radius * min(aspect, 1.0);
    float d = sdRound(p, vec2(aspect, 1.0) * 0.5, r);
    float aa = fwidth(d) * (0.8 + soft * 6.0);
    float shape = 1.0 - smoothstep(-aa, aa, d);
    vec4 tex = texture2D(map, uv * uvScale + uvOffset, soft * 4.5);
    vec3 col = tex.rgb * brightness;
    float ring = border > 0.0 ? borderMix * smoothstep(-aa, aa, d + border) : 0.0;
    col = mix(col, borderColor, ring); // the ring inside the edge
    col *= mix(1.0 - light * 0.75, 1.0, pow(vFacing, 0.7));
    col += sheen * 0.35 * pow(1.0 - vFacing, 5.0);
    if (!gl_FrontFacing) col *= backShade;
    float fade = 1.0 - smoothstep(fadeNear, fadeFar, vDepth);
    // a picture's own transparency (a PNG cut-out) shows through; the edge ring stays solid
    gl_FragColor = vec4(col, shape * max(tex.a, ring) * opacity * fxAlpha * fade);
    #include <colorspace_fragment>
  }
`
);
var geometries = /* @__PURE__ */ new Map();
var planeFor = (aspect, size = 1) => {
  const k = `${aspect.toFixed(3)}|${size.toFixed(2)}`;
  if (!geometries.has(k)) geometries.set(k, new THREE3.PlaneGeometry(aspect * size, size));
  return geometries.get(k);
};
function cover(src, dst) {
  if (src > dst) {
    const s2 = dst / src;
    return { scale: [s2, 1], offset: [(1 - s2) / 2, 0] };
  }
  const s = src / dst;
  return { scale: [1, s], offset: [0, (1 - s) / 2] };
}
function makeCard(media, style) {
  const fit = cover(media.aspect, style.aspect);
  const mat = new THREE3.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    side: THREE3.DoubleSide,
    uniforms: {
      map: { value: media.tex },
      uvScale: { value: new THREE3.Vector2(...fit.scale) },
      uvOffset: { value: new THREE3.Vector2(...fit.offset) },
      aspect: { value: style.aspect },
      radius: { value: style.radius },
      border: { value: style.border },
      borderColor: { value: new THREE3.Color(style.borderColor) },
      borderMix: { value: 1 },
      brightness: { value: style.brightness },
      backShade: { value: style.backShade },
      opacity: { value: 1 },
      fadeNear: { value: 10 },
      fadeFar: { value: 60 },
      light: { value: style.light ?? 0.6 },
      sheen: { value: style.sheen ?? 0.4 },
      focus: { value: 20 },
      focusRange: { value: 20 },
      blur: { value: 0 },
      fxMove: { value: new THREE3.Vector3() },
      fxTurn: { value: new THREE3.Vector3() },
      fxScale: { value: 1 },
      fxAlpha: { value: 1 }
    }
  });
  const mesh = new THREE3.Mesh(planeFor(style.aspect, style.size ?? 1), mat);
  mesh.userData.card = true;
  mesh.userData.style = style;
  return mesh;
}
function setPicture(mesh, media) {
  const u = mesh.material.uniforms, fit = cover(media.aspect, mesh.userData.style?.aspect ?? u.aspect.value);
  if (u.map.value === media.tex) return;
  u.map.value = media.tex;
  u.uvScale.value.set(...fit.scale);
  u.uvOffset.value.set(...fit.offset);
}
function restyle(mesh, style, look) {
  const u = mesh.material.uniforms;
  const plane = planeFor(mesh.userData.style?.aspect ?? style.aspect, style.size ?? 1);
  if (mesh.geometry !== plane) mesh.geometry = plane;
  u.radius.value = style.radius;
  u.border.value = style.border;
  u.borderColor.value.set(style.borderColor);
  u.borderMix.value = style.borderOpacity ?? 1;
  u.brightness.value = style.brightness;
  u.backShade.value = style.backShade;
  u.light.value = style.light;
  u.sheen.value = style.sheen;
  u.fadeNear.value = look.fade[0];
  u.fadeFar.value = look.fade[1];
  u.focus.value = look.focus;
  u.focusRange.value = look.focusRange;
  u.blur.value = look.blur;
}

// src/lib/motion/interact.js
var INTERACT_DEFAULTS = { autoplay: true, drag: true, scroll: true, tilt: 0.5, hoverPause: false, lightbox: true, scatter: true, scrollPlay: false, scatterStyle: "scatter", scatterSize: 0.5, stir: 1, cardHover: "none" };

// src/lib/motion/particles.js
var PARTICLE_DEFAULTS = { "text": "MAKE IT\nMOVE", "font": "display", "behaviour": "nebula", "count": 11e4, "size": 1, "c1": "#5ce1ff", "c2": "#a35bff", "glow": 0.9, "shape": "dot", "dust": 0, "scale": 1, "blend": "glow" };
var createParticles = () => {
  throw new Error("Particle text is not part of this build");
};

// src/lib/motion/letters.js
var LETTER_DEFAULTS = { "motion": "float", "material": "chrome", "color": "#f4f6fa", "depth": 0.45, "bevel": 0.6, "spacing": 0.03 };
var createLetters = () => {
  throw new Error("3D letters is not part of this build");
};

// src/lib/motion/kinetic.js
var KINETIC_DEFAULTS = { "motion": "tunnel", "c1": "#ffffff", "c2": "#8fa2ff", "density": 1, "type": "flat", "material": "chrome", "depth": 0.4, "bevel": 0.5 };
var createKinetic = () => {
  throw new Error("Kinetic type is not part of this build");
};

// src/lib/motion/backgrounds.js
var BG_DEFAULTS = { "style": "mesh", "c1": "#ff8a5b", "c2": "#ff3d7f", "c3": "#7b5cff", "c4": "#ffd27a", "speed": 1, "scale": 1, "intensity": 1, "detail": 0.5, "density": 0.5, "size": 1, "blend": "solid", "shape": "dots" };
var createBackgrounds = () => {
  throw new Error("The animated backdrop is not part of this build");
};

// src/lib/motion/anim.js
var ANIM_DEFAULTS = { inLen: 0.45, outLen: 0.28, feel: "smooth", order: "left", stagger: 0.5, enter: "none", exit: "none", pexit: "auto", camera: "drift", camAmt: 0.5 };
var TAU3 = Math.PI * 2;
var clamp01 = (v) => Math.min(1, Math.max(0, v));
function feel(name) {
  switch (name) {
    case "snappy":
      return (t) => t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
    case "bouncy":
      return (t) => {
        const c1 = 1.70158, c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
      };
    case "elastic":
      return (t) => t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (TAU3 / 3)) + 1;
    case "linear":
      return (t) => t;
    default:
      return (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
}
function orderOf(order, x, r) {
  switch (order) {
    case "right":
      return 1 - x;
    case "centre":
      return Math.abs(x - 0.5) * 2;
    case "edges":
      return 1 - Math.abs(x - 0.5) * 2;
    case "random":
      return r;
    default:
      return x;
  }
}
function inOut(p, d, A, ease3 = feel(A.feel)) {
  const s = clamp01(A.stagger) * 0.7, inLen = Math.max(0.05, A.inLen), outLen = Math.max(0.05, A.outLen);
  const a = ease3(clamp01((p - d * s * inLen) / (inLen * (1 - s))));
  const b = ease3(clamp01((p - (1 - outLen) - d * s * outLen) / (outLen * (1 - s))));
  return [a, b];
}
function effectPose(effect, u, r = 0.5, outgoing = false) {
  const v = 1 - u, dir = outgoing ? -1 : 1;
  const o = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1, a: 1 };
  switch (effect) {
    case "fade":
      o.a = u;
      o.z = -v * 0.6;
      break;
    case "rise":
      o.y = -v * 1.4 * dir;
      o.a = clamp01(u * 1.6);
      o.rx = v * 0.6 * dir;
      break;
    case "drop":
      o.y = v * 2.2 * dir;
      o.a = clamp01(u * 1.6);
      o.rx = -v * 0.9 * dir;
      break;
    case "zoom":
      o.s = 1e-4 + u;
      o.z = v * 2.5;
      o.a = clamp01(u * 2);
      break;
    case "flip":
      o.rx = v * Math.PI * dir;
      o.a = clamp01(u * 3);
      break;
    case "spin":
      o.ry = v * Math.PI * 1.5 * dir;
      o.s = 0.3 + 0.7 * u;
      o.a = clamp01(u * 2);
      break;
    case "scatter":
      o.x = (r - 0.5) * v * 6;
      o.y = Math.sin(r * 91) * 0.5 * v * 4;
      o.z = v * (2 + r * 3);
      o.rz = (r - 0.5) * v * 3;
      o.a = clamp01(u * 1.5);
      break;
    default:
      break;
  }
  return o;
}

// src/lib/motion/studio.js
var TAU4 = Math.PI * 2;
var RATIOS = { "16:9": 16 / 9, "4:3": 4 / 3, "1:1": 1, "4:5": 4 / 5, "3:4": 3 / 4, "9:16": 9 / 16 };
var CARD_SHAPES = { "16:10": 1.6, "3:2": 1.5, "4:3": 4 / 3, "1:1": 1, "4:5": 0.8, "9:16": 9 / 16 };
function defaultProject() {
  return {
    name: "Untitled showcase",
    motion: "orbit",
    params: Object.fromEntries(MOTIONS.map((m) => [m.id, defaultsFor(m)])),
    ratio: "9:16",
    duration: 10,
    bg: { type: "radial", c1: "#17181d", c2: "#050506", angle: 160, glow: 0.22, glowColor: "#8fa2ff", vignette: 0.5, grain: 0.05 },
    card: { shape: "16:10", size: 1, radius: 0.05, border: 6e-3, borderColor: "#ffffff", borderOpacity: 0.18, brightness: 1, backShade: 0.45, light: 0.6, sheen: 0.4 },
    camera: { zoom: 1, drift: 0.4, fade: 0.45, focus: 0.35, rhythm: 0, autoFrame: true, offset: 0 },
    text: { title: "", subtitle: "", font: "sans", color: "#ffffff", size: 1, position: "top", align: "center" },
    interact: { ...INTERACT_DEFAULTS },
    // what viewers of an HTML export can do (and what the preview does)
    mode: "cards",
    // "cards": your pictures on moving cards · "text": your words, in one of TEXT_STYLES · "background": a moving backdrop
    textStyle: "particles",
    particles: { ...PARTICLE_DEFAULTS },
    // also holds the words and font every text style uses
    letters: { ...LETTER_DEFAULTS },
    kinetic: { ...KINETIC_DEFAULTS },
    back: { ...BG_DEFAULTS },
    // background mode: style, colours, speed and the rest (backgrounds.js)
    anim: { ...ANIM_DEFAULTS }
    // timing, feel, stagger, entrance/exit and camera move for text styles
  };
}
var fetchFont = (key) => fetch(`fonts/${key}.json`).then((r) => r.json());
function createStudio({ fonts = {}, loadFont3d = fetchFont } = {}) {
  const gl = document.createElement("canvas");
  const renderer = new THREE4.WebGLRenderer({ canvas: gl, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setClearColor(0, 0);
  renderer.outputColorSpace = THREE4.SRGBColorSpace;
  const scene = new THREE4.Scene();
  const camera = new THREE4.PerspectiveCamera(32, 1, 0.1, 600);
  let root = null, motion = null, built = "", P = defaultProject(), media = [], cards = [];
  let tilt = { x: 0, y: 0 };
  const grain = document.createElement("canvas");
  grain.width = grain.height = 256;
  {
    const x = grain.getContext("2d"), d = x.createImageData(256, 256);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = Math.random() * 255;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
      d.data[i + 3] = 255;
    }
    x.putImageData(d, 0, 0);
  }
  const patterns = /* @__PURE__ */ new WeakMap();
  function style() {
    const shape = P.card.shape === "auto" && media[0] ? media[0].aspect : CARD_SHAPES[P.card.shape] || 1.6;
    return { ...P.card, aspect: shape };
  }
  function rebuild() {
    if (root) {
      scene.remove(root);
      root.traverse((o) => o.isMesh && o.material.dispose());
    }
    root = new THREE4.Group();
    scene.add(root);
    cards = [];
    const def = MOTION[P.motion], M = P.params[P.motion], st = style();
    if (!media.length) return motion = null;
    const card = (i) => {
      const c = makeCard(media[i % media.length], st);
      cards.push(c);
      return c;
    };
    card.aspect = st.aspect;
    const pictures = { count: media.length, set: (mesh, k) => setPicture(mesh, media[(k % media.length + media.length) % media.length]) };
    motion = def.build({ group: root, card, M, n: media.length, pictures });
  }
  const engines = {}, backdrop = document.createElement("canvas");
  const MAKE = { particles: () => createParticles(renderer, fonts), letters: () => createLetters(renderer, { loadFont: loadFont3d }), kinetic: () => createKinetic(renderer, fonts, { loadFont: loadFont3d }) };
  const textEngine = () => {
    const id = MAKE[P.textStyle] ? P.textStyle : "particles";
    return engines[id] ||= MAKE[id]();
  };
  const backEngine = () => engines.back ||= createBackgrounds(renderer);
  let layerGL = null, layerRenderer = null, layerEngine = null, nowT = 0;
  function animatedLayer() {
    if (!layerEngine) {
      layerGL = document.createElement("canvas");
      layerRenderer = new THREE4.WebGLRenderer({ canvas: layerGL, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
      layerRenderer.setClearColor(0, 0);
      layerRenderer.outputColorSpace = THREE4.SRGBColorSpace;
      layerEngine = createBackgrounds(layerRenderer);
    }
    return layerEngine;
  }
  function apply(project, list = media) {
    P = project;
    media = list;
    if (P.mode === "background") {
      backEngine().apply(P, RATIOS[P.ratio] || 1);
      return;
    }
    if (P.mode === "text") {
      textEngine().apply(P, RATIOS[P.ratio] || 1);
      return;
    }
    const def = MOTION[P.motion];
    const key = JSON.stringify([P.motion, def.params.filter((p) => p.rebuild).map((p) => P.params[P.motion][p.key]), P.card.shape, media.map((m) => m.id)]);
    if (key !== built) {
      built = key;
      rebuild();
    }
  }
  let fitKey = "", fitZ = 1;
  const corner = new THREE4.Vector3(), view = new THREE4.Vector3();
  function frameFactor(aspect, M) {
    if (P.camera.autoFrame === false) return 1;
    const key = JSON.stringify([built, M, P.card.size, P.camera.rhythm, aspect.toFixed(3)]);
    if (key === fitKey) return fitZ;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      motion.update(i / 8, M);
      const cam = motion.camera(aspect, M);
      camera.position.set(...cam.pos);
      camera.lookAt(...cam.at);
      camera.fov = cam.fov;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      root.updateMatrixWorld(true);
      for (const c of cards) {
        let shown = c.visible;
        for (let o = c.parent; shown && o; o = o.parent) shown = o.visible;
        if (!shown || c.material.uniforms.opacity.value < 0.2) continue;
        if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
        const b = c.geometry.boundingBox;
        for (const [cx, cy] of [[b.min.x, b.min.y], [b.max.x, b.min.y], [b.min.x, b.max.y], [b.max.x, b.max.y]]) {
          corner.set(cx, cy, 0).applyMatrix4(c.matrixWorld);
          view.copy(corner).applyMatrix4(camera.matrixWorldInverse);
          if (view.z > -camera.near * 4) continue;
          corner.project(camera);
          x0 = Math.min(x0, corner.x);
          x1 = Math.max(x1, corner.x);
          y0 = Math.min(y0, corner.y);
          y1 = Math.max(y1, corner.y);
        }
      }
    }
    let z = 1;
    if (x1 > x0 && y1 > y0) {
      const fw = Math.min(1, Math.max(Math.abs(x0), Math.abs(x1))), fh = Math.min(1, Math.max(Math.abs(y0), Math.abs(y1)));
      const long = Math.max(fw, fh), short = Math.min(fw, fh);
      const wideInTall = aspect < 0.95 && fw > fh;
      const spill = wideInTall ? 1 + 1.3 * Math.min(1, Math.log(fw / fh) / Math.log(4)) : 0.96;
      z = Math.max(1, Math.min(MOTION[P.motion].maxFrame ?? 2.6, spill / long, 0.94 / short));
    }
    fitKey = key;
    fitZ = z;
    return z;
  }
  function place(t, aspect) {
    if (!motion) return;
    const M = P.params[P.motion];
    let p = (t % P.duration + P.duration) % P.duration / P.duration;
    const steps = P.camera.rhythm | 0;
    if (steps > 0) {
      const f = p * steps, k2 = Math.floor(f), u = Math.min(1, (f - k2) / 0.62);
      p = (k2 + (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2)) / steps;
    }
    const fit = frameFactor(aspect, M);
    motion.update(p, M);
    const cam = motion.camera(aspect, M);
    const at = new THREE4.Vector3(...cam.at), pos = new THREE4.Vector3(...cam.pos).sub(at).multiplyScalar(1 / (P.camera.zoom * fit));
    const yaw = Math.sin(p * TAU4) * P.camera.drift * 0.22 - tilt.x * 0.16, pitch = Math.cos(p * TAU4) * P.camera.drift * 0.07 + tilt.y * 0.09;
    pos.applyAxisAngle(new THREE4.Vector3(0, 1, 0), yaw);
    pos.applyAxisAngle(new THREE4.Vector3(1, 0, 0), pitch);
    camera.position.copy(at).add(pos);
    camera.lookAt(at);
    camera.fov = cam.fov;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const shift = P.camera.offset || 0;
    if (shift) {
      camera.projectionMatrix.elements[9] += shift * 2;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    const k = P.camera.fade, far = cam.fade[1] / fit, fade = [THREE4.MathUtils.lerp(far * 1.25, cam.fade[0] / fit, k), THREE4.MathUtils.lerp(far * 1.6, far, k)];
    const focus = camera.position.distanceTo(at);
    const look = { fade, focus, focusRange: focus * 0.55, blur: P.camera.focus };
    const st = style();
    for (const c of cards) restyle(c, st, look);
    cardEffects(p);
    cardHover();
  }
  const hoverW = /* @__PURE__ */ new WeakMap(), hoverRay = new THREE4.Raycaster(), hoverAt = new THREE4.Vector2();
  function cardHover() {
    const mode = tilt.cardHover || "none", live = tilt.hov !== void 0;
    let hot = null;
    if (live && tilt.hov && mode !== "none") {
      root.updateMatrixWorld(true);
      camera.updateMatrixWorld();
      hoverAt.set(tilt.px || 0, tilt.py || 0);
      hoverRay.setFromCamera(hoverAt, camera);
      for (const hit of hoverRay.intersectObjects(root.children, true)) {
        const o = hit.object;
        if (o.visible && cards.includes(o) && !(o.material.uniforms.opacity?.value < 0.2)) {
          hot = o;
          break;
        }
      }
    }
    let any = 0;
    for (const c of cards) {
      const w = live ? (hoverW.get(c) || 0) + ((c === hot ? 1 : 0) - (hoverW.get(c) || 0)) * 0.18 : 0;
      hoverW.set(c, w < 2e-3 ? 0 : w);
      any = Math.max(any, w);
    }
    if (any < 2e-3) return;
    for (const c of cards) {
      const w = hoverW.get(c) || 0, u = c.material.uniforms;
      if (mode !== "spotlight") u.fxScale.value *= 1 + 0.16 * w;
      if (mode !== "grow") u.fxAlpha.value *= 1 - 0.6 * any * (1 - w);
    }
  }
  const spot = new THREE4.Vector3();
  function cardEffects(p) {
    const A = { ...ANIM_DEFAULTS, ...P.anim || {} }, on = A.enter !== "none" || A.exit !== "none";
    if (!on) {
      for (const c of cards) {
        const u = c.material.uniforms;
        if (u.fxAlpha.value !== 1 || u.fxScale.value !== 1) {
          u.fxMove.value.set(0, 0, 0);
          u.fxTurn.value.set(0, 0, 0);
          u.fxScale.value = 1;
          u.fxAlpha.value = 1;
        }
      }
      return;
    }
    const E = feel(A.feel);
    root.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    const xs = cards.map((c) => c.getWorldPosition(spot).project(camera).x), spread = Math.max(...xs) - Math.min(...xs);
    cards.forEach((c, i) => {
      const r = Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1);
      const across = spread < 0.25 ? cards.length > 1 ? i / (cards.length - 1) : 0 : Math.min(1, Math.max(0, xs[i] * 0.5 + 0.5));
      const [a, b] = inOut(p, orderOf(A.order, across, r), A, E);
      const u = c.material.uniforms;
      u.fxMove.value.set(0, 0, 0);
      u.fxTurn.value.set(0, 0, 0);
      u.fxScale.value = 1;
      u.fxAlpha.value = 1;
      for (const [eff, k, out] of [[A.enter, a, false], [A.exit, 1 - b, true]]) {
        if (eff === "none") continue;
        const o = effectPose(eff, k, r, out);
        u.fxMove.value.x += o.x;
        u.fxMove.value.y += o.y;
        u.fxMove.value.z += o.z;
        u.fxTurn.value.x += o.rx;
        u.fxTurn.value.y += o.ry;
        u.fxTurn.value.z += o.rz;
        u.fxScale.value *= o.s;
        u.fxAlpha.value *= o.a;
      }
    });
  }
  function background(x, w, h) {
    const b = P.bg;
    if (b.type === "none") {
      x.clearRect(0, 0, w, h);
      return;
    }
    if (b.type === "solid" || b.type === "animated") x.fillStyle = b.c1;
    else if (b.type === "linear") {
      const a = b.angle * Math.PI / 180, r = Math.hypot(w, h) / 2;
      const g = x.createLinearGradient(w / 2 - Math.sin(a) * r, h / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r, h / 2 - Math.cos(a) * r);
      g.addColorStop(0, b.c1);
      g.addColorStop(1, b.c2);
      x.fillStyle = g;
    } else {
      const g = x.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.hypot(w, h) * 0.6);
      g.addColorStop(0, b.c1);
      g.addColorStop(1, b.c2);
      x.fillStyle = g;
    }
    x.fillRect(0, 0, w, h);
    if (b.type === "animated") {
      const eng = animatedLayer();
      eng.apply(P, w / h);
      const k = eng.scale(), gw = Math.max(2, Math.round(w * k)), gh = Math.max(2, Math.round(h * k));
      if (layerGL.width !== gw || layerGL.height !== gh) layerRenderer.setSize(gw, gh, false);
      eng.render(gw, gh, nowT, tilt);
      if (eng.additive()) x.globalCompositeOperation = "lighter";
      x.imageSmoothingQuality = "high";
      x.drawImage(layerGL, 0, 0, gw, gh, 0, 0, w, h);
      x.globalCompositeOperation = "source-over";
    }
    if (b.glow > 0) {
      const g = x.createRadialGradient(w / 2, h * 0.48, 0, w / 2, h * 0.48, Math.max(w, h) * 0.55);
      const c = new THREE4.Color(b.glowColor);
      g.addColorStop(0, `rgba(${c.r * 255 | 0},${c.g * 255 | 0},${c.b * 255 | 0},${b.glow})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, w, h);
    }
  }
  function overlay(x, w, h) {
    const b = P.bg;
    if (b.vignette > 0 && b.type !== "none") {
      const g = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.62);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, `rgba(0,0,0,${b.vignette})`);
      x.fillStyle = g;
      x.fillRect(0, 0, w, h);
    }
    const T = P.text;
    if (T.title || T.subtitle) {
      const unit = Math.min(w, h) / 100, fam = fonts[T.font] || "system-ui, sans-serif";
      const ts = 7.2 * unit * T.size, ss = 3.2 * unit * T.size;
      const pad = 9 * unit, lines = [];
      if (T.title) lines.push({ text: T.title, font: `700 ${ts}px ${fam}`, size: ts });
      if (T.subtitle) lines.push({ text: T.subtitle, font: `400 ${ss}px ${fam}`, size: ss, dim: true });
      const total = lines.reduce((s, l) => s + l.size * 1.18, 0);
      let y = T.position === "top" ? h * 0.12 + pad * 0.4 : T.position === "bottom" ? h - h * 0.1 - total : (h - total) / 2;
      x.textBaseline = "top";
      x.textAlign = T.align;
      const ax = T.align === "left" ? pad : T.align === "right" ? w - pad : w / 2;
      const tc = new THREE4.Color(T.color), lightText = 0.2126 * tc.r + 0.7152 * tc.g + 0.0722 * tc.b > 0.35;
      x.shadowColor = "rgba(0,0,0,.35)";
      x.shadowBlur = lightText ? unit * 3 : 0;
      for (const l of lines) {
        x.font = l.font;
        x.fillStyle = T.color;
        x.globalAlpha = l.dim ? 0.78 : 1;
        x.fillText(l.text, ax, y, w - pad * 2);
        y += l.size * 1.18;
      }
      x.globalAlpha = 1;
      x.shadowBlur = 0;
    }
    if (b.grain > 0 && b.type !== "none") {
      if (!patterns.has(x.canvas)) patterns.set(x.canvas, x.createPattern(grain, "repeat"));
      x.globalAlpha = b.grain;
      x.globalCompositeOperation = "overlay";
      x.fillStyle = patterns.get(x.canvas);
      x.fillRect(0, 0, w, h);
      x.globalAlpha = 1;
      x.globalCompositeOperation = "source-over";
    }
  }
  function renderTo(canvas, w, h, t, lean) {
    tilt = lean || { x: 0, y: 0 };
    nowT = t;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    if (P.mode === "background") {
      const eng = backEngine(), k = eng.scale(), gw = Math.max(2, Math.round(w * k)), gh = Math.max(2, Math.round(h * k));
      if (gl.width !== gw || gl.height !== gh) renderer.setSize(gw, gh, false);
      eng.render(gw, gh, t, lean);
      const x2 = canvas.getContext("2d");
      background(x2, w, h);
      if (eng.additive()) x2.globalCompositeOperation = "lighter";
      x2.imageSmoothingQuality = "high";
      x2.drawImage(gl, 0, 0, gw, gh, 0, 0, w, h);
      x2.globalCompositeOperation = "source-over";
      overlay(x2, w, h);
      return;
    }
    if (gl.width !== w || gl.height !== h) renderer.setSize(w, h, false);
    if (P.mode !== "text" && P.mode !== "background") {
      const ph = (t % P.duration + P.duration) % P.duration / P.duration;
      for (const m of media) m.draw?.(ph);
    }
    if (P.mode === "text") {
      const eng = textEngine();
      if (eng.wantsBackdrop?.()) {
        backdrop.width = w;
        backdrop.height = h;
        background(backdrop.getContext("2d"), w, h);
        eng.render(w, h, t, lean, backdrop);
        const x3 = canvas.getContext("2d");
        x3.drawImage(gl, 0, 0, w, h);
        overlay(x3, w, h);
        return;
      }
      eng.render(w, h, t, lean);
      const x2 = canvas.getContext("2d");
      background(x2, w, h);
      if ((P.textStyle === "particles" || !P.textStyle) && P.particles?.blend !== "solid") x2.globalCompositeOperation = "lighter";
      x2.drawImage(gl, 0, 0, w, h);
      x2.globalCompositeOperation = "source-over";
      overlay(x2, w, h);
      return;
    }
    place(t, w / h);
    renderer.render(scene, camera);
    const x = canvas.getContext("2d");
    background(x, w, h);
    x.drawImage(gl, 0, 0, w, h);
    overlay(x, w, h);
  }
  const ray = new THREE4.Raycaster(), ndc = new THREE4.Vector2();
  function pick(x, y) {
    if (!root || P.mode === "text" || P.mode === "background") return null;
    ndc.set(x, y);
    ray.setFromCamera(ndc, camera);
    for (const hit of ray.intersectObjects(root.children, true)) {
      const o = hit.object;
      if (!o.visible || !cards.includes(o)) continue;
      const u = o.material.uniforms;
      if (u.opacity && u.opacity.value < 0.2) continue;
      const m = media.find((m2) => m2.tex === u.map.value);
      if (m) return m;
    }
    return null;
  }
  function probe(aspect = 16 / 9) {
    if (!root || !cards.length) return null;
    const drift = P.camera.drift;
    P.camera.drift = 0;
    const at = (p) => {
      place(p * P.duration, aspect);
      camera.updateMatrixWorld();
      root.updateMatrixWorld(true);
      return cards.map((c) => c.getWorldPosition(new THREE4.Vector3()).project(camera));
    };
    const a = at(0.31), b = at(0.312);
    P.camera.drift = drift;
    const cx = a.reduce((s, v) => s + v.x, 0) / a.length, cy = a.reduce((s, v) => s + v.y, 0) / a.length;
    let spin = 0, rise = 0;
    a.forEach((v, i) => {
      const ux = b[i].x - v.x, uy = b[i].y - v.y;
      if (Math.abs(v.z) > 1) return;
      spin += (v.x - cx) * uy - (v.y - cy) * ux;
      rise += uy;
    });
    return { spin, rise };
  }
  return { apply, renderTo, pick, probe, get media() {
    return media;
  }, get project() {
    return P;
  }, renderer, dispose: () => {
    Object.values(engines).forEach((e) => e.dispose());
    layerEngine?.dispose();
    layerRenderer?.dispose();
    layerRenderer?.forceContextLoss();
    renderer.dispose();
    renderer.forceContextLoss();
  } };
}

// src/lib/motion/media.js
import * as THREE5 from "three";
var uid = 0;
var isPlaceholder = (src) => typeof src === "string" && src.startsWith("placeholder:");
var HUES = [252, 232, 268, 216, 284, 242, 258, 224, 276, 236, 248, 262];
var W = 640;
var H = 400;
function placeholder(n, name) {
  const h = HUES[n % HUES.length], off = n * 0.618 % 1;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d");
  const tex = new THREE5.CanvasTexture(canvas);
  tex.colorSpace = THREE5.SRGBColorSpace;
  tex.anisotropy = 8;
  const label = String(n + 1).padStart(2, "0");
  let last = -1;
  const draw = (p) => {
    if (Math.abs(p - last) < 1e-4) return;
    last = p;
    const g = c.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, `hsl(${h} 9% 10%)`);
    g.addColorStop(1, `hsl(${h + 10} 12% 15%)`);
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    const a = (p + off) * Math.PI * 2, gx = W * (0.5 + 0.32 * Math.cos(a)), gy = H * (0.5 + 0.3 * Math.sin(a));
    const glow = c.createRadialGradient(gx, gy, 0, gx, gy, W * 0.62);
    glow.addColorStop(0, `hsl(${h} 45% 58% / .30)`);
    glow.addColorStop(0.55, `hsl(${h + 20} 40% 40% / .10)`);
    glow.addColorStop(1, "hsl(0 0% 0% / 0)");
    c.fillStyle = glow;
    c.fillRect(0, 0, W, H);
    c.fillStyle = "rgba(255,255,255,.10)";
    c.fillRect(36, H - 58, 48, 1.5);
    c.fillStyle = "rgba(255,255,255,.42)";
    c.font = "500 22px system-ui, -apple-system, 'Segoe UI', sans-serif";
    c.textBaseline = "alphabetic";
    c.fillText(label, 36, H - 30);
    tex.needsUpdate = true;
  };
  draw(0);
  return { id: ++uid, name: name || `Card ${n + 1}`, kind: "placeholder", tex, aspect: W / H, el: canvas, src: `placeholder:${n}`, thumb: canvas.toDataURL("image/jpeg", 0.85), draw };
}
async function loadMedia(src, { kind = "image", name = "" } = {}) {
  if (kind === "placeholder" || isPlaceholder(src)) return placeholder(parseInt(String(src).split(":")[1], 10) || 0, name);
  if (kind === "video") {
    const v = document.createElement("video");
    Object.assign(v, { src, muted: true, loop: true, playsInline: true, crossOrigin: "anonymous", preload: "auto" });
    await new Promise((res, rej) => {
      v.onloadeddata = res;
      v.onerror = rej;
    });
    v.play().catch(() => {
    });
    const tex2 = new THREE5.VideoTexture(v);
    tex2.colorSpace = THREE5.SRGBColorSpace;
    return { id: ++uid, name, kind, tex: tex2, aspect: v.videoWidth / v.videoHeight, el: v, src };
  }
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  const tex = new THREE5.Texture(img);
  tex.colorSpace = THREE5.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE5.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return { id: ++uid, name, kind, tex, aspect: img.naturalWidth / img.naturalHeight, el: img, src };
}
export {
  createStudio,
  defaultProject,
  loadMedia
};
