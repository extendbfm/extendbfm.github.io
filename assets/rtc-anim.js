// Closed-loop deployment with dots only (top-down view). Numbers follow stairs-deploy (assets/control.json):
// a new plan every 10 control ticks (0.2 s), each plan 51 ticks (1 s), its first 16 ticks copied from the
// current plan and the next 10 blended. Each humanoid is one point: the real robot (black) and the position the
// controller assumes (blue ring), which is always the current point of the plan. The arrow is the next move the
// BFM is asked to make; it is relative, so the real robot makes the same move from where it actually is.
(function () {
  var svg = document.getElementById("rf-svg");
  if (!svg) return;
  var NS = "http://www.w3.org/2000/svg";
  var HZ = 50, REPLAN = 10, CHUNK = 51, PREFIX = 16, BLEND = 10, AHEAD = 12;
  var LOOP = 190, SPEED = 0.12, SHOW_NEW = 6;          // shown at 12% of real speed
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var css = getComputedStyle(document.documentElement);
  function col(name, fb) { var v = css.getPropertyValue(name).trim(); return v || fb; }
  var C = { ink: col("--ink", "#1d1d1b"), muted: col("--muted", "#6b6a66"), plan: "#2f6fbf", fresh: "#e08a1e", arrow: col("--accent", "#b5443a") };

  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    (parent || svg).appendChild(e);
    return e;
  }
  function text(x, y, s, attrs, parent) {
    var t = el("text", Object.assign({ x: x, y: y, "font-size": 16, fill: C.muted, "font-family": "inherit" }, attrs || {}), parent);
    t.textContent = s;
    return t;
  }
  var defs = el("defs", {});
  function marker(id, color) {
    var m = el("marker", { id: id, viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 5, markerHeight: 5, orient: "auto" }, defs);
    el("path", { d: "M0,0 L10,5 L0,10 z", fill: color }, m);
  }
  marker("rf-ar", C.arrow); marker("rf-ar2", C.ink);

  // ----- path: x advances with time, y wanders; plan k is requested at tick 10k -----
  var X0 = 60, VX = 4.6, YC = 250;
  function X(tk) { return X0 + tk * VX; }
  function base(tk) { return YC + 34 * Math.sin(tk / 26); }
  function wiggle(k) { return 46 * Math.sin(1.9 * k + 0.4); }
  function own(k, tk) { var s = Math.max(0, tk - REPLAN * k - PREFIX) / (CHUNK - PREFIX); return base(tk) + wiggle(k) * s * s; }
  var memo = {};
  function planY(k, tk) {
    var key = k + ":" + tk;
    if (key in memo) return memo[key];
    var f = tk - REPLAN * k, y;
    if (k === 0) y = own(0, tk);
    else if (f < PREFIX) y = planY(k - 1, tk);
    else if (f < PREFIX + BLEND) { var w = (f - PREFIX + 1) / (BLEND + 1); w = w * w * w * (10 + w * (-15 + 6 * w)); y = (1 - w) * planY(k - 1, tk) + w * own(k, tk); }
    else y = own(k, tk);
    return (memo[key] = y);
  }
  // the real robot: the plan's point plus a small offset that is never measured
  function drift(t) { var g = 1 - Math.exp(-t / 35); return { x: -g * (22 + 8 * Math.sin(t / 21)), y: g * (46 + 12 * Math.sin(t / 15)) }; }

  var status = text(20, 34, "", { "font-size": 20, fill: C.ink, "font-weight": 700 });
  var status2 = text(20, 60, "", { "font-size": 16 });
  var trail = el("g", {}), oldG = el("g", {}), planG = el("g", {});
  var gap = el("line", { stroke: C.muted, "stroke-width": 1.2, "stroke-dasharray": "3 4" });
  var gapLbl = text(0, 0, "gap: never measured, never used", { "font-size": 13 });
  var arrowV = el("line", { stroke: C.arrow, "stroke-width": 3, "marker-end": "url(#rf-ar)" });
  var arrowR = el("line", { stroke: C.arrow, "stroke-width": 3, "marker-end": "url(#rf-ar)", opacity: 0.85 });
  var ring = el("circle", { r: 15, fill: "#fff", stroke: C.plan, "stroke-width": 3.5 });
  var dot = el("circle", { r: 12, fill: C.ink });
  var ringLbl = text(0, 0, "assumed position", { fill: C.plan, "font-weight": 700 });
  var ringLbl2 = text(0, 0, "= current point of the plan", { "font-size": 14, fill: C.plan });
  var dotLbl = text(0, 0, "real robot", { fill: C.ink, "font-weight": 700 });
  var dotLbl2 = text(0, 0, "position not measured", { "font-size": 14 });

  var tick = 0, playing = !reduce, last = null, acc = 0;
  var clock = document.getElementById("rf-clock"), btn = document.getElementById("rf-play");

  function dots(g, k, from, to, color, r, hollow) {
    g.innerHTML = "";
    for (var tk = from; tk <= to; tk++) if (tk % 2 === 0 && X(tk) < 990)
      el("circle", hollow ? { cx: X(tk), cy: planY(k, tk), r: r, fill: "none", stroke: color, "stroke-width": 1.6 }
                          : { cx: X(tk), cy: planY(k, tk), r: r, fill: color }, g);
  }
  function line(l, x1, y1, x2, y2) { l.setAttribute("x1", x1); l.setAttribute("y1", y1); l.setAttribute("x2", x2); l.setAttribute("y2", y2); }

  function draw(t) {
    var k = Math.floor(t / REPLAN), since = t % REPLAN, fresh = k > 0 && since < SHOW_NEW;
    var end = REPLAN * k + CHUNK - 1;
    oldG.innerHTML = "";
    if (fresh) dots(oldG, k - 1, t, REPLAN * (k - 1) + CHUNK - 1, C.plan, 7.5, true);
    dots(planG, k, t, end, fresh ? C.fresh : C.plan, 4.6, false);

    var px = X(t), py = planY(k, t), dd = drift(t), rx = px + dd.x, ry = py + dd.y;
    // real trail: where the robot actually went
    trail.innerHTML = "";
    for (var q = Math.max(0, t - 60); q < t; q += 3) {
      var kq = Math.floor(q / REPLAN), dq = drift(q);
      el("circle", { cx: X(q) + dq.x, cy: planY(kq, q) + dq.y, r: 3, fill: "#bdbab2" }, trail);
    }
    // next move: from the plan point to a few ticks ahead; the same relative move at the real robot
    var ax = X(t + AHEAD) - px, ay = planY(k, t + AHEAD) - py, s = 2.2;
    line(arrowV, px, py, px + ax * s, py + ay * s);
    line(arrowR, rx, ry, rx + ax * s, ry + ay * s);
    line(gap, rx, ry, px, py);
    ring.setAttribute("cx", px); ring.setAttribute("cy", py);
    dot.setAttribute("cx", rx); dot.setAttribute("cy", ry);
    var lx = Math.max(20, Math.min(px - 60, 760));
    ringLbl.setAttribute("x", lx); ringLbl.setAttribute("y", py - 62);
    ringLbl2.setAttribute("x", lx); ringLbl2.setAttribute("y", py - 44);
    dotLbl.setAttribute("x", Math.max(20, Math.min(rx - 40, 760))); dotLbl.setAttribute("y", ry + 48);
    dotLbl2.setAttribute("x", Math.max(20, Math.min(rx - 40, 760))); dotLbl2.setAttribute("y", ry + 66);
    gapLbl.setAttribute("x", Math.max(20, Math.min(px - 250, 600))); gapLbl.setAttribute("y", (py + ry) / 2 + 5);
    gapLbl.style.opacity = t > 25 ? 1 : 0;

    if (fresh) {
      status.textContent = "A new plan arrives (every 0.2 s)";
      status2.textContent = "It starts exactly on the old plan (rings), so the next move does not jump.";
    } else {
      status.textContent = "The robot follows the current plan";
      status2.textContent = "The arrow (next move) is relative, so the real robot makes the same move from where it actually is.";
    }
    if (clock) clock.textContent = "t = " + (t / HZ).toFixed(2) + " s";
  }

  function frame(ts) {
    if (!playing) { last = null; return; }
    if (last !== null) {
      acc += (ts - last) / 1000 * HZ * SPEED;
      while (acc >= 1) { tick++; acc -= 1; if (tick > LOOP) tick = 0; }
    }
    last = ts;
    draw(tick);
    requestAnimationFrame(frame);
  }
  btn.addEventListener("click", function () {
    playing = !playing;
    btn.textContent = playing ? "Pause" : "Play";
    btn.setAttribute("aria-label", playing ? "Pause" : "Play");
    if (playing) requestAnimationFrame(frame);
  });
  if (reduce) { tick = 74; btn.textContent = "Play"; }
  draw(tick);
  new IntersectionObserver(function (e) {
    var vis = e[0].isIntersecting;
    if (vis && btn.textContent === "Pause" && !playing) { playing = true; requestAnimationFrame(frame); }
    else if (!vis && playing) { playing = false; }
  }, { threshold: 0.15 }).observe(svg);
  if (playing) requestAnimationFrame(frame);
})();
