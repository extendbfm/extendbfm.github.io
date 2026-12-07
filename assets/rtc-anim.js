// Reference forcing, step by step (top-down view, each robot drawn as a point at its root).
//
// A trajectory is laid out in a fixed frame. At every step the controller receives a reference window: the next
// frames of the trajectory, relative to the robot's root. Both rows start from the same window, execute one step,
// and then need the next window:
//   row 1 (root localization)  measures where the robot really is and re-derives the window from there;
//   row 2 (reference forcing)  assumes the robot reached the root position it was commanded, so the window comes from
//                              the trajectory alone and is executed from wherever the robot actually stands.
// Both rows get the same tracking error at every step. In row 1 it is corrected by the next window; in row 2 it is
// carried forward and adds up. The slider scales that error: with a perfect controller the two rows coincide.
// All sizes are illustrative.
(function () {
  var svgLoc = document.getElementById("rf-svg-loc"), svgRf = document.getElementById("rf-svg-rf");
  if (!svgLoc || !svgRf) return;
  var NS = "http://www.w3.org/2000/svg";
  var N = 11, WIN = 3, EMAX = 12;                 // steps shown, frames per window, error per step (px) at the lowest fidelity
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var css = getComputedStyle(document.documentElement);
  function col(name, fb) { var v = css.getPropertyValue(name).trim(); return v || fb; }
  var C = { ink: col("--ink", "#1d1d1b"), muted: col("--muted", "#6b6a66"), ring: "#2f6fbf", win: "#b5443a", traj: "#c9c6bd" };

  function el(parent, name, attrs) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    parent.appendChild(e);
    return e;
  }
  function label(parent, s, attrs) {
    var t = el(parent, "text", Object.assign({ "font-size": 19, "text-anchor": "middle", fill: C.muted, "font-family": "inherit" }, attrs || {}));
    t.textContent = s;
    return t;
  }
  function put(e, p) { e.setAttribute("cx", p.x); e.setAttribute("cy", p.y); }
  // Root-pose labels end just right of the root, so the arrows leaving it stay clear of the text.
  function at(t, x, y) { t.setAttribute("x", Math.max(226, x + 30)); t.setAttribute("y", y); }
  function lerp(a, b, u) { return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }; }
  function pts(list) { return list.map(function (p) { return p.x.toFixed(1) + "," + p.y.toFixed(1); }).join(" "); }

  // The trajectory: one frame per step, in a fixed frame shared by both rows.
  function frameAt(k, yc) { return { x: 140 + 58 * k, y: yc + 24 * Math.sin(k / 3.2) }; }
  // The tracking error made at step k (unit size), and its running sum. Same values for both rows.
  var ERR = [], SUM = [{ x: 0, y: 0 }];
  for (var q = 0; q <= N; q++) {
    ERR.push({ x: 0.3 * Math.sin(1.9 * q + 0.4) - 0.1, y: 0.55 + 0.45 * Math.sin(2.6 * q + 1) });
    SUM.push({ x: SUM[q].x + ERR[q].x, y: SUM[q].y + ERR[q].y });
  }

  // One row of the figure: trajectory, walked path, reference window, robot.
  function Lane(svg, yc) {
    var g = el(svg, "g", {}), line = [];
    for (var k = 0; k <= N + WIN; k++) line.push(frameAt(k, yc));
    el(g, "polyline", { points: pts(line), fill: "none", stroke: C.traj, "stroke-width": 1.4, "stroke-dasharray": "2 6" });
    line.forEach(function (p) { el(g, "circle", { cx: p.x, cy: p.y, r: 3.6, fill: C.traj }); });
    this.yc = yc;
    // Arrowhead for the reference window.
    this.mark = "rf-arrow-" + svg.id;
    var mk = el(el(svg, "defs", {}), "marker", { id: this.mark, viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 12, markerHeight: 12, markerUnits: "userSpaceOnUse", orient: "auto" });
    el(mk, "path", { d: "M0,1 L10,5 L0,9 z", fill: C.win });
    this.path = el(svg, "polyline", { fill: "none", stroke: C.ink, "stroke-opacity": 0.42, "stroke-width": 2.6, "stroke-linejoin": "round", "stroke-linecap": "round" });
    this.winG = el(svg, "g", {});
  }
  // A window is drawn as one arrow per future frame, from the root position to that frame, with a dot on each target.
  // The arrows arc to one side of the path (side 1 above, -1 below), the further frames higher, so that they stay apart.
  Lane.prototype.addWindow = function (dashed, side) {
    var w = { arrows: [], dots: [], side: side || 1 }, i, a;
    for (i = 0; i < WIN; i++) {
      a = el(this.winG, "path", { fill: "none", stroke: C.win, "stroke-width": dashed ? 2 : 2.4, "stroke-linecap": "round", "marker-end": "url(#" + this.mark + ")" });
      if (dashed) a.setAttribute("stroke-dasharray", "5 5");
      w.arrows.push(a);
    }
    for (i = 0; i < WIN; i++) w.dots.push(el(this.winG, "circle", dashed ? { r: 5, fill: "#fff", stroke: C.win, "stroke-width": 2 } : { r: 5.5, fill: C.win }));
    return w;
  };
  function setWindow(w, root, targets, opacity) {
    w.arrows.forEach(function (a, i) {
      var t = targets[i], dx = t.x - root.x, dy = t.y - root.y, len = Math.sqrt(dx * dx + dy * dy) || 1, h = (26 + 20 * i) * w.side;
      var c = { x: (root.x + t.x) / 2 + dy / len * h, y: (root.y + t.y) / 2 - dx / len * h };
      var ex = t.x - c.x, ey = t.y - c.y, el2 = Math.sqrt(ex * ex + ey * ey) || 1;      // stop at the edge of the target dot
      var e = { x: t.x - ex / el2 * 7, y: t.y - ey / el2 * 7 };
      a.setAttribute("d", "M" + root.x.toFixed(1) + "," + root.y.toFixed(1) + " Q" + c.x.toFixed(1) + "," + c.y.toFixed(1) + " " + e.x.toFixed(1) + "," + e.y.toFixed(1));
      a.style.opacity = opacity;
    });
    w.dots.forEach(function (d, i) { put(d, targets[i]); d.style.opacity = opacity; });
  }

  // ----- row 1: with root localization -----
  var A = new Lane(svgLoc, 90);
  // Every window aims at the trajectory's true frames, so after each step the robot is off by that step's error only.
  function robotLoc(k, s) { var t = frameAt(k, A.yc); return k === 0 ? t : { x: t.x + s * ERR[k - 1].x, y: t.y + s * ERR[k - 1].y }; }
  var winA = A.addWindow(false);
  var fix = el(svgLoc, "circle", { r: 22, fill: "none", stroke: C.ink, "stroke-width": 1.6, "stroke-dasharray": "4 5" });
  var dotA = el(svgLoc, "circle", { r: 10, fill: C.ink });
  var fixLbl = label(svgLoc, "measured root position", { fill: C.ink, "font-weight": 700, "text-anchor": "end" });

  // ----- row 2: reference forcing -----
  var B = new Lane(svgRf, 80);
  // Every window is the trajectory's own next displacement, executed from the real pose: the errors add up.
  function robotRf(k, s) { var t = frameAt(k, B.yc); return { x: t.x + s * SUM[k].x, y: t.y + s * SUM[k].y }; }
  var gap = el(svgRf, "line", { stroke: C.muted, "stroke-width": 1.4, "stroke-dasharray": "3 4" });
  var winB = B.addWindow(false), winCopy = B.addWindow(true, -1);
  var ring = el(svgRf, "circle", { r: 14, fill: "#fff", stroke: C.ring, "stroke-width": 3.5 });
  var dotB = el(svgRf, "circle", { r: 10, fill: C.ink });
  var ringLbl = label(svgRf, "assumed root position", { fill: C.ring, "font-weight": 700, "text-anchor": "end" });
  var dotLbl = label(svgRf, "real robot", { fill: C.ink, "font-weight": 700, "text-anchor": "end" });
  var gapLbl = label(svgRf, "drift: tracking errors added up", { "font-size": 18, "text-anchor": "end" });

  var btn = document.getElementById("rf-play"), stepBtn = document.getElementById("rf-step"), fid = document.getElementById("rf-fid");
  var status = document.getElementById("rf-status");

  // The figure alternates between two phases: "derive" the window at step k, then "move" one step.
  var st = { k: 0, phase: "derive", u: 0 };

  function render() {
    var s = fid ? (1 - fid.value / 100) * EMAX : EMAX * 0.45;
    var k = st.k, moving = st.phase === "move", u = moving ? st.u * st.u * (3 - 2 * st.u) : 0;
    var k1 = Math.min(k + 1, N), show = moving ? Math.max(0, 1 - st.u * 1.5) : 1, i, list;

    // Row 1: the arrows run from the measured position to the trajectory's next frames.
    var ra = moving ? lerp(robotLoc(k, s), robotLoc(k1, s), u) : robotLoc(k, s);
    for (list = [], i = 0; i <= k; i++) list.push(robotLoc(i, s));
    A.path.setAttribute("points", pts(list.concat([ra])));
    for (list = [], i = 1; i <= WIN; i++) list.push(frameAt(k + i, A.yc));
    setWindow(winA, robotLoc(k, s), list, show);
    put(dotA, ra); put(fix, ra);
    fix.style.opacity = fixLbl.style.opacity = moving ? 0 : 1;
    at(fixLbl, ra.x, ra.y - 38);

    // Row 2: the arrows run from the assumed position (the trajectory's own frame) to the next frames,
    // and the robot executes the same arrows from where it really is (dashed, drawn below the path).
    var a0 = frameAt(k, B.yc), rb0 = robotRf(k, s), off = { x: rb0.x - a0.x, y: rb0.y - a0.y };
    var aNow = moving ? lerp(a0, frameAt(k1, B.yc), u) : a0, rb = moving ? lerp(rb0, robotRf(k1, s), u) : rb0;
    for (list = [], i = 0; i <= k; i++) list.push(robotRf(i, s));
    B.path.setAttribute("points", pts(list.concat([rb])));
    for (list = [], i = 1; i <= WIN; i++) list.push(frameAt(k + i, B.yc));
    setWindow(winB, a0, list, show);
    var apart = Math.sqrt(off.x * off.x + off.y * off.y);
    setWindow(winCopy, rb0, list.map(function (p) { return { x: p.x + off.x, y: p.y + off.y }; }), apart > 3 ? show : 0);
    put(ring, aNow); put(dotB, rb);
    gap.setAttribute("x1", aNow.x); gap.setAttribute("y1", aNow.y); gap.setAttribute("x2", rb.x); gap.setAttribute("y2", rb.y);
    gapLbl.style.opacity = apart > 16 ? 1 : 0;
    at(ringLbl, aNow.x, aNow.y - 32);
    // The robot's labels sit below and to its left, clear of the dashed arrows.
    dotLbl.setAttribute("x", rb.x - 14); dotLbl.setAttribute("y", rb.y + 32);
    gapLbl.setAttribute("x", Math.max(290, rb.x - 14)); gapLbl.setAttribute("y", rb.y + 55);

    if (status) {
      if (moving) {
        status.textContent = "The controller executes one step";
      } else if (k === 0) {
        status.textContent = "Step 1: derive the reference window";
      } else {
        status.textContent = "Step " + (k + 1) + ": derive the next reference window";
      }
    }
  }

  // The first two steps are slow enough to read; the rest move faster. The last window is held before restarting.
  function duration() {
    if (st.phase === "derive") return st.k >= N ? 2.4 : st.k < 2 ? 2.2 : 0.75;
    return st.k < 2 ? 1.0 : 0.5;
  }
  function next() {
    if (st.phase === "derive") { if (st.k >= N) st.k = 0; else st.phase = "move"; }
    else { st.phase = "derive"; st.k++; }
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
      st.u += (ts - last) / 1000 / duration();
      if (st.u >= 1) {
        var wasMove = st.phase === "move";
        next();
        if (once && wasMove) { once = false; render(); last = null; return; }   // "Step" stops at the next window
      }
    }
    last = ts;
    render();
    requestAnimationFrame(tick);
  }
  if (btn) btn.addEventListener("click", function () {
    once = false;
    setPlaying(!playing);
    if (playing) requestAnimationFrame(tick);
  });
  // "Step" pauses and advances to the next reference window.
  if (stepBtn) stepBtn.addEventListener("click", function () {
    var idle = !playing && !once;
    setPlaying(false);
    if (st.phase === "derive") {
      if (st.k >= N) { st.k = 0; st.u = 0; render(); return; }
      st.phase = "move"; st.u = 0;
    }
    once = true;
    if (idle) requestAnimationFrame(tick);
  });
  // Changing the fidelity redraws the current step at once, also while paused.
  if (fid) fid.addEventListener("input", render);

  if (reduce) { st.k = 6; setPlaying(false); }
  render();
  // Run only while on screen, unless the reader paused it.
  new IntersectionObserver(function (e) {
    var vis = e[0].isIntersecting;
    if (vis && btn && btn.textContent === "Pause" && !playing) { playing = true; requestAnimationFrame(tick); }
    else if (!vis && playing) { playing = false; }
  }, { threshold: 0.15 }).observe(svgRf);
  if (playing) requestAnimationFrame(tick);
})();
