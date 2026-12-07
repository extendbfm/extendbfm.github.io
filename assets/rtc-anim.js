// Closed-loop deployment with dots only (top-down view, drawn in the physical world).
// Numbers follow stairs-deploy (assets/control.json): a new plan every 10 control ticks (0.2 s), each plan
// 51 ticks (1 s), its first 16 ticks taken from the current plan (RTC) and the next 10 blended.
// Every new plan starts at the real robot: the planner works from the robot's camera and proprioception, and the
// old plan's next 16 frames are re-expressed relative to the robot at the request frame. That re-expression needs
// the robot's position inside the old plan; reference forcing supplies it (the old plan's point at that frame).
// Between replans the robot tracks the plan with a small error, which opens a gap to the assumed position
// (blue ring); the next plan starts from the robot again, so the gap does not accumulate.
(function () {
  var svg = document.getElementById("rf-svg");
  if (!svg) return;
  var NS = "http://www.w3.org/2000/svg";
  var HZ = 50, REPLAN = 10, CHUNK = 51, PREFIX = 16, BLEND = 10;
  var LOOP = 190, SPEED = 0.12, SHOW_NEW = 7;          // shown at 12% of real speed
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var css = getComputedStyle(document.documentElement);
  function col(name, fb) { var v = css.getPropertyValue(name).trim(); return v || fb; }
  var C = { ink: col("--ink", "#1d1d1b"), muted: col("--muted", "#6b6a66"), plan: "#2f6fbf", fresh: "#e08a1e" };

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

  // ----- the course the planner aims for (what the robot sees), and per-plan tracking errors -----
  var X0 = 60, VX = 4.6, YC = 245;
  function course(tk) { return { x: X0 + tk * VX, y: YC + 34 * Math.sin(tk / 26) }; }
  function err(k) { return { x: 5 * Math.sin(2.3 * k + 1), y: 19 * Math.cos(1.7 * k + 0.5) }; }   // error over one cycle

  // plan k: requested at tick c = 10k, starts at the robot R(c).
  //  frames 0..15: the old plan's next frames, same shape, translated so they start at the robot (RTC)
  //  frames 16..25: blend into the new motion; frames 26..50: new motion back toward the course
  var plans = [], robotAt = [];
  function plan(k) {
    if (plans[k]) return plans[k];
    var c = REPLAN * k, P = [];
    var start = k === 0 ? course(0) : robotPos(c);
    var prev = k === 0 ? null : plan(k - 1);
    for (var f = 0; f < CHUNK; f++) {
      var tk = c + f, crs = course(tk), np = { x: crs.x, y: crs.y };
      // new motion: leaves the robot and settles back onto the course
      var s = Math.min(1, f / 30), sm = s * s * (3 - 2 * s);
      np = { x: start.x + (crs.x - course(c).x), y: (1 - sm) * (start.y + crs.y - course(c).y) + sm * crs.y };
      var p;
      if (!prev || f >= PREFIX + BLEND) p = np;
      else {
        var o0 = prev[c - REPLAN * (k - 1)], o = prev[tk - REPLAN * (k - 1)];
        var cp = { x: start.x + (o.x - o0.x), y: start.y + (o.y - o0.y) };   // old shape, from the robot
        if (f < PREFIX) p = cp;
        else if (f < PREFIX + BLEND) { var w = (f - PREFIX + 1) / (BLEND + 1); w = w * w * w * (10 + w * (-15 + 6 * w)); p = { x: (1 - w) * cp.x + w * np.x, y: (1 - w) * cp.y + w * np.y }; }
        else p = np;
      }
      P.push(p);
    }
    return (plans[k] = P);
  }
  // the robot tracks plan k with an error that grows over the cycle
  function robotPos(t) {
    if (robotAt[t]) return robotAt[t];
    var k = Math.floor((t - 1) / REPLAN); if (t === 0) return course(0);
    var c = REPLAN * k, P = plan(k), e = err(k), a = (t - c) / REPLAN;
    var p = { x: P[t - c].x + e.x * a, y: P[t - c].y + e.y * a };
    return (robotAt[t] = p);
  }
  function active(t) { return t === 0 ? 0 : Math.floor(t / REPLAN); }

  var status = text(20, 34, "", { "font-size": 20, fill: C.ink, "font-weight": 700 });
  var status2 = text(20, 60, "", { "font-size": 16 });
  var courseG = el("g", {}), trail = el("g", {}), oldG = el("g", {}), planG = el("g", {});
  var link = el("line", { stroke: C.fresh, "stroke-width": 1.5, "stroke-dasharray": "3 3" });
  var gap = el("line", { stroke: C.muted, "stroke-width": 1.2, "stroke-dasharray": "3 4" });
  var ring = el("circle", { r: 15, fill: "#fff", stroke: C.plan, "stroke-width": 3.5 });
  var dot = el("circle", { r: 12, fill: C.ink });
  var halo = el("circle", { r: 24, fill: "none", stroke: C.fresh, "stroke-width": 3, opacity: 0 });
  var ringLbl = text(0, 0, "assumed position", { fill: C.plan, "font-weight": 700 });
  var ringLbl2 = text(0, 0, "= the plan's current point", { "font-size": 14, fill: C.plan });
  var dotLbl = text(0, 0, "real robot", { fill: C.ink, "font-weight": 700 });
  var dotLbl2 = text(0, 0, "every new plan starts here", { "font-size": 14 });

  // faint course line: where the robot should go, as the planner sees it
  for (var q = 0; q <= LOOP + CHUNK; q += 3) { var cq = course(q); if (cq.x < 990) el("circle", { cx: cq.x, cy: cq.y, r: 1.6, fill: "#e2dfd8" }, courseG); }

  var tick = 0, playing = !reduce, last = null, acc = 0;
  var clock = document.getElementById("rf-clock"), btn = document.getElementById("rf-play");

  function dots(g, P, c, from, to, color, r, hollow) {
    g.innerHTML = "";
    for (var tk = from; tk <= to; tk++) {
      if (tk % 2 || tk - c >= P.length) continue;
      var p = P[tk - c]; if (p.x > 990) continue;
      el("circle", hollow ? { cx: p.x, cy: p.y, r: r, fill: "none", stroke: color, "stroke-width": 1.6 } : { cx: p.x, cy: p.y, r: r, fill: color }, g);
    }
  }

  function draw(t) {
    var k = active(t), c = REPLAN * k, P = plan(k), since = t - c, fresh = k > 0 && since < SHOW_NEW;
    var r = robotPos(t), a = P[since];
    oldG.innerHTML = "";
    if (fresh) dots(oldG, plan(k - 1), c - REPLAN, t, c - REPLAN + CHUNK - 1, C.plan, 7.5, true);
    dots(planG, P, c, t, c + CHUNK - 1, fresh ? C.fresh : C.plan, 4.6, false);
    trail.innerHTML = "";
    for (var q = Math.max(1, t - 60); q < t; q += 3) { var rq = robotPos(q); el("circle", { cx: rq.x, cy: rq.y, r: 3, fill: "#bdbab2" }, trail); }

    // at a replan, show where the old plan thought the robot was (its point at this frame) and the robot itself
    var old = fresh ? plan(k - 1)[c - REPLAN * (k - 1)] : null;
    if (fresh) { link.setAttribute("x1", old.x); link.setAttribute("y1", old.y); link.setAttribute("x2", r.x); link.setAttribute("y2", r.y); }
    link.style.opacity = fresh ? 1 : 0;
    halo.setAttribute("cx", r.x); halo.setAttribute("cy", r.y); halo.setAttribute("opacity", fresh ? 1 - since / SHOW_NEW : 0);
    gap.setAttribute("x1", r.x); gap.setAttribute("y1", r.y); gap.setAttribute("x2", a.x); gap.setAttribute("y2", a.y);
    ring.setAttribute("cx", a.x); ring.setAttribute("cy", a.y);
    dot.setAttribute("cx", r.x); dot.setAttribute("cy", r.y);
    var lx = Math.max(20, Math.min(a.x - 60, 760));
    ringLbl.setAttribute("x", lx); ringLbl.setAttribute("y", Math.min(a.y, r.y) - 50);
    ringLbl2.setAttribute("x", lx); ringLbl2.setAttribute("y", Math.min(a.y, r.y) - 32);
    var dx = Math.max(20, Math.min(r.x - 60, 760));
    dotLbl.setAttribute("x", dx); dotLbl.setAttribute("y", Math.max(a.y, r.y) + 46);
    dotLbl2.setAttribute("x", dx); dotLbl2.setAttribute("y", Math.max(a.y, r.y) + 64);

    if (fresh) {
      status.textContent = "Every 0.2 s, a new plan starts from the robot itself";
      status2.textContent = "Its start copies the old plan's shape (rings) for a smooth handover; the rest follows what the robot sees now.";
    } else {
      status.textContent = "The robot follows the current plan";
      status2.textContent = "Small tracking errors open a gap to the assumed position; the next plan starts from the robot again.";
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
  if (reduce) { tick = 72; btn.textContent = "Play"; }
  draw(tick);
  new IntersectionObserver(function (e) {
    var vis = e[0].isIntersecting;
    if (vis && btn.textContent === "Pause" && !playing) { playing = true; requestAnimationFrame(frame); }
    else if (!vis && playing) { playing = false; }
  }, { threshold: 0.15 }).observe(svg);
  if (playing) requestAnimationFrame(frame);
})();
