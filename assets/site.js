(function () {
  var body = document.body;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hero = document.getElementById("top");

  // Opening sequence: the video fades in from black and settles from a slow zoom,
  // the title rises, then the subtitle and the scroll cue follow.
  var started = false;
  function start() {
    if (started) return;
    started = true;
    void body.offsetWidth; // commit the hidden state before transitioning
    setTimeout(function () {
      body.classList.remove("is-loading");
      body.classList.add("is-ready");
    }, 30);
    setTimeout(startRotator, reduceMotion ? 0 : 1600);
  }
  // Wait briefly for the poster so the veil lifts onto a picture, not a blank stage.
  var heroVideo = document.getElementById("hero-video");
  if (heroVideo && heroVideo.poster && heroVideo.readyState < 2) {
    var poster = new Image();
    poster.onload = poster.onerror = start;
    poster.src = heroVideo.poster;
    setTimeout(start, 700);
  } else {
    start();
  }

  // Rotating capabilities: wipe the current phrase away, then wipe the next one in.
  function startRotator() {
    var wrap = document.querySelector(".rotator");
    if (!wrap) return;
    var words = wrap.querySelectorAll("b");
    if (words.length < 2) return;
    var i = 0;
    function widthOf(el) { return Math.ceil(el.getBoundingClientRect().width) + 6; }
    wrap.style.width = widthOf(words[0]) + "px";
    function swap() {
      var cur = words[i], next = words[(i + 1) % words.length];
      wrap.style.width = "6px";
      setTimeout(function () {
        cur.classList.remove("is-visible");
        next.classList.add("is-visible");
        wrap.style.width = widthOf(next) + "px";
        i = (i + 1) % words.length;
      }, 700);
    }
    setTimeout(function () { swap(); setInterval(swap, 3200); }, 400);
    window.addEventListener("resize", function () { wrap.style.width = widthOf(words[i]) + "px"; });
  }

  // Scroll: the video drifts slower than the page and the title fades out.
  var heroBg = document.querySelector(".hero-bg"), heroInner = document.querySelector(".hero-inner");
  var ticking = false;
  function onScroll() {
    var y = window.scrollY || window.pageYOffset;
    var h = hero ? hero.offsetHeight : window.innerHeight;
    if (!reduceMotion && y <= h) {
      if (heroBg) heroBg.style.transform = "translate3d(0," + (y * 0.35).toFixed(1) + "px,0)";
      if (heroInner) {
        heroInner.style.transform = "translate3d(0," + (y * 0.18).toFixed(1) + "px,0)";
        heroInner.style.opacity = Math.max(0, 1 - y / (h * 0.75)).toFixed(3);
      }
    }
    ticking = false;
  }
  window.addEventListener("scroll", function () {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });
  onScroll();

  // Main comparison (Table II of the paper): success rate in %.
  var groups = [
    ["General motion trackers", [
      ["GMT", "–", 50.3, 0.0, 7.7], ["TWIST", "–", 43.0, 0.0, 8.8], ["Any2Track", "–", 2.2, 0.0, 0.0],
      ["Humanoid-GPT", "–", 59.2, 0.7, 27.9], ["HoloMotion", "–", 77.1, 1.8, 31.5]]],
    ["Behavior foundation models", [
      ["SONIC", "–", 90.1, 2.4, 28.8], ["BFM-Zero", "–", 58.6, 0.0, 10.7], ["ScaleBFM", "–", 99.4, 10.4, 38.6]]],
    ["Perceptive and interaction controllers", [
      ["Perceptive BFM", "Height Map", 1.3, 0.0, 0.3], ["NEXUS", "Depth", 91.2, 7.7, 35.3], ["ViBe", "RGB Image", 58.6, 54.3, 13.4],
      ["OmniContact", "Object State,\nContact Label", null, null, 39.2]]],
    [null, [["ExtendBFM", "Contact Label", 98.8, 98.5, 63.6, true, "\u2020"]]]
  ];
  var tbody = document.querySelector("#srtable tbody");
  function cell(v) {
    var td = document.createElement("td");
    if (v === null) { td.innerHTML = '<span class="na">N/A</span>'; return td; }
    // One hue for every method, light to dark with the success rate: the shade says how good, not whose.
    var shade = "color-mix(in oklab, var(--bar-hi) " + v.toFixed(1) + "%, var(--bar-lo))";
    td.innerHTML = '<div class="cell"><div class="trk"><div class="fill" style="width:' + v + "%;background:" + shade + '"></div></div><span class="v">' + v.toFixed(1) + "</span></div>";
    return td;
  }
  groups.forEach(function (g) {
    if (g[0]) {
      var gr = document.createElement("tr"); gr.className = "grp";
      // Empty metric cells keep the column separators running through the group rows.
      gr.innerHTML = '<td colspan="2">' + g[0] + "</td><td></td><td></td><td></td>"; tbody.appendChild(gr);
    }
    g[1].forEach(function (r) {
      var tr = document.createElement("tr"); if (r[5]) tr.className = "ours";
      var m = document.createElement("td"); m.className = "m"; m.textContent = r[0]; tr.appendChild(m);
      var i = document.createElement("td"); i.className = r[1] === "–" ? "inputs none" : "inputs"; i.textContent = r[1];
      // Optional footnote mark, explained in the table caption.
      if (r[6]) { var fn = document.createElement("sup"); fn.className = "fn"; fn.textContent = r[6]; i.appendChild(fn); }
      tr.appendChild(i);
      tr.appendChild(cell(r[2])); tr.appendChild(cell(r[3])); tr.appendChild(cell(r[4]));
      tbody.appendChild(tr);
    });
  });

  // Videos load and play only while visible.
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      var v = e.target;
      if (e.isIntersecting) {
        if (!v.getAttribute("src") && v.dataset.src) { v.src = v.dataset.src; }
        var p = v.play(); if (p && p.catch) p.catch(function () {});
      } else if (!v.paused) { v.pause(); }
    });
  }, { rootMargin: "150px 0px", threshold: 0.2 });
  document.querySelectorAll("video[data-src]").forEach(function (v) { io.observe(v); });

  // Gallery sliders.
  document.querySelectorAll(".slider").forEach(function (s) {
    var track = s.querySelector(".track"), prev = s.querySelector(".prev"), next = s.querySelector(".next");
    function step() { var c = track.querySelector(".vcard"); return c ? c.getBoundingClientRect().width + 14 : 300; }
    function update() {
      prev.disabled = track.scrollLeft < 4;
      next.disabled = track.scrollLeft + track.clientWidth > track.scrollWidth - 4;
    }
    prev.addEventListener("click", function () { track.scrollBy({ left: -step(), behavior: "smooth" }); });
    next.addEventListener("click", function () { track.scrollBy({ left: step(), behavior: "smooth" }); });
    track.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
  });

  // Floating link bar appears once the hero video is scrolled past.
  var bar = document.getElementById("linkbar");
  new IntersectionObserver(function (e) { bar.classList.toggle("show", !e[0].isIntersecting); }, { threshold: 0.12 }).observe(hero);

  // Copy BibTeX.
  var btn = document.getElementById("copybib");
  btn.addEventListener("click", function () {
    var text = document.getElementById("bib").textContent;
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(text).then(function () {
      btn.classList.add("ok"); setTimeout(function () { btn.classList.remove("ok"); }, 1500);
    }, function () {});
  });
})();
