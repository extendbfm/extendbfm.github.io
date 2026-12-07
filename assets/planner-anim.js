// The high-level planner and the controller in one loop (top-down view, the robot drawn as a point at its root).
//
// The figure repeats one cycle:
//   plan    the planner reads what the robot senses and generates an action chunk that starts at the real robot.
//           From the second chunk on this is shown as real-time chunking (RTC), one part at a time:
//             sense   the planner reads what the robot senses;
//             anchor  the previous chunk's next frames are read relative to the assumed root pose: the planner
//                     also assumes that the robot reached the commanded root pose, and uses it as the anchor;
//             keep    these frames are copied onto the real robot and kept as the first frames of the new chunk;
//             blend   the next frames are blended from the previous chunk into the new plan;
//             new     the remaining frames are newly generated;
//   switch  the new chunk takes over, and the gap between the assumed and the real root pose is closed;
//   derive  the controller derives its reference window from the chunk: one arrow per future frame, starting at the
//           root pose the robot is assumed to have reached (reference forcing). The robot executes the same arrows
//           from where it really is (dashed);
//   move    the controller executes one step. A small tracking error is added to the gap.
// "derive" and "move" repeat until the next replan. The figure is schematic: a chunk is drawn with 8 frames and the
// planner replans every 2 steps; the lengths of the kept and blended parts and the tracking error are illustrative.
(function () {
  var svg = document.getElementById("pl-svg");
  if (!svg) return;
  var NS = "http://www.w3.org/2000/svg";
  var LEN = 8, REPLAN = 2, KEEP = 3, BLEND = 2, WIN = 3, NC = 4;   // frames per chunk, steps per replan, kept and blended frames, frames per window, cycles shown
  var X0 = 140, D = 56, YC = 150;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var css = getComputedStyle(document.documentElement);
  function col(name, fb) { var v = css.getPropertyValue(name).trim(); return v || fb; }
  var C = { ink: col("--ink", "#1d1d1b"), muted: col("--muted", "#6b6a66"), cur: "#2f6fbf", fresh: "#e08a1e", course: "#c9c6bd", win: "#b5443a" };

  function el(parent, name, attrs) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    parent.appendChild(e);
    return e;
  }
  function label(s, attrs) {
    var t = el(svg, "text", Object.assign({ "font-size": 19, "text-anchor": "end", fill: C.muted, "font-family": "inherit" }, attrs || {}));
    t.textContent = s;
    return t;
  }
  function put(e, p) { e.setAttribute("cx", p.x); e.setAttribute("cy", p.y); }
  function lerp(a, b, u) { return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }; }
  function smooth(u) { return u * u * (3 - 2 * u); }
  function pts(list) { return list.map(function (p) { return p.x.toFixed(1) + "," + p.y.toFixed(1); }).join(" "); }
  // Colors are mixed as [r, g, b] triples.
  function rgb(hex) { return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]; }
  function mix(p, q, u) { return [0, 1, 2].map(function (i) { return p[i] + (q[i] - p[i]) * u; }); }
  function paint(c) { return "rgb(" + c.map(Math.round).join(",") + ")"; }
  var CUR = rgb(C.cur), FRESH = rgb(C.fresh);

  // The course the planner aims for, and the tracking error added while one chunk is executed until the next replan.
  function course(i) { return { x: X0 + D * i, y: YC + 26 * Math.sin(i / 3.4) }; }
  function err(k) { return { x: 3 * Math.sin(2.3 * k + 1), y: 36 * Math.cos(1.9 * k + 0.5) }; }

  // Chunk k is requested when the robot stands at R[k]. Its frame 0 is the robot itself.
  //   frames 1..KEEP           the previous chunk's next frames, re-attached to the real robot (kept, RTC)
  //   the next BLEND frames    blended from the kept shape into the new motion
  //   the rest                 the new motion, which settles back onto the course
  var chunks = [], R = [course(0)];
  function chunk(k) {
    if (chunks[k]) return chunks[k];
    var c0 = REPLAN * k, start = R[k], prev = k ? chunk(k - 1) : null, P = [], CP = [], f;
    for (f = 0; f <= LEN; f++) {
      var crs = course(c0 + f), s = smooth(Math.min(1, f / 6));
      var np = { x: start.x + D * f, y: (1 - s) * (start.y + crs.y - course(c0).y) + s * crs.y };
      var p = np;
      if (prev && f <= KEEP + BLEND) {
        var cp = { x: start.x + prev[f + REPLAN].x - prev[REPLAN].x, y: start.y + prev[f + REPLAN].y - prev[REPLAN].y };
        CP[f] = cp;                            // the previous chunk's frame, re-attached to the real robot
        p = f <= KEEP ? cp : lerp(cp, np, (f - KEEP) / (BLEND + 1));
      }
      P.push(p);
    }
    P.cp = CP;
    chunks[k] = P;
    var e = err(k);
    R[k + 1] = { x: P[REPLAN].x + e.x, y: P[REPLAN].y + e.y };
    return P;
  }
  for (var q = 0; q < NC; q++) chunk(q);
  // How much of frame f in chunk k is newly generated: 0 kept, 1 new.
  function fresh(k, f) { return !k || f > KEEP + BLEND ? 1 : f <= KEEP ? 0 : (f - KEEP) / (BLEND + 1); }
  // Assumed pose and real robot after t steps of chunk k, t in [0, REPLAN].
  function assumedAt(k, t) { var P = chunk(k), a = Math.min(REPLAN - 1, Math.floor(t)); return lerp(P[a], P[a + 1], t - a); }
  function robotAt(k, t) { var a = assumedAt(k, t), e = err(k); return { x: a.x + e.x * t / REPLAN, y: a.y + e.y * t / REPLAN }; }

  // ----- drawing -----
  var mk = el(el(svg, "defs", {}), "marker", { id: "pl-arrow", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 12, markerHeight: 12, markerUnits: "userSpaceOnUse", orient: "auto" });
  el(mk, "path", { d: "M0,1 L10,5 L0,9 z", fill: C.win });
  var line = [];
  for (q = -1; q <= (NC - 1) * REPLAN + LEN + 2; q++) line.push(course(q));
  el(svg, "polyline", { points: pts(line), fill: "none", stroke: C.course, "stroke-width": 1.6, "stroke-dasharray": "2 6" });
  var path = el(svg, "polyline", { fill: "none", stroke: C.ink, "stroke-opacity": 0.42, "stroke-width": 2.6, "stroke-linejoin": "round", "stroke-linecap": "round" });
  var cone = el(svg, "path", { fill: C.fresh, "fill-opacity": 0.13 });
  function Dots(color) {
    this.g = el(svg, "g", {});
    this.line = el(this.g, "polyline", { fill: "none", stroke: color, "stroke-width": 1.8, "stroke-opacity": 0.55 });
    this.dots = [];
    for (var i = 0; i < LEN; i++) this.dots.push(el(this.g, "circle", { r: 6, fill: color, "stroke-width": 2.6 }));
  }
  var oldC = new Dots(C.cur), newC = new Dots(C.fresh);
  // The controller's reference window: one arrow per future frame, with a dot on each target.
  var winG = el(svg, "g", {});
  function Arrows(dashed) {
    this.arrows = []; this.dots = [];
    var i, a;
    for (i = 0; i < WIN; i++) {
      a = el(winG, "path", { fill: "none", stroke: C.win, "stroke-width": dashed ? 2 : 2.4, "stroke-linecap": "round", "marker-end": "url(#pl-arrow)" });
      if (dashed) a.setAttribute("stroke-dasharray", "5 5");
      this.arrows.push(a);
    }
    for (i = 0; i < WIN; i++) this.dots.push(el(winG, "circle", dashed ? { r: 5, fill: "#fff", stroke: C.win, "stroke-width": 2 } : { r: 5.5, fill: C.win }));
  }
  // side 1 arcs above the path, -1 below; the further frames arc higher, so that the arrows stay apart.
  Arrows.prototype.set = function (root, targets, opacity, side) {
    this.arrows.forEach(function (a, i) {
      var t = targets[i], dx = t.x - root.x, dy = t.y - root.y, len = Math.sqrt(dx * dx + dy * dy) || 1, h = (26 + 20 * i) * side;
      var c = { x: (root.x + t.x) / 2 + dy / len * h, y: (root.y + t.y) / 2 - dx / len * h };
      var ex = t.x - c.x, ey = t.y - c.y, el2 = Math.sqrt(ex * ex + ey * ey) || 1;      // stop at the edge of the target dot
      var e = { x: t.x - ex / el2 * 7, y: t.y - ey / el2 * 7 };
      a.setAttribute("d", "M" + root.x.toFixed(1) + "," + root.y.toFixed(1) + " Q" + c.x.toFixed(1) + "," + c.y.toFixed(1) + " " + e.x.toFixed(1) + "," + e.y.toFixed(1));
      a.style.opacity = opacity;
    });
    this.dots.forEach(function (d, i) { put(d, targets[i]); d.style.opacity = opacity; });
  };
  var winA = new Arrows(false), winCopy = new Arrows(true);
  var gap = el(svg, "line", { stroke: C.muted, "stroke-width": 1.4, "stroke-dasharray": "3 4" });
  var ring = el(svg, "circle", { r: 14, fill: "#fff", stroke: C.cur, "stroke-width": 3.5 });
  var dot = el(svg, "circle", { r: 10, fill: C.ink });
  var ringLbl = label("assumed root pose", { fill: C.cur, "font-weight": 700 });
  var dotLbl = label("real robot", { fill: C.ink, "font-weight": 700 });
  var coneLbl = label("depth + proprioception", { fill: "#b56a10", "text-anchor": "start", "font-size": 18 });

  // RTC: the three parts of a new chunk, each marked with a bracket and a name.
  function Part(name, color) {
    this.g = el(svg, "g", {});
    this.br = el(this.g, "path", { fill: "none", stroke: color, "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" });
    this.t = el(this.g, "text", { "font-size": 18, "font-weight": 700, "text-anchor": "middle", fill: color, "font-family": "inherit" });
    this.t.textContent = name;
  }
  // Marks frames a..b of chunk k on the given side of the chunk (1 below, -1 above).
  Part.prototype.set = function (k, a, b, side, opacity) {
    var P = chunk(k), x1 = P[a].x - 9, x2 = P[b].x + 9, y = P[a].y, i;
    for (i = a; i <= b; i++) y = side > 0 ? Math.max(y, P[i].y) : Math.min(y, P[i].y);
    y += side * 17;
    this.br.setAttribute("d", "M" + x1.toFixed(1) + "," + (y - side * 6).toFixed(1) + " L" + x1.toFixed(1) + "," + y.toFixed(1) + " L" + x2.toFixed(1) + "," + y.toFixed(1) + " L" + x2.toFixed(1) + "," + (y - side * 6).toFixed(1));
    this.t.setAttribute("x", (x1 + x2) / 2); this.t.setAttribute("y", side > 0 ? y + 21 : y - 9);
    this.g.style.opacity = opacity;
  };
  var parts = [new Part("kept", C.cur), new Part("blended", paint(mix(CUR, FRESH, 0.5))), new Part("new", "#b56a10")];
  var STAGE = { sense: 0, anchor: 1, keep: 2, blend: 3, "new": 4 };
  // RTC copy: the frames to keep are marked in the previous chunk together with their anchor, the assumed root pose,
  // and the marked group is moved as one piece until the anchor sits on the real robot.
  var rtcG = el(svg, "g", {});
  svg.insertBefore(rtcG, oldC.g);              // under the chunk dots
  var cm = el(el(svg, "defs", {}), "marker", { id: "pl-copy", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, markerUnits: "userSpaceOnUse", orient: "auto" });
  el(cm, "path", { d: "M0,1 L10,5 L0,9 z", fill: C.cur });
  var selLine = el(rtcG, "polyline", { fill: "none", stroke: C.cur, "stroke-width": 3.6, "stroke-opacity": 0.8, "stroke-linejoin": "round", "stroke-linecap": "round" });
  var ghostLine = el(rtcG, "polyline", { fill: "none", stroke: C.cur, "stroke-width": 3.6, "stroke-opacity": 0.8, "stroke-linejoin": "round", "stroke-linecap": "round" });
  var ghost = el(rtcG, "circle", { r: 15, fill: "none", stroke: C.cur, "stroke-width": 3, "stroke-dasharray": "5 4" });
  var sels = [], links = [];
  for (q = 0; q < KEEP; q++) {
    sels.push(el(rtcG, "circle", { r: 11, fill: "none", stroke: C.cur, "stroke-width": 2.4 }));
    links.push(el(rtcG, "line", { stroke: C.cur, "stroke-width": 1.8, "marker-end": "url(#pl-copy)" }));
  }
  function showRtc(prev, assumed, shift, selOp, ghostOp) {
    var src = [assumed], dst = [{ x: assumed.x + shift.x, y: assumed.y + shift.y }], far = Math.sqrt(shift.x * shift.x + shift.y * shift.y), i;
    for (i = 1; i <= KEEP; i++) {
      var p = prev[REPLAN + i], c = { x: p.x + shift.x, y: p.y + shift.y }, d = sels[i - 1], l = links[i - 1];
      src.push(p); dst.push(c);
      put(d, p); d.style.opacity = selOp;
      // an arrow from each marked frame to its copy, once they are far enough apart to draw one
      l.setAttribute("x1", p.x); l.setAttribute("y1", p.y);
      l.setAttribute("x2", far > 1 ? c.x - shift.x / far * 9 : c.x); l.setAttribute("y2", far > 1 ? c.y - shift.y / far * 9 : c.y);
      l.style.opacity = far > 14 ? ghostOp : 0;
    }
    selLine.setAttribute("points", pts(src)); selLine.style.opacity = selOp;
    ghostLine.setAttribute("points", pts(dst)); ghostLine.style.opacity = ghostOp;
    put(ghost, dst[0]); ghost.style.opacity = ghostOp;
  }

  var btn = document.getElementById("pl-play"), stepBtn = document.getElementById("pl-step");
  var status = document.getElementById("pl-status");
  var rolePlanner = document.getElementById("pl-role-planner"), roleCtrl = document.getElementById("pl-role-ctrl");

  // Draws the frames of chunk k from the anchor point; shown(f) is each frame's opacity, toCur fades the colors of
  // a new chunk into those of the current one.
  // pos(f) and mixOf(f) override a frame's place and color while the chunk is being put together.
  function drawChunk(set, k, anchor, shown, toCur, isNew, pos, mixOf) {
    var P = chunk(k), list = [anchor], i, f;
    for (i = 0; i < LEN; i++) {
      f = i + 1;
      var o = shown(f), d = set.dots[i], at = pos ? pos(f) : P[f];
      put(d, at);
      d.style.opacity = o;
      if (o > 0.5) list.push(at);
      if (isNew) {
        var fr = mixOf ? mixOf(f) : fresh(k, f);
        d.setAttribute("fill", paint(mix(mix(CUR, FRESH, fr), CUR, toCur)));
        d.setAttribute("stroke", paint(mix(FRESH, CUR, toCur)));
        d.setAttribute("stroke-opacity", fresh(k, f) < 1 ? 1 : 0);
      }
    }
    set.line.setAttribute("points", list.length > 1 ? pts(list) : "");
    if (isNew) set.line.setAttribute("stroke", paint(mix(FRESH, CUR, toCur)));
  }
  function hide(set) { set.dots.forEach(function (d) { d.style.opacity = 0; }); set.line.setAttribute("points", ""); }

  // Chunk k, the phase, the controller step j within the chunk, and the progress u of the phase.
  var st = { k: 0, phase: "plan", j: 0, u: 0 };

  function render() {
    var k = st.k, ph = st.phase, j = st.j, u = Math.min(1, st.u), i, t, list = [];
    var robot, assumed, coneOp = 0, winOp = 0, partOp = [0, 0, 0], rtcOn = false, anchored = false;
    // The path walked so far.
    for (i = 0; i < k; i++) for (t = 0; t < REPLAN; t++) list.push(robotAt(i, t));
    list.push(R[k]);

    if (ph === "plan") {
      robot = R[k];
      assumed = k ? chunk(k - 1)[REPLAN] : R[0];
      coneOp = Math.min(1, u / 0.15);
      if (k) drawChunk(oldC, k - 1, assumed, function (f) { return f > REPLAN ? 1 : 0; }, 0, false); else hide(oldC);
      drawChunk(newC, k, robot, function (f) { return Math.max(0, Math.min(1, (u - 0.16 - 0.045 * f) / 0.06)); }, 0, true);
    } else if (ph in STAGE) {                  // a replan with RTC, one part at a time
      var stage = STAGE[ph], su = smooth(u), prev = chunk(k - 1), cur = chunk(k);
      robot = R[k];
      assumed = prev[REPLAN];
      coneOp = stage ? 1 : Math.min(1, u / 0.3);
      var dim = stage > 3 ? 0.35 : stage === 3 ? 1 - 0.65 * su : 1;       // the previous chunk steps back
      var moved = stage < 2 ? 0 : stage === 2 ? su : 1;                    // how far the marked group has been copied
      var shift = { x: (robot.x - assumed.x) * moved, y: (robot.y - assumed.y) * moved };
      drawChunk(oldC, k - 1, assumed, function (f) { return f > REPLAN ? dim : 0; }, 0, false);
      drawChunk(newC, k, { x: assumed.x + shift.x, y: assumed.y + shift.y }, function (f) {
        var part = f <= KEEP ? 2 : f <= KEEP + BLEND ? 3 : 4;
        if (part < stage) return 1;
        if (part > stage) return 0;
        return part === 4 ? Math.max(0, Math.min(1, (u - 0.1 - 0.2 * (f - KEEP - BLEND - 1)) / 0.2)) : Math.min(1, u / 0.15);
      }, 0, true, function (f) {
        if (f <= KEEP && stage === 2) return lerp(prev[f + REPLAN], cur[f], su);          // copied from the previous chunk
        if (f > KEEP && f <= KEEP + BLEND && stage === 3) return lerp(cur.cp[f], cur[f], su);   // pulled toward the new plan
        return cur[f];
      }, function (f) {
        return f > KEEP && f <= KEEP + BLEND && stage === 3 ? fresh(k, f) * su : fresh(k, f);
      });
      partOp = [stage > 2 ? 1 : stage === 2 ? su : 0, stage > 3 ? 1 : stage === 3 ? su : 0, stage === 4 ? su : 0];
      rtcOn = true;
      showRtc(prev, assumed, shift, stage === 1 ? su : stage === 2 ? 1 : stage === 3 ? 1 - su : 0, stage === 2 ? Math.min(1, u / 0.15) : stage === 3 ? 1 - su : 0);
      anchored = stage >= 1 && stage <= 3;
    } else if (ph === "switch") {
      var s = smooth(u);
      if (k) partOp = [1 - s, 1 - s, 1 - s];
      robot = R[k];
      assumed = lerp(k ? chunk(k - 1)[REPLAN] : R[0], robot, s);
      coneOp = 1 - s;
      if (k) drawChunk(oldC, k - 1, assumed, function (f) { return f > REPLAN ? 0.35 * (1 - s) : 0; }, 0, false); else hide(oldC);
      oldC.line.setAttribute("points", "");
      drawChunk(newC, k, robot, function () { return 1; }, s, true);
    } else {                                   // "derive", "move" and "hold": the controller tracks chunk k
      t = ph === "move" ? j + smooth(u) : ph === "hold" ? REPLAN : j;
      robot = robotAt(k, t);
      assumed = assumedAt(k, t);
      for (i = 1; i <= Math.floor(t); i++) list.push(robotAt(k, i));
      list.push(robot);
      hide(oldC);
      drawChunk(newC, k, assumed, function (f) { return f > t + 0.2 ? 1 : 0; }, 1, true);
      winOp = ph === "derive" ? Math.min(1, u / 0.25) : ph === "move" ? Math.max(0, 1 - u * 1.5) : 0;
    }

    // The reference window at step j: arrows from the assumed pose to the chunk's next frames, and the same arrows
    // executed from the real robot (dashed). They arc on opposite sides, away from each other.
    if (winOp > 0) {
      var P = chunk(k), a0 = P[j], r0 = robotAt(k, j), off = { x: r0.x - a0.x, y: r0.y - a0.y }, targets = [];
      for (i = 1; i <= WIN; i++) targets.push(P[j + i]);
      var away = Math.sqrt(off.x * off.x + off.y * off.y), side = off.y >= 0 ? 1 : -1;
      winA.set(a0, targets, winOp, side);
      winCopy.set(r0, targets.map(function (p) { return { x: p.x + off.x, y: p.y + off.y }; }), away > 3 ? winOp : 0, -side);
    } else {
      winA.set(assumed, [assumed, assumed, assumed], 0, 1);
      winCopy.set(robot, [robot, robot, robot], 0, -1);
    }

    path.setAttribute("points", pts(list));
    put(ring, assumed); put(dot, robot);
    gap.setAttribute("x1", assumed.x); gap.setAttribute("y1", assumed.y); gap.setAttribute("x2", robot.x); gap.setAttribute("y2", robot.y);

    // What the planner senses: a view cone ahead of the real robot.
    var rad = 190, a = 0.4;
    cone.setAttribute("d", "M" + robot.x.toFixed(1) + "," + robot.y.toFixed(1) +
      " L" + (robot.x + rad * Math.cos(a)).toFixed(1) + "," + (robot.y - rad * Math.sin(a)).toFixed(1) +
      " A" + rad + "," + rad + " 0 0 1 " + (robot.x + rad * Math.cos(a)).toFixed(1) + "," + (robot.y + rad * Math.sin(a)).toFixed(1) + " Z");
    cone.style.opacity = coneLbl.style.opacity = coneOp;
    coneLbl.setAttribute("x", robot.x + 26); coneLbl.setAttribute("y", robot.y - 80);

    // RTC parts are named on the side of the new chunk that faces away from the previous one.
    var pside = k && R[k].y < chunk(k - 1)[REPLAN].y ? -1 : 1;
    if (k) {
      parts[0].set(k, 1, KEEP, pside, partOp[0]);
      parts[1].set(k, KEEP + 1, KEEP + BLEND, pside, partOp[1]);
      parts[2].set(k, KEEP + BLEND + 1, LEN, pside, partOp[2]);
    } else parts.forEach(function (p) { p.g.style.opacity = 0; });

    // Labels sit to the left of the poses, clear of the arrows: the upper pose is labelled above, the lower one below.
    var apart = Math.sqrt(Math.pow(robot.x - assumed.x, 2) + Math.pow(robot.y - assumed.y, 2)), up = assumed.y <= robot.y;
    rtcG.style.opacity = rtcOn ? 1 : 0;
    ringLbl.textContent = anchored ? "anchor: assumed root pose" : "assumed root pose";
    ringLbl.style.opacity = apart > 8 ? 1 : 0;
    ringLbl.setAttribute("x", Math.max(anchored ? 236 : 170, assumed.x - 16)); ringLbl.setAttribute("y", up ? assumed.y - 22 : assumed.y + 34);
    dotLbl.setAttribute("x", robot.x - 14); dotLbl.setAttribute("y", up || apart <= 8 ? robot.y + 32 : robot.y - 20);

    var planning = ph === "plan" || ph === "switch" || ph in STAGE, holding = ph === "hold";
    if (rolePlanner) rolePlanner.classList.toggle("on", planning || holding);
    if (roleCtrl) roleCtrl.classList.toggle("on", !planning);
    if (status) {
      status.textContent =
        ph === "plan" ? "Planner: generates an action chunk" :
        ph === "sense" ? "Planner: replans from what the robot senses" :
        ph === "anchor" ? "Test-time RTC: next frames are read from the assumed root pose" :
        ph === "keep" ? "Test-time RTC: they are copied onto the real robot and kept" :
        ph === "blend" ? "Test-time RTC: the following frames are blended" :
        ph === "new" ? "Test-time RTC: the remaining frames are newly generated" :
        ph === "switch" ? "Planner: the new chunk takes over" :
        ph === "derive" ? "Controller: derives the reference window from the chunk" :
        ph === "move" ? "Controller: executes one step" :
        "The gap is closed at every replan, so it does not build up";
    }
  }

  // The first cycles are slow enough to read; the rest move faster.
  function duration() {
    var k = st.k;
    if (st.phase === "plan") return 2.6;
    if (st.phase === "sense") return k < 2 ? 1.1 : 0.5;
    if (st.phase === "anchor") return k < 2 ? 1.8 : 0.8;
    if (st.phase === "keep") return k < 2 ? 2.2 : 1.0;
    if (st.phase === "blend") return k < 2 ? 1.8 : 0.8;
    if (st.phase === "new") return k < 2 ? 1.6 : 0.8;
    if (st.phase === "switch") return k < 2 ? 0.9 : 0.5;
    if (st.phase === "derive") return k === 0 ? 1.6 : k === 1 ? 1.0 : 0.55;
    if (st.phase === "move") return k === 0 ? 0.9 : k === 1 ? 0.6 : 0.4;
    return 2.6;
  }
  function next() {
    if (st.phase === "plan" || st.phase === "new") st.phase = "switch";
    else if (st.phase === "sense") st.phase = "anchor";
    else if (st.phase === "anchor") st.phase = "keep";
    else if (st.phase === "keep") st.phase = "blend";
    else if (st.phase === "blend") st.phase = "new";
    else if (st.phase === "switch") { st.phase = "derive"; st.j = 0; }
    else if (st.phase === "derive") st.phase = "move";
    else if (st.phase === "move") {
      st.j++;
      if (st.j < REPLAN) st.phase = "derive";
      else if (st.k < NC - 1) { st.k++; st.j = 0; st.phase = "sense"; }
      else st.phase = "hold";
    } else { st.k = 0; st.j = 0; st.phase = "plan"; }
    st.u = 0;
  }

  var playing = !reduce, once = false, last = null;
  function setPlaying(on) {
    playing = on;
    if (btn) { btn.textContent = on ? "Pause" : "Play"; btn.setAttribute("aria-label", on ? "Pause" : "Play"); }
  }
  function tick(ts) {
    if (!playing && !once) { last = null; return; }
    if (last !== null) {
      st.u += (ts - last) / 1000 / (once ? Math.min(duration(), 0.9) : duration());
      if (st.u >= 1) {
        if (once) { st.u = 1; once = false; render(); last = null; return; }   // "Step" stops at the end of a phase
        next();
      }
    }
    last = ts;
    render();
    requestAnimationFrame(tick);
  }
  if (btn) btn.addEventListener("click", function () {
    once = false;
    setPlaying(!playing);
    if (playing) { if (st.u >= 1) next(); requestAnimationFrame(tick); }
  });
  // "Step" pauses and plays the next phase to its end.
  if (stepBtn) stepBtn.addEventListener("click", function () {
    var idle = !playing && !once;
    setPlaying(false);
    if (st.u >= 1) next();
    once = true;
    if (idle) requestAnimationFrame(tick);
  });

  if (reduce) { st.k = 1; st.phase = "new"; st.u = 1; setPlaying(false); }
  render();
  // Run only while on screen, unless the reader paused it.
  new IntersectionObserver(function (e) {
    var vis = e[0].isIntersecting;
    if (vis && btn && btn.textContent === "Pause" && !playing) { playing = true; requestAnimationFrame(tick); }
    else if (!vis && playing) { playing = false; }
  }, { threshold: 0.15 }).observe(svg);
  if (playing) requestAnimationFrame(tick);
})();
